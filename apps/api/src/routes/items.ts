import { Router } from "express";
import { prisma } from "../db.js";

export const itemsRouter = Router();

// Route de demonstration : prouve la liaison web -> api -> postgres en lecture
// ET en ecriture. A supprimer / remplacer par les vraies routes du projet.

itemsRouter.get("/items", async (_req, res) => {
  const items = await prisma.item.findMany({ orderBy: { createdAt: "desc" }, take: 20 });
  res.status(200).json({ items });
});

itemsRouter.post("/items", async (req, res) => {
  const label = typeof req.body?.label === "string" ? req.body.label.trim() : "";

  if (!label || label.length > 200) {
    res.status(400).json({ error: "Le champ 'label' est requis (1 a 200 caracteres)." });
    return;
  }

  const item = await prisma.item.create({ data: { label } });
  res.status(201).json({ item });
});
