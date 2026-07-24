import { Role } from "@prisma/client";
import { Router } from "express";
import { prisma } from "../../db.js";
import { createCrudRouter } from "../../lib/crud/createCrudRouter.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/requireRole.js";
import {
  itemListDefaultSort,
  itemListFilterableFields,
  itemListPageSize,
  itemListSortableFields,
} from "./items.config.js";
import { createItemSchema, itemIdSchema, updateItemSchema } from "./items.schemas.js";

// RESSOURCE DE DEMO : ce module CONSOMME la factory reutilisable
// src/lib/crud (voir createCrudRouter.ts pour le mecanisme generique) sur le
// modele Item. A REMPLACER par le vrai domaine metier du projet (voir
// docs/API_BOILERPLATE_PLAN.md, section "frontiere reutilisable vs demo") :
// le REUTILISABLE, c'est lib/crud, PAS ce fichier. Garde /health
// (routes/health.ts) intact.
export const itemsRouter = Router();

itemsRouter.use(
  "/items",
  createCrudRouter({
    delegate: prisma.item,
    createSchema: createItemSchema,
    updateSchema: updateItemSchema,
    idSchema: itemIdSchema,
    toWhereUnique: (id) => ({ id }),
    filterableFields: itemListFilterableFields,
    sortableFields: itemListSortableFields,
    defaultSort: itemListDefaultSort,
    pageSize: itemListPageSize,
    middlewares: {
      // GET (liste + detail) et POST restent ouverts, comme le comportement
      // demo d'origine. DELETE reste reserve aux admins (voir etape 4,
      // meme mecanisme authenticate + requireRole, applique ici via l'option
      // "middlewares par action" de la factory plutot qu'a la main).
      delete: [authenticate, requireRole(Role.admin)],
    },
  }),
);
