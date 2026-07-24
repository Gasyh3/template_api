# ==============================================================================
# apps/api/Dockerfile — build multi-stage : compile TS puis runtime minimal.
#
# Le build s'execute depuis la RACINE du repo (contexte = ".", voir
# docker-compose.yml / CI : `docker build -f apps/api/Dockerfile .`) car les
# workspaces npm necessitent le package.json + package-lock.json racine pour
# resoudre les dependances partagees.
# ==============================================================================

# ---- Stage "deps" : installe TOUTES les dependances (dev incluses), avec
# cache npm reutilise entre builds grace au montage BuildKit.
FROM node:22.12.0-alpine3.20 AS deps
WORKDIR /workspace
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
RUN --mount=type=cache,target=/root/.npm \
    npm ci --workspace apps/api --include-workspace-root

# ---- Stage "build" : genere le client Prisma et compile le TypeScript.
FROM deps AS build
WORKDIR /workspace
COPY apps/api apps/api
RUN npm run prisma:generate --workspace apps/api \
    && npm run build --workspace apps/api

# ---- Stage "prod-deps" : reinstalle uniquement les dependances de PRODUCTION
# (sans devDependencies) pour une image runtime la plus legere possible.
FROM node:22.12.0-alpine3.20 AS prod-deps
WORKDIR /workspace
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/api/prisma apps/api/prisma
RUN --mount=type=cache,target=/root/.npm \
    npm ci --workspace apps/api --include-workspace-root --omit=dev \
    && npm run prisma:generate --workspace apps/api

# ---- Stage "runtime" : image finale, non-root, sans devDependencies ni source TS.
FROM node:22.12.0-alpine3.20 AS runtime
ENV NODE_ENV=production
WORKDIR /workspace

# Utilisateur non-root dedie (les images node:alpine fournissent deja "node",
# on le reutilise plutot que d'en creer un nouveau).
USER node

COPY --chown=node:node --from=prod-deps /workspace/node_modules ./node_modules
COPY --chown=node:node --from=prod-deps /workspace/apps/api/node_modules ./apps/api/node_modules
COPY --chown=node:node --from=build /workspace/apps/api/dist ./apps/api/dist
COPY --chown=node:node --from=build /workspace/apps/api/prisma ./apps/api/prisma
COPY --chown=node:node apps/api/package.json ./apps/api/package.json

WORKDIR /workspace/apps/api
EXPOSE 4000

HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=5 \
    CMD node -e "fetch('http://localhost:4000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/index.js"]
