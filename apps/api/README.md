# apps/api

La documentation complete de cette API (variables d'environnement, demarrage,
authentification, roles, CRUD generique, doc Swagger, tests, guides « pour un
nouveau projet ») vit dans le **[README a la racine du repo](../../README.md)**,
section [API — authentification, roles, CRUD generique et documentation](../../README.md#api--authentification-roles-crud-generique-et-documentation-appsapi).

Reperes rapides :

- Doc interactive une fois l'API demarree : `GET /api/docs` (Swagger UI) et
  `GET /api/openapi.json` (spec brute).
- Reutilisable tel quel : `src/config/`, `src/lib/`, `src/middleware/`,
  `src/modules/auth/`, `src/routes/health.ts`.
- Demo a remplacer : `src/modules/items/`, le modele Prisma `Item`
  (`prisma/schema.prisma`), la route `DELETE /api/items/:id`.
