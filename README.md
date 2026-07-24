# Template DevOps — Next.js + API + PostgreSQL

Template DevOps reutilisable pour demarrer rapidement un projet compose de :

- un **front Next.js** (App Router, TypeScript) — `apps/web`
- une **API Node/TypeScript** (Express + Prisma) — `apps/api`
- une base **PostgreSQL** conteneurisee, avec migrations versionnees

Le tout est conteneurise avec Docker, orchestre par `docker compose`, deploye sur
un **VPS Linux generique en SSH** (aucun service cloud proprietaire requis), avec
CI/CD via **GitHub Actions**.

> ⚠️ Les apps `apps/web` et `apps/api` sont des **demos jetables** : elles
> prouvent que web ↔ api ↔ postgres ↔ CI ↔ CD fonctionnent de bout en bout.
> Remplace leur contenu par ta vraie application (voir la checklist en fin de
> document), en gardant l'infrastructure (Dockerfiles, docker-compose,
> workflows, scripts) telle quelle autant que possible.

---

## Sommaire

1. [Structure du monorepo](#structure-du-monorepo)
2. [Prerequis](#prerequis)
3. [Lancement local (une commande)](#lancement-local-une-commande)
4. [Variables d'environnement](#variables-denvironnement)
5. [Variables `NEXT_PUBLIC_*` — a lire avant de toucher a la CI/CD](#variables-next_public_--a-lire-avant-de-toucher-a-la-cicd)
6. [Qualite : lint, tests, Makefile](#qualite--lint-tests-makefile)
7. [CI (integration continue)](#ci-integration-continue)
8. [CD (deploiement continu) et GitHub Secrets](#cd-deploiement-continu-et-github-secrets)
9. [Reverse proxy & HTTPS (Caddy)](#reverse-proxy--https-caddy)
10. [Sauvegardes & restauration](#sauvegardes--restauration)
11. [Premier deploiement sur un VPS neuf](#premier-deploiement-sur-un-vps-neuf)
12. [Migrations de base de donnees](#migrations-de-base-de-donnees)
13. [Health-check post-deploiement](#health-check-post-deploiement)
14. [Rollback](#rollback)
15. [Checklist — pour un nouveau projet, modifie](#checklist--pour-un-nouveau-projet-modifie)
16. [Limites connues / a valider manuellement](#limites-connues--a-valider-manuellement)

---

## Structure du monorepo

```
.
├── apps/
│   ├── web/                 # Next.js App Router (demo, a remplacer)
│   │   ├── src/app/         # pages, layout
│   │   ├── Dockerfile       # build multi-stage, output: standalone
│   │   └── next.config.js
│   └── api/                 # Express + Prisma (demo, a remplacer)
│       ├── src/
│       ├── prisma/          # schema.prisma + migrations versionnees
│       └── Dockerfile       # build multi-stage
├── scripts/
│   ├── deploy.sh             # migrations -> bascule -> health-check -> rollback auto
│   ├── rollback.sh           # revient a un tag precedent
│   ├── migrate.sh            # applique les migrations Prisma (idempotent)
│   ├── backup.sh             # dump Postgres compresse + retention (hote ET conteneur)
│   ├── restore.sh            # restaure un dump (confirmation explicite requise)
│   └── setup-vps.sh          # provisionne un VPS Ubuntu neuf (+ cron de backup)
├── .github/workflows/
│   ├── ci.yml                # lint, types, tests, migrations, scripts, Caddyfile, build Docker
│   └── deploy.yml            # build+push images, deploiement SSH sur le VPS
├── docker-compose.yml         # stack de PRODUCTION (images pre-construites + Caddy)
├── docker-compose.dev.yml     # stack de DEV LOCAL (hot-reload, sans Caddy)
├── docker-compose.backup.yml  # service de backup planifie (optionnel, voir plus bas)
├── Caddyfile                   # reverse proxy + TLS automatique (prod uniquement)
├── .dockerignore               # partage par les deux builds (contexte = racine)
├── .env.example                # source de verite des variables d'environnement
└── Makefile                    # dev, build, test, lint, migrate, up, down, deploy, backup, restore, logs
```

Le repo est un **monorepo npm workspaces** (`apps/*`) : une seule installation
(`npm install`) resout les dependances des deux apps.

---

## Prerequis

- [Docker](https://docs.docker.com/get-docker/) + le plugin `docker compose` (v2)
- Node.js 22+ (uniquement pour lancer les scripts npm hors Docker, ex: `npm run lint`)

Aucune autre dependance : pas de service cloud, pas de CLI proprietaire.

---

## Lancement local (une commande)

```bash
npm run dev
# equivalent : make dev
# equivalent : docker compose -f docker-compose.dev.yml up --build
```

Cette commande demarre **postgres + api + web** avec hot-reload (les
modifications de code sont reprises a la volee), applique automatiquement les
migrations Prisma en attente, puis :

> Caddy (reverse proxy/TLS) n'existe **que** dans `docker-compose.yml` (prod) :
> en dev, web et api restent accessibles directement sur leurs ports, sans
> domaine ni certificat a gerer. Voir [Reverse proxy & HTTPS](#reverse-proxy--https-caddy).

- Web : http://localhost:3000 (affiche le statut de l'API et une liste
  d'"items" lus/ecrits en base, pour prouver la liaison bout en bout)
- API : http://localhost:4000/health (health-check, verifie aussi la connexion DB)
- Postgres : accessible sur `localhost:5432` (voir `.env.example`) pour t'y
  connecter avec un client SQL local

Pour tout arreter et repartir d'un etat propre (supprime aussi les
`node_modules` et le cache Next des conteneurs de dev) :

```bash
npm run dev:down
# equivalent : make dev-down
```

### Verification manuelle rapide

```bash
curl http://localhost:4000/health
# {"status":"ok","database":"connected"}

curl http://localhost:4000/api/items
# {"items":[...]}
```

---

## Variables d'environnement

Toutes les variables sont documentees et commentees dans **[`.env.example`](.env.example)**,
organisees par service (projet, Postgres, API, Web, images/registry, deploiement).

Pour le developpement local : `docker-compose.dev.yml` fournit deja des
valeurs par defaut raisonnables (`${VAR:-defaut}`), tu n'as **pas besoin**
de creer de `.env` pour lancer `npm run dev`. Cree un `.env` (copie de
`.env.example`) uniquement si tu veux surcharger ces valeurs, ou pour un
deploiement en production sur un VPS (voir plus bas).

`.env` est dans `.gitignore` : **il ne doit jamais etre commite**.

---

## Variables `NEXT_PUBLIC_*` — a lire avant de toucher a la CI/CD

Point le plus souvent source de bugs de deploiement sur ce type de stack :

- Les variables `NEXT_PUBLIC_*` sont **inlinees en dur dans le bundle
  JavaScript envoye au navigateur au moment de `next build`**, pas au
  demarrage du conteneur.
- Consequence directe : elles doivent etre fournies comme **`--build-arg`
  au `docker build`** de l'image web (voir `apps/web/Dockerfile`, section
  `ARG NEXT_PUBLIC_API_URL`), et non comme variable d'environnement du
  conteneur runtime — une variable d'environnement passee a `docker run`
  ou dans `docker-compose.yml` n'a **aucun effet** sur une valeur deja
  inlinee au build.
- Si tu ajoutes une nouvelle variable `NEXT_PUBLIC_*` :
  1. declare-la comme `ARG` + `ENV` dans `apps/web/Dockerfile`
  2. ajoute-la au `build-args` de `.github/workflows/deploy.yml`
  3. ajoute le GitHub Secret correspondant
  4. documente-la dans `.env.example`
- Elle doit pointer vers une URL **joignable depuis le navigateur de
  l'utilisateur final** (ex: `https://api.mondomaine.com`), jamais un nom de
  service Docker interne comme `http://api:4000`.
- Ordre impose dans la CI/CD : **build (avec la bonne valeur) → push → deploy**.
  On ne peut pas "changer la valeur apres coup" sans reconstruire l'image.

---

## Qualite : lint, tests, Makefile

```bash
make lint        # ESLint (web + api)
make typecheck    # tsc --noEmit (web + api)
make test         # Vitest (web + api)
make build        # next build + tsc (sans Docker, verification rapide)
```

Equivalents npm : `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`.

- **API** : ESLint (flat config) + Vitest + Supertest (`src/__tests__/health.test.ts`).
- **Web** : `eslint-config-next` + Vitest + Testing Library (`src/app/page.test.tsx`).
- **Formatage** : Prettier partage a la racine (`npm run format`).

---

## CI (integration continue)

`.github/workflows/ci.yml` s'execute sur chaque push et pull request. Trois
groupes de jobs :

1. **`api`** : lint, type-check, tests, `prisma validate`, puis applique les
   migrations sur une **base Postgres ephemere** (service GitHub Actions) —
   deux fois de suite, pour prouver leur idempotence — et verifie qu'aucune
   migration n'est en attente (`prisma migrate status`).
2. **`web`** : lint, type-check, tests, `next build` (avec une valeur factice
   de `NEXT_PUBLIC_API_URL`, seule la reussite du build est verifiee ici).
3. **`scripts-and-caddy`** : verifie la syntaxe de tous les scripts bash
   (`bash -n`) et valide le `Caddyfile` (`caddy validate`, avec des valeurs
   factices pour `{$DOMAIN}` etc.).
4. **`docker-build`** (matrice `api`/`web`) : construit les deux images Docker
   (sans les pousser), avec cache GitHub Actions, pour garantir que les
   `Dockerfile` restent valides.

---

## CD (deploiement continu) et GitHub Secrets

`.github/workflows/deploy.yml` s'execute sur push vers `main` ou sur un tag
`v*`. Deroule :

1. **`build-and-push`** (matrice `api`/`web`) : build les images et les pousse
   vers `ghcr.io` (GitHub Container Registry), taguees avec le **SHA court du
   commit** et `latest` (+ le tag semver si declenche par un tag `vX.Y.Z`).
   L'image web recoit `NEXT_PUBLIC_API_URL` en `--build-arg` (voir section
   precedente).
2. **`deploy`** : regenere un `.env` de production **a partir des GitHub
   Secrets** (aucune valeur sensible n'est maintenue a la main sur le VPS),
   copie `docker-compose.yml` + `Caddyfile` + `scripts/` + ce `.env` sur le
   VPS via SSH, puis execute `scripts/deploy.sh <sha>` a distance — qui
   applique les migrations, bascule le trafic (avec rollback automatique si
   un health-check echoue, voir [Migrations](#migrations-de-base-de-donnees)
   et [Rollback](#rollback)), puis demarre Caddy (voir [Reverse proxy &
   HTTPS](#reverse-proxy--https-caddy)).

### GitHub Secrets a definir

`Settings → Secrets and variables → Actions → Secrets`, sur le repo (ou
l'environnement `production` si tu utilises la protection des environnements
GitHub) :

| Secret                | Usage                                                                                                                                                    |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SSH_HOST`            | Adresse IP ou hostname du VPS                                                                                                                            |
| `SSH_USER`            | Utilisateur SSH de deploiement (voir `scripts/setup-vps.sh`, defaut `deploy`)                                                                            |
| `SSH_KEY`             | Cle privee SSH correspondante (format PEM, jamais protegee par passphrase pour un usage CI)                                                              |
| `SSH_PORT`            | _(optionnel)_ Port SSH si different de 22                                                                                                                |
| `REGISTRY_TOKEN`      | Personal Access Token GitHub avec le scope `read:packages`, utilise par le VPS pour `docker login ghcr.io` et pull les images (si le package est prive)  |
| `DEPLOY_PATH`         | Chemin absolu sur le VPS ou vivent `docker-compose.yml` + `.env` (ex: `/opt/mon-projet`)                                                                 |
| `POSTGRES_USER`       | Utilisateur Postgres de production                                                                                                                       |
| `POSTGRES_PASSWORD`   | Mot de passe Postgres de production (fort, unique)                                                                                                       |
| `POSTGRES_DB`         | Nom de la base de production                                                                                                                             |
| `DATABASE_URL`        | URL de connexion Prisma complete (doit correspondre a `POSTGRES_*` ci-dessus, host `postgres`)                                                           |
| `API_CORS_ORIGIN`     | Origine(s) autorisee(s) en CORS pour l'API — doit correspondre a `https://${DOMAIN}` (voir section [Reverse proxy & HTTPS](#reverse-proxy--https-caddy)) |
| `NEXT_PUBLIC_API_URL` | URL publique de l'API, inlinee au build du front — doit correspondre a `https://${API_DOMAIN}` (⚠️ voir encadre ci-dessous)                              |
| `DOMAIN`              | Domaine principal, route vers le front par Caddy (ex: `mondomaine.com`)                                                                                  |
| `API_DOMAIN`          | Sous-domaine de l'API, route vers l'API par Caddy (ex: `api.mondomaine.com`)                                                                             |
| `ACME_EMAIL`          | Email utilise par Let's Encrypt pour les alertes de certificat (voir [Reverse proxy & HTTPS](#reverse-proxy--https-caddy))                               |

> ⚠️ **Point de vigilance a chaque deploiement (surtout le tout premier) :**
> `NEXT_PUBLIC_API_URL` (build-arg de l'image web) et `API_CORS_ORIGIN`
> (env de l'API) doivent tous deux etre coherents avec le routage Caddy reel,
> c'est-a-dire `https://${API_DOMAIN}` et `https://${DOMAIN}` respectivement —
> **pas** `http://localhost:...`. Un decalage ici est silencieux a la CI
> (qui utilise des valeurs factices, voir `ci.yml`) et ne se voit qu'au
> premier vrai appel du navigateur en prod (page blanche ou erreur CORS).
> Revérifie ces deux secrets manuellement avant le premier déploiement sur
> le vrai domaine.

Variables **non sensibles** optionnelles (`Settings → ... → Variables`, pas
`Secrets`) : `PROJECT_NAME`, `API_PORT`, `WEB_PORT`, `BACKUP_RETENTION_DAYS`
— sinon des valeurs par defaut raisonnables sont utilisees.

`GITHUB_TOKEN` (push des images vers ghcr) est fourni automatiquement par
GitHub Actions, **aucune configuration manuelle requise**, tant que le
package reste dans le meme repo/organisation.

---

## Reverse proxy & HTTPS (Caddy)

En production, un service **Caddy** (`docker-compose.yml`, config dans
`Caddyfile`) se place devant `web` et `api` : c'est le **seul** service
expose sur le VPS (ports 80/443). `web` et `api` ne publient plus aucun
port sur l'hote — ils restent joignables uniquement via le reseau docker
interne (par Caddy, et par `deploy.sh`/`rollback.sh` via le statut de sante
Docker des conteneurs, pas via une URL locale). En dev, Caddy est absent
(`docker-compose.dev.yml` n'a pas ce service) : rien ne change pour le
hot-reload local.

### Routage : sous-domaine plutot que chemin

- `DOMAIN` (ex: `mondomaine.com`) → route vers `web`
- `API_DOMAIN` (ex: `api.mondomaine.com`) → route vers `api`

Choisi plutot qu'un routage par chemin (`mondomaine.com/api`) pour eviter
toute reecriture d'URL cote Caddy ou `basePath` cote Next.js/Express (les
routes `/health`, `/api/items`, etc. restent inchangees), et parce que
`NEXT_PUBLIC_API_URL` reste une simple base URL. Detail complet en
commentaire dans le `Caddyfile`.

### TLS automatique

Caddy obtient et renouvelle automatiquement un certificat **Let's Encrypt**
par domaine (protocole ACME, challenge HTTP-01 sur le port 80), sans aucune
action manuelle une fois le DNS correctement configure. Pre-requis :

- **DNS** : `DOMAIN` et `API_DOMAIN` doivent avoir un enregistrement **A**
  pointant vers l'IP publique du VPS, **propage** (verifie avec `dig` ou
  `nslookup`) AVANT le premier deploiement — sinon la validation ACME
  echoue (Let's Encrypt doit pouvoir joindre le VPS sur le port 80 via ce nom).
- Les certificats et l'etat interne de Caddy persistent dans les volumes
  `caddy_data`/`caddy_config` (voir `docker-compose.yml`) : ils survivent aux
  redeploiements. Ne les supprime jamais sans raison (Let's Encrypt applique
  des limites de frequence — rate limits — sur les demandes de certificat).

### Verification

- **Localement**, sans domaine reel : `docker compose up` (sans `-f
docker-compose.dev.yml`) demarre la stack complete avec Caddy, mais
  l'obtention d'un vrai certificat Let's Encrypt echouera (pas de DNS public).
  Pour verifier le routage sans deployer sur un VPS, force temporairement
  `tls internal` dans un `Caddyfile` de test (jamais dans le fichier commite,
  Caddy genere alors un certificat auto-signe via sa CA interne) et utilise
  `curl -k --resolve tondomaine:443:127.0.0.1 https://tondomaine/`.
- **Sur le vrai VPS**, une fois DNS propage : `curl https://${DOMAIN}/` et
  `curl https://${API_DOMAIN}/health` doivent repondre normalement, sans
  `-k` (certificat valide reconnu par ta machine). `deploy.sh` tente aussi
  cette verification automatiquement en best-effort a la fin d'un
  deploiement reussi (non bloquante, voir le script).

---

## Sauvegardes & restauration

### Mode par defaut : cron sur le VPS

`scripts/setup-vps.sh` installe par defaut une tache **cron quotidienne**
(3h du matin, `ENABLE_BACKUP_CRON=true` par defaut) qui execute
`scripts/backup.sh` :

- dump Postgres compresse (`pg_dump --clean --if-exists | gzip`), horodate,
  ecrit dans `BACKUP_DIR` (defaut `./backups`, ignore par git)
- **retention automatique** : supprime les dumps plus vieux que
  `BACKUP_RETENTION_DAYS` (defaut 7) a chaque execution — ne supprime
  **jamais** le dossier `backups/` lui-meme
- idempotent : rejouable sans effet de bord autre que la creation d'un
  nouveau fichier

### Mode alternatif : service docker compose

Si tu preferes tout piloter depuis les fichiers du repo plutot que par le
cron systeme du VPS (`docker-compose.backup.yml`, service `backup`) :

```bash
# Sur le VPS, desactive d'abord le cron pour eviter les doublons :
#   ENABLE_BACKUP_CRON=false sudo -E bash scripts/setup-vps.sh
docker compose -f docker-compose.yml -f docker-compose.backup.yml up -d backup
```

Ce service se connecte directement a `postgres:5432` sur le reseau docker
(pas de `docker compose exec`, pas de montage du socket docker — voir
commentaire dans `docker-compose.backup.yml` pour le raisonnement securite).
`scripts/backup.sh` detecte automatiquement dans lequel des deux contextes
il s'execute (hote ou conteneur), meme logique de retention dans les deux cas.

### Restauration

```bash
./scripts/restore.sh backups/app_db_20260101_030000.sql.gz
# demande de taper le nom exact de la base pour confirmer (operation destructrice)
./scripts/restore.sh backups/app_db_20260101_030000.sql.gz --yes   # sans confirmation (scripte uniquement)
```

⚠️ **Destructeur** : le dump est genere avec `--clean --if-exists`, donc la
restauration DROP puis RECREE les objets existants avant de reimporter les
donnees — toute donnee ecrite apres ce dump et absente du fichier est perdue.

### Stockage hors du VPS

Le dossier `backups/` reste **local au VPS par defaut** : une perte du VPS
= perte des dumps si rien d'autre n'est en place. Pour une vraie garantie de
recuperation, synchronise-le regulierement vers un stockage distant (ex.
[rclone](https://rclone.org/) vers S3/Backblaze/etc.) — voir l'exemple
commente dans `.env.example` (`BACKUP_DIR`).

---

## Premier deploiement sur un VPS neuf

1. **Provisionne le VPS** (Docker, utilisateur `deploy`, firewall) :

   ```bash
   scp scripts/setup-vps.sh deploy-tmp@<IP_VPS>:~   # ou copie/colle le contenu
   ssh root@<IP_VPS> 'bash ~/setup-vps.sh'
   ```

   Le script est idempotent (relancable sans risque) et affiche les
   prochaines etapes a la fin.

2. **Autorise la cle SSH utilisee par la CI** :

   ```bash
   ssh-copy-id -i ta_cle_ci.pub deploy@<IP_VPS>
   ```

   La cle **privee** correspondante devient le secret `SSH_KEY`.

3. **Cree le dossier de deploiement** sur le VPS (fait par `setup-vps.sh`,
   verifie que `DEPLOY_PATH` — ex: `/opt/mon-projet` — appartient bien a
   l'utilisateur `deploy`).

4. **Pointe le DNS** : cree deux enregistrements **A** (`DOMAIN` et
   `API_DOMAIN`) vers l'IP publique du VPS, et attends leur propagation
   (`dig +short mondomaine.com` doit renvoyer l'IP du VPS) — voir
   [Reverse proxy & HTTPS](#reverse-proxy--https-caddy). Sans ca, Caddy ne
   pourra pas obtenir de certificat Let's Encrypt.

5. **Renseigne tous les GitHub Secrets** listes ci-dessus (dont `DOMAIN`,
   `API_DOMAIN`, `ACME_EMAIL`, et les valeurs **coherentes avec le domaine**
   de `NEXT_PUBLIC_API_URL`/`API_CORS_ORIGIN`, voir l'encadre d'attention
   juste au-dessus).

6. **Declenche un premier deploiement** : push sur `main` (ou cree un tag
   `v1.0.0`). Le workflow `deploy.yml` :
   - construit et pousse les images
   - genere le `.env` de prod a partir des secrets, copie `docker-compose.yml`
     - `Caddyfile` + `scripts/` + `.env` sur le VPS
   - demarre postgres, **applique les migrations sur la base neuve**
     (creation des tables), puis demarre web + api
   - verifie leur sante (statut Docker), puis demarre Caddy — qui obtient
     alors les certificats Let's Encrypt (peut prendre quelques dizaines de
     secondes au tout premier deploiement)

7. **Verifie** : `https://<DOMAIN>/` doit afficher la page de demo,
   `https://<API_DOMAIN>/health` doit repondre `200` — sans avertissement de
   certificat dans le navigateur. Le cron de backup (installe par
   `setup-vps.sh`) tournera automatiquement des le lendemain 3h ; pour le
   verifier tout de suite : `ssh deploy@<IP_VPS> 'cd <DEPLOY_PATH> && ./scripts/backup.sh'`.

---

## Migrations de base de donnees

- ORM : **Prisma** (`apps/api/prisma/schema.prisma`), migrations versionnees
  dans `apps/api/prisma/migrations/`, committees dans le repo (jamais
  regenerees en CI, seulement rejouees).
- `scripts/migrate.sh` execute `prisma migrate deploy` **dans un conteneur
  jetable base sur l'image API deployee** (`docker compose run --rm api npm
run migrate:deploy`), pour garantir que le schema applique correspond
  exactement au code deploye.
- `prisma migrate deploy` est **idempotent par construction** : il ne rejoue
  jamais une migration deja appliquee et ne genere jamais de migration
  destructrice implicite. Verifie en CI (voir `ci.yml`, la commande est
  executee deux fois de suite sur une base fraiche).
- **Ordre garanti par `deploy.sh`** : migrations appliquees **avant** que
  `web`/`api` ne basculent sur les nouvelles images (jamais l'inverse).
- Modifier le schema : `apps/api/prisma/schema.prisma`, puis en local :
  ```bash
  npm run migrate:dev --workspace apps/api -- --name ma_migration
  ```
  Committe le dossier `prisma/migrations/xxxx_ma_migration/` genere.
- ⚠️ Aucune migration "down" automatique n'existe (voir `rollback.sh`) :
  une migration destructrice (colonne supprimee, etc.) reste **irreversible
  sans intervention manuelle**. Prefere des migrations additives et des
  suppressions en deux temps (deploie d'abord le code qui n'utilise plus la
  colonne, supprime la colonne dans une migration ulterieure).

---

## Health-check post-deploiement

Apres bascule de `web`/`api` sur les nouvelles images (et avant de considerer
un deploiement reussi), `deploy.sh` attend que chaque service atteigne l'etat
`healthy` — pas seulement `running`. Un conteneur peut tres bien tourner
(process vivant) tout en etant incapable de repondre correctement (base
injoignable, route cassee, etc.) : seul le `HEALTHCHECK` de chaque Dockerfile
(`apps/web/Dockerfile`, `apps/api/Dockerfile`) verifie une vraie reponse HTTP
interne (`/` pour web, `/health` pour l'API, qui teste elle-meme la connexion
DB), et c'est ce statut — pas l'etat du process — qui declenche ou non un
rollback.

### Les trois etats possibles

`docker compose ps <service> --format '{{.Health}}'` renvoie :

- **`starting`** : le `HEALTHCHECK` n'a pas encore rendu de verdict definitif
  (toujours dans sa fenetre `start_period`) → `wait_for_healthy()` (dans
  `deploy.sh`/`rollback.sh`) continue de patienter.
- **`healthy`** : succes → le script continue immediatement, sans attendre
  le reste du timeout.
- **`unhealthy`** : Docker a definitivement echoue le `HEALTHCHECK` (apres
  epuisement de ses propres `retries` internes) → `wait_for_healthy()`
  s'arrete **tout de suite** (pas la peine d'attendre le timeout global
  pour un verdict deja definitif), affiche les 20 dernieres lignes de logs
  du service (`show_diagnostics()`) et declenche le rollback automatique.

Une boucle bornee (timeout global, jamais infinie) couvre aussi le cas ou le
statut reste bloque en `starting` indefiniment (conteneur qui ne demarre
jamais). La meme logique protege l'attente de `postgres` avant les
migrations (etape 4 de `deploy.sh`).

### Parametres ajustables

Surchargeables via variable d'environnement au moment d'appeler le script
(pas dans `.env`, ce sont des reglages d'execution, pas des secrets/config
d'app) :

```bash
HEALTH_TIMEOUT_SECONDS=120 HEALTH_POLL_INTERVAL_SECONDS=3 ./scripts/deploy.sh
```

| Variable                       | Defaut | Role                                                                                        |
| ------------------------------ | ------ | ------------------------------------------------------------------------------------------- |
| `HEALTH_TIMEOUT_SECONDS`       | `60`   | Temps total maximum d'attente avant d'abandonner et de declencher un rollback (par service) |
| `HEALTH_POLL_INTERVAL_SECONDS` | `2`    | Frequence de sondage de `docker compose ps`                                                 |

Les `HEALTHCHECK` des Dockerfiles ont leurs propres parametres (`--interval`,
`--timeout`, `--retries`, `--start-period`), independants de ceux-ci :
`HEALTH_TIMEOUT_SECONDS` doit rester superieur au temps que Docker met a
statuer definitivement (`start_period` + `interval` × `retries` dans le pire
cas), sans quoi `deploy.sh` abandonnerait avant que Docker n'ait fini de
juger.

---

## Rollback

Automatique si un health-check echoue juste apres un deploiement (voir
`scripts/deploy.sh`). Manuel si besoin :

```bash
# Sur le VPS, dans DEPLOY_PATH :
./scripts/rollback.sh              # revient au tag precedent (memorise dans .deployed_tag)
./scripts/rollback.sh <TAG>        # revient explicitement a un tag donne
```

Le rollback **ne touche jamais aux migrations** (voir section precedente) :
il ne fait que rebasculer les images `web`/`api`. Si la migration deployee
n'est pas retro-compatible avec l'ancienne image, une intervention manuelle
sur le schema est necessaire. Caddy n'est pas concerne par le rollback (son
image est fixe, independante du tag applicatif) : il continue de tourner et
de router sans interruption pendant toute l'operation.

---

## Checklist — pour un nouveau projet, modifie

- [ ] `.env.example` : `PROJECT_NAME`, ports (`WEB_PORT`, `API_PORT`,
      `POSTGRES_PORT`), noms Postgres (`POSTGRES_USER`/`DB`), `WEB_IMAGE`/
      `API_IMAGE` (remplace `OWNER/REPO` par ton namespace GitHub reel)
- [ ] `docker-compose.yml` / `docker-compose.dev.yml` : noms de conteneurs
      (`container_name`, derives de `PROJECT_NAME`), ports par defaut
- [ ] `apps/api/prisma/schema.prisma` : remplace le modele `Item` par ton
      vrai schema de donnees, regenere les migrations
      (`npm run migrate:dev --workspace apps/api`)
- [ ] `apps/api/src/` : remplace `routes/items.ts` par tes vraies routes ;
      garde `routes/health.ts` tel quel (utilise par les health-checks)
- [ ] `apps/web/src/app/page.tsx` : remplace par ta vraie page d'accueil
- [ ] GitHub Secrets (voir tableau plus haut) : a recreer integralement pour
      chaque nouveau repo/projet
- [ ] `DOMAIN`, `API_DOMAIN`, `ACME_EMAIL` : domaines reels du projet (DNS a
      pointer vers le VPS avant le premier deploiement, voir [Reverse proxy
      & HTTPS](#reverse-proxy--https-caddy)) — et revalide `NEXT_PUBLIC_API_URL`/
      `API_CORS_ORIGIN` en consequence (voir l'encadre d'attention dans la
      section GitHub Secrets)
- [ ] `BACKUP_RETENTION_DAYS` : ajuste la politique de retention des backups
      si 7 jours ne convient pas a ton contexte (RGPD, volumetrie, etc.)
- [ ] `scripts/setup-vps.sh` : adapte `DEPLOY_USER`/`DEPLOY_PATH` par defaut
      si tu veux d'autres valeurs que `deploy` / `/opt/devops-template` ;
      decide si le cron de backup par defaut (`ENABLE_BACKUP_CRON`) convient
      ou si tu preferes le service compose optionnel
      (`docker-compose.backup.yml`)
- [ ] `README.md` (ce fichier) : mets a jour le nom du projet et retire cette
      checklist une fois la personnalisation terminee

---

## Limites connues / a valider manuellement

- **Premiere obtention des certificats Let's Encrypt** : verifie-la
  manuellement sur le vrai VPS au premier deploiement (`docker compose logs
caddy`) — elle depend d'un DNS deja propage (voir [Reverse proxy &
  HTTPS](#reverse-proxy--https-caddy)) et peut echouer silencieusement pour
  `deploy.sh` (verification best-effort, non bloquante). En cas d'echec :
  verifie le DNS, relance `docker compose up -d caddy`.
- **Renouvellement TLS** : gere automatiquement par Caddy (bien avant
  expiration), mais a verifier une fois sur la duree (`docker compose logs
caddy | grep renew` apres quelques semaines) plutot que de le supposer.
- **Sauvegardes stockees localement par defaut** (`./backups` sur le VPS) :
  une perte du VPS = perte des dumps si tu ne les synchronises pas vers un
  stockage distant (voir section [Sauvegardes & restauration](#sauvegardes--restauration),
  exemple `rclone` commente dans `.env.example`). Aucune synchronisation
  distante n'est activee par defaut.
- **Restauration non testee en CI** : `scripts/restore.sh` est verifie
  manuellement (voir section dediee) mais pas rejoue automatiquement en CI
  (operation destructrice, volontairement laissee hors pipeline automatique).
  Teste-la au moins une fois sur un environnement non critique avant d'en
  avoir besoin en urgence.
- **`npm audit`** peut signaler des CVE non corrigees en amont dans les
  dependances bundlees par Next.js (`sharp`/`postcss`, avis
  `GHSA-f88m-g3jw-g9cj` et `GHSA-qx2v-qp2m-jg93` au moment de la redaction de
  ce document) : verifie l'etat via `npm audit` et mets a jour `next` des
  qu'un correctif amont est publie.
- **`REGISTRY_TOKEN`** doit etre cree manuellement (PAT classique, scope
  `read:packages`) si le package ghcr est prive ; si tu rends les packages
  publics (`Package settings` sur GitHub), ce secret et l'etape `docker
login` correspondante deviennent inutiles.
- **Verifie manuellement** apres le premier deploiement : que le firewall
  (`ufw`, ports 80/443 uniquement) n'a pas bloque un acces dont tu as besoin,
  et que `NEXT_PUBLIC_API_URL`/`API_CORS_ORIGIN` correspondent bien au
  routage Caddy reel (voir l'encadre d'attention, section GitHub Secrets).
# template_DNAP
