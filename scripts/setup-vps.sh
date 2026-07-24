#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# setup-vps.sh — provisionne un VPS Ubuntu NEUF (22.04/24.04) pour heberger
# cette stack :
#   - installe Docker Engine + le plugin docker compose v2
#   - cree un utilisateur de deploiement dedie (jamais de deploiement en root)
#   - configure un firewall minimal (ufw) : SSH + Caddy (80/443)
#   - installe une tache cron de backup Postgres quotidien (voir scripts/backup.sh)
#
# A executer UNE FOIS, en root, sur le VPS neuf :
#   sudo bash scripts/setup-vps.sh
#
# Idempotent : chaque etape verifie l'etat existant avant d'agir, peut donc
# etre relance sans risque (ex: apres une mise a jour de ce script).
#
# Variables surchargeables (ex: DEPLOY_USER=ubuntu sudo -E bash setup-vps.sh) :
#   DEPLOY_USER           (defaut: deploy)
#   DEPLOY_PATH           (defaut: /opt/devops-template)
#   ENABLE_BACKUP_CRON    (defaut: true — passe a "false" pour desactiver le
#                          cron et utiliser plutot le service compose optionnel
#                          docker-compose.backup.yml, voir README)
#   BACKUP_CRON_SCHEDULE  (defaut: "0 3 * * *", tous les jours a 3h)
# ==============================================================================

DEPLOY_USER="${DEPLOY_USER:-deploy}"
DEPLOY_PATH="${DEPLOY_PATH:-/opt/devops-template}"
ENABLE_BACKUP_CRON="${ENABLE_BACKUP_CRON:-true}"
BACKUP_CRON_SCHEDULE="${BACKUP_CRON_SCHEDULE:-0 3 * * *}"

log() { echo "[setup-vps] $*"; }
fail() {
  echo "[setup-vps] ERREUR: $*" >&2
  exit 1
}

[ "$(id -u)" -eq 0 ] || fail "ce script doit etre execute en root (sudo bash scripts/setup-vps.sh)."
command -v apt-get >/dev/null 2>&1 || fail "ce script cible Ubuntu/Debian (apt-get introuvable) ; adapte-le pour une autre distribution."

log "Mise a jour des paquets systeme..."
apt-get update -y
apt-get upgrade -y

log "Installation des prerequis (curl, ufw, ca-certificates)..."
apt-get install -y ca-certificates curl gnupg ufw

# ------------------------------------------------------------------------------
# Docker Engine + compose plugin, via le depot officiel Docker (methode
# recommandee, evite les versions obsoletes des depots Ubuntu par defaut).
# ------------------------------------------------------------------------------
if ! command -v docker >/dev/null 2>&1; then
  log "Installation de Docker Engine..."
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc

  # shellcheck disable=SC1091
  . /etc/os-release
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
    >/etc/apt/sources.list.d/docker.list

  apt-get update -y
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
else
  log "Docker deja installe (${DOCKER_VERSION:-$(docker --version)}), etape ignoree."
fi

systemctl enable --now docker

# ------------------------------------------------------------------------------
# Utilisateur de deploiement dedie : la CD (voir .github/workflows/deploy.yml)
# se connecte en SSH avec CET utilisateur, jamais en root.
# ------------------------------------------------------------------------------
if ! id -u "$DEPLOY_USER" >/dev/null 2>&1; then
  log "Creation de l'utilisateur de deploiement '${DEPLOY_USER}'..."
  useradd --create-home --shell /bin/bash "$DEPLOY_USER"
else
  log "Utilisateur '${DEPLOY_USER}' deja present, etape ignoree."
fi

usermod -aG docker "$DEPLOY_USER"
mkdir -p "/home/${DEPLOY_USER}/.ssh"
touch "/home/${DEPLOY_USER}/.ssh/authorized_keys"
chmod 700 "/home/${DEPLOY_USER}/.ssh"
chmod 600 "/home/${DEPLOY_USER}/.ssh/authorized_keys"
chown -R "${DEPLOY_USER}:${DEPLOY_USER}" "/home/${DEPLOY_USER}/.ssh"

# ------------------------------------------------------------------------------
# Dossier de deploiement : accueille docker-compose.yml + .env sur le VPS.
# ------------------------------------------------------------------------------
mkdir -p "$DEPLOY_PATH"
chown "${DEPLOY_USER}:${DEPLOY_USER}" "$DEPLOY_PATH"
log "Dossier de deploiement : ${DEPLOY_PATH} (proprietaire : ${DEPLOY_USER})"

# ------------------------------------------------------------------------------
# Firewall minimal : SSH + Caddy (80/443, seul point d'entree public de la
# stack, voir docker-compose.yml et le Caddyfile). web/api/postgres ne
# publient plus aucun port sur l'hote : rien d'autre a ouvrir.
# ------------------------------------------------------------------------------
log "Configuration du firewall (ufw)..."
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

# ------------------------------------------------------------------------------
# Backup Postgres automatique (mode par defaut : cron sur le VPS, voir
# scripts/backup.sh). Alternative : desactiver ce cron (ENABLE_BACKUP_CRON=false)
# et utiliser plutot le service compose optionnel docker-compose.backup.yml
# (voir README, section "Sauvegardes & restauration").
# ------------------------------------------------------------------------------
if [ "$ENABLE_BACKUP_CRON" = "true" ]; then
  log "Installation du cron de backup Postgres (${BACKUP_CRON_SCHEDULE})..."
  CRON_CMD="cd ${DEPLOY_PATH} && ./scripts/backup.sh >> /var/log/${DEPLOY_USER}-backup.log 2>&1"
  CRON_LINE="${BACKUP_CRON_SCHEDULE} ${CRON_CMD}"
  # Idempotent : retire une eventuelle ligne existante (script relance, ou
  # planning modifie) avant de reinstaller la ligne courante.
  (
    crontab -u "$DEPLOY_USER" -l 2>/dev/null | grep -v "scripts/backup.sh"
    echo "$CRON_LINE"
  ) | crontab -u "$DEPLOY_USER" -
  log "Cron de backup installe pour l'utilisateur '${DEPLOY_USER}'."
else
  log "Cron de backup desactive (ENABLE_BACKUP_CRON=false) : utilise le service compose optionnel si besoin."
fi

log "VPS provisionne avec succes. Prochaines etapes manuelles :"
log "  1. Copie ta cle SSH publique dans /home/${DEPLOY_USER}/.ssh/authorized_keys"
log "     (ou : ssh-copy-id -i ta_cle.pub ${DEPLOY_USER}@<IP_DU_VPS>)"
log "  2. Pointe DOMAIN et API_DOMAIN (DNS, enregistrements A) vers l'IP de ce VPS"
log "  3. Cree ${DEPLOY_PATH}/docker-compose.yml, ${DEPLOY_PATH}/Caddyfile et ${DEPLOY_PATH}/.env (voir .env.example)"
log "  4. Renseigne les GitHub Secrets : SSH_HOST, SSH_USER=${DEPLOY_USER}, SSH_KEY, DEPLOY_PATH=${DEPLOY_PATH}, DOMAIN, API_DOMAIN, ACME_EMAIL, ..."
log "     (liste complete dans le README, section \"GitHub Secrets\")"
