#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# backup.sh — sauvegarde la base Postgres (dump compresse, horodate) et
# applique une politique de retention (supprime les dumps plus vieux que
# BACKUP_RETENTION_DAYS ; ne supprime JAMAIS le dossier de backups lui-meme).
#
# Deux modes d'execution, geres automatiquement par ce meme script (pas de
# duplication de logique entre eux, voir README section "Sauvegardes &
# restauration"), detectes via la presence de /.dockerenv :
#   - MODE HOTE (defaut, installe par scripts/setup-vps.sh via cron) : execute
#     sur le VPS, hors conteneur -> lit .env, passe par `docker compose exec`
#     pour atteindre postgres.
#   - MODE CONTENEUR (docker-compose.backup.yml, optionnel) : execute DANS un
#     conteneur du meme reseau docker -> les variables sont deja injectees
#     par compose (pas de .env a lire), connexion TCP directe a `postgres:5432`.
#
# Usage :
#   ./scripts/backup.sh                # mode hote, utilise .env
# Le dump est ecrit dans BACKUP_DIR (defaut: ./backups), nomme
# <POSTGRES_DB>_<horodatage>.sql.gz — idempotent (rejouable sans effet de
# bord autre que la creation d'un nouveau fichier).
# ==============================================================================

log() { echo "[backup] $*"; }
fail() {
  echo "[backup] ERREUR: $*" >&2
  exit 1
}

COMPOSE_FILE="docker-compose.yml"
CONTAINER_MODE=false
[ -f /.dockerenv ] && CONTAINER_MODE=true

if [ "$CONTAINER_MODE" = false ]; then
  # --- Mode hote : se placer a la racine du projet et charger .env ---
  SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
  cd "$PROJECT_ROOT"

  [ -f .env ] || fail "fichier .env introuvable a la racine du projet ($PROJECT_ROOT). Copie .env.example et adapte-le."
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a

  command -v docker >/dev/null 2>&1 || fail "docker n'est pas installe ou pas dans le PATH."
  docker compose version >/dev/null 2>&1 || fail "le plugin 'docker compose' (v2) est requis."
  [ -f "$COMPOSE_FILE" ] || fail "$COMPOSE_FILE introuvable."

  BACKUP_DIR="${BACKUP_DIR:-$PROJECT_ROOT/backups}"
else
  # --- Mode conteneur : les variables sont deja dans l'environnement (voir
  # docker-compose.backup.yml, cle `environment:`), rien a charger. ---
  BACKUP_DIR="${BACKUP_DIR:-/backups}"
fi

[ -n "${POSTGRES_USER:-}" ] || fail "POSTGRES_USER n'est pas defini."
[ -n "${POSTGRES_DB:-}" ] || fail "POSTGRES_DB n'est pas defini."

BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-7}"
TIMESTAMP="$(date -u +%Y%m%d_%H%M%S)"
DUMP_FILE="${BACKUP_DIR}/${POSTGRES_DB}_${TIMESTAMP}.sql.gz"

mkdir -p "$BACKUP_DIR"

# `--clean --if-exists` rend le dump directement rejouable par restore.sh :
# psql recree les objets a partir de zero (DROP puis CREATE), sans erreur si
# la table n'existe pas encore (ex: restauration sur une base neuve).
PG_DUMP_ARGS=(--clean --if-exists --no-owner -U "$POSTGRES_USER" -d "$POSTGRES_DB")

if [ "$CONTAINER_MODE" = true ]; then
  log "Mode conteneur : dump direct via le reseau docker (host=${PGHOST:-postgres})."
  command -v pg_dump >/dev/null 2>&1 || fail "pg_dump introuvable dans ce conteneur (utilise l'image postgres:*-alpine, qui l'embarque)."
  PGPASSWORD="${POSTGRES_PASSWORD:-}" pg_dump -h "${PGHOST:-postgres}" "${PG_DUMP_ARGS[@]}" | gzip >"$DUMP_FILE" \
    || fail "Le dump a echoue (mode conteneur)."
else
  log "Mode hote : dump via 'docker compose exec postgres'."
  docker compose -f "$COMPOSE_FILE" exec -T postgres pg_dump "${PG_DUMP_ARGS[@]}" | gzip >"$DUMP_FILE" \
    || fail "Le dump a echoue (mode hote). Verifie que le service postgres tourne (docker compose ps postgres)."
fi

[ -s "$DUMP_FILE" ] || fail "Le fichier de dump est vide (${DUMP_FILE}) : backup considere comme echoue."
log "Backup cree : ${DUMP_FILE} ($(du -h "$DUMP_FILE" | cut -f1))"

# --- Politique de retention : supprime uniquement les dumps hors fenetre, ---
# --- jamais le dossier lui-meme.                                          ---
log "Retention : suppression des dumps de plus de ${BACKUP_RETENTION_DAYS} jour(s)..."
DELETED_COUNT="$(find "$BACKUP_DIR" -maxdepth 1 -name '*.sql.gz' -type f -mtime "+${BACKUP_RETENTION_DAYS}" -print -delete | wc -l | tr -d ' ')"
log "${DELETED_COUNT} ancien(s) dump(s) supprime(s)."

log "Backup termine avec succes."
