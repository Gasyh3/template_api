import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { docsRouter } from "./lib/openapi/docsRouter.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { notFoundHandler } from "./middleware/notFound.js";
import { requestLogger } from "./middleware/requestLogger.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { itemsRouter } from "./modules/items/items.routes.js";
import { healthRouter } from "./routes/health.js";

// Separe de index.ts pour rester testable avec supertest sans ouvrir de
// vrai socket TCP (voir src/__tests__/health.test.ts).
export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(express.json());
  app.use(
    cors({
      // Origine(s) autorisee(s) en CORS : validees et normalisees en tableau
      // dans config/env.ts (une seule en prod, le domaine du front ; en dev,
      // le serveur Next.js local). Voir API_CORS_ORIGIN dans .env.example.
      origin: env.API_CORS_ORIGIN,
    }),
  );
  app.use(requestLogger);

  app.use(healthRouter);
  app.use("/api", authRouter);
  app.use("/api", itemsRouter);

  // GET /api/docs (Swagger UI) + GET /api/openapi.json : desactivable via
  // ENABLE_DOCS (voir config/env.ts — desactive par defaut en production,
  // active sinon). Le routeur n'est meme pas monte si desactive : pas de
  // "404 vide", la route n'existe simplement pas dans cette instance d'app.
  if (env.ENABLE_DOCS) {
    app.use("/api", docsRouter);
  }

  // Monte apres toutes les routes ; errorHandler doit rester le tout
  // dernier middleware (Express le reconnait a sa signature 4 arguments).
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
