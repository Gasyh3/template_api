import type { Request, Response } from "express";

// Monte apres toutes les routes dans app.ts : capture tout ce qui n'a
// matche aucune route, meme format d'erreur que middleware/errorHandler.ts.
export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    error: {
      code: "NOT_FOUND",
      message: `Route ${req.method} ${req.originalUrl} introuvable.`,
    },
  });
}
