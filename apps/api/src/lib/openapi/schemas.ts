import { z } from "zod";
import { listMetaSchema } from "../crud/types.js";
import { openApiRegistry } from "./registry.js";

// Schemas de REPONSE partages entre plusieurs endpoints (erreur, meta de
// pagination, tokens...), a usage documentaire. Contrairement aux schemas de
// src/modules/*/*.schemas.ts (qui valident REELLEMENT les entrees a
// l'execution, et sont reutilises tels quels ici, voir document.ts), ceux-ci
// decrivent des formes de sortie deja produites par les services : il n'y a
// pas de couche de validation de reponse a l'execution dans cette API, donc
// pas d'autre source de verite pour ces formes — a garder synchronise
// manuellement avec lib/errors.ts / middleware/errorHandler.ts (erreur) et
// modules/auth/auth.service.ts (PublicUser / AuthTokens) si elles evoluent.

export const errorResponseSchema = openApiRegistry.register(
  "ErrorResponse",
  z.object({
    error: z.object({
      code: z.string().meta({ example: "BAD_REQUEST" }),
      message: z.string().meta({ example: "Donnees invalides." }),
      details: z.unknown().optional(),
    }),
  }),
);

export const listMetaResponseSchema = openApiRegistry.register("ListMeta", listMetaSchema);

// Miroir de modules/auth/auth.service.ts::PublicUser — jamais passwordHash.
export const publicUserSchema = openApiRegistry.register(
  "User",
  z.object({
    id: z.uuid(),
    email: z.email(),
    role: z.enum(["admin", "user"]),
    createdAt: z.iso.datetime(),
  }),
);

// Miroir de modules/auth/auth.service.ts::AuthTokens.
export const authTokensSchema = openApiRegistry.register(
  "AuthTokens",
  z.object({
    accessToken: z.string(),
    refreshToken: z.string(),
  }),
);

// Miroir du modele Prisma Item (prisma/schema.prisma) tel qu'expose par
// l'API — voir modules/items pour la ressource DEMO elle-meme.
export const itemResponseSchema = openApiRegistry.register(
  "Item",
  z.object({
    id: z.uuid(),
    label: z.string(),
    createdAt: z.iso.datetime(),
  }),
);
