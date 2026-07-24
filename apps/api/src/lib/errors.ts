// Erreur applicative typee : porte le statut HTTP + un code stable (utile
// cote client pour distinguer les cas sans parser le message humain) +
// des details optionnels (ex. issues de validation). Interceptee par
// middleware/errorHandler.ts, qui la traduit dans le format JSON d'erreur
// commun a toute l'API.
export type ErrorCode =
  | "BAD_REQUEST"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "TOO_MANY_REQUESTS"
  | "INTERNAL_ERROR";

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: ErrorCode;
  readonly details?: unknown;

  constructor(statusCode: number, code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function badRequest(message = "Requete invalide.", details?: unknown): AppError {
  return new AppError(400, "BAD_REQUEST", message, details);
}

export function unauthorized(message = "Authentification requise.", details?: unknown): AppError {
  return new AppError(401, "UNAUTHORIZED", message, details);
}

export function forbidden(message = "Acces refuse.", details?: unknown): AppError {
  return new AppError(403, "FORBIDDEN", message, details);
}

export function notFound(message = "Ressource introuvable.", details?: unknown): AppError {
  return new AppError(404, "NOT_FOUND", message, details);
}

export function conflict(
  message = "Conflit avec l'etat actuel de la ressource.",
  details?: unknown,
): AppError {
  return new AppError(409, "CONFLICT", message, details);
}

export function tooManyRequests(
  message = "Trop de requetes, reessaie plus tard.",
  details?: unknown,
): AppError {
  return new AppError(429, "TOO_MANY_REQUESTS", message, details);
}
