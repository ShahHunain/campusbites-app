# ---- Stage 1: build the static site ----
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---- Stage 2: serve it with nginx (runs as a non-root user, listens on 8080) ----
# stable-alpine follows the current nginx stable release, so image scans stay clean
FROM nginxinc/nginx-unprivileged:stable-alpine AS runtime
USER root
RUN apk upgrade --no-cache
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
USER 101
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -qO- http://localhost:8080/ > /dev/null || exit 1