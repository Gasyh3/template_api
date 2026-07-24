import bcrypt from "bcryptjs";
import { env } from "../config/env.js";

// bcryptjs (pur JS, aucun binding natif) plutot que bcrypt/argon2 : evite
// d'ajouter des outils de build (python3/make/g++) au stage "deps" du
// Dockerfile pour compiler un module natif sur node:alpine (musl) — voir
// docs/API_BOILERPLATE_PLAN.md, section "nouvelles dependances envisagees".
// Le cout (nombre de rounds) est pilote par BCRYPT_ROUNDS (voir .env.example).
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, env.BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}
