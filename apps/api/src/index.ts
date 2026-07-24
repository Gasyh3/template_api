import { createApp } from "./app.js";

const port = Number(process.env.PORT ?? 4000);
const app = createApp();

const server = app.listen(port, () => {
  console.log(`[api] demarree sur le port ${port} (env: ${process.env.NODE_ENV ?? "development"})`);
});

// Arret propre sur SIGTERM (envoye par `docker compose down` / `docker stop`) :
// evite de couper des requetes en cours lors d'un redeploiement.
process.on("SIGTERM", () => {
  server.close(() => process.exit(0));
});
