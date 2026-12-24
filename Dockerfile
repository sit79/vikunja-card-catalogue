# The catalogue as static files, served by a small web server on port 8080. It serves only the app:
# a reverse proxy in front passes /api/v2 to Vikunja (see deploy/Caddyfile.example).

# The build's output is the same for every processor, so it runs on the builder's own.
FROM --platform=$BUILDPLATFORM node:26-alpine AS build
WORKDIR /app
# The build asks git for the version it shows.
RUN apk add --no-cache git
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json vite.config.ts index.html ./
COPY public ./public
COPY src ./src
COPY scripts/version-from-git.sh ./scripts/
# After the install, which stays cached when only the history changed. The brackets make it a pattern,
# which may match nothing: without the history the build goes through and the app says "Unknown version".
COPY .gi[t] ./.git/
# The web server doesn't run as root, so everyone has to be able to read the files.
RUN npm run build && chmod -R a+rX dist

FROM caddy:2.11-alpine
COPY --chmod=644 deploy/static.Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
# Mount a folder with catalogue-config.json here; without one there is no withdrawal cabinet.
RUN mkdir /etc/catalogue
USER 1000:1000
EXPOSE 8080
