import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../db.js";
import { hasIntegrationTestEnv, resetDatabase } from "./helpers/testEnv.js";

// Tests d'INTEGRATION : utilisent la VRAIE base (voir helpers/testEnv.ts),
// contrairement a health.test.ts qui mock le client Prisma. `db.ts` n'est
// PAS mocke ici, volontairement.
const canRunIntegrationTests = await hasIntegrationTestEnv();

if (!canRunIntegrationTests) {
  console.warn(
    "[auth.test.ts] Suite d'integration SKIPPEE : DATABASE_URL ne pointe pas vers une base migree, " +
      "ou JWT_ACCESS_SECRET/JWT_REFRESH_SECRET absents. Voir README section \"Tester\".",
  );
}

const { createApp } = await import("../app.js");
const supertest = (await import("supertest")).default;

describe.skipIf(!canRunIntegrationTests)("Parcours auth (integration)", () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("register puis login emettent des tokens et le role attendu", async () => {
    const app = createApp();

    const register = await supertest(app)
      .post("/api/auth/register")
      .send({ email: "alice@example.com", password: "correcthorsebattery" });

    expect(register.status).toBe(201);
    expect(register.body.user.role).toBe("user");
    expect(register.body.user.email).toBe("alice@example.com");
    expect(register.body.user.passwordHash).toBeUndefined();
    expect(register.body.accessToken).toBeTypeOf("string");
    expect(register.body.refreshToken).toBeTypeOf("string");

    const login = await supertest(app)
      .post("/api/auth/login")
      .send({ email: "alice@example.com", password: "correcthorsebattery" });

    expect(login.status).toBe(200);
    expect(login.body.accessToken).toBeTypeOf("string");

    const me = await supertest(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${login.body.accessToken as string}`);

    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe("alice@example.com");
  });

  it("login avec mauvais mot de passe renvoie un message generique 401", async () => {
    const app = createApp();
    await supertest(app)
      .post("/api/auth/register")
      .send({ email: "bob@example.com", password: "correcthorsebattery" });

    const badPassword = await supertest(app)
      .post("/api/auth/login")
      .send({ email: "bob@example.com", password: "wrongpassword" });
    const unknownEmail = await supertest(app)
      .post("/api/auth/login")
      .send({ email: "inconnu@example.com", password: "wrongpassword" });

    expect(badPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    // Meme message dans les deux cas : n'expose jamais si l'email existe.
    expect(badPassword.body.error.message).toBe(unknownEmail.body.error.message);
  });

  it("GET /api/auth/me sans token -> 401", async () => {
    const app = createApp();
    const response = await supertest(app).get("/api/auth/me");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
  });

  it("refresh fait tourner les tokens : l'ancien refresh token devient invalide", async () => {
    const app = createApp();
    const register = await supertest(app)
      .post("/api/auth/register")
      .send({ email: "carol@example.com", password: "correcthorsebattery" });
    const oldRefreshToken = register.body.refreshToken as string;

    const refreshed = await supertest(app).post("/api/auth/refresh").send({ refreshToken: oldRefreshToken });

    expect(refreshed.status).toBe(200);
    expect(refreshed.body.refreshToken).not.toBe(oldRefreshToken);

    const replay = await supertest(app).post("/api/auth/refresh").send({ refreshToken: oldRefreshToken });

    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe("UNAUTHORIZED");
  });

  it("logout revoque le refresh token ; le rejouer echoue ensuite", async () => {
    const app = createApp();
    const register = await supertest(app)
      .post("/api/auth/register")
      .send({ email: "dave@example.com", password: "correcthorsebattery" });
    const refreshToken = register.body.refreshToken as string;

    const logout = await supertest(app).post("/api/auth/logout").send({ refreshToken });
    expect(logout.status).toBe(204);

    // Idempotent : rejouer logout ne doit jamais echouer.
    const logoutAgain = await supertest(app).post("/api/auth/logout").send({ refreshToken });
    expect(logoutAgain.status).toBe(204);

    const refreshAfterLogout = await supertest(app).post("/api/auth/refresh").send({ refreshToken });
    expect(refreshAfterLogout.status).toBe(401);
  });

  it("body de register invalide (email malforme, mot de passe trop court) -> 400", async () => {
    const app = createApp();
    const response = await supertest(app)
      .post("/api/auth/register")
      .send({ email: "pas-un-email", password: "short" });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("BAD_REQUEST");
    expect(response.body.error.details.fieldErrors).toHaveProperty("email");
    expect(response.body.error.details.fieldErrors).toHaveProperty("password");
  });
});
