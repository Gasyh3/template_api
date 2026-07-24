import type { AuthenticatedUser } from "../middleware/authenticate.js";

// Augmentation du type Express.Request : req.user est peuple par
// middleware/authenticate.ts sur les routes protegees, absent ailleurs
// (d'ou l'optionnalite). Evite tout `any`/cast non type sur req.user dans
// le reste du code (controllers, futur middleware de roles a l'etape 4).
declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export {};
