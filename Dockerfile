# syntax=docker/dockerfile:1

# ---------- Build stage: type-check + bundle the React SPA ----------
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---------- Runtime stage: Express API + SPA + Chromium for apply runs ----------
FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production \
    PORT=8787 \
    OPENAPPLY_DB=/app/data/openapply.db \
    OPENAPPLY_CHROME_PATH=/usr/bin/chromium \
    OPENAPPLY_CHROME_NO_SANDBOX=1
WORKDIR /app

# Chromium (headless) lets the review-first apply engine fill real ATS forms.
# fonts-liberation keeps generated PDF resumes readable. tini reaps processes.
# gosu lets the entrypoint drop from root to the "node" user after fixing
# ownership of the mounted data volume.
RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium ca-certificates fonts-liberation tini gosu \
 && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY server ./server
COPY mcp ./mcp
COPY --from=build /app/dist ./dist

COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN mkdir -p /app/data/apply-shots \
 && chown -R node:node /app/data \
 && chmod +x /usr/local/bin/docker-entrypoint.sh

# The container starts as root only long enough for the entrypoint to fix the
# data volume's ownership, then runs the app as the unprivileged "node" user.
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["tini", "--", "/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "server/index.js"]
