import bcrypt from "bcryptjs";
import { PrismaClient, Role } from "@prisma/client";
import { z } from "zod";

// ==============================================================================
// prisma/seed.ts — cree (ou met a jour) UN compte admin a partir de variables
// d'env, jamais de mot de passe en dur. Idempotent : rejouable sans effet de
// bord autre que d'aligner le compte ADMIN_EMAIL sur ADMIN_PASSWORD courant
// (utile aussi pour faire tourner le mot de passe admin : relance le script
// avec un nouveau ADMIN_PASSWORD).
//
// OPTIONNEL : l'API demarre et fonctionne sans jamais avoir execute ce
// script (aucun appel depuis migrate.sh/deploy.sh/le Dockerfile). A executer
// manuellement une fois par environnement ou un admin est necessaire.
//
// Usage :
//   npm run create-admin --workspace apps/api      (ADMIN_EMAIL/ADMIN_PASSWORD
//                                                     dans l'environnement ou .env)
//   npx prisma db seed --workspace apps/api          (convention Prisma standard,
//                                                     voir "prisma.seed" dans package.json)
//
// Deliberement pas d'endpoint HTTP de creation/promotion d'admin : register
// (POST /api/auth/register) force toujours role=user (voir auth.service.ts),
// pour qu'aucune requete publique ne puisse jamais creer un compte privilegie.
// ==============================================================================

// dotenv uniquement hors production, meme convention que config/env.ts.
if ((process.env.NODE_ENV ?? "development") !== "production") {
  const { config } = await import("dotenv");
  config();
}

// Schema volontairement independant de config/env.ts : ce script est une
// commande ponctuelle, pas le serveur HTTP, et ne doit pas exiger les
// variables de l'API (JWT_*, etc.) pour tourner.
const seedEnvSchema = z.object({
  ADMIN_EMAIL: z.string().trim().toLowerCase().pipe(z.email("ADMIN_EMAIL doit etre un email valide.")),
  ADMIN_PASSWORD: z
    .string()
    .min(8, "ADMIN_PASSWORD doit contenir au moins 8 caracteres.")
    .max(72, "ADMIN_PASSWORD ne doit pas depasser 72 caracteres."),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(20).default(12),
});

function loadSeedEnv() {
  const parsed = seedEnvSchema.safeParse(process.env);

  if (!parsed.success) {
    console.error("[seed] Variables d'environnement invalides :");
    for (const issue of parsed.error.issues) {
      console.error(`  - ${issue.path.join(".") || "(racine)"}: ${issue.message}`);
    }
    console.error("[seed] Definis ADMIN_EMAIL / ADMIN_PASSWORD (voir .env.example) avant de relancer.");
    process.exit(1);
  }

  return parsed.data;
}

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const { ADMIN_EMAIL, ADMIN_PASSWORD, BCRYPT_ROUNDS } = loadSeedEnv();
  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, BCRYPT_ROUNDS);

  const admin = await prisma.user.upsert({
    where: { email: ADMIN_EMAIL },
    update: { passwordHash, role: Role.admin },
    create: { email: ADMIN_EMAIL, passwordHash, role: Role.admin },
  });

  console.log(`[seed] Compte admin pret : ${admin.email} (id=${admin.id}).`);
}

main()
  .catch((error: unknown) => {
    console.error("[seed] Echec du seed :", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
