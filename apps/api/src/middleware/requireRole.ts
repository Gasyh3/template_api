import type { Role } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { forbidden, unauthorized } from "../lib/errors.js";

// A monter APRES authenticate (qui peuple req.user, voir
// middleware/authenticate.ts). Signature variadique typee sur l'enum Role
// Prisma (pas de chaine libre) : requireRole("admin") ou
// requireRole("admin", "user").
//
// Extensibilite : ajouter une valeur a `enum Role` dans schema.prisma (+
// generer une migration) suffit a l'utiliser ici sans toucher ce fichier —
// aucun role n'est en dur DANS ce middleware, seulement dans les appels
// requireRole(...) de chaque route qui en a besoin.
//
// Evolution vers des permissions plus fines (si un role seul ne suffit plus
// a exprimer une autorisation, ex. "peut supprimer MAIS pas creer") : ne pas
// reecrire requireRole. Ajouter A COTE une table de correspondance
// role -> permissions[] (ex. `const ROLE_PERMISSIONS: Record<Role, Permission[]>`)
// et un middleware `requirePermission(...permissions)` qui la consulte (verifie
// que `ROLE_PERMISSIONS[req.user.role]` contient chaque permission demandee).
// Les deux middlewares peuvent coexister : requireRole reste adapte aux cas
// simples ("reserve aux admins"), requirePermission aux cas plus fins.
export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(unauthorized("Authentification requise."));
      return;
    }

    if (!roles.includes(req.user.role)) {
      next(forbidden(`Acces reserve aux roles : ${roles.join(", ")}.`));
      return;
    }

    next();
  };
}
