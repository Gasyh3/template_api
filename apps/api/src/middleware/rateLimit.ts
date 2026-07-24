import rateLimit from "express-rate-limit";
import { env } from "../config/env.js";
import { tooManyRequests } from "../lib/errors.js";

// Limiteur reutilisable, configure depuis l'env (RATE_LIMIT_WINDOW_MS /
// RATE_LIMIT_MAX, voir .env.example). A appliquer explicitement route par
// route (voir modules/auth/auth.routes.ts) — PAS globalement sur toute
// l'API : /health est interroge tres frequemment par les health-checks
// Docker/CI (voir docker-compose*.yml, scripts/deploy.sh) et ne doit jamais
// pouvoir etre bloque par un rate-limit applicatif.
//
// Le handler personnalise route le depassement de quota vers next(), pour
// que la reponse 429 passe par middleware/errorHandler.ts et respecte donc
// le meme format d'erreur que le reste de l'API (pas de format ad hoc).
export const authRateLimit = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, _res, next) => {
    next(tooManyRequests());
  },
});
