import { Router } from "express";
import swaggerUi from "swagger-ui-express";
import { generateOpenApiDocument } from "./document.js";

// Genere UNE SEULE FOIS au demarrage : les schemas Zod des routes ne
// changent pas a chaud, inutile de regenerer le document a chaque requete.
const openApiDocument = generateOpenApiDocument();

// Montage CONDITIONNEL (voir env.ENABLE_DOCS dans app.ts) : ce routeur n'est
// branche que si la doc est activee, jamais expose sinon.
export const docsRouter = Router();

docsRouter.get("/openapi.json", (_req, res) => {
  res.status(200).json(openApiDocument);
});

docsRouter.use("/docs", swaggerUi.serve, swaggerUi.setup(openApiDocument));
