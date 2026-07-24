import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./lib/logger.js";

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info(`API demarree sur le port ${env.PORT}`, { env: env.NODE_ENV });
});

// Arret propre sur SIGTERM (envoye par `docker compose down` / `docker stop`) :
// evite de couper des requetes en cours lors d'un redeploiement.
process.on("SIGTERM", () => {
  server.close(() => process.exit(0));
});
