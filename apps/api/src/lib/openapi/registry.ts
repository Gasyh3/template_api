import { extendZodWithOpenApi, OpenAPIRegistry } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

// Ajoute la methode `.openapi()` aux schemas Zod, utilisee en interne par
// OpenAPIRegistry (register/registerPath) — necessaire meme si ce fichier
// n'appelle jamais `.openapi()` lui-meme. Mutation globale sur le module
// "zod" partage par toute l'API (mutation sans effet sur la validation
// reelle : ajoute seulement une methode, ne change aucun comportement de
// `.parse()`). Doit s'executer avant tout `register()`/`registerPath()` —
// garanti ici car registry.ts est importe en premier par schemas.ts et
// document.ts (voir ordre d'evaluation des modules ES).
extendZodWithOpenApi(z);

// Registre PARTAGE : chaque module qui doit apparaitre dans la doc appelle
// openApiRegistry.register(...) / .registerPath(...) SUR CETTE INSTANCE.
// Voir document.ts pour la generation du document final et le commentaire
// "comment brancher une nouvelle ressource".
export const openApiRegistry = new OpenAPIRegistry();

export const BEARER_AUTH_SCHEME = "bearerAuth";

openApiRegistry.registerComponent("securitySchemes", BEARER_AUTH_SCHEME, {
  type: "http",
  scheme: "bearer",
  bearerFormat: "JWT",
  description:
    "Access token JWT obtenu via POST /api/auth/register ou /api/auth/login (en-tete `Authorization: Bearer <token>`).",
});
