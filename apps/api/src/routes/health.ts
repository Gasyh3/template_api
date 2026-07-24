import { Router } from "express";
import { prisma } from "../db.js";

export const healthRouter = Router();

// Route consommee par : le healthcheck Docker (docker-compose.yml), le
// health-check post-deploiement (scripts/deploy.sh) et la CI. Verifie aussi
// la connexion a la base pour eviter un "faux vert" (API up mais DB injoignable).
healthRouter.get("/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.status(200).json({ status: "ok", database: "connected" });
  } catch (error) {
    res.status(503).json({
      status: "error",
      database: "unreachable",
      message: error instanceof Error ? error.message : "unknown error",
    });
  }
});
