# ==============================================================================
# Makefile — points d'entree courts pour les operations les plus frequentes.
# Simple enrobage autour de npm/docker compose/scripts : lisible en CI comme
# en local, sans dependre de Node pour les commandes purement infra.
# ==============================================================================

.PHONY: dev dev-down build test lint typecheck migrate up down deploy rollback logs setup-vps backup restore

## Demarre web + api + postgres en local avec hot-reload.
dev:
	docker compose -f docker-compose.dev.yml up --build

## Arrete la stack de dev et supprime les volumes (node_modules, cache Next).
dev-down:
	docker compose -f docker-compose.dev.yml down -v

## Build de production des deux apps (sans Docker, pour la CI / verif locale).
build:
	npm run build

## Lance les suites de tests des deux apps.
test:
	npm run test

## Lint des deux apps.
lint:
	npm run lint

## Verification des types TypeScript des deux apps.
typecheck:
	npm run typecheck

## Applique les migrations Prisma en attente sur la base ciblee par DATABASE_URL.
migrate:
	npm run migrate

## Demarre la stack de production (images deja construites) en arriere-plan.
up:
	docker compose up -d

## Arrete la stack de production (sans supprimer les volumes de donnees).
down:
	docker compose down

## Deploie la derniere version sur le VPS courant (voir scripts/deploy.sh).
deploy:
	bash scripts/deploy.sh

## Revient a la version precedemment deployee (voir scripts/rollback.sh).
rollback:
	bash scripts/rollback.sh

## Suit les logs de tous les services de prod.
logs:
	docker compose logs -f --tail=200

## Provisionne un VPS Ubuntu neuf (Docker, utilisateur de deploiement, firewall).
setup-vps:
	bash scripts/setup-vps.sh

## Sauvegarde la base Postgres (dump compresse + retention, voir scripts/backup.sh).
backup:
	bash scripts/backup.sh

## Restaure un dump : make restore FILE=backups/app_db_20260101_030000.sql.gz
restore:
	bash scripts/restore.sh "$(FILE)"
