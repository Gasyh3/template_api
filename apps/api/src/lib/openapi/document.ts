import { OpenApiGeneratorV3 } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";
import { buildListQuerySchema } from "../crud/createCrudRouter.js";
import { loginSchema, logoutSchema, refreshSchema, registerSchema } from "../../modules/auth/auth.schemas.js";
import {
  itemListDefaultSort,
  itemListFilterableFields,
  itemListPageSize,
  itemListSortableFields,
} from "../../modules/items/items.config.js";
import { createItemSchema, itemIdSchema, updateItemSchema } from "../../modules/items/items.schemas.js";
import { BEARER_AUTH_SCHEME, openApiRegistry } from "./registry.js";
import {
  authTokensSchema,
  errorResponseSchema,
  itemResponseSchema,
  listMetaResponseSchema,
  publicUserSchema,
} from "./schemas.js";

// ==============================================================================
// document.ts — assemble le document OpenAPI complet a partir du REGISTRE
// PARTAGE (registry.ts) et des schemas Zod REELS utilises par les vraies
// routes (modules/auth/auth.schemas.ts, modules/items/items.schemas.ts,
// items.config.ts) : ce sont exactement les schemas passes a
// middleware/validate.ts / createCrudRouter — la doc ne peut donc pas
// diverger silencieusement du comportement reel de validation.
//
// COMMENT AJOUTER UNE NOUVELLE RESSOURCE A LA DOC (repris au README, etape
// 7) : si la ressource consomme lib/crud/createCrudRouter (cas courant), il
// suffit de copier le bloc "ITEMS (ressource DEMO)" ci-dessous en
// l'adaptant : reutiliser SES PROPRES schemas (createSchema, updateSchema,
// idSchema) et SA config de liste (filterableFields, sortableFields,
// pageSize, passes a buildListQuerySchema, exactement comme pour items) puis
// appeler openApiRegistry.registerPath(...) pour chacun de ses 5 endpoints.
// Aucune modification de registry.ts/schemas.ts n'est necessaire, sauf si la
// ressource introduit un nouveau schema de reponse partage.
// ==============================================================================

function errorResponse(description: string) {
  return {
    description,
    content: { "application/json": { schema: errorResponseSchema } },
  };
}

// --- AUTH ----------------------------------------------------------------

const authSessionResponseSchema = z.object({
  user: publicUserSchema,
  accessToken: z.string(),
  refreshToken: z.string(),
});

openApiRegistry.registerPath({
  method: "post",
  path: "/api/auth/register",
  tags: ["Auth"],
  summary: "Cree un compte (role user par defaut) et connecte immediatement.",
  request: { body: { content: { "application/json": { schema: registerSchema } } } },
  responses: {
    201: {
      description: "Compte cree, tokens emis.",
      content: { "application/json": { schema: authSessionResponseSchema } },
    },
    400: errorResponse("Corps de requete invalide."),
    409: errorResponse("Un compte existe deja avec cet email."),
    429: errorResponse("Trop de tentatives, reessaie plus tard."),
  },
});

openApiRegistry.registerPath({
  method: "post",
  path: "/api/auth/login",
  tags: ["Auth"],
  summary: "Connexion par email + mot de passe.",
  request: { body: { content: { "application/json": { schema: loginSchema } } } },
  responses: {
    200: {
      description: "Connexion reussie.",
      content: { "application/json": { schema: authSessionResponseSchema } },
    },
    400: errorResponse("Corps de requete invalide."),
    401: errorResponse("Email ou mot de passe incorrect (message generique par design, voir auth.service.ts)."),
    429: errorResponse("Trop de tentatives, reessaie plus tard."),
  },
});

openApiRegistry.registerPath({
  method: "post",
  path: "/api/auth/refresh",
  tags: ["Auth"],
  summary: "Echange un refresh token contre une nouvelle paire de tokens (rotation).",
  request: { body: { content: { "application/json": { schema: refreshSchema } } } },
  responses: {
    200: {
      description: "Nouveaux tokens emis ; l'ancien refresh token est revoque.",
      content: { "application/json": { schema: authTokensSchema } },
    },
    400: errorResponse("Corps de requete invalide."),
    401: errorResponse("Refresh token invalide, expire ou deja revoque."),
    429: errorResponse("Trop de tentatives, reessaie plus tard."),
  },
});

openApiRegistry.registerPath({
  method: "post",
  path: "/api/auth/logout",
  tags: ["Auth"],
  summary: "Revoque le refresh token fourni.",
  request: { body: { content: { "application/json": { schema: logoutSchema } } } },
  responses: {
    204: { description: "Refresh token revoque (idempotent : deja invalide/inexistant ne renvoie pas d'erreur)." },
    400: errorResponse("Corps de requete invalide."),
  },
});

openApiRegistry.registerPath({
  method: "get",
  path: "/api/auth/me",
  tags: ["Auth"],
  summary: "Profil de l'utilisateur authentifie.",
  security: [{ [BEARER_AUTH_SCHEME]: [] }],
  responses: {
    200: {
      description: "Profil courant.",
      content: { "application/json": { schema: z.object({ user: publicUserSchema }) } },
    },
    401: errorResponse("Access token absent, invalide ou expire."),
  },
});

// --- ITEMS (ressource DEMO, voir modules/items) ---------------------------

const itemListQuerySchema = buildListQuerySchema({
  filterableFields: itemListFilterableFields,
  sortableFields: itemListSortableFields,
  pageSize: itemListPageSize,
});

const itemListResponseSchema = z.object({ data: z.array(itemResponseSchema), meta: listMetaResponseSchema });
const itemDetailResponseSchema = z.object({ data: itemResponseSchema });
const itemIdParamsSchema = z.object({ id: itemIdSchema });

openApiRegistry.registerPath({
  method: "get",
  path: "/api/items",
  tags: ["Items (demo)"],
  summary: `Liste paginee des items (tri par defaut : ${itemListDefaultSort.field} ${itemListDefaultSort.order}).`,
  request: { query: itemListQuerySchema },
  responses: {
    200: { description: "Page de resultats.", content: { "application/json": { schema: itemListResponseSchema } } },
    400: errorResponse("Parametre de pagination, tri ou filtre invalide ou non whitelist."),
  },
});

openApiRegistry.registerPath({
  method: "get",
  path: "/api/items/{id}",
  tags: ["Items (demo)"],
  summary: "Detail d'un item.",
  request: { params: itemIdParamsSchema },
  responses: {
    200: { description: "Item trouve.", content: { "application/json": { schema: itemDetailResponseSchema } } },
    400: errorResponse("Identifiant invalide."),
    404: errorResponse("Item introuvable."),
  },
});

openApiRegistry.registerPath({
  method: "post",
  path: "/api/items",
  tags: ["Items (demo)"],
  summary: "Cree un item.",
  request: { body: { content: { "application/json": { schema: createItemSchema } } } },
  responses: {
    201: { description: "Item cree.", content: { "application/json": { schema: itemDetailResponseSchema } } },
    400: errorResponse("Corps de requete invalide."),
  },
});

openApiRegistry.registerPath({
  method: "patch",
  path: "/api/items/{id}",
  tags: ["Items (demo)"],
  summary: "Met a jour partiellement un item.",
  request: {
    params: itemIdParamsSchema,
    body: { content: { "application/json": { schema: updateItemSchema } } },
  },
  responses: {
    200: { description: "Item mis a jour.", content: { "application/json": { schema: itemDetailResponseSchema } } },
    400: errorResponse("Corps ou identifiant invalide."),
    404: errorResponse("Item introuvable."),
  },
});

openApiRegistry.registerPath({
  method: "delete",
  path: "/api/items/{id}",
  tags: ["Items (demo)"],
  summary: "Supprime un item. Reserve aux administrateurs.",
  security: [{ [BEARER_AUTH_SCHEME]: [] }],
  request: { params: itemIdParamsSchema },
  responses: {
    204: { description: "Item supprime." },
    400: errorResponse("Identifiant invalide."),
    401: errorResponse("Authentification requise."),
    403: errorResponse("Reserve aux administrateurs."),
    404: errorResponse("Item introuvable."),
  },
});

// --- Generation ------------------------------------------------------------

export function generateOpenApiDocument() {
  const generator = new OpenApiGeneratorV3(openApiRegistry.definitions);

  return generator.generateDocument({
    openapi: "3.0.0",
    info: {
      title: "Template API",
      version: "1.0.0",
      description:
        "API boilerplate reutilisable (auth JWT, roles, CRUD generique). La ressource 'items' est une DEMO a remplacer — voir docs/API_BOILERPLATE_PLAN.md.",
    },
    servers: [{ url: "/", description: "Origine courante" }],
  });
}
