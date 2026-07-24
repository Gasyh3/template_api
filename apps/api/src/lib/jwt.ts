import crypto from "node:crypto";
import { Role } from "@prisma/client";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { unauthorized } from "./errors.js";

export interface AccessTokenPayload {
  sub: string; // userId
  role: Role;
}

export interface RefreshTokenPayload {
  sub: string; // userId
}

// JWT_ACCESS_SECRET/JWT_REFRESH_SECRET restent optionnels dans config/env.ts
// (voir ce fichier) pour ne pas faire echouer le demarrage de l'API tant que
// l'auth n'est pas utilisee. Ici, en revanche, ils sont strictement requis :
// toute tentative de signer/verifier un token sans secret configure echoue
// fort et clairement, plutot que de signer avec une valeur par defaut (aucun
// secret en dur, contrainte permanente du projet).
function requireSecret(secret: string | undefined, name: string): string {
  if (!secret) {
    throw new Error(
      `${name} n'est pas defini : l'authentification necessite cette variable (voir .env.example).`,
    );
  }
  return secret;
}

function isRole(value: unknown): value is Role {
  return value === Role.admin || value === Role.user;
}

export function signAccessToken(payload: AccessTokenPayload): string {
  const secret = requireSecret(env.JWT_ACCESS_SECRET, "JWT_ACCESS_SECRET");
  // jti : identifiant unique par token (voir signRefreshToken ci-dessous
  // pour la raison imperative sur le refresh ; ajoute ici aussi par
  // coherence/tracabilite, meme si l'access token n'est pas stocke en base).
  return jwt.sign({ ...payload, jti: crypto.randomUUID() }, secret, {
    expiresIn: env.JWT_ACCESS_TTL as jwt.SignOptions["expiresIn"],
  });
}

export function signRefreshToken(payload: RefreshTokenPayload): string {
  const secret = requireSecret(env.JWT_REFRESH_SECRET, "JWT_REFRESH_SECRET");
  // jti OBLIGATOIRE ici : `iat`/`exp` de jsonwebtoken n'ont qu'une precision
  // a la SECONDE. Sans claim supplementaire, deux refresh tokens emis pour
  // le meme utilisateur dans la meme seconde (ex. register puis login
  // immediat, deux onglets, retry client) auraient un payload {sub, iat,
  // exp} identique -> exactement le meme JWT -> le meme hashRefreshToken()
  // -> violation de la contrainte UNIQUE sur refresh_tokens.token_hash
  // (constate en test d'integration, voir __tests__/auth.test.ts). Le jti
  // garantit un JWT distinct a chaque emission, quelle que soit la cadence.
  return jwt.sign({ ...payload, jti: crypto.randomUUID() }, secret, {
    expiresIn: env.JWT_REFRESH_TTL as jwt.SignOptions["expiresIn"],
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const secret = requireSecret(env.JWT_ACCESS_SECRET, "JWT_ACCESS_SECRET");

  let decoded: unknown;
  try {
    decoded = jwt.verify(token, secret);
  } catch {
    throw unauthorized("Token d'acces invalide ou expire.");
  }

  if (
    typeof decoded !== "object" ||
    decoded === null ||
    typeof (decoded as Record<string, unknown>).sub !== "string" ||
    !isRole((decoded as Record<string, unknown>).role)
  ) {
    throw unauthorized("Token d'acces invalide ou expire.");
  }

  const record = decoded as Record<string, unknown>;
  return { sub: record.sub as string, role: record.role as Role };
}

export function verifyRefreshToken(token: string): RefreshTokenPayload {
  const secret = requireSecret(env.JWT_REFRESH_SECRET, "JWT_REFRESH_SECRET");

  let decoded: unknown;
  try {
    decoded = jwt.verify(token, secret);
  } catch {
    throw unauthorized("Refresh token invalide ou expire.");
  }

  if (
    typeof decoded !== "object" ||
    decoded === null ||
    typeof (decoded as Record<string, unknown>).sub !== "string"
  ) {
    throw unauthorized("Refresh token invalide ou expire.");
  }

  return { sub: (decoded as Record<string, unknown>).sub as string };
}

// Hash deterministe (SHA-256) du refresh token, pour stockage/recherche en
// base (jamais le token en clair — voir model RefreshToken, prisma/schema.prisma).
// Contrairement a bcrypt (delibrement non deterministe, pense pour des mots
// de passe a faible entropie, voir lib/password.ts), un refresh token est une
// valeur aleatoire a haute entropie signee par le serveur : un hash rapide et
// deterministe suffit et permet une recherche par egalite en base
// (`WHERE token_hash = ...`), impossible avec un hash sale.
export function hashRefreshToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

const DURATION_PATTERN = /^(\d+)\s*(ms|s|m|h|d)?$/i;
const UNIT_TO_MS: Record<string, number> = {
  ms: 1,
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

// Convertit une duree au format JWT_*_TTL (ex. "15m", "7d") en millisecondes,
// pour calculer expiresAt lors de l'insertion d'un refresh token en base
// (jwt.sign() gere directement la chaine pour le "exp" du token ; ce parseur
// ne sert qu'a synchroniser la duree de vie stockee en base avec le TTL du
// token signe).
export function parseDurationMs(value: string): number {
  const match = DURATION_PATTERN.exec(value.trim());
  if (!match?.[1]) {
    throw new Error(
      `Duree invalide : "${value}" (formats acceptes : 30s, 15m, 12h, 7d, ou un nombre en ms).`,
    );
  }
  const [, amount, unit = "ms"] = match;
  return Number(amount) * UNIT_TO_MS[unit.toLowerCase()]!;
}
