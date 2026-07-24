import { z } from "zod";

const NODE_ENV = process.env.NODE_ENV ?? "development";

// dotenv uniquement hors production : en production, les variables sont
// injectees par docker-compose.yml / GitHub Actions (voir .env.example), un
// fichier .env n'existe pas dans l'image runtime (voir Dockerfile, stage
// "runtime", qui ne copie jamais de .env).
if (NODE_ENV !== "production") {
  const { config } = await import("dotenv");
  config();
}

// z.coerce.boolean() coerce via Boolean(value) : la chaine "false" devient
// `true` (toute chaine non vide est "truthy" en JS) — piege classique.
// Ce schema valide explicitement "true"/"false" (rejette le reste, erreur
// claire plutot qu'une interpretation silencieusement fausse).
const booleanFromEnv = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.enum(["true", "false"]))
  .transform((value) => value === "true");

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(4000),

    DATABASE_URL: z.string().min(1, "DATABASE_URL est requis (voir .env.example)."),

    // Liste d'origines separees par des virgules (voir API_CORS_ORIGIN dans
    // .env.example) ; normalisee en tableau pour etre passee directement a `cors()`.
    API_CORS_ORIGIN: z
      .string()
      .default("http://localhost:3000")
      .transform((value) =>
        value
          .split(",")
          .map((origin) => origin.trim())
          .filter((origin) => origin.length > 0),
      ),

    // --- Auth (JWT) — consommees par lib/jwt.ts a partir de l'etape 3.
    // Aucune valeur par defaut (jamais de secret en dur, contrainte permanente
    // du projet) : elles restent optionnelles ICI pour que l'API demarre et
    // que /health reste vert meme si l'auth n'est pas encore deployee/configuree
    // (docker-compose.yml de prod ne les definit pas encore, voir
    // docs/API_BOILERPLATE_PLAN.md) — mais lib/jwt.ts leve une erreur claire
    // des qu'un endpoint /api/auth/* tente reellement de signer/verifier un
    // token sans secret configure. Quand fournies, longueur minimale imposee
    // pour ecarter les valeurs trop faibles.
    JWT_ACCESS_SECRET: z.string().min(32, "JWT_ACCESS_SECRET doit contenir au moins 32 caracteres.").optional(),
    JWT_REFRESH_SECRET: z
      .string()
      .min(32, "JWT_REFRESH_SECRET doit contenir au moins 32 caracteres.")
      .optional(),
    JWT_ACCESS_TTL: z.string().min(1).default("15m"),
    JWT_REFRESH_TTL: z.string().min(1).default("7d"),

    // Cout du hachage bcryptjs (nombre de rounds). 12 est le defaut usuel
    // recommande en 2026 pour un hachage synchrone raisonnable en prod.
    BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(20).default(12),

    // Limitation de debit (middleware/rateLimit.ts, applique aux routes
    // /api/auth/{login,register,refresh}, voir etape 6).
    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
    RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),

    // Active GET /api/docs (Swagger UI) + GET /api/openapi.json. Pas de
    // valeur fixe par defaut ICI (voir .transform() plus bas) : le defaut
    // EFFECTIF depend de NODE_ENV — active hors production, DESACTIVE par
    // defaut EN production (exposer publiquement le schema complet de l'API
    // est une decision consciente, pas un defaut) ; positionne explicitement
    // ENABLE_DOCS=true en prod si tu veux quand meme l'exposer.
    ENABLE_DOCS: booleanFromEnv.optional(),
  })
  .transform((data) => ({
    ...data,
    ENABLE_DOCS: data.ENABLE_DOCS ?? data.NODE_ENV !== "production",
  }));

function loadEnv() {
  const parsed = envSchema.safeParse(process.env);

  if (!parsed.success) {
    console.error("[config] Variables d'environnement invalides :");
    for (const issue of parsed.error.issues) {
      console.error(`  - ${issue.path.join(".") || "(racine)"}: ${issue.message}`);
    }
    console.error("[config] Verifie ton fichier .env (voir .env.example).");
    process.exit(1);
  }

  return parsed.data;
}

// Valide au chargement du module (fail-fast) : toute variable manquante ou
// mal typee arrete le processus immediatement, avant qu'une route ne
// demarre avec une configuration invalide.
export const env = loadEnv();

export type Env = typeof env;
