# template_api — Boilerplate API Node/TypeScript (auth, roles, CRUD, doc) sur socle DevOps

`template_api` est la **couche API** d'une bibliotheque de templates
YonkoTech construite en couches successives, chaque brique devenant a son
tour une template :

```
template_devops   (socle infra — Docker, Caddy, CI/CD, PostgreSQL, deploiement VPS)
      │  « Use this template »
      ▼
template_api      (CE REPO — ajoute une couche API reutilisable par-dessus le socle)
      │  « Use this template »
      ▼
ERP, dashboard admin, e-commerce…   (vrais projets, generes a partir de template_api)
```

Concretement, `template_api` part d'une copie de `template_devops` et
transforme `apps/api` (a l'origine une API de demo minimale) en un
**boilerplate API de production complet et reutilisable tel quel** :

- **Authentification JWT** — inscription, connexion, refresh tokens
  revocables avec rotation, deconnexion, profil courant (`POST/GET /api/auth/*`)
- **Roles & permissions** — middleware `requireRole`, extensible a de
  nouveaux roles sans reecriture
- **Factory CRUD generique** (`src/lib/crud/`) — genere les 5 endpoints
  standards (liste paginee/filtree/triee, get, create, update, delete) pour
  n'importe quel modele Prisma, a partir d'une config declarative
- **Documentation OpenAPI auto-generee** — `GET /api/docs` (Swagger UI) et
  `GET /api/openapi.json`, derivee des memes schemas Zod que la validation
  reellement executee (la doc ne peut pas silencieusement diverger du code)
- **Socle robustesse** — gestion d'erreurs et logs centralises, validation
  Zod systematique, rate-limit sur les routes d'auth, configuration par
  variables d'env validees au demarrage (fail-fast)

Tout cela s'appuie sur le **socle DevOps herite de `template_devops`**,
laisse intact et pleinement fonctionnel : monorepo `apps/web` (Next.js) +
`apps/api` (Express + Prisma) + PostgreSQL, conteneurise avec Docker,
orchestre par `docker compose`, deploye sur un **VPS Linux generique en
SSH** (aucun service cloud proprietaire requis), avec CI/CD via **GitHub
Actions**. Voir [Structure du monorepo](#structure-du-monorepo) pour le
detail de ce qui vient de chaque couche, et
[API — authentification, roles, CRUD generique et documentation](#api--authentification-roles-crud-generique-et-documentation-appsapi)
pour le detail du boilerplate applicatif.

> ⚠️ **Reutilisable vs demo, a ne pas confondre :**
> `apps/web` est une demo jetable **entiere** (a remplacer). Dans `apps/api`,
> seuls le module `modules/items/`, le modele Prisma `Item` et la route
> `DELETE /api/items/:id` (exemple d'usage de `requireRole`) sont une demo —
> tout le reste (`config/`, `lib/`, `middleware/`, `modules/auth/`,
> `routes/health.ts`) est le boilerplate reutilisable tel quel. Voir la
> section API ci-dessous pour le detail complet et le guide « pour un
> nouveau projet ».

`template_api` est lui-meme concu pour etre utilise comme template GitHub
(« Use this template ») au demarrage d'un nouveau projet — voir la
[Checklist — pour un nouveau projet, modifie](#checklist--pour-un-nouveau-projet-modifie)
en fin de document et les guides pas a pas de la section API (ajouter une
ressource CRUD, un role, un endpoint protege).

---

## Sommaire

1. [Structure du monorepo](#structure-du-monorepo)
2. [Prerequis](#prerequis)
3. [Lancement local (une commande)](#lancement-local-une-commande)
4. [API — authentification, roles, CRUD generique et documentation](#api--authentification-roles-crud-generique-et-documentation-appsapi)
5. [Variables d'environnement](#variables-denvironnement)
6. [Variables `NEXT_PUBLIC_*` — a lire avant de toucher a la CI/CD](#variables-next_public_--a-lire-avant-de-toucher-a-la-cicd)
7. [Qualite : lint, tests, Makefile](#qualite--lint-tests-makefile)
8. [CI (integration continue)](#ci-integration-continue)
9. [CD (deploiement continu) et GitHub Secrets](#cd-deploiement-continu-et-github-secrets)
10. [Reverse proxy & HTTPS (Caddy)](#reverse-proxy--https-caddy)
11. [Sauvegardes & restauration](#sauvegardes--restauration)
12. [Premier deploiement sur un VPS neuf](#premier-deploiement-sur-un-vps-neuf)
13. [Migrations de base de donnees](#migrations-de-base-de-donnees)
14. [Health-check post-deploiement](#health-check-post-deploiement)
15. [Rollback](#rollback)
16. [Checklist — pour un nouveau projet, modifie](#checklist--pour-un-nouveau-projet-modifie)
17. [Limites connues / a valider manuellement](#limites-connues--a-valider-manuellement)

---

## Structure du monorepo

```
.
├── apps/
│   ├── web/                 # Next.js App Router (demo, a remplacer)
│   │   ├── src/app/         # pages, layout
│   │   ├── Dockerfile       # build multi-stage, output: standalone
│   │   └── next.config.js
│   └── api/                 # Express + Prisma — socle REUTILISABLE + demo (voir section API)
│       ├── src/
│       │   ├── config/env.ts        # validation Zod des variables d'env (fail-fast)
│       │   ├── lib/                 # errors, logger, jwt, password, asyncHandler,
│       │   │                        #   crud/ (factory CRUD), openapi/ (doc auto-generee)
│       │   ├── middleware/          # authenticate, requireRole, validate, rateLimit,
│       │   │                        #   errorHandler, notFound, requestLogger
│       │   ├── modules/
│       │   │   ├── auth/            # REUTILISABLE : register/login/refresh/logout/me
│       │   │   └── items/           # DEMO A REMPLACER : consomme lib/crud sur `Item`
│       │   ├── routes/health.ts     # utilise par les health-checks, ne pas toucher
│       │   └── __tests__/           # Vitest (unitaires + integration, voir section API)
│       ├── prisma/          # schema.prisma + migrations versionnees + seed.ts (admin)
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

Tout ce qui est en dehors de `apps/api/src/` — `scripts/`, les workflows
`.github/workflows/`, les `docker-compose*.yml`, le `Caddyfile`, le
`Makefile` — est le **socle herite de `template_devops`**, inchange par
`template_api` (voir l'intro). Le boilerplate applicatif ajoute par
`template_api` vit entierement dans `apps/api/src/` (detail complet section
[API](#api--authentification-roles-crud-generique-et-documentation-appsapi)).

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
# {"data":[...],"meta":{"page":1,"pageSize":20,"total":0,"totalPages":0}}
```

---

## API — authentification, roles, CRUD generique et documentation (apps/api)

`apps/api` fournit un socle applicatif de production, construit en couches
sur le socle DevOps (Express + Prisma + PostgreSQL) : chaque brique ci-dessous
est pensee pour etre reutilisee telle quelle dans un nouveau projet.

### Vue d'ensemble : reutilisable vs demo

| Reutilisable (garde tel quel) | Demo (a remplacer) |
| --- | --- |
| `src/config/env.ts` — validation Zod des variables d'env (fail-fast) | `src/modules/items/` — module CRUD d'exemple |
| `src/lib/errors.ts`, `lib/logger.ts` — erreurs typees + logs structures | `prisma/schema.prisma` — modele `Item` |
| `src/lib/jwt.ts`, `lib/password.ts` — signature JWT, hachage bcryptjs | La route `DELETE /api/items/:id` admin-only (exemple de `requireRole`) |
| `src/lib/crud/` — **factory CRUD generique** (voir plus bas) | |
| `src/lib/openapi/` — registre + generation OpenAPI | |
| `src/middleware/` — `authenticate`, `requireRole`, `validate`, `rateLimit`, `errorHandler`, `notFound`, `requestLogger` | |
| `src/modules/auth/` — inscription, connexion, rotation/revocation des refresh tokens, profil | |
| `src/routes/health.ts` — **ne jamais toucher**, consomme par les health-checks Docker/CI/`deploy.sh` | |
| `prisma/seed.ts` — creation d'admin idempotente | |

Le format de reponse d'erreur `{ error: { code, message, details? } }` (via
`middleware/errorHandler.ts`) et le format de reponse de liste paginee
`{ data: [...], meta: { page, pageSize, total, totalPages } }` (via
`lib/crud/createCrudRouter.ts`) sont les **DEUX conventions** que tout code
ajoute a l'API doit respecter.

### Variables d'environnement de l'API

En plus de `DATABASE_URL`, `PORT`/`API_PORT`, `NODE_ENV` et `API_CORS_ORIGIN`
(deja documentees section [Variables d'environnement](#variables-denvironnement)),
`apps/api` consomme (voir `.env.example` pour les commentaires complets) :

| Variable | Defaut | Obligatoire en prod ? |
| --- | --- | --- |
| `JWT_ACCESS_SECRET` | _aucun_ | **OUI des que l'auth est utilisee** — ≥32 caracteres, genere via `openssl rand -base64 48`. Optionnelle au DEMARRAGE (l'API boote et `/health` reste vert sans elle, voir `config/env.ts`), mais `POST /api/auth/register\|login\|refresh` echouent explicitement sans elle. **A definir en GitHub Secret / variable VPS avant toute mise en prod avec l'auth activee.** |
| `JWT_REFRESH_SECRET` | _aucun_ | Idem, secret **distinct** de `JWT_ACCESS_SECRET` (rotation independante). |
| `JWT_ACCESS_TTL` | `15m` | Non | 
| `JWT_REFRESH_TTL` | `7d` | Non |
| `BCRYPT_ROUNDS` | `12` | Non |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Non |
| `RATE_LIMIT_MAX` | `100` | Non |
| `ENABLE_DOCS` | actif hors prod, **desactive en prod** si non defini | Non — decommente `ENABLE_DOCS=true` pour exposer volontairement `/api/docs` en prod |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | _aucun_ | Non (consommees uniquement par `prisma/seed.ts`, jamais par l'API elle-meme) |

> ⚠️ **Point de vigilance avant toute mise en production avec l'auth
> activee** : `docker-compose.yml` de prod ne definit **pas encore**
> `JWT_ACCESS_SECRET`/`JWT_REFRESH_SECRET` par defaut (choix de l'etape 3 du
> boilerplate, pour ne jamais casser un deploiement existant qui n'utilise
> pas encore l'auth). Avant de deployer une version qui utilise
> `/api/auth/*`, ajoute ces deux variables au `.env` de prod (ou aux GitHub
> Secrets + a la generation du `.env` dans `deploy.yml`, meme mecanisme que
> `DATABASE_URL`/`POSTGRES_PASSWORD`), avec des valeurs ≥32 caracteres,
> **differentes entre elles et differentes de tout exemple de ce document**.

### Demarrer en developpement

Identique au [Lancement local](#lancement-local-une-commande) du socle
DevOps : `npm run dev` demarre postgres + api + web et applique les
migrations en attente automatiquement. Cote API specifiquement :

```bash
curl http://localhost:4000/health              # health-check (verifie aussi la DB)
curl http://localhost:4000/api/docs             # Swagger UI (voir plus bas)
curl http://localhost:4000/api/openapi.json      # spec OpenAPI brute
```

Sans `JWT_ACCESS_SECRET`/`JWT_REFRESH_SECRET` dans l'environnement, l'API
demarre quand meme (`/health` OK) mais `/api/auth/register|login|refresh`
repondent une erreur 500 claire — ajoute ces deux variables a un `.env`
local (copie de `.env.example`) des que tu veux exercer l'auth en dev.

### Creer un compte administrateur

`register` (`POST /api/auth/register`) cree toujours un compte `role=user` —
**aucun endpoint HTTP** ne permet de creer ou promouvoir un admin (choix de
securite assume). Le seul moyen fourni est le script de seed, idempotent
(upsert par email) :

```bash
# Definit ADMIN_EMAIL / ADMIN_PASSWORD dans l'environnement ou .env, puis :
npm run create-admin --workspace apps/api
# equivalent, convention Prisma standard :
npx prisma db seed --workspace apps/api
```

Aucun mot de passe en dur : `ADMIN_EMAIL`/`ADMIN_PASSWORD` viennent de
l'environnement (voir `.env.example`), jamais commit. Rejouer le script avec
un `ADMIN_PASSWORD` different met a jour le mot de passe du compte existant
(rotation possible sans y toucher a la main en base).

### Tester

```bash
npm run test --workspace apps/api
```

Deux categories de tests dans `src/__tests__/` :

- **Unitaires** (`health.test.ts`) : le client Prisma est mocke
  (`vi.mock("../db.js")`), tournent **sans base reelle**, toujours actifs.
- **Integration** (`auth.test.ts`, `items.test.ts`) : utilisent la VRAIE
  base (`db.ts` non mocke) au travers de `createApp()` + Supertest — parcours
  complets (register→login→route protegee, refresh + revocation, cycle CRUD
  items, 401/403/400/404). Ils ont besoin :
  1. d'un **Postgres reel joignable via `DATABASE_URL`, avec les migrations
     deja appliquees** (`npm run migrate:deploy --workspace apps/api`) ;
  2. de `JWT_ACCESS_SECRET`/`JWT_REFRESH_SECRET` definis (l'auth doit pouvoir
     signer de vrais tokens).

  Si l'un des deux manque (typiquement `npm test` en local sans Docker), ces
  suites se **skippent proprement** (`describe.skipIf`, voir
  `__tests__/helpers/testEnv.ts`) — seule la suite unitaire tourne alors, le
  resultat global reste **vert**.

  Pour les executer reellement en local :

  ```bash
  # Un Postgres jetable quelconque, migrations appliquees :
  export DATABASE_URL="postgresql://user:pass@localhost:5432/test_db?schema=public"
  export JWT_ACCESS_SECRET="un-secret-de-test-d-au-moins-32-caracteres"
  export JWT_REFRESH_SECRET="un-autre-secret-de-test-different-du-premier"
  npm run migrate:deploy --workspace apps/api
  npm run test --workspace apps/api
  ```

  Entre chaque test, `resetDatabase()` vide les tables (`users`,
  `refresh_tokens`, `items`) pour l'isolation. Les fichiers de test
  s'executent **sequentiellement** (`fileParallelism: false` dans
  `vitest.config.ts`) car ils partagent cette meme base — un parallelisme
  entre fichiers ferait qu'un fichier viderait les donnees en cours
  d'utilisation par un autre.

### Documentation Swagger / OpenAPI

- **UI interactive** : `GET /api/docs`
- **Spec brute (JSON)** : `GET /api/openapi.json`

Generee automatiquement a partir des schemas Zod **reellement utilises par
les routes** (`@asteasolutions/zod-to-openapi`, voir `src/lib/openapi/`) :
`modules/auth/auth.schemas.ts`, `modules/items/items.schemas.ts` et
`modules/items/items.config.ts` (whitelists de la liste paginee) sont
importes tels quels — la doc ne peut donc pas silencieusement diverger de la
validation reellement executee. Desactivable via `ENABLE_DOCS` (voir tableau
des variables plus haut).

### Liste complete des endpoints

| Methode | Chemin | Protection |
| --- | --- | --- |
| GET | `/health` | aucune (health-check) |
| POST | `/api/auth/register` | aucune, rate-limitee |
| POST | `/api/auth/login` | aucune, rate-limitee |
| POST | `/api/auth/refresh` | aucune (refresh token dans le body), rate-limitee |
| POST | `/api/auth/logout` | aucune (refresh token dans le body), idempotente |
| GET | `/api/auth/me` | `authenticate` (Bearer access token) |
| GET | `/api/items` | aucune — liste paginee + filtre `label` + tri `label`/`createdAt` |
| GET | `/api/items/:id` | aucune |
| POST | `/api/items` | aucune |
| PATCH | `/api/items/:id` | aucune (mise a jour partielle) |
| DELETE | `/api/items/:id` | `authenticate` + `requireRole(Role.admin)` |
| GET | `/api/openapi.json` | aucune, desactivable via `ENABLE_DOCS` |
| GET | `/api/docs` | aucune, desactivable via `ENABLE_DOCS` |

### Pour un nouveau projet : ajouter une ressource CRUD

`items` (module + modele `Item`) est l'exemple vivant a suivre. Pour une
nouvelle ressource `widget` :

1. **Modele Prisma** : ajoute `model Widget { ... }` a `prisma/schema.prisma`,
   puis `npm run migrate:dev --workspace apps/api -- --name add_widget` et
   committe le dossier de migration genere.
2. **Schemas Zod** (`modules/widgets/widgets.schemas.ts`) : `createWidgetSchema`,
   `updateWidgetSchema` (= `createWidgetSchema.partial()`, voir la
   justification PATCH vs PUT dans `lib/crud/createCrudRouter.ts`), et un
   schema pour l'id (`z.uuid()` ou equivalent).
3. **Config partagee** (`modules/widgets/widgets.config.ts`, sur le modele de
   `items.config.ts`) : `filterableFields`, `sortableFields`, `defaultSort`,
   `pageSize` — reutilisee a la fois par le routeur ET par la doc OpenAPI.
4. **Routeur** (`modules/widgets/widgets.routes.ts`) : appelle
   `createCrudRouter({ delegate: prisma.widget, createSchema, updateSchema,
   idSchema, toWhereUnique: (id) => ({ id }), ...config })` — voir le
   mini-exemple deja commente en tete de `lib/crud/createCrudRouter.ts`.
   Protege une action au besoin via `middlewares: { delete: [authenticate,
   requireRole(Role.admin)] }` (ou tout autre role).
5. **Montage** dans `src/app.ts` : `app.use("/api", widgetsRouter)`.
6. **Doc OpenAPI** (`src/lib/openapi/document.ts`) : copie le bloc « ITEMS
   (ressource DEMO) » en l'adaptant a `widgets` (memes schemas et config qu'aux
   etapes 2-3, voir le commentaire « COMMENT AJOUTER UNE NOUVELLE RESSOURCE »
   en tete de ce fichier) — 5 `registerPath()`, aucune modification de
   `registry.ts`/`schemas.ts` necessaire sauf nouveau schema de reponse partage.

### Pour un nouveau projet : ajouter un role

1. Etends `enum Role` dans `prisma/schema.prisma` (ex. ajoute `editor`), puis
   genere la migration (`npm run migrate:dev --workspace apps/api -- --name
   add_editor_role`).
2. Utilise-le immediatement via `requireRole(Role.editor)` (ou combine
   `requireRole(Role.admin, Role.editor)`) — **aucune modification** de
   `middleware/requireRole.ts` n'est necessaire, il n'a aucun role en dur.
3. Pour un besoin de permissions plus fines qu'un simple role (ex. « peut
   supprimer MAIS pas creer »), voir le commentaire dans
   `lib/crud/types.ts`/`middleware/requireRole.ts` qui documente la voie
   d'evolution vers une table `role -> permissions[]` + `requirePermission(...)`
   (non implementee, volontairement, pour rester simple par defaut).

### Pour un nouveau projet : ajouter un endpoint protege

```ts
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/requireRole.js";
import { Role } from "@prisma/client";

router.post(
  "/ma-route-sensible",
  authenticate,                 // 401 si pas de token / token invalide
  requireRole(Role.admin),      // 403 si role insuffisant (optionnel)
  validate({ body: monSchema }), // 400 si body invalide
  asyncHandler(async (req, res) => {
    // req.user.id / req.user.role disponibles et types (voir types/express.d.ts)
  }),
);
```

L'ordre (`authenticate` → `requireRole` → `validate` → handler) est celui
utilise partout dans le code existant (voir `modules/items/items.routes.ts`).

---

## Variables d'environnement

Toutes les variables sont documentees et commentees dans **[`.env.example`](.env.example)**,
organisees par service (projet, Postgres, API, Web, images/registry, deploiement).
Le detail des variables propres a la couche applicative de l'API (JWT,
bcrypt, rate-limit, doc Swagger, admin) est deja couvert plus haut, section
[Variables d'environnement de l'API](#variables-denvironnement-de-lapi).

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

- **API** : ESLint (flat config) + Vitest + Supertest — tests unitaires
  (`health.test.ts`, base mockee) ET tests d'integration (`auth.test.ts`,
  `items.test.ts`, vraie base — voir [Tester](#tester) pour les prerequis).
- **Web** : `eslint-config-next` + Vitest + Testing Library (`src/app/page.test.tsx`).
- **Formatage** : Prettier partage a la racine (`npm run format`).

---

## CI (integration continue)

`.github/workflows/ci.yml` s'execute sur chaque push et pull request. Trois
groupes de jobs :

1. **`api`** : lint, type-check, `prisma validate`, puis applique les
   migrations sur une **base Postgres ephemere** (service GitHub Actions) —
   deux fois de suite, pour prouver leur idempotence — verifie qu'aucune
   migration n'est en attente (`prisma migrate status`), **puis** lance les
   tests (unitaires + integration, voir [Tester](#tester)) contre cette meme
   base **deja migree**. Le job definit aussi deux secrets JWT de test
   (valeurs jetables, jamais des GitHub Secrets, meme esprit que
   `ci_user`/`ci_password`) pour que les tests d'integration d'auth puissent
   reellement signer des tokens.
   > Les migrations sont volontairement executees **avant** les tests
   > (reordonnancement introduit a l'etape 7 du boilerplate) : les tests
   > d'integration font de vraies requetes Prisma et ont besoin que le
   > schema existe deja. Le service Postgres existait deja dans ce job ; ce
   > reordonnancement est la seule modification apportee a `ci.yml`.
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
- **Seed optionnel** (`apps/api/prisma/seed.ts`) : non appele par
  `migrate.sh`/`deploy.sh`/le Dockerfile — a executer manuellement une seule
  fois par environnement ou un compte admin est necessaire (voir
  [Creer un compte administrateur](#creer-un-compte-administrateur)).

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
      vrai schema de donnees (garde `User`/`RefreshToken`/`Role`, reutilisables),
      regenere les migrations (`npm run migrate:dev --workspace apps/api`)
- [ ] `apps/api/src/modules/items/` : remplace par tes vraies ressources —
      voir [Ajouter une ressource CRUD](#pour-un-nouveau-projet--ajouter-une-ressource-crud) ;
      garde `modules/auth/`, `lib/`, `middleware/`, `config/`, `routes/health.ts`
      tels quels (reutilisables, voir la section [API](#api--authentification-roles-crud-generique-et-documentation-appsapi))
- [ ] `apps/api` : genere et definis `JWT_ACCESS_SECRET`/`JWT_REFRESH_SECRET`
      (≥32 caracteres, distincts) avant toute mise en prod avec l'auth
      active — voir l'encadre de vigilance section [Variables d'environnement de l'API](#variables-denvironnement-de-lapi)
- [ ] `apps/web/src/app/page.tsx` : remplace par ta vraie page d'accueil
- [ ] GitHub Secrets (voir tableau plus haut) : a recreer integralement pour
      chaque nouveau repo/projet — ajoute `JWT_ACCESS_SECRET`/`JWT_REFRESH_SECRET`
      si tu geres les secrets applicatifs de l'API par le meme mecanisme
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
- **`JWT_ACCESS_SECRET`/`JWT_REFRESH_SECRET` non definies par defaut en
  prod** (`docker-compose.yml`) : l'API demarre et `/health` reste vert sans
  elles, mais `/api/auth/*` echoue tant qu'elles ne sont pas ajoutees au
  `.env`/GitHub Secrets de prod (voir l'encadre de vigilance section
  [Variables d'environnement de l'API](#variables-denvironnement-de-lapi)).
  Choix assume pour ne jamais casser un deploiement existant qui n'utilise
  pas encore l'auth — a **valider manuellement avant toute mise en prod
  avec l'auth activee**.
- **`ENABLE_DOCS`** est desactivee par defaut en production (voir
  [Documentation Swagger / OpenAPI](#documentation-swagger--openapi)) : `/api/docs`/`/api/openapi.json`
  renverront 404 tant que la variable n'est pas explicitement mise a `true`
  — comportement voulu, a valider si tu veux exposer la doc en prod.
- **`package.json#prisma` (bloc `seed`)** : Prisma signale ce format comme
  deprecie a partir de Prisma 7 (migration recommandee vers un fichier
  `prisma.config.ts`) — non bloquant a ce jour (Prisma 6.x utilise), a
  surveiller lors d'une future montee de version de `prisma`/`@prisma/client`.
- **429 (rate-limit) non couvert par les tests automatises** (`auth.test.ts`) :
  declencher reellement `RATE_LIMIT_MAX` (100 par defaut) couterait ~100
  requetes par run de test ; verifie manuellement si besoin en abaissant
  temporairement `RATE_LIMIT_MAX` (voir smoke-test dans l'historique des
  etapes du boilerplate, ou reproduis avec `for i in $(seq 1 105); do curl
  -s -o /dev/null -w "%{http_code}\n" -X POST .../api/auth/login ...; done`).
