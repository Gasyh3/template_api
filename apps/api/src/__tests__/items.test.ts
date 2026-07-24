import { Role } from "@prisma/client";
import bcrypt from "bcryptjs";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../db.js";
import { hasIntegrationTestEnv, resetDatabase } from "./helpers/testEnv.js";

// Tests d'INTEGRATION sur la ressource DEMO "items" (voir modules/items) :
// couvrent le cycle CRUD complet genere par lib/crud/createCrudRouter.ts.
// Utilisent la VRAIE base (db.ts non mocke), voir helpers/testEnv.ts.
const canRunIntegrationTests = await hasIntegrationTestEnv();

if (!canRunIntegrationTests) {
  console.warn(
    "[items.test.ts] Suite d'integration SKIPPEE : DATABASE_URL ne pointe pas vers une base migree, " +
      "ou JWT_ACCESS_SECRET/JWT_REFRESH_SECRET absents. Voir README section \"Tester\".",
  );
}

const { createApp } = await import("../app.js");
const supertest = (await import("supertest")).default;

// Cree directement un admin en base (bcryptjs, rounds bas : uniquement pour
// accelerer ce test, sans lien avec BCRYPT_ROUNDS de prod) et se connecte —
// il n'existe aucun endpoint public pour promouvoir un admin (voir
// modules/auth/auth.service.ts et prisma/seed.ts), c'est le comportement
// assume a reproduire en test.
async function loginAsAdmin(app: ReturnType<typeof createApp>): Promise<string> {
  const passwordHash = await bcrypt.hash("admin-password-123", 4);
  await prisma.user.create({
    data: { email: "admin@example.com", passwordHash, role: Role.admin },
  });

  const login = await supertest(app)
    .post("/api/auth/login")
    .send({ email: "admin@example.com", password: "admin-password-123" });

  return login.body.accessToken as string;
}

describe.skipIf(!canRunIntegrationTests)("Cycle CRUD items (integration)", () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("create -> get -> update -> list paginee -> delete refuse puis accepte", async () => {
    const app = createApp();

    // create
    const created = await supertest(app).post("/api/items").send({ label: "premier item" });
    expect(created.status).toBe(201);
    const id = created.body.data.id as string;

    // get
    const fetched = await supertest(app).get(`/api/items/${id}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.data.label).toBe("premier item");

    // update (PATCH partiel)
    const updated = await supertest(app).patch(`/api/items/${id}`).send({ label: "item modifie" });
    expect(updated.status).toBe(200);
    expect(updated.body.data.label).toBe("item modifie");

    // list paginee
    await supertest(app).post("/api/items").send({ label: "second item" });
    const list = await supertest(app).get("/api/items?page=1&pageSize=1&sort=label&order=asc");
    expect(list.status).toBe(200);
    expect(list.body.meta).toEqual({ page: 1, pageSize: 1, total: 2, totalPages: 2 });
    expect(list.body.data).toHaveLength(1);

    // delete sans token -> 401
    const deleteNoToken = await supertest(app).delete(`/api/items/${id}`);
    expect(deleteNoToken.status).toBe(401);

    // delete avec un role insuffisant -> 403
    await supertest(app).post("/api/auth/register").send({ email: "user@example.com", password: "correcthorsebattery" });
    const userLogin = await supertest(app)
      .post("/api/auth/login")
      .send({ email: "user@example.com", password: "correcthorsebattery" });
    const deleteAsUser = await supertest(app)
      .delete(`/api/items/${id}`)
      .set("Authorization", `Bearer ${userLogin.body.accessToken as string}`);
    expect(deleteAsUser.status).toBe(403);

    // l'item n'a pas ete supprime par le 403 precedent
    const stillThere = await supertest(app).get(`/api/items/${id}`);
    expect(stillThere.status).toBe(200);

    // delete avec un token admin -> 204
    const adminToken = await loginAsAdmin(app);
    const deleteAsAdmin = await supertest(app)
      .delete(`/api/items/${id}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(deleteAsAdmin.status).toBe(204);

    const afterDelete = await supertest(app).get(`/api/items/${id}`);
    expect(afterDelete.status).toBe(404);
  });

  it("rejette un body de creation invalide -> 400", async () => {
    const app = createApp();
    const response = await supertest(app).post("/api/items").send({ label: "" });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("BAD_REQUEST");
  });

  it("rejette un champ de tri non whitelist -> 400", async () => {
    const app = createApp();
    const response = await supertest(app).get("/api/items?sort=id");

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("BAD_REQUEST");
  });

  it("rejette un filtre de query non whitelist -> 400", async () => {
    const app = createApp();
    const response = await supertest(app).get("/api/items?bogus=1");

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("BAD_REQUEST");
  });

  it("GET /api/items/:id avec un id malforme -> 400 ; inexistant -> 404", async () => {
    const app = createApp();

    const malformed = await supertest(app).get("/api/items/pas-un-uuid");
    expect(malformed.status).toBe(400);

    const missing = await supertest(app).get("/api/items/00000000-0000-0000-0000-000000000000");
    expect(missing.status).toBe(404);
  });
});
