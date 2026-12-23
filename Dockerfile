# The catalogue as static files, served by a small web server on port 8080. It serves only the app:
# a reverse proxy in front passes /api/v2 to Vikunja (see deploy/Caddyfile.example).

# The build's output is the same for every processor, so it runs on the builder's own.
FROM --platform=$BUILDPLATFORM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json vite.config.ts index.html ./
COPY public ./public
COPY src ./src
RUN npm run build

FROM caddy:2.11-alpine
COPY deploy/static.Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
# Mount a folder with catalogue-config.json here; without one there is no withdrawal cabinet.
RUN mkdir /etc/catalogue
USER 1000:1000
EXPOSE 8080
