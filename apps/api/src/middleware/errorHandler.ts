import { Prisma } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { env } from "../config/env.js";
import { AppError } from "../lib/errors.js";
import { logger } from "../lib/logger.js";

interface ErrorPayload {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

// Codes Prisma "attendus" (violations de contrainte, pas des bugs) traduits
// en reponse HTTP propre plutot que de laisser fuiter un message Prisma brut
// (qui peut mentionner des noms de colonnes/tables).
const PRISMA_ERROR_MAP: Record<string, { statusCode: number; code: string; message: string }> = {
  P2002: { statusCode: 409, code: "CONFLICT", message: "Cette ressource existe deja." },
  P2025: { statusCode: 404, code: "NOT_FOUND", message: "Ressource introuvable." },
};

function toErrorResponse(err: unknown): { statusCode: number; payload: ErrorPayload } {
  if (err instanceof AppError) {
    return {
      statusCode: err.statusCode,
      payload: { error: { code: err.code, message: err.message, details: err.details } },
    };
  }

  if (err instanceof ZodError) {
    return {
      statusCode: 400,
      payload: {
        error: { code: "BAD_REQUEST", message: "Donnees invalides.", details: err.flatten() },
      },
    };
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    const mapped = PRISMA_ERROR_MAP[err.code];
    if (mapped) {
      return {
        statusCode: mapped.statusCode,
        payload: { error: { code: mapped.code, message: mapped.message } },
      };
    }
  }

  // Erreur inattendue : jamais de detail interne (stack, message Prisma/DB
  // brut...) fuite au client en production (contrainte permanente du projet).
  return {
    statusCode: 500,
    payload: {
      error: {
        code: "INTERNAL_ERROR",
        message:
          env.NODE_ENV === "production"
            ? "Une erreur interne est survenue."
            : err instanceof Error
              ? err.message
              : "Erreur inconnue.",
      },
    },
  };
}

// Monte en tout dernier dans app.ts (4 arguments = middleware d'erreur
// Express). Centralise le format de reponse d'erreur pour toute l'API.
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const { statusCode, payload } = toErrorResponse(err);

  if (statusCode >= 500) {
    logger.error("Erreur non geree", {
      method: req.method,
      path: req.path,
      message: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });
  } else {
    logger.warn("Requete rejetee", { method: req.method, path: req.path, code: payload.error.code });
  }

  res.status(statusCode).json(payload);
}
