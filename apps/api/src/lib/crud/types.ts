import type { RequestHandler } from "express";
import { z, type ZodType } from "zod";

// Contrat minimal qu'un delegate Prisma (ex. prisma.item) doit satisfaire
// pour etre branche sur createCrudRouter. Les delegates generes par Prisma
// (Prisma.ItemDelegate, Prisma.UserDelegate, ...) satisfont deja
// structurellement cette interface : rien a adapter cote consommateur, il
// suffit de passer `prisma.<modele>` tel quel.
export interface CrudDelegate<TModel, TWhereInput, TWhereUniqueInput, TOrderByInput, TCreateInput, TUpdateInput> {
  findMany(args: {
    where?: TWhereInput;
    orderBy?: TOrderByInput;
    skip?: number;
    take?: number;
  }): Promise<TModel[]>;
  count(args: { where?: TWhereInput }): Promise<number>;
  findUnique(args: { where: TWhereUniqueInput }): Promise<TModel | null>;
  create(args: { data: TCreateInput }): Promise<TModel>;
  update(args: { where: TWhereUniqueInput; data: TUpdateInput }): Promise<TModel>;
  delete(args: { where: TWhereUniqueInput }): Promise<TModel>;
}

export type CrudAction = "list" | "get" | "create" | "update" | "delete";

export interface CrudConfig<
  TModel extends Record<string, unknown>,
  TWhereInput,
  TWhereUniqueInput,
  TOrderByInput,
  TCreateInput,
  TUpdateInput,
  TIdParam,
> {
  /** Delegate Prisma du modele (ex. prisma.item). */
  delegate: CrudDelegate<TModel, TWhereInput, TWhereUniqueInput, TOrderByInput, TCreateInput, TUpdateInput>;

  /** Schema Zod du body de POST / — sa sortie doit correspondre au type "Create" attendu par Prisma pour ce modele. */
  createSchema: ZodType<TCreateInput>;
  /** Schema Zod du body de PATCH /:id — validation PARTIELLE (voir createCrudRouter.ts pour le choix PATCH vs PUT). */
  updateSchema: ZodType<TUpdateInput>;

  /** Valide/typecast le parametre d'URL d'id (ex. z.uuid() pour un id texte, z.coerce.number() pour un id numerique). */
  idSchema: ZodType<TIdParam>;
  /** Construit le WHERE unique Prisma a partir de l'id valide (ex. (id) => ({ id })). Type-safe, aucun cast interne necessaire. */
  toWhereUnique: (id: TIdParam) => TWhereUniqueInput;
  /** Nom du parametre de route pour l'id (defaut "id" -> routes montees sur `/:id`). */
  idParamName?: string;

  /** Champs acceptes comme filtres d'egalite en query (?champ=valeur). Toute autre cle de query hors pagination/tri => 400. */
  filterableFields: readonly string[];
  /** Champs acceptes pour `?sort=champ`. Toute autre valeur => 400. */
  sortableFields: readonly string[];
  /** Tri applique quand `?sort` n'est pas fourni. */
  defaultSort: { field: string; order: "asc" | "desc" };

  /** Bornes de pagination (page/pageSize). Defaut : pageSize=20, max=100 (voir createCrudRouter.ts). */
  pageSize?: { default?: number; max?: number };

  /**
   * Middlewares Express additionnels par action, executes AVANT la
   * validation Zod et le handler de l'action (ex. proteger une suppression :
   * `{ delete: [authenticate, requireRole(Role.admin)] }`). Toute action non
   * listee reste ouverte.
   */
  middlewares?: Partial<Record<CrudAction, RequestHandler[]>>;

  /**
   * Projection optionnelle appliquee a CHAQUE ressource avant de la renvoyer
   * au client (ex. retirer un champ sensible). Par defaut, le modele est
   * renvoye tel quel.
   *
   * Autres points d'extension suggeres pour un besoin futur (NON implementes
   * ici, volontairement, pour garder la factory simple) — a ajouter au
   * meme endroit, sous la meme forme `config.hookName?: (...) => ...` :
   *   - `beforeCreate?: (body: TCreateInput, req: Request) => TCreateInput`
   *     pour enrichir le body avant insertion (ex. poser un `ownerId` depuis
   *     `req.user.id`, un horodatage calcule cote serveur...).
   *   - `afterList?: (data: TModel[], meta: ListMeta) => unknown` pour
   *     post-traiter une page de resultats (ex. agregations, champs calcules).
   */
  serialize?: (model: TModel) => Record<string, unknown>;
}

// Schema Zod (pas seulement un type TS) : sert aussi de source unique de
// verite pour documenter la forme de `meta` dans la doc OpenAPI (voir
// lib/openapi/schemas.ts), plutot que de la redecrire a la main.
export const listMetaSchema = z.object({
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
  totalPages: z.number().int(),
});

export type ListMeta = z.infer<typeof listMetaSchema>;
