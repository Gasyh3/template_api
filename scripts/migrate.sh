#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# migrate.sh — applique les migrations Prisma en attente sur la base ciblee
# par DATABASE_URL (.env), de facon idempotente : `prisma migrate deploy` ne
# rejoue jamais une migration deja appliquee et ne detruit jamais de donnees
# (contrairement a `migrate dev`, jamais utilise ici).
#
# Execute la migration DANS un conteneur jetable base sur l'image API deja
# construite (docker compose run), pour garantir que le schema Prisma utilise
# est exactement celui embarque dans l'image deployee, jamais une copie locale
# potentiellement differente.
#
# Usage :
#   ./scripts/migrate.sh              # tag courant (IMAGE_TAG de .env, ou "latest")
#   ./scripts/migrate.sh <IMAGE_TAG>  # tag explicite (utilise par deploy.sh)
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_ROOT"

log() { echo "[migrate] $*"; }
fail() {
  echo "[migrate] ERREUR: $*" >&2
  exit 1
}

command -v docker >/dev/null 2>&1 || fail "docker n'est pas installe ou pas dans le PATH."
docker compose version >/dev/null 2>&1 || fail "le plugin 'docker compose' (v2) est requis."
[ -f .env ] || fail "fichier .env introuvable a la racine du projet ($PROJECT_ROOT). Copie .env.example et adapte-le."

set -a
# shellcheck disable=SC1091
source .env
set +a

TAG="${1:-${IMAGE_TAG:-latest}}"
[ -n "${DATABASE_URL:-}" ] || fail "DATABASE_URL n'est pas defini dans .env."
[ -n "${API_IMAGE:-}" ] || fail "API_IMAGE n'est pas defini dans .env."

log "Application des migrations sur $(echo "$DATABASE_URL" | sed -E 's#(://[^:]+:)[^@]+(@)#\1***\2#') (image ${API_IMAGE}:${TAG})..."

# --no-deps : postgres doit deja tourner (deploy.sh s'en assure avant d'appeler
# ce script) ; on ne veut pas que `run` redemarre/recree les autres services.
IMAGE_TAG="$TAG" docker compose -f docker-compose.yml run --rm --no-deps api npm run migrate:deploy \
  || fail "L'application des migrations a echoue. Aucun service n'a ete bascule."

log "Migrations appliquees avec succes."
