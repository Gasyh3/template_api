#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# restore.sh — restaure un dump Postgres cree par scripts/backup.sh.
#
# ⚠️ OPERATION DESTRUCTRICE : le dump a ete genere avec `--clean --if-exists`
# (voir backup.sh), donc la restauration DROP puis RECREE les objets existants
# avant de reimporter les donnees du dump. Toute donnee ecrite APRES ce dump
# et absente du fichier sera perdue. Une confirmation explicite est requise.
#
# Usage :
#   ./scripts/restore.sh <chemin_du_dump.sql.gz>            # demande confirmation
#   ./scripts/restore.sh <chemin_du_dump.sql.gz> --yes       # sans confirmation
#                                                             # (usage scripte uniquement)
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_ROOT"

COMPOSE_FILE="docker-compose.yml"

log() { echo "[restore] $*"; }
fail() {
  echo "[restore] ERREUR: $*" >&2
  exit 1
}

DUMP_FILE="${1:-}"
CONFIRM_FLAG="${2:-}"

[ -n "$DUMP_FILE" ] || fail "Usage : ./scripts/restore.sh <chemin_du_dump.sql.gz> [--yes]"
[ -f "$DUMP_FILE" ] || fail "Fichier introuvable : ${DUMP_FILE}"

command -v docker >/dev/null 2>&1 || fail "docker n'est pas installe ou pas dans le PATH."
docker compose version >/dev/null 2>&1 || fail "le plugin 'docker compose' (v2) est requis."
[ -f "$COMPOSE_FILE" ] || fail "$COMPOSE_FILE introuvable."
[ -f .env ] || fail "fichier .env introuvable a la racine du projet ($PROJECT_ROOT)."

set -a
# shellcheck disable=SC1091
source .env
set +a

[ -n "${POSTGRES_USER:-}" ] || fail "POSTGRES_USER n'est pas defini dans .env."
[ -n "${POSTGRES_DB:-}" ] || fail "POSTGRES_DB n'est pas defini dans .env."

if [ "$(docker compose -f "$COMPOSE_FILE" ps postgres --format '{{.Health}}' 2>/dev/null)" != "healthy" ]; then
  fail "Le service postgres n'est pas demarre/sain (docker compose up -d postgres). Restauration annulee."
fi

echo
echo "⚠️  Tu es sur le point de RESTAURER '${DUMP_FILE}'"
echo "   dans la base '${POSTGRES_DB}' (${COMPOSE_FILE})."
echo "   Cette operation DROP puis RECREE les objets existants : toute donnee"
echo "   ecrite apres ce dump et absente du fichier sera PERDUE."
echo

if [ "$CONFIRM_FLAG" != "--yes" ]; then
  read -r -p "Tape le nom de la base ('${POSTGRES_DB}') pour confirmer : " CONFIRM_INPUT
  [ "$CONFIRM_INPUT" = "$POSTGRES_DB" ] || fail "Confirmation invalide, restauration annulee (rien n'a ete modifie)."
fi

log "Restauration en cours..."
gunzip -c "$DUMP_FILE" | docker compose -f "$COMPOSE_FILE" exec -T postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  || fail "La restauration a echoue en cours de route : la base peut etre dans un etat partiel, verifie manuellement."

log "Restauration terminee avec succes depuis ${DUMP_FILE}."
