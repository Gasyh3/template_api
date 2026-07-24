import { env } from "../../config/env.js";
import { prisma } from "../../db.js";

// Les suites d'INTEGRATION (auth.test.ts, items.test.ts) ont besoin d'une
// VRAIE base Postgres avec les migrations appliquees (pas le mock utilise
// par health.test.ts), ET de secrets JWT configures (l'auth doit pouvoir
// signer de vrais tokens). Si l'un des deux manque — typiquement `npm test`
// en local sans Postgres/sans .env — ces suites se SKIPPENT proprement
// (voir describe.skipIf dans chaque fichier) plutot que d'echouer bruyamment.
//
// En CI (.github/workflows/ci.yml, job "api"), les deux sont fournis : le
// service Postgres existant reçoit les migrations AVANT l'etape "Tests
// unitaires" (etapes reordonnees, voir ce fichier), et des secrets JWT de
// test sont definis au niveau du job.
export async function hasIntegrationTestEnv(): Promise<boolean> {
  if (!env.JWT_ACCESS_SECRET || !env.JWT_REFRESH_SECRET) {
    return false;
  }

  try {
    // Requiert que les migrations soient deja appliquees (table "users"
    // existante) : une base joignable mais vierge echoue aussi ce check,
    // volontairement (mieux vaut skipper que d'echouer sur "relation
    // users does not exist").
    await prisma.user.count();
    return true;
  } catch {
    return false;
  }
}

// Isolation entre tests : vide les tables entre chaque `it()` plutot que de
// recreer la base a chaque fois (plus rapide). Ordre : refreshTokens avant
// users (cle etrangere), items independant.
export async function resetDatabase(): Promise<void> {
  await prisma.refreshToken.deleteMany();
  await prisma.item.deleteMany();
  await prisma.user.deleteMany();
}
