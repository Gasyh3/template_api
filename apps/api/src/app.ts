import express from "express";
import cors from "cors";
import { healthRouter } from "./routes/health.js";
import { itemsRouter } from "./routes/items.js";

// Separe de index.ts pour rester testable avec supertest sans ouvrir de
// vrai socket TCP (voir src/__tests__/health.test.ts).
export function createApp() {
  const app = express();

  app.use(express.json());
  app.use(
    cors({
      // Une seule origine autorisee en prod (le domaine du front) ; en dev,
      // le serveur Next.js local. Voir API_CORS_ORIGIN dans .env.example.
      origin: process.env.API_CORS_ORIGIN?.split(",") ?? "http://localhost:3000",
    }),
  );

  app.use(healthRouter);
  app.use("/api", itemsRouter);

  return app;
}
