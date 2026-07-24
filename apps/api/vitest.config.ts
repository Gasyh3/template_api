import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/__tests__/**/*.test.ts"],
    // DATABASE_URL factice : requis par la validation Zod de config/env.ts
    // (fail-fast au chargement du module), mais jamais reellement utilise en
    // test unitaire (le client Prisma est mocke, voir __tests__/*.test.ts).
    // Permet a `npm test` de tourner sans .env local ; en CI, la variable du
    // job (voir .github/workflows/ci.yml) prend le dessus si definie.
    env: {
      DATABASE_URL:
        process.env.DATABASE_URL ?? "postgresql://test:test@localhost:5432/test_db?schema=public",
    },
    // Les suites d'integration (auth.test.ts, items.test.ts) partagent UNE
    // seule base Postgres de test et se nettoient via resetDatabase() entre
    // chaque test (voir __tests__/helpers/testEnv.ts). Sans ce reglage,
    // Vitest execute les FICHIERS de test en parallele par defaut : deux
    // fichiers pourraient alors vider les tables l'un de l'autre en pleine
    // execution (constate : un utilisateur cree par items.test.ts supprime
    // par le beforeEach() d'auth.test.ts tournant en parallele). Desactiver
    // le parallelisme entre fichiers (pas entre les `it()` d'un meme fichier)
    // suffit a l'eliminer, sans avoir besoin d'une base par fichier.
    fileParallelism: false,
  },
});
