// Whitelists/pagination de la ressource DEMO "items", extraites dans ce
// fichier pour etre importees a la fois par items.routes.ts (le routeur
// reel) et par lib/openapi/document.ts (la doc) : les DEUX s'appuient
// exactement sur la meme source, aucun risque de derive entre le
// comportement reel et ce que la doc annonce.
export const itemListFilterableFields = ["label"] as const;
export const itemListSortableFields = ["label", "createdAt"] as const;
export const itemListDefaultSort = { field: "createdAt", order: "desc" } as const;
export const itemListPageSize = { default: 20, max: 100 } as const;
