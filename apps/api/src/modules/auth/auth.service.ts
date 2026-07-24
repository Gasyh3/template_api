import { Role, type User } from "@prisma/client";
import { env } from "../../config/env.js";
import { prisma } from "../../db.js";
import { conflict, unauthorized } from "../../lib/errors.js";
import {
  hashRefreshToken,
  parseDurationMs,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from "../../lib/jwt.js";
import { hashPassword, verifyPassword } from "../../lib/password.js";
import type { LoginBody, RegisterBody } from "./auth.schemas.js";

// Forme publique d'un utilisateur : ne contient jamais passwordHash. Toute
// reponse de ce module passe par toPublicUser() plutot que de renvoyer
// l'entite Prisma brute, pour ne pas risquer une fuite par un futur champ
// sensible ajoute au modele.
export interface PublicUser {
  id: string;
  email: string;
  role: Role;
  createdAt: Date;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

function toPublicUser(user: User): PublicUser {
  return { id: user.id, email: user.email, role: user.role, createdAt: user.createdAt };
}

async function issueTokens(user: Pick<User, "id" | "role">): Promise<AuthTokens> {
  const accessToken = signAccessToken({ sub: user.id, role: user.role });
  const refreshToken = signRefreshToken({ sub: user.id });

  await prisma.refreshToken.create({
    data: {
      tokenHash: hashRefreshToken(refreshToken),
      userId: user.id,
      expiresAt: new Date(Date.now() + parseDurationMs(env.JWT_REFRESH_TTL)),
    },
  });

  return { accessToken, refreshToken };
}

// Choix assume : l'inscription connecte immediatement (renvoie user + tokens),
// plutot que de forcer un second appel /login juste apres — comportement
// courant pour un boilerplate reutilisable, a retirer facilement si le
// projet cible prefere une confirmation par email avant premiere connexion.
export async function registerUser(input: RegisterBody): Promise<{ user: PublicUser } & AuthTokens> {
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) {
    throw conflict("Un compte existe deja avec cet email.");
  }

  const passwordHash = await hashPassword(input.password);
  const user = await prisma.user.create({
    data: { email: input.email, passwordHash, role: Role.user },
  });

  const tokens = await issueTokens(user);
  return { user: toPublicUser(user), ...tokens };
}

export async function loginUser(input: LoginBody): Promise<{ user: PublicUser } & AuthTokens> {
  const user = await prisma.user.findUnique({ where: { email: input.email } });

  // Message generique volontaire, identique que l'email soit inconnu ou le
  // mot de passe faux : n'expose jamais si un email est enregistre (evite
  // l'enumeration de comptes), voir contraintes permanentes du projet.
  if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
    throw unauthorized("Email ou mot de passe incorrect.");
  }

  const tokens = await issueTokens(user);
  return { user: toPublicUser(user), ...tokens };
}

export async function refreshSession(refreshToken: string): Promise<AuthTokens> {
  const payload = verifyRefreshToken(refreshToken);

  const tokenHash = hashRefreshToken(refreshToken);
  const stored = await prisma.refreshToken.findUnique({ where: { tokenHash } });

  if (!stored || stored.revokedAt || stored.expiresAt < new Date() || stored.userId !== payload.sub) {
    throw unauthorized("Refresh token invalide ou revoque.");
  }

  const user = await prisma.user.findUnique({ where: { id: stored.userId } });
  if (!user) {
    throw unauthorized("Refresh token invalide ou revoque.");
  }

  // Rotation : l'ancien refresh token est revoque avant d'en emettre un
  // nouveau — un refresh token n'est utilisable qu'une seule fois.
  await prisma.refreshToken.update({
    where: { id: stored.id },
    data: { revokedAt: new Date() },
  });

  return issueTokens(user);
}

// Idempotent par construction : un tokenHash qui ne correspond a aucune ligne
// (deja revoque, deja expire, ou tout simplement invalide) laisse updateMany
// ne rien affecter, sans jamais lever d'erreur.
export async function logoutUser(refreshToken: string): Promise<void> {
  const tokenHash = hashRefreshToken(refreshToken);
  await prisma.refreshToken.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function getProfile(userId: string): Promise<PublicUser> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw unauthorized("Utilisateur introuvable.");
  }
  return toPublicUser(user);
}
