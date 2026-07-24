# ==============================================================================
# apps/web/Dockerfile — build multi-stage Next.js (output: standalone).
#
# Contexte de build = racine du repo (comme apps/api/Dockerfile), pour les
# memes raisons de workspaces npm : `docker build -f apps/web/Dockerfile .`
#
# ⚠️ Les variables NEXT_PUBLIC_* doivent etre fournies en --build-arg : elles
# sont lues par `next build` et INLINEES en dur dans le JS envoye au
# navigateur. Les passer comme variable d'environnement au conteneur au
# demarrage n'aurait AUCUN effet (le build est deja fige). Voir
# .github/workflows/deploy.yml pour l'exemple complet en CI.
# ==============================================================================

FROM node:22.12.0-alpine3.20 AS deps
WORKDIR /workspace
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
RUN --mount=type=cache,target=/root/.npm \
    npm ci --workspace apps/web --include-workspace-root

FROM deps AS build
WORKDIR /workspace
COPY apps/web apps/web

# Declaration des build-args NEXT_PUBLIC_* : chaque nouvelle variable
# NEXT_PUBLIC_* ajoutee au projet doit etre declaree ici ET dans
# .github/workflows/deploy.yml (build-args) pour etre reellement inlinee.
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}

RUN npm run build --workspace apps/web

# ---- Stage "runtime" : ne copie QUE ce que `output: standalone` produit.
FROM node:22.12.0-alpine3.20 AS runtime
ENV NODE_ENV=production
WORKDIR /workspace

USER node

# Avec des workspaces npm, `.next/standalone` reproduit l'arborescence
# complete du monorepo depuis la racine (node_modules elagues + package.json
# + apps/web/server.js) : on le copie donc a la racine /workspace, pas dans
# apps/web, sans quoi le chemin apps/web/server.js attendu par CMD serait faux.
COPY --chown=node:node --from=build /workspace/apps/web/.next/standalone ./
COPY --chown=node:node --from=build /workspace/apps/web/.next/static ./apps/web/.next/static
COPY --chown=node:node --from=build /workspace/apps/web/public ./apps/web/public

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=5 \
    CMD node -e "fetch('http://localhost:3000/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "apps/web/server.js"]
