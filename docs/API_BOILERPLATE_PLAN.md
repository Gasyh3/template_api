# Plan — Transformation de `apps/api` en boilerplate API réutilisable

> Document produit à l'étape 1/7 (EXPLORATION & PLAN). Aucun code applicatif n'a été
> modifié. Ce fichier sert de référence aux étapes 2 à 7 suivantes.

---

## 1. Architecture actuelle de `apps/api`

```
apps/api/
├── Dockerfile                        # multi-stage (deps → build → prod-deps → runtime), non-root, HEALTHCHECK
├── eslint.config.js                  # flat config ESLint 9 + typescript-eslint
├── package.json                      # workspace npm "api", type: module (ESM)
├── tsconfig.json                     # strict, NodeNext, noUncheckedIndexedAccess
├── vitest.config.ts                  # environment: node, include src/__tests__/**
├── prisma/
│   ├── schema.prisma                 # 1 seul modèle de démo : Item
│   └── migrations/
│       ├── migration_lock.toml
│       └── 20260723180644_init/migration.sql
└── src/
    ├── app.ts                        # createApp() — factory Express, testable sans socket TCP
    ├── db.ts                         # instance PrismaClient partagée (singleton module)
    ├── index.ts                      # entrypoint : lit PORT, démarre le serveur, gère SIGTERM
    ├── routes/
    │   ├── health.ts                 # GET /health — vérifie aussi la connexion DB (SELECT 1)
    │   └── items.ts                  # GET/POST /api/items — CRUD de démo (à remplacer)
    └── __tests__/
        └── health.test.ts            # Vitest + Supertest, mock du client Prisma via vi.mock
```

Aucun dossier `src/middleware`, `src/modules`, `src/lib`, `src/config` n'existe
actuellement : tout est plat (routes directement dans `src/routes`, un seul
fichier `db.ts` pour Prisma).

---

## 2. Conventions repérées dans le repo

- **Module system** : ESM natif (`"type": "module"` + `NodeNext`) — tous les imports
  relatifs se terminent en `.js` même en TypeScript (ex. `from "./db.js"`), c'est
  la convention `NodeNext` et elle est déjà respectée partout.
- **Nommage** : fichiers en `camelCase`/court (`db.ts`, `app.ts`), routers exportés
  en `xxxRouter` (`healthRouter`, `itemsRouter`), un fichier de route = un `Router()`
  Express monté dans `app.ts`.
- **Style** : pas de classes, fonctions/const exportées directement ; commentaires
  uniquement pour expliquer un choix non trivial (le "pourquoi", jamais le "quoi") —
  très cohérent avec les instructions système de ce projet.
- **Structure des routes** : chaque route gère elle-même son statut HTTP et son
  payload JSON, pas de couche service/repository séparée pour l'instant (normal,
  vu la simplicité de la démo).
- **Gestion Prisma** : une seule instance `PrismaClient` exportée depuis `src/db.ts`,
  réutilisée partout ; log conditionné par `NODE_ENV`. Migrations versionnées et
  committées dans `prisma/migrations/`, jamais régénérées en CI (seulement rejouées
  via `prisma migrate deploy`, idempotent).
- **Format des réponses** : JSON `{ <ressource>: ... }` en succès (`{ items: [...] }`,
  `{ item: {...} }`) et `{ status, database, ... }` pour `/health` ; en erreur,
  actuellement juste `{ error: "message" }` sur `items.ts` — **pas encore de format
  d'erreur unifié à l'échelle de l'API** (un des chantiers à cadrer, voir §7/§8).
- **Config** : variables d'env lues directement via `process.env.X` au point d'usage
  (`app.ts`, `index.ts`, `db.ts`), pas de module de config centralisé/validé à ce jour.
- **Tests** : Vitest + Supertest, `createApp()` séparé de `index.ts` précisément pour
  permettre ce testing sans ouvrir de socket ; mock du module `db.ts` via `vi.mock`
  pour ne pas dépendre d'une vraie base en test unitaire (la base réelle est
  seulement utilisée en CI dans le job dédié `migrate:deploy`, pas dans `vitest run`).
- **Lint/format** : ESLint flat config (`eslint.config.js`) + `typescript-eslint`
  recommended, `no-unused-vars` avec exception `^_` ; Prettier partagé à la racine
  (`.prettierrc.json` : semi, double quotes… en fait `singleQuote: false`, virgules
  finales, `printWidth: 100`).
- **Docker** : le build s'exécute depuis la racine du repo (contexte `.`) à cause des
  npm workspaces ; 4 stages (`deps` → `build` → `prod-deps` → `runtime`), utilisateur
  non-root `node`, `HEALTHCHECK` basé sur un `fetch` Node natif (pas de `curl`/`wget`
  dans l'image).

---

## 3. Versions des dépendances clés (apps/api)

| Dépendance | Version actuelle (repo) |
|---|---|
| `express` | ^4.21.0 |
| `@prisma/client` / `prisma` | ^6.19.3 |
| `typescript` | ^5.6.2 |
| `vitest` | ^4.1.10 |
| `cors` | ^2.8.5 |
| `dotenv` | ^16.4.5 (présent en dépendance, **non utilisé actuellement** dans le code lu — ni `app.ts`, ni `index.ts`, ni `db.ts` n'appellent `dotenv.config()`) |
| `supertest` | ^7.0.0 (dev) |
| `eslint` / `typescript-eslint` | ^9.11.1 / ^8.8.0 |
| Node (runtime + Dockerfile + CI) | 22.12.0 (épinglé précisément dans `Dockerfile` et `ci.yml`, `^22.7.4` pour `@types/node`) |
| Zod | **absent** — à ajouter (imposé par les contraintes permanentes) |

Point à vérifier en étape 2+ : `dotenv` est déclaré mais semble inutilisé — soit un
reliquat à activer (charger `.env` en local hors Docker), soit à confirmer comme
mort. Docker/Compose injectent déjà les variables d'env directement donc ce n'est
pas bloquant, mais mérite clarification plutôt qu'un ajout silencieux d'appel.

---

## 4. Point d'insertion des migrations dans le flux de déploiement

Aucun changement requis ici — le flux est déjà en place et robuste, à préserver
strictement :

1. **Dev local** (`docker-compose.dev.yml`, service `api`) : au démarrage du
   conteneur, la commande exécute `npm install && npm run migrate:deploy --workspace
   apps/api && npm run dev --workspace apps/api` → les migrations en attente sont
   appliquées **avant** que `tsx watch` démarre.
2. **CI** (`.github/workflows/ci.yml`, job `api`) : contre une base Postgres éphémère,
   `prisma validate` → `migrate:deploy` (2 fois, pour prouver l'idempotence) →
   `migrate:status` (vérifie qu'aucune migration n'est en attente, donc que
   `schema.prisma` n'a pas dérivé par rapport à `prisma/migrations/`).
3. **Prod / déploiement** (`scripts/deploy.sh` → `scripts/migrate.sh`) : les migrations
   sont appliquées via un **conteneur jetable basé sur l'image API déjà construite et
   poussée** (`docker compose run --rm --no-deps api npm run migrate:deploy`), donc
   avec exactement le `schema.prisma` embarqué dans l'image déployée — **avant** la
   bascule de trafic sur les nouvelles images `web`/`api` (étape 5 avant étape 6 dans
   `deploy.sh`). Si les migrations échouent, rien n'est basculé.

→ Conséquence pour les étapes suivantes : toute nouvelle migration Prisma que
j'ajouterai (ex. table `User`, `RefreshToken`, rôles…) suivra exactement ce même
chemin sans aucune modification des scripts/CI/CD. C'est un point fort déjà acquis,
à ne pas re-router.

---

## 5. Organisation de dossiers cible proposée

```
apps/api/src/
├── app.ts                     # (existant) — montera les nouveaux routers/middlewares
├── db.ts                      # (existant, inchangé)
├── index.ts                   # (existant, inchangé)
├── config/
│   └── env.ts                 # NOUVEAU — validation Zod des variables d'env au démarrage
│                               #   (fail-fast si une var requise manque/est mal typée),
│                               #   remplace les lectures éparses de process.env.X
├── lib/
│   ├── errors.ts               # NOUVEAU — classes d'erreurs typées (AppError, NotFoundError,
│                               #   UnauthorizedError...) + format JSON d'erreur unique
│   ├── hash.ts                 # NOUVEAU — hachage/vérification des mots de passe
│   └── jwt.ts                  # NOUVEAU — signature/vérification des access & refresh tokens
├── middleware/
│   ├── errorHandler.ts         # NOUVEAU — middleware Express final, traduit AppError → JSON
│   ├── validate.ts             # NOUVEAU — wrapper Zod générique (body/query/params)
│   ├── requireAuth.ts          # NOUVEAU — vérifie l'access token, peuple req.user
│   └── requireRole.ts          # NOUVEAU — RBAC, à poser après requireAuth
├── modules/
│   ├── auth/                   # NOUVEAU — réutilisable : register/login/refresh/logout
│   │   ├── auth.routes.ts
│   │   ├── auth.service.ts
│   │   └── auth.schemas.ts     # schémas Zod (payloads d'entrée)
│   ├── users/                  # NOUVEAU — réutilisable : CRUD utilisateur + rôles
│   │   ├── users.routes.ts
│   │   ├── users.service.ts
│   │   └── users.schemas.ts
│   └── items/                  # DÉPLACÉ depuis routes/items.ts — reste la ressource DE DÉMO
│       ├── items.routes.ts
│       └── items.schemas.ts
├── routes/
│   └── health.ts               # (existant, inchangé — reste tel quel, utilisé par les health-checks)
└── __tests__/
    ├── health.test.ts          # (existant, inchangé)
    ├── auth.test.ts            # NOUVEAU
    └── items.test.ts           # NOUVEAU (déplacé/étoffé)
```

Justification de chaque ajout :
- **`config/env.ts`** : actuellement chaque fichier lit `process.env.X` directement
  avec un fallback ad hoc (`??`) ; avec l'ajout de secrets JWT, durées de token, etc.,
  il faut un point unique de validation (Zod) qui échoue au démarrage plutôt qu'au
  premier appel raté en prod. Respecte la contrainte "aucun secret en dur / tout via
  env, documenté dans `.env.example`".
- **`lib/`** : utilitaires purs, sans dépendance à Express (hash, JWT, erreurs) —
  réutilisables tels quels dans n'importe quel futur projet cloné depuis cette template.
- **`middleware/`** : couche Express (auth, validation, gestion d'erreurs) — dossier
  qui n'existe pas encore, standard pour ce type de stack, cohérent avec le style
  "un fichier = une responsabilité" déjà en place dans `routes/`.
- **`modules/`** : regroupe route + logique métier + schémas Zod par domaine plutôt
  que de tout mettre dans `routes/` à plat — nécessaire dès qu'on a plus qu'une
  ressource triviale (auth a besoin de service methods réutilisées par plusieurs
  routes : register, login, refresh, logout, revoke). `routes/` est conservé
  uniquement pour `health.ts`, qui n'a pas de "service" à part et doit rester
  facilement identifiable comme la route consommée par Docker/CI/deploy.sh.
- **`items` déplacé dans `modules/`** : simple alignement de structure avec les
  autres modules pour que la frontière "démo vs réutilisable" soit un **découpage
  de dossier explicite** (`modules/items/` vs `modules/auth/` + `modules/users/`),
  pas juste une convention documentée à se rappeler.

Cette arborescence n'est qu'une proposition : je ne créerai ces fichiers qu'aux
étapes 2+ après validation, et seulement ceux pertinents à l'étape en cours.

---

## 6. Nouvelles dépendances envisagées (versions à épingler)

Versions vérifiées sur le registre npm au moment de la rédaction (2026-07-24) :

| Paquet | Version | Type | Justification |
|---|---|---|---|
| `zod` | `^4.4.3` | dep | Validation systématique des entrées, imposée par les contraintes permanentes ; middleware `validate.ts` + schémas par module. |
| `jsonwebtoken` | `^9.0.3` | dep | Signature/vérification des access tokens (JWT courts) — bibliothèque standard, API simple, pas de dépendance native. |
| `@types/jsonwebtoken` | `^9.0.10` | devDep | Types pour `jsonwebtoken`. |
| `bcryptjs` | `^3.0.3` | dep | Hachage des mots de passe. **Choisi plutôt que `bcrypt`/`argon2`** : ces derniers ont des bindings natifs qui, sur `node:22-alpine` (musl, pas glibc), n'ont pas toujours de binaire précompilé disponible et forceraient l'ajout d'outils de build (`python3`, `make`, `g++`) dans le stage `deps` du `Dockerfile` — un changement DevOps non trivial que je préfère éviter/soumettre à validation plutôt qu'imposer. `bcryptjs` est pur JS, aucun impact sur le `Dockerfile` actuel. Point ouvert : voir §9. |
| `@types/bcryptjs` | `^3.0.0` | devDep | Types pour `bcryptjs`. |
| `helmet` | `^8.3.0` | dep | En-têtes HTTP de sécurité de base (CSP minimal, `X-Content-Type-Options`, etc.) — standard sur une API Express de prod, aucun impact DevOps (pas de nouvelle variable d'env obligatoire). |
| `express-rate-limit` | `^8.6.0` | dep | Limitation de débit sur les routes sensibles (`/auth/login`, `/auth/register`) pour limiter le brute-force — cohérent avec "mots de passe hachés, refresh tokens révocables" déjà annoncé dans les contraintes. |

Dépendances **envisagées mais volontairement écartées à ce stade**, à trancher en
étape 2+ si besoin :
- `pino`/`pino-http` (logs structurés) — actuellement l'API utilise `console.log`
  minimal et le log Prisma conditionnel ; changer de logger a un impact sur le format
  des logs consommés par `docker compose logs` (utilisé par `deploy.sh` en diagnostic)
  donc à cadrer explicitement plutôt qu'ajouter en silence.
- `argon2` — voir remarque `bcryptjs` ci-dessus ; à reconsidérer si le consultant
  préfère la robustesse d'Argon2id à la simplicité du build Docker.

Aucun ajout de dépendance ne touche `apps/web`, `docker-compose*.yml`, les
`Dockerfile` en l'état (pas de nouveau binaire externe requis), ni les workflows —
seul `apps/api/package.json` (dependencies) sera modifié aux étapes suivantes.

---

## 7. Frontière « réutilisable » vs « démo à remplacer »

**Réutilisable tel quel (bibliothèque de la template)** :
- `config/env.ts`, `lib/errors.ts`, `lib/hash.ts`, `lib/jwt.ts`
- `middleware/errorHandler.ts`, `middleware/validate.ts`, `middleware/requireAuth.ts`, `middleware/requireRole.ts`
- `modules/auth/*`, `modules/users/*`
- `routes/health.ts` (déjà réutilisable, ne change pas)
- Format d'erreur JSON unifié, convention de réponse

**Démo, à remplacer par le vrai domaine métier du projet cloné** :
- `modules/items/*` (ex-`routes/items.ts`) — reste l'exemple qui prouve le
  fonctionnement CRUD + Zod + Prisma de bout en bout, comme `Item` le fait déjà
  aujourd'hui pour Prisma seul
- Le modèle Prisma `Item` dans `schema.prisma`

Cette frontière sera rappelée explicitement dans le README (section à mettre à jour
en étape 7) avec une checklist "pour un nouveau projet, remplace : …", dans le même
esprit que la checklist DevOps déjà présente.

---

## 8. Points de vigilance / risques côté DevOps

1. **`.env.example`** : chaque nouvelle variable (secrets JWT, durées de token,
   éventuellement `BCRYPT_SALT_ROUNDS`…) devra y être documentée, ET propagée dans
   `docker-compose.dev.yml` (valeurs par défaut dev) et dans le tableau des GitHub
   Secrets du README/`deploy.yml` si elle est requise en prod — sinon `deploy.sh`
   déploierait une API qui démarre avec des secrets vides/absents. C'est un point
   de rupture silencieux identifié dans le README existant pour `NEXT_PUBLIC_API_URL`/
   `API_CORS_ORIGIN` ; le même risque existe pour tout nouveau secret JWT.
2. **`config/env.ts` fail-fast** : si je valide les variables d'env au démarrage
   (recommandé), une variable manquante fera **crasher le conteneur immédiatement**
   plutôt que de démarrer avec une valeur `undefined`. C'est voulu (meilleur que
   l'inverse) mais ça change le comportement au premier déploiement si un secret
   a été oublié dans les GitHub Secrets : `wait_for_healthy` dans `deploy.sh`
   détectera un `/health` jamais atteint → rollback automatique, ce qui est le
   comportement souhaité mais à signaler explicitement au moment de l'implémenter.
3. **Migrations additives uniquement** : le README rappelle déjà qu'il n'y a pas de
   migration "down" automatique. L'ajout des tables `User`/`RefreshToken`/rôles
   devra être purement additif (nouvelles tables), sans toucher à `Item`.
4. **Ne pas casser `health.test.ts`** : ce test mock `../db.js` — toute
   restructuration de `db.ts` (peu probable, mais à surveiller si un futur besoin
   de transaction/repository apparaît) devrait préserver cette interface de mock.
5. **`Dockerfile` inchangé si `bcryptjs` est retenu** (pas de build tools natifs à
   ajouter) — si le choix final se porte sur `bcrypt`/`argon2` à l'étape
   d'implémentation, il faudra alors modifier le stage `deps` du `Dockerfile`
   (ajout de `python3 make g++` ou équivalent Alpine) : changement DevOps à
   justifier explicitement à ce moment-là, conformément à la contrainte "ne touche
   pas à la couche DevOps sauf ajout strictement nécessaire, et explique pourquoi".
6. **CORS/format d'erreur** : introduire un `errorHandler` global централisé changera
   le format de certaines réponses d'erreur actuelles (ex. `items.ts` renvoie
   aujourd'hui `{ error: "..." }` directement dans la route) — à faire de façon
   cohérente pour ne pas casser silencieusement un consommateur (le front `apps/web`
   n'utilise actuellement que `/health` et `/api/items` en lecture, donc impact
   web limité mais à vérifier à l'étape concernée).
7. **CI inchangée a priori** : le job `api` de `ci.yml` (lint/typecheck/tests/
   migrations) continuera de fonctionner sans modification tant que les nouveaux
   fichiers respectent ESLint/TS strict déjà configurés ; seul un `DATABASE_URL`
   déjà fourni par le service Postgres éphémère est nécessaire, pas de nouveau
   secret CI à ajouter pour les tests unitaires (JWT signing ne nécessite pas de
   service externe).

---

## 9. Récapitulatif

**Ce qui existe déjà (acquis, ne sera pas retouché sauf nécessité)** :
- Monorepo npm workspaces, Express + Prisma + PostgreSQL, Docker multi-stage non-root,
  CI (lint/types/tests/migrations idempotentes) et CD (build/push ghcr.io → SSH VPS)
  entièrement fonctionnels.
- Un seul modèle Prisma (`Item`) et une seule ressource CRUD de démo (`/api/items`),
  pas d'authentification, pas de rôles, pas de validation Zod, pas de format
  d'erreur unifié, pas de module de config centralisé.

**Ce que je compte ajouter aux étapes 2 à 7 (proposition, à confirmer/ajuster par
le consultant selon le contenu réel de chaque étape à venir)** :
- Étape(s) config & fondations : `config/env.ts` (validation Zod des env vars),
  `lib/errors.ts` + `middleware/errorHandler.ts` (format d'erreur JSON unifié),
  `middleware/validate.ts`.
- Étape(s) auth : modèle Prisma `User` (+ `RefreshToken` révocable), hachage mot de
  passe (`bcryptjs`), JWT access + refresh (`jsonwebtoken`), `modules/auth/*`,
  `middleware/requireAuth.ts`.
- Étape(s) rôles/RBAC : champ(s) rôle sur `User`, `middleware/requireRole.ts`,
  `modules/users/*` (CRUD utilisateurs protégé).
- Étape(s) CRUD générique : pattern réutilisable illustré par `modules/items/*`
  (déplacé depuis `routes/items.ts`), avec validation Zod.
- Étape(s) tests & doc : tests Vitest/Supertest pour auth/rôles/CRUD, mise à jour
  README (section API, checklist "nouveau projet" côté `apps/api`), `.env.example`
  complété.

**Questions ouvertes / hypothèses à valider avant l'étape 2** :
1. `bcryptjs` (pur JS, zéro impact Dockerfile) vs `bcrypt`/`argon2` (natif, plus
   robuste/rapide, mais impose de modifier le stage `deps` du `Dockerfile`) — j'ai
   présumé `bcryptjs` par défaut pour respecter au maximum "ne touche pas à la
   couche DevOps sauf nécessité". À confirmer.
2. Refresh tokens révocables : stockage en base (table `RefreshToken` avec
   révocation par ligne, rotation à chaque refresh) présumé — à confirmer que
   c'est bien l'approche voulue plutôt qu'une blocklist en mémoire/Redis (qui
   introduirait une nouvelle dépendance d'infra non présente dans le socle DevOps
   actuel, donc écartée par défaut).
3. Rôles : modèle simple présumé (`role` enum sur `User`, ex. `USER`/`ADMIN`) plutôt
   qu'un système de permissions granulaires — à confirmer selon le niveau de
   complexité voulu pour une "template" généraliste.
4. `dotenv` (§3) : présent en dépendance mais non utilisé dans le code actuel — à
   clarifier (l'activer pour le dev hors Docker, ou le considérer comme mort) avant
   d'ajouter `config/env.ts`, pour éviter deux mécanismes de chargement d'env qui
   se chevauchent.
5. Le contenu exact de chacune des étapes 2 à 7 n'a pas été détaillé dans le
   préambule fourni pour cette session — la liste ci-dessus est ma meilleure
   inférence à partir des contraintes permanentes ("auth, rôles, CRUD générique,
   doc" mentionnés explicitement). Merci de confirmer ou ajuster le découpage
   avant que je commence l'étape 2.

Aucun fichier source n'a été modifié. Seul ce document a été créé.
