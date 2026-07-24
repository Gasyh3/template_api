# Template Pipeline DevOps — Document de référence

> Base de connaissances YonkoTech — Conseil
> Squelette DevOps réutilisable pour démarrer un nouveau projet. Ce document regroupe l'architecture cible et les trois prompts Claude Code qui ont construit la template, dans l'ordre. Il sert à **régénérer** la template de zéro, ou à la **faire évoluer** sur un projet existant.

---

## 1. À quoi sert cette template

Squelette DevOps « 100% fonctionnel » à cloner au début de chaque projet, puis à personnaliser en changeant quelques variables. Elle couvre le cycle complet : développement local, intégration continue, déploiement continu sur VPS, TLS, base de données et sauvegardes.

**Stack cible**
- **Front** : Next.js (App Router, TypeScript), image Docker `output: 'standalone'`
- **API** : Node/TypeScript séparée (Express + Prisma)
- **Base** : PostgreSQL en conteneur, volume persistant, migrations versionnées (Prisma)
- **Reverse proxy / TLS** : Caddy (Let's Encrypt automatique)
- **CI/CD** : GitHub Actions → registry `ghcr.io` → VPS Linux en SSH + docker compose
- **Sauvegardes** : `pg_dump` planifié avec rétention + restauration

**Principes**
- Aucun secret en dur (variables d'env + GitHub Secrets)
- Images de prod non-root, sans devDependencies
- Migrations avant bascule ; rollback automatique si le health-check échoue
- Tout ce qui change d'un projet à l'autre est paramétrable (noms, ports, domaines, schéma)

---

## 2. Arborescence générée

```
.
├── .github/workflows/
│   ├── ci.yml                 # lint, types, tests, migrations, build Docker, scripts+caddy
│   └── deploy.yml             # build+push ghcr.io, transfert Caddyfile, déploiement SSH
├── apps/
│   ├── api/                   # Express + Prisma (démo à remplacer)
│   │   ├── prisma/schema.prisma + migrations/
│   │   ├── src/{app,db,index}.ts, routes/, __tests__/
│   │   └── Dockerfile         # multi-stage, non-root, HEALTHCHECK
│   └── web/                   # Next.js App Router (démo à remplacer)
│       ├── src/app/{layout,page,page.test}.tsx
│       ├── next.config.js     # output: 'standalone'
│       └── Dockerfile         # multi-stage standalone, non-root, HEALTHCHECK
├── scripts/
│   ├── deploy.sh              # migrations → bascule → wait_for_healthy → rollback auto
│   ├── rollback.sh
│   ├── migrate.sh             # prisma migrate deploy (conteneur jetable, idempotent)
│   ├── backup.sh             # pg_dump horodaté + rétention
│   ├── restore.sh            # restauration avec confirmation explicite
│   └── setup-vps.sh          # Docker, user déploiement, firewall 80/443, cron backup
├── docker-compose.yml         # prod : caddy + web + api + postgres
├── docker-compose.dev.yml     # dev : hot-reload + postgres local
├── docker-compose.backup.yml  # service de backup planifié (optionnel)
├── Caddyfile                  # reverse proxy + TLS auto, paramétrable
├── .env.example / .gitignore / .dockerignore
├── Makefile                   # dev, build, test, lint, migrate, up, down, deploy, backup, restore, logs
└── README.md
```

---

## 3. Checklist « nouveau projet »

À faire à chaque clonage de la template :
- Renommer les services (compose `container_name`, images ghcr.io)
- Remplacer le schéma `prisma/schema.prisma` par le vrai modèle de données
- Remplacer les routes API et la page d'accueil web de démo
- Définir les domaines (`DOMAIN`, `API_DOMAIN`) et l'email ACME
- Créer les enregistrements DNS A (`DOMAIN` + `API_DOMAIN` → IP du VPS) **avant** le premier déploiement
- Recréer les GitHub Secrets (voir §4)
- Ajuster `setup-vps.sh` (`DEPLOY_USER`, `DEPLOY_PATH`)
- Vérifier la cohérence `NEXT_PUBLIC_API_URL` (→ `https://API_DOMAIN`) et `API_CORS_ORIGIN` (→ `https://DOMAIN`)

## 4. Variables & GitHub Secrets

**GitHub Secrets** : `SSH_HOST`, `SSH_USER`, `SSH_KEY`, `SSH_PORT` (opt.), `REGISTRY_TOKEN`, `DEPLOY_PATH`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `DATABASE_URL`, `API_CORS_ORIGIN`, `NEXT_PUBLIC_API_URL`, `DOMAIN`, `API_DOMAIN`, `ACME_EMAIL`. (`GITHUB_TOKEN` fourni automatiquement.)

**.env** : ci-dessus + `BACKUP_RETENTION_DAYS`, `BACKUP_DIR` (opt.), `HEALTH_TIMEOUT_SECONDS` (défaut 60), `HEALTH_POLL_INTERVAL_SECONDS` (défaut 2).

---

## 5. Points d'attention validés

- **`NEXT_PUBLIC_*`** : inlinées au `next build`, à passer en build-args de l'image (pas au runtime). L'URL publique de l'API change avec le reverse proxy.
- **Migrations** : `prisma migrate deploy` dans un conteneur jetable, avant la bascule ; si elles échouent, rien n'est basculé.
- **Health-check** : basé sur le statut Docker `healthy` (pas `running`), via les `HEALTHCHECK` des images. `unhealthy` → échec immédiat + diagnostic (`docker logs`) + rollback auto, sans attendre le timeout.
- **DNS/TLS** : propagation DNS à vérifier (`dig +short`) avant déploiement, sinon la validation ACME échoue. Obtention et renouvellement des certificats Let's Encrypt = seule étape non testable hors VPS réel.

---

## 6. Les trois prompts (dans l'ordre)

### Prompt 1 — Build initial de la template

```
<role>
Tu es un ingénieur DevOps senior spécialisé dans la conteneurisation et l'automatisation de déploiement d'applications Next.js et Node.js/TypeScript. Tu produis des configurations de production, testées, sécurisées et documentées, pensées pour être réutilisées telles quelles d'un projet à l'autre.
</role>

<context>
Je suis consultant et je démarre régulièrement de nouveaux projets. Le front est presque toujours Next.js (App Router, TypeScript), accompagné d'une API back séparée (Node/TypeScript) et d'une base PostgreSQL. Je veux une template DevOps « 100% fonctionnelle » que je clone au début de chaque projet et que j'adapte en changeant seulement quelques variables. La cible de déploiement est un VPS Linux (Ubuntu) accessible en SSH, sur lequel les services tournent en conteneurs Docker orchestrés par docker compose. L'intégration et le déploiement continus se font via GitHub Actions. La template doit marcher « out of the box » sur les apps de démo fournies, sans que j'aie à deviner comment câbler les morceaux entre eux.
</context>

<task>
Construis, dans le dossier courant, une template DevOps complète et fonctionnelle en architecture multi-services (front + API + base de données). Procède dans cet ordre :

1. Structure & apps de démo. Organise le dépôt en monorepo léger : apps/web (Next.js App Router + TypeScript, une page d'accueil et un appel à l'API back pour prouver la liaison), apps/api (API Node/TypeScript minimale — ex. Express ou Fastify — avec /health et une route lisant/écrivant en base). Ces apps servent uniquement à prouver que la pipeline fonctionne de bout en bout ; marque-les clairement comme « démo à remplacer » dans le README.

2. Base de données & ORM. Ajoute un service PostgreSQL dans docker compose (image épinglée, volume persistant, healthcheck, credentials via variables d'env). Intègre un ORM TypeScript (Prisma par défaut, ou Drizzle si tu le justifies) avec un schéma d'exemple, un client partagé côté API, et un système de migrations versionnées. Câble l'exécution des migrations dans le flux de déploiement (les migrations tournent avant le démarrage de l'API, de façon idempotente).

3. Conteneurisation. Pour le front Next.js : next.config.js avec output: 'standalone', et un Dockerfile multi-stage qui ne copie que .next/standalone, .next/static et public dans l'image runtime (node:22-alpine, utilisateur non-root, NODE_ENV=production, healthcheck). Pour l'API : un Dockerfile multi-stage équivalent (build TS puis runtime léger, non-root). Ajoute les .dockerignore. Écris un docker-compose.yml de prod (web + api + postgres + réseau + volumes) et un docker-compose.dev.yml (ou override) pour le dev local avec hot-reload et Postgres local.

4. Variables d'environnement Next.js. Gère explicitement la distinction entre les variables NEXT_PUBLIC_* (inlinées au moment du next build, donc à fournir comme build-args au build de l'image) et les variables runtime de l'API (injectées au démarrage du conteneur). Documente ce point, car il conditionne l'ordre build → deploy dans la CI/CD.

5. CI (GitHub Actions). Crée .github/workflows/ci.yml qui, sur chaque push et pull request : installe les dépendances, lance lint + type-check + tests sur les deux apps, vérifie le schéma/les migrations, puis build les deux images Docker pour valider. Utilise le cache des dépendances et du build Docker, et une matrice ou des jobs séparés pour web et api.

6. CD (GitHub Actions). Crée .github/workflows/deploy.yml qui, sur push vers main (ou tag v*) : build et pousse les deux images vers un registry (GitHub Container Registry ghcr.io par défaut, tags par SHA + latest), se connecte au VPS en SSH, puis exécute le script de déploiement (qui applique les migrations avant de basculer le trafic). Toutes les valeurs sensibles passent par des GitHub Secrets (SSH_HOST, SSH_USER, SSH_KEY, REGISTRY_TOKEN, DATABASE_URL, POSTGRES_PASSWORD, NEXT_PUBLIC_*, etc.).

7. Scripts de déploiement. Écris dans scripts/ des scripts bash idempotents et commentés : deploy.sh (pull des nouvelles images, exécution des migrations, docker compose up -d, health-check post-déploiement sur web ET api, rollback automatique si un health-check échoue), rollback.sh, migrate.sh (applique les migrations de façon sûre), et setup-vps.sh (provisionne un VPS neuf : Docker + compose, utilisateur de déploiement, firewall de base). Rends-les exécutables.

8. Configuration & secrets. Fournis un .env.example exhaustif et commenté (front, API, Postgres), ajoute les .env au .gitignore, et documente chaque variable ainsi que le service auquel elle appartient.

9. Qualité. Ajoute ESLint + Prettier partagés, un test d'exemple par app (ex. Vitest — la route /health de l'API et un rendu de la page web), et un Makefile (ou scripts npm racine) exposant : dev, build, test, lint, migrate, up, down, deploy, logs.

10. Documentation. Rédige un README.md en français : structure du monorepo, lancement local en une commande (avec Postgres), liste exacte des GitHub Secrets à définir, gestion des variables NEXT_PUBLIC_*, procédure de premier déploiement sur un VPS neuf (dont l'init de la base), et une checklist « Pour un nouveau projet, modifie : … » recensant tous les points de personnalisation.

Paramétrise tout ce qui change d'un projet à l'autre via des variables ou une source de vérité unique, jamais en dur dispersé. Explique chaque décision non triviale en commentaire dans le fichier concerné.
</task>

<output_format>
Produis directement les fichiers dans le dépôt. Le code est prêt pour la production : commenté, sans TODO en suspens, sans secrets en clair. À la fin, affiche l'arborescence et un récapitulatif en 4 parties : (a) lancer la stack en local, (b) GitHub Secrets à créer, (c) migrations au déploiement, (d) checklist de personnalisation. Réponds en français.
</output_format>

<constraints>
- Aucun secret en dur : tout via variables d'env ou GitHub Secrets.
- Images de prod non-root, sans devDependencies ; image Next.js exploite output: 'standalone'.
- Pas de service cloud managé propriétaire : VPS générique SSH + Docker ; Postgres en conteneur avec volume persistant.
- Migrations idempotentes, aucune destruction implicite ; déploiement échoue proprement (et rollback) si migration ou health-check échoue.
- Scripts bash : set -euo pipefail, vérification des prérequis, échec avec message clair.
- Versions épinglées (images de base, Postgres, actions GitHub, dépendances).
- Aucun morceau « à compléter plus tard » sans l'indiquer dans le README ; la template démarre telle quelle sur les apps de démo.
</constraints>

<verification>
1. docker compose -f docker-compose.dev.yml up démarre web + api + postgres ; /health répond 200, la page web consomme l'API. Teste réellement si possible.
2. Les migrations s'appliquent sur une base vierge ; deploy.sh les exécute avant la bascule.
3. Chaque secret référencé dans les workflows est documenté ; les NEXT_PUBLIC_* sont passées en build-args.
4. Aucun secret commité ; les .env sont ignorés.
5. La checklist « nouveau projet » couvre tous les points en dur (nom/port/domaine/base).
Signale toute limite à valider manuellement.
</verification>
```

---

### Prompt 2 — Reverse proxy TLS (Caddy) + Backups Postgres

```
<role>
Tu es un ingénieur DevOps senior spécialisé dans le déploiement d'applications Dockerisées sur VPS. Tu ajoutes des briques de production à une template existante sans casser ce qui fonctionne déjà, en respectant scrupuleusement les conventions du dépôt en place.
</role>

<context>
J'ai déjà une template DevOps fonctionnelle et testée : monorepo apps/web (Next.js standalone) + apps/api (Express + Prisma) + Postgres, orchestrée par docker-compose.yml (prod) et docker-compose.dev.yml (dev), avec CI/CD GitHub Actions vers un VPS en SSH, des scripts dans scripts/ (deploy.sh, rollback.sh, migrate.sh, setup-vps.sh) et un Makefile. Deux manques à combler : (1) pas de reverse proxy ni de TLS — les services sont exposés en direct, sans HTTPS ni domaine ; (2) aucune stratégie de sauvegarde Postgres, donc perte du VPS = perte des données. Je veux ajouter ces deux briques proprement, en gardant la template réutilisable.
</context>

<task>
Commence par lire le dépôt existant (docker-compose.yml, docker-compose.dev.yml, scripts/, .env.example, README.md, Makefile, workflows) pour t'aligner sur les noms de services, ports, réseaux, volumes et conventions en place. Puis ajoute les deux modules sans casser l'existant.

Module 1 — Reverse proxy + TLS automatique (Caddy)
1. Ajoute un service Caddy au docker-compose.yml de prod, devant web et api. Il expose 80 et 443 ; web et api ne sont plus exposés directement sur l'hôte (réseau interne Docker uniquement).
2. Crée un Caddyfile paramétrable via variables d'env : un domaine principal route vers web, un sous-domaine (ou chemin /api, choisis et justifie) route vers api. TLS automatique via Let's Encrypt, renouvellement géré par Caddy. Volumes persistants pour certificats et état.
3. Prévois le dev local : Caddy absent/désactivé en dev, ou HTTP local — choisis le plus simple et documente. Ne dégrade pas le dev actuel.
4. Mets à jour .env.example (DOMAIN, API_DOMAIN, ACME_EMAIL), les GitHub Secrets, et la cohérence avec NEXT_PUBLIC_API_URL et API_CORS_ORIGIN (l'URL publique de l'API change).
5. Mets à jour setup-vps.sh (firewall : 80/443, plus les ports applicatifs directs).

Module 2 — Backups Postgres automatiques
1. scripts/backup.sh : pg_dump compressé, horodaté, avec politique de rétention (garder N derniers jours) et suppression des anciens dumps.
2. Deux modes documentés : (a) service de backup planifié dans docker compose (cron/boucle, volume backups/), (b) cron sur le VPS via setup-vps.sh. Défaut raisonnable, l'autre optionnel/commenté.
3. scripts/restore.sh : restaure un dump donné, confirmation explicite (destructif), garde-fous (set -euo pipefail, vérif existence fichier).
4. Mets à jour .env.example (BACKUP_RETENTION_DAYS, chemin, bucket distant optionnel commenté), Makefile (make backup, make restore), .gitignore (ignorer backups/).

Finalisation
Mets à jour README.md : sections « Reverse proxy & HTTPS » (DNS attendu, secrets, routage) et « Sauvegardes & restauration » (mode par défaut, rétention, restauration), et complète la checklist « nouveau projet ». Mets à jour la CI si un lint/validation du Caddyfile ou des scripts est pertinent.
</task>

<output_format>
Modifie/crée directement les fichiers. Préserve le style et les conventions existants. À la fin : (a) fichiers créés/modifiés, (b) nouvelles variables et secrets, (c) configuration DNS, (d) comment tester localement et vérifier backup/restauration. Réponds en français.
</output_format>

<constraints>
- Ne casse rien : npm run dev, la CI, deploy.sh et le rollback continuent de fonctionner.
- Aucun secret en dur : domaines, email ACME, credentials de backup via variables/GitHub Secrets.
- En prod, web et api ne sont plus publiés sur l'hôte : seul Caddy expose 80/443.
- Scripts bash : set -euo pipefail, prérequis vérifiés, échec clair ; restore.sh exige une confirmation explicite.
- Versions épinglées (image Caddy, image de backup).
- backup.sh et rétention idempotents ; ne jamais supprimer le dossier de sauvegarde lui-même.
- Cohérent avec le flux existant : migrations avant bascule ; Caddy n'empêche pas le rollback.
</constraints>

<verification>
1. docker compose -f docker-compose.dev.yml up fonctionne à l'identique (dev non dégradé).
2. La prod démarre avec Caddy devant ; web et api injoignables en direct sur l'hôte ; routage correct (teste en HTTP local si Let's Encrypt indisponible hors VPS, explique la vérif sur le vrai domaine).
3. backup.sh produit un dump restaurable : backup → modif/suppr donnée → restore.sh → donnée revenue.
4. La rétention supprime les vieux dumps sans toucher aux récents.
5. deploy.sh + rollback fonctionnent avec Caddy en place.
6. Aucun secret commité ; backups/ ignoré.
Signale les étapes à valider manuellement sur le vrai VPS (DNS, certificats).
</verification>
```

---

### Prompt 3 — Correctif : health-check basé sur le statut `healthy`

```
<role>
Tu es un ingénieur DevOps senior. Tu appliques un correctif précis et minimal à un flux de déploiement Docker existant, sans modifier ce qui n'est pas concerné.
</role>

<context>
Ma template DevOps (Next.js web + Express/Prisma api + Postgres, Caddy en reverse proxy TLS, backups Postgres) est fonctionnelle. Depuis l'ajout de Caddy, web et api ne sont plus publiés sur l'hôte, donc deploy.sh a basculé son health-check post-déploiement d'un curl applicatif vers une simple vérification du statut Docker running. Problème : un conteneur peut être running alors que l'app ne répond pas (crash, base injoignable). Le rollback automatique risque de ne pas se déclencher. Mes Dockerfiles web et api définissent déjà une directive HEALTHCHECK, donc Docker connaît déjà l'état réel de santé — il suffit de l'exploiter.
</context>

<task>
Commence par lire scripts/deploy.sh, scripts/rollback.sh, les Dockerfile de apps/web et apps/api, et docker-compose.yml, pour voir comment health-check et rollback sont câblés et confirmer la présence des HEALTHCHECK.

1. Vérifie/renforce les HEALTHCHECK (web et api) : chacun teste que l'app répond vraiment (requête HTTP interne sur /health pour l'API, route/asset pour le web), avec --interval, --timeout, --retries et surtout --start-period raisonnables (temps de démarrage + migrations côté API). Assure-toi que l'outil du healthcheck est présent dans l'image runtime (wget/curl s'il est là, sinon check via node).
2. Remplace dans deploy.sh la vérification running par une vérification du statut healthy : après la bascule, attends que web et api atteignent healthy via docker inspect --format '{{.State.Health.Status}}' (ou docker compose ps). Boucle d'attente avec timeout global et intervalle de polling ; distingue starting, healthy, unhealthy. unhealthy ou timeout sans healthy → déploiement échoué.
3. Déclenche le rollback existant comme aujourd'hui en cas d'échec — réutilise la logique, ne la réécris pas. Vérifie la cohérence de rollback.sh (garde la correction du bug ] déjà appliquée).
4. Messages & logs : en cas d'échec, affiche quel service est resté unhealthy/starting + un extrait de docker logs du service fautif.
5. Mets à jour README.md (section health-check) : validation post-déploiement basée sur healthy, paramètres de timeout ajustables.
</task>

<output_format>
Modifie directement les fichiers concernés, style et conventions préservés. Ne touche à rien hors périmètre health-check/rollback/Dockerfiles/README. À la fin : fichiers modifiés, diff conceptuel avant/après du health-check, paramètres de timeout par défaut. Réponds en français.
</output_format>

<constraints>
- Correctif minimal : rien hors health-check/rollback/HEALTHCHECK.
- Aucun nouveau port exposé sur l'hôte : check via l'état de santé Docker (ou réseau interne), Caddy reste seul à publier 80/443.
- --start-period assez long pour couvrir le démarrage de l'API après migrations, sans ralentir inutilement.
- Scripts bash : set -euo pipefail, échec clair, timeout global (pas de boucle infinie).
- Ne dégrade pas le dev.
</constraints>

<verification>
1. Build + démarrage : docker inspect renvoie healthy pour web et api.
2. Cas nominal : deploy.sh sur images saines passe le health-check, pas de rollback.
3. Cas dégradé : app qui démarre mais reste unhealthy (API vers DB injoignable, ou /health cassé) → deploy.sh détecte le non-healthy, échoue, déclenche le rollback. Test central.
4. Le timeout global fonctionne (pas de boucle infinie si un conteneur reste en starting).
5. bash -n sur les scripts et docker compose config restent verts ; dev fonctionnel.
Signale toute limite résiduelle.
</verification>
```

---

## 7. Réglages par défaut retenus

`HEALTH_TIMEOUT_SECONDS=60`, `HEALTH_POLL_INTERVAL_SECONDS=2` (surchargeables par variable d'env). Note : sur l'étape de bascule web+api, `depends_on: condition: service_healthy` absorbe l'essentiel de l'attente ; `HEALTH_TIMEOUT_SECONDS` a un effet plus visible sur l'attente de Postgres. Un réglage très bas ne raccourcira pas la bascule mais le comportement reste borné (pas de blocage).

---

## 8. Limite résiduelle

Obtention effective des certificats Let's Encrypt et renouvellement TLS dans la durée : dépendent de la propagation DNS réelle, non testables hors VPS de production. Vérifier le DNS (`dig +short`) avant tout premier déploiement.