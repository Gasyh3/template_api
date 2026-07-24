import { PrismaClient } from "@prisma/client";
import { env } from "./config/env.js";

// Client Prisma partage par toute l'API : une seule instance/connexion pool,
// reutilisee par tous les routers. En dev avec `tsx watch`, le processus est
// redemarre a chaque changement de fichier donc pas de risque d'accumulation
// d'instances (contrairement au hot-reload de Next.js, qui n'a pas cours ici).
export const prisma = new PrismaClient({
  log: env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
});
