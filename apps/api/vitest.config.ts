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
  },
});
