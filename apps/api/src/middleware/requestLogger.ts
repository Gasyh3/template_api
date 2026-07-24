import type { NextFunction, Request, Response } from "express";
import { logger } from "../lib/logger.js";

// Une ligne de log par requete terminee (methode, chemin, statut, duree) —
// s'appuie sur l'event "finish" pour capturer le vrai statut de la reponse,
// y compris quand il a ete fixe par middleware/errorHandler.ts.
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const startedAt = process.hrtime.bigint();

  res.on("finish", () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    logger.info(`${req.method} ${req.originalUrl} ${res.statusCode}`, {
      method: req.method,
      path: req.originalUrl,
      statusCode: res.statusCode,
      durationMs: Math.round(durationMs),
    });
  });

  next();
}
