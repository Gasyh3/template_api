import { describe, expect, it, vi } from "vitest";

// La DB reelle n'est pas disponible pendant `vitest run` en CI (job de test
// separe du job d'integration Docker) : on isole donc le client Prisma.
vi.mock("../db.js", () => ({
  prisma: { $queryRaw: vi.fn().mockResolvedValue([{ "?column?": 1 }]) },
}));

const { createApp } = await import("../app.js");
const supertest = (await import("supertest")).default;

describe("GET /health", () => {
  it("repond 200 avec status ok quand la base est joignable", async () => {
    const response = await supertest(createApp()).get("/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok", database: "connected" });
  });
});

describe("POST /api/items", () => {
  it("rejette un label vide avec 400", async () => {
    const response = await supertest(createApp()).post("/api/items").send({ label: "" });

    expect(response.status).toBe(400);
  });
});
