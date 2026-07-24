#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# deploy.sh — deploie une nouvelle version sur CE VPS (a executer depuis le
# dossier du projet sur le VPS, typiquement invoque par .github/workflows/
# deploy.yml via SSH, mais utilisable manuellement de la meme facon).
#
# Usage : ./scripts/deploy.sh [IMAGE_TAG]
#   IMAGE_TAG : tag des images a deployer (defaut : variable IMAGE_TAG de
#               .env, ou "latest"). En CD, c'est le SHA du commit deploye.
#
# Deroule (chaque etape doit reussir avant la suivante) :
#   1. verifie les prerequis (docker, .env, docker-compose.yml)
#   2. memorise le tag actuellement deploye (pour rollback automatique)
#   3. pull les nouvelles images web + api
#   4. demarre/verifie postgres
#   5. applique les migrations Prisma AVANT de basculer le trafic (scripts/migrate.sh)
#   6. bascule web + api sur les nouvelles images
#   7. health-check post-deploiement sur web ET api, puis demarre Caddy
#   8. si un health-check echoue : rollback automatique vers le tag precedent
#
# Depuis l'ajout de Caddy (reverse proxy, voir docker-compose.yml et le
# Caddyfile), web et api ne publient plus de port sur l'hote : le
# health-check (etape 7) interroge donc le statut de sante DOCKER des
# conteneurs (`docker compose ps --format {{.Health}}`, base sur le
# HEALTHCHECK de chaque Dockerfile), pas une URL locale. Une verification
# HTTP complementaire via Caddy est tentee en best-effort a la fin (jamais
# bloquante : les certificats Let's Encrypt peuvent ne pas encore etre prets
# au tout premier deploiement, voir README section "Reverse proxy & HTTPS").
#
# Le statut `{{.Health}}` peut valoir "starting" (HEALTHCHECK pas encore
# concluant, on patiente), "healthy" (succes) ou "unhealthy" (Docker a
# definitivement echoue le HEALTHCHECK, apres epuisement de ses propres
# `retries` internes) : voir wait_for_healthy() plus bas, qui distingue ces
# trois cas et n'attend PAS le timeout complet quand "unhealthy" est deja
# une reponse definitive. HEALTH_TIMEOUT_SECONDS / HEALTH_POLL_INTERVAL_SECONDS
# sont surchargeables via variables d'environnement (voir README).
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_ROOT"

COMPOSE_FILE="docker-compose.yml"
STATE_FILE=".deployed_tag"
HEALTH_TIMEOUT_SECONDS="${HEALTH_TIMEOUT_SECONDS:-60}"
HEALTH_POLL_INTERVAL_SECONDS="${HEALTH_POLL_INTERVAL_SECONDS:-2}"

log() { echo "[deploy] $*"; }
fail() {
  echo "[deploy] ERREUR: $*" >&2
  exit 1
}

# Affiche les dernieres lignes de logs d'un service en echec, pour
# diagnostiquer sans avoir a se reconnecter manuellement au VPS.
show_diagnostics() {
  local service="$1"
  log "Diagnostic ${service} — 20 dernieres lignes de logs :"
  docker compose -f "$COMPOSE_FILE" logs --tail=20 "$service" 2>&1 | sed 's/^/[deploy]   /'
}

# Attend qu'un service atteigne l'etat "healthy" (HEALTHCHECK Docker, voir
# les Dockerfiles web/api et le healthcheck postgres de docker-compose.yml).
# Distingue "starting" (on patiente) d'"unhealthy" (echec definitif : on
# arrete d'attendre tout de suite, pas la peine d'epuiser le timeout).
# Timeout global : jamais de boucle infinie, meme si le statut reste bloque
# en "starting" (ex: conteneur qui ne demarre jamais).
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

# --- 1. Prerequis ---
command -v docker >/dev/null 2>&1 || fail "docker n'est pas installe ou pas dans le PATH."
docker compose version >/dev/null 2>&1 || fail "le plugin 'docker compose' (v2) est requis."
[ -f .env ] || fail "fichier .env introuvable a la racine du projet ($PROJECT_ROOT). Copie .env.example et adapte-le (voir README)."
[ -f "$COMPOSE_FILE" ] || fail "$COMPOSE_FILE introuvable."

set -a
# shellcheck disable=SC1091
source .env
set +a

NEW_TAG="${1:-${IMAGE_TAG:-latest}}"
[ -n "${WEB_IMAGE:-}" ] || fail "WEB_IMAGE n'est pas defini dans .env."
[ -n "${API_IMAGE:-}" ] || fail "API_IMAGE n'est pas defini dans .env."

log "Deploiement du tag '${NEW_TAG}' (web=${WEB_IMAGE}, api=${API_IMAGE})"

# --- 2. Memorise le tag actuellement deploye, pour un rollback cible ---
PREVIOUS_TAG=""
if [ -f "$STATE_FILE" ]; then
  PREVIOUS_TAG="$(cat "$STATE_FILE")"
fi
log "Tag actuellement deploye : ${PREVIOUS_TAG:-<aucun, premier deploiement>}"

# --- 3. Pull des nouvelles images ---
log "Pull des images (tag ${NEW_TAG})..."
IMAGE_TAG="$NEW_TAG" docker compose -f "$COMPOSE_FILE" pull web api

# --- 4. Demarre/verifie postgres (les migrations en ont besoin) ---
log "Demarrage/verification de postgres..."
docker compose -f "$COMPOSE_FILE" up -d postgres
wait_for_healthy postgres || fail "Postgres n'est pas devenu 'healthy' a temps : migrations non appliquees, rien n'a ete bascule. Verifie POSTGRES_*/DATABASE_URL dans .env."

# --- 5. Migrations AVANT de basculer le trafic (jamais l'inverse) ---
log "Application des migrations..."
"$SCRIPT_DIR/migrate.sh" "$NEW_TAG"

# --- 6. Bascule web + api sur les nouvelles images ---
# `web` depend de `api: condition: service_healthy` : si la nouvelle image
# api est cassee, `docker compose up` peut echouer ICI (timeout de
# dependance) avant meme notre propre health-check plus bas. On ne laisse
# donc pas `set -e` interrompre le script a cette ligne : un echec ici doit
# mener au meme rollback que l'echec d'un health-check.
log "Basculement de web et api sur le tag ${NEW_TAG}..."
if ! IMAGE_TAG="$NEW_TAG" docker compose -f "$COMPOSE_FILE" up -d --no-deps web api; then
  log "Le basculement a echoue immediatement (dependance indisponible) ; passage au health-check/rollback."
fi

# --- 7. Health-check post-deploiement ---
# Se base sur le statut de sante DOCKER du conteneur (HEALTHCHECK defini dans
# chaque Dockerfile), pas sur une URL locale : web et api ne publient plus de
# port sur l'hote depuis l'ajout de Caddy (voir docker-compose.yml). Voir
# wait_for_healthy() plus haut pour le detail (distinction starting/healthy/
# unhealthy, timeout, diagnostics).
log "Health-check post-deploiement..."
if wait_for_healthy api && wait_for_healthy web; then
  echo "$NEW_TAG" >"$STATE_FILE"
  log "Deploiement du tag ${NEW_TAG} reussi."

  # Caddy n'est pas concerne par IMAGE_TAG (image pinned independante du
  # code deploye) : on s'assure juste qu'il tourne, une fois web/api sains
  # (ses reverse_proxy dependent d'eux). Non bloquant si ca echoue : la
  # verification best-effort juste en dessous le signalera sans faire
  # echouer le deploiement (voir commentaire plus bas).
  docker compose -f "$COMPOSE_FILE" up -d caddy || log "Le demarrage de Caddy a echoue, verifie manuellement (non bloquant pour ce deploiement)."

  # Verification complementaire via Caddy, en best-effort UNIQUEMENT : ne
  # doit jamais faire echouer le deploiement (DNS/certificat pas forcement
  # prets au tout premier deploiement, voir README).
  if command -v curl >/dev/null 2>&1 && [ -n "${DOMAIN:-}" ]; then
    if curl --fail --silent --max-time 5 --output /dev/null "https://${DOMAIN}/"; then
      log "Verification via Caddy (https://${DOMAIN}/) : OK."
    else
      log "Verification via Caddy (https://${DOMAIN}/) : pas encore joignable (DNS/certificat en cours ?), non bloquant."
    fi
  fi

  exit 0
fi

# --- 8. Rollback automatique ---
log "Un health-check a echoue : rollback automatique en cours..."
if [ -n "$PREVIOUS_TAG" ]; then
  "$SCRIPT_DIR/rollback.sh" "$PREVIOUS_TAG"
  fail "Deploiement du tag ${NEW_TAG} annule ; rollback effectue vers ${PREVIOUS_TAG}. Consulte les logs (docker compose logs) pour diagnostiquer."
else
  fail "Health-check echoue et aucun tag precedent connu : rollback impossible automatiquement. Intervention manuelle requise (voir docker compose logs)."
fi
