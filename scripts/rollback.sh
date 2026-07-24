#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# rollback.sh — revient a une version precedemment deployee avec succes.
#
# ⚠️ N'annule JAMAIS les migrations de base de donnees : Prisma ne genere pas
# de migrations "down" automatiques, et revenir en arriere sur le schema d'une
# base de production est une operation destructrice qui doit rester un choix
# humain explicite (voir README, section "Migrations"). Ce script ne fait donc
# que rebasculer les IMAGES web/api ; si la migration deployee a modifie le
# schema de facon non retro-compatible avec l'ancienne image, une intervention
# manuelle est necessaire.
#
# Usage :
#   ./scripts/rollback.sh            # revient au tag mentionne dans .deployed_tag
#   ./scripts/rollback.sh <TAG>      # revient explicitement a ce tag
#
# Comme deploy.sh, la verification post-rollback se base sur le statut de
# sante DOCKER des conteneurs (web/api ne publient plus de port sur l'hote
# depuis l'ajout de Caddy, voir docker-compose.yml et le Caddyfile) : voir
# wait_for_healthy() plus bas, qui distingue "starting"/"healthy"/"unhealthy"
# (echec rapide, pas d'attente inutile) et affiche des logs de diagnostic en
# cas d'echec. HEALTH_TIMEOUT_SECONDS / HEALTH_POLL_INTERVAL_SECONDS sont
# surchargeables via variables d'environnement (voir README).
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_ROOT"

COMPOSE_FILE="docker-compose.yml"
STATE_FILE=".deployed_tag"
HEALTH_TIMEOUT_SECONDS="${HEALTH_TIMEOUT_SECONDS:-60}"
HEALTH_POLL_INTERVAL_SECONDS="${HEALTH_POLL_INTERVAL_SECONDS:-2}"

log() { echo "[rollback] $*"; }
fail() {
  echo "[rollback] ERREUR: $*" >&2
  exit 1
}

show_diagnostics() {
  local service="$1"
  log "Diagnostic ${service} — 20 dernieres lignes de logs :"
  docker compose -f "$COMPOSE_FILE" logs --tail=20 "$service" 2>&1 | sed 's/^/[rollback]   /'
}

wait_for_healthy() {
  local service="$1" waited=0 status="" prev_status="__init__"
  while true; do
    status="$(docker compose -f "$COMPOSE_FILE" ps "$service" --format '{{.Health}}' 2>/dev/null)"
    if [ "$status" != "$prev_status" ]; then
      log "${service} : ${status:-conteneur pas encore visible}"
      prev_status="$status"
    fi
    case "$status" in
    healthy)
      return 0
      ;;
    unhealthy)
      show_diagnostics "$service"
      return 1
      ;;
    esac
    waited=$((waited + HEALTH_POLL_INTERVAL_SECONDS))
    if [ "$waited" -ge "$HEALTH_TIMEOUT_SECONDS" ]; then
      log "${service} : timeout apres ${HEALTH_TIMEOUT_SECONDS}s (dernier statut : '${status:-inconnu}')."
      show_diagnostics "$service"
      return 1
    fi
    sleep "$HEALTH_POLL_INTERVAL_SECONDS"
  done
}

command -v docker >/dev/null 2>&1 || fail "docker n'est pas installe ou pas dans le PATH."
docker compose version >/dev/null 2>&1 || fail "le plugin 'docker compose' (v2) est requis."
[ -f .env ] || fail "fichier .env introuvable a la racine du projet ($PROJECT_ROOT)."

set -a
# shellcheck disable=SC1091
source .env
set +a

ROLLBACK_TAG="${1:-}"
if [ -z "$ROLLBACK_TAG" ]; then
  [ -f "$STATE_FILE" ] || fail "Aucun tag fourni et aucun historique (${STATE_FILE}) trouve. Precise le tag : ./scripts/rollback.sh <TAG>"
  ROLLBACK_TAG="$(cat "$STATE_FILE")"
fi

log "Rollback vers le tag '${ROLLBACK_TAG}'..."
IMAGE_TAG="$ROLLBACK_TAG" docker compose -f "$COMPOSE_FILE" pull web api
IMAGE_TAG="$ROLLBACK_TAG" docker compose -f "$COMPOSE_FILE" up -d --no-deps web api

log "Verification post-rollback..."
if wait_for_healthy api && wait_for_healthy web; then
  echo "$ROLLBACK_TAG" >"$STATE_FILE"
  log "Rollback vers ${ROLLBACK_TAG} reussi."
else
  fail "Le rollback vers ${ROLLBACK_TAG} n'a pas passe le health-check. Intervention manuelle requise d'urgence (docker compose logs)."
fi
