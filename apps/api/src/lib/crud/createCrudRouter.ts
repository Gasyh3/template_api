import type { Request } from "express";
import { Router } from "express";
import { z, type ZodTypeAny } from "zod";
import { asyncHandler } from "../asyncHandler.js";
import { notFound } from "../errors.js";
import { validate } from "../../middleware/validate.js";
import type { CrudAction, CrudConfig, ListMeta } from "./types.js";

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

// ==============================================================================
// createCrudRouter — REUTILISABLE. Genere les 5 endpoints CRUD standards pour
// UN modele Prisma a partir d'une config declarative (delegate + schemas Zod
// + whitelists). Voir src/modules/items pour un exemple de branchement
// complet (la ressource "items" elle-meme est une DEMO a remplacer, PAS ce
// fichier).
//
// Choix PATCH (et non PUT) pour la mise a jour : le body est valide par un
// schema Zod PARTIEL (`updateSchema`, generalement `createSchema.partial()`
// cote consommateur) — seuls les champs presents sont modifies. PATCH est la
// semantique HTTP correcte pour une mise a jour partielle ; PUT impliquerait
// un remplacement complet de la ressource (donc un schema NON partiel), ce
// qui n'est pas le comportement fourni ici.
//
// Exemple minimal de branchement d'une nouvelle ressource (voir aussi
// src/modules/items/items.routes.ts pour un cas reel complet) :
//
//   const widgetsRouter = Router();
//   widgetsRouter.use(
//     "/widgets",
//     createCrudRouter({
//       delegate: prisma.widget,
//       createSchema: createWidgetSchema,          // z.object({...})
//       updateSchema: createWidgetSchema.partial(),
//       idSchema: z.uuid(),
//       toWhereUnique: (id) => ({ id }),
//       filterableFields: ["status"],
//       sortableFields: ["createdAt"],
//       defaultSort: { field: "createdAt", order: "desc" },
//     }),
//   );
//   app.use("/api", widgetsRouter);                // -> /api/widgets, /api/widgets/:id
// ==============================================================================
export function createCrudRouter<
  TModel extends Record<string, unknown>,
  TWhereInput,
  TWhereUniqueInput,
  TOrderByInput,
  TCreateInput,
  TUpdateInput,
  TIdParam,
>(
  config: CrudConfig<TModel, TWhereInput, TWhereUniqueInput, TOrderByInput, TCreateInput, TUpdateInput, TIdParam>,
): Router {
  const router = Router();
  const idParamName = config.idParamName ?? "id";
  const idPath = `/:${idParamName}`;
  const listQuerySchema = buildListQuerySchema(config);
  const serialize = config.serialize ?? ((model: TModel) => model);

  const middlewaresFor = (action: CrudAction) => config.middlewares?.[action] ?? [];

  function parseId(req: Request): TIdParam {
    return config.idSchema.parse(req.params[idParamName]);
  }

  router.get(
    "/",
    ...middlewaresFor("list"),
    asyncHandler(async (req, res) => {
      // Le schema est construit dynamiquement a partir des whitelists de la
      // config (voir buildListQuerySchema) : sa forme exacte n'est pas
      // exprimable comme un type Zod statique, d'ou ce cast local apres
      // parse (on connait la forme reelle, construite juste au-dessus).
      const query = listQuerySchema.parse(req.query) as {
        page: number;
        pageSize: number;
        sort?: string;
        order?: "asc" | "desc";
      } & Record<string, string | undefined>;

      const { page, pageSize, sort, order, ...rawFilters } = query;
      const sortField = sort ?? config.defaultSort.field;
      const sortOrder = order ?? (sort ? "asc" : config.defaultSort.order);

      const filters: Record<string, string> = {};
      for (const [field, value] of Object.entries(rawFilters)) {
        if (value !== undefined) filters[field] = value;
      }

      // `filters`/`orderBy` sont construits UNIQUEMENT a partir des whitelists
      // filterableFields/sortableFields de la config (jamais depuis une cle
      // arbitraire du client, voir buildListQuerySchema -> .strict()) : le
      // cast vers les types Prisma reels (TWhereInput/TOrderByInput) est
      // sans risque cote donnees, meme si non verifiable statiquement ici
      // (leur forme exacte depend du modele Prisma cible, opaque a ce
      // niveau generique).
      const where = filters as unknown as TWhereInput;
      const orderBy = { [sortField]: sortOrder } as unknown as TOrderByInput;

      const [data, total] = await Promise.all([
        config.delegate.findMany({ where, orderBy, skip: (page - 1) * pageSize, take: pageSize }),
        config.delegate.count({ where }),
      ]);

      const meta: ListMeta = { page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
      res.status(200).json({ data: data.map(serialize), meta });
    }),
  );

  router.get(
    idPath,
    ...middlewaresFor("get"),
    asyncHandler(async (req, res) => {
      const id = parseId(req);
      const model = await config.delegate.findUnique({ where: config.toWhereUnique(id) });
      if (!model) throw notFound();
      res.status(200).json({ data: serialize(model) });
    }),
  );

  router.post(
    "/",
    ...middlewaresFor("create"),
    validate({ body: config.createSchema }),
    asyncHandler(async (req, res) => {
      const model = await config.delegate.create({ data: req.body as TCreateInput });
      res.status(201).json({ data: serialize(model) });
    }),
  );

  router.patch(
    idPath,
    ...middlewaresFor("update"),
    validate({ body: config.updateSchema }),
    asyncHandler(async (req, res) => {
      const id = parseId(req);
      // Enregistrement introuvable -> Prisma leve P2025, deja mappe en 404
      // par middleware/errorHandler.ts (voir PRISMA_ERROR_MAP) : pas de
      // verification manuelle d'existence ici.
      const model = await config.delegate.update({
        where: config.toWhereUnique(id),
        data: req.body as TUpdateInput,
      });
      res.status(200).json({ data: serialize(model) });
    }),
  );

  router.delete(
    idPath,
    ...middlewaresFor("delete"),
    asyncHandler(async (req, res) => {
      const id = parseId(req);
      await config.delegate.delete({ where: config.toWhereUnique(id) });
      res.status(204).send();
    }),
  );

  return router;
}

// Exportee : reutilisee telle quelle par la doc OpenAPI (voir
// lib/openapi/document.ts) pour documenter les query params de la liste a
// partir de la MEME whitelist que celle reellement appliquee ici — single
// source of truth, pas de re-description manuelle des filtres/tri.
export function buildListQuerySchema(config: {
  filterableFields: readonly string[];
  sortableFields: readonly string[];
  pageSize?: { default?: number; max?: number };
}) {
  const maxPageSize = config.pageSize?.max ?? MAX_PAGE_SIZE;
  const defaultPageSize = config.pageSize?.default ?? DEFAULT_PAGE_SIZE;

  const shape: Record<string, ZodTypeAny> = {
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(maxPageSize).default(defaultPageSize),
    order: z.enum(["asc", "desc"]).optional(),
  };

  if (config.sortableFields.length > 0) {
    shape.sort = z.enum(config.sortableFields as [string, ...string[]]).optional();
  }

  for (const field of config.filterableFields) {
    shape[field] = z.string().min(1).optional();
  }

  // .strict() : toute cle de query hors pagination/tri/filtres whitelistes
  // fait echouer la validation (ZodError -> 400 via errorHandler), voir
  // requirement "le tri et les filtres n'acceptent QUE les champs whitelistes".
  return z.object(shape).strict();
}
