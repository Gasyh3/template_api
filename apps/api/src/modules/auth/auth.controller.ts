import type { Request, Response } from "express";
import { asyncHandler } from "../../lib/asyncHandler.js";
import { unauthorized } from "../../lib/errors.js";
import * as authService from "./auth.service.js";
import type { LoginBody, RefreshBody, RegisterBody } from "./auth.schemas.js";

// Handlers fins : validation deja faite par middleware/validate.ts en amont
// (voir auth.routes.ts), toute la logique metier vit dans auth.service.ts.
export const register = asyncHandler(async (req: Request, res: Response) => {
  const result = await authService.registerUser(req.body as RegisterBody);
  res.status(201).json(result);
});

export const login = asyncHandler(async (req: Request, res: Response) => {
  const result = await authService.loginUser(req.body as LoginBody);
  res.status(200).json(result);
});

export const refresh = asyncHandler(async (req: Request, res: Response) => {
  const { refreshToken } = req.body as RefreshBody;
  const tokens = await authService.refreshSession(refreshToken);
  res.status(200).json(tokens);
});

export const logout = asyncHandler(async (req: Request, res: Response) => {
  const { refreshToken } = req.body as RefreshBody;
  await authService.logoutUser(refreshToken);
  res.status(204).send();
});

export const me = asyncHandler(async (req: Request, res: Response) => {
  // req.user est cense etre pose par le middleware authenticate (seule voie
  // vers cette route, voir auth.routes.ts) ; le garde ci-dessous est une
  // securite de type, pas un chemin attendu en pratique.
  if (!req.user) {
    throw unauthorized();
  }
  const profile = await authService.getProfile(req.user.id);
  res.status(200).json({ user: profile });
});
