import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { authRateLimit } from "../../middleware/rateLimit.js";
import { validate } from "../../middleware/validate.js";
import { login, logout, me, refresh, register } from "./auth.controller.js";
import { loginSchema, logoutSchema, refreshSchema, registerSchema } from "./auth.schemas.js";

// Module reutilisable : inscription, connexion, rotation/revocation des
// refresh tokens, profil courant. Prefixe aligne sur le reste de l'API (voir
// modules/items -> monte sous /api dans app.ts) : routes exposees en
// /api/auth/*.
export const authRouter = Router();

// authRateLimit AVANT validate() : inutile de valider le body d'une requete
// deja bloquee par le quota (voir middleware/rateLimit.ts). Applique aux 3
// routes les plus sensibles au bruteforce/spam ; /logout et /me ne le sont
// pas (logout est idempotent et sans info a extraire, /me exige deja un
// access token valide).
authRouter.post("/auth/register", authRateLimit, validate({ body: registerSchema }), register);
authRouter.post("/auth/login", authRateLimit, validate({ body: loginSchema }), login);
authRouter.post("/auth/refresh", authRateLimit, validate({ body: refreshSchema }), refresh);
authRouter.post("/auth/logout", validate({ body: logoutSchema }), logout);
authRouter.get("/auth/me", authenticate, me);
