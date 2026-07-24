import type { Role } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { unauthorized } from "../lib/errors.js";
import { verifyAccessToken } from "../lib/jwt.js";

// Identite portee par req.user une fois authenticate() passe — voir
// types/express.d.ts pour l'augmentation du type Express.Request.
export interface AuthenticatedUser {
  id: string;
  role: Role;
}

const BEARER_PREFIX = "Bearer ";

// Lit l'access token dans l'en-tete Authorization, le verifie (signature +
// expiration, voir lib/jwt.ts) et peuple req.user. Reutilisable tel quel par
// n'importe quelle route protegee ; le controle de role (etape 4) se place
// APRES ce middleware, en s'appuyant sur req.user.role.
export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;

  if (!header?.startsWith(BEARER_PREFIX)) {
    next(unauthorized("Authentification requise."));
    return;
  }

  const token = header.slice(BEARER_PREFIX.length).trim();
  if (!token) {
    next(unauthorized("Authentification requise."));
    return;
  }

  try {
    const payload = verifyAccessToken(token);
    req.user = { id: payload.sub, role: payload.role };
    next();
  } catch (error) {
    next(error);
  }
}
