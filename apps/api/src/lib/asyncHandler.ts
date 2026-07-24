import type { NextFunction, Request, RequestHandler, Response } from "express";

type AsyncRequestHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

// Express 4 ne route pas automatiquement le rejet d'une promesse vers le
// gestionnaire d'erreurs (corrige seulement en Express 5) : ce wrapper
// appelle next(error) explicitement, pour que toute erreur async (Prisma,
// etc.) atteigne bien middleware/errorHandler.ts au lieu de finir en
// unhandledRejection silencieux.
export function asyncHandler(handler: AsyncRequestHandler): RequestHandler {
  return (req, res, next) => {
    handler(req, res, next).catch(next);
  };
}
