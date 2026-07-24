import { z } from "zod";

// Module de DEMO — voir items.routes.ts pour le detail.
export const createItemSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, "Le champ 'label' est requis.")
    .max(200, "Le champ 'label' ne doit pas depasser 200 caracteres."),
});

// Update PARTIEL (voir lib/crud/createCrudRouter.ts pour la justification
// PATCH vs PUT) : tous les champs de createItemSchema deviennent optionnels.
export const updateItemSchema = createItemSchema.partial();

export const itemIdSchema = z.uuid("Identifiant invalide.");

export type CreateItemBody = z.infer<typeof createItemSchema>;
export type UpdateItemBody = z.infer<typeof updateItemSchema>;
