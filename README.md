# Vikunja Card Catalogue

A playful second frontend for a self-hosted [Vikunja](https://vikunja.io). Instead of a kanban board, it shows one task at a time as a typewritten library index card in an oak card-catalogue drawer, for browsing non-urgent tasks the way you'd flip through a real catalogue.

> **Status:** the first version is out; the [releases](https://github.com/sit79/vikunja-card-catalogue/releases) say what changed. The app runs from a Docker image and has been used with Vikunja 2.8 and 2.9.1.

## The idea

Every Vikunja concept gets a library counterpart, so the metaphor holds in every action:

| Vikunja | Catalogue |
| --- | --- |
| Project | Cabinet, with a brass name plate |
| Kanban bucket | Drawer |
| Task | Ruled cream index card, typewritten |
| Labels | A call number, e.g. `HOME 12 S58` |
| Related tasks | “See also” under the call number, e.g. `Cf. #14, #22`; a click looks the card up |
| Bucket a task is in | Rubber stamp: Received, Shelved, On loan, Completed |
| Comments | Pencil notes on the back of the card |
| Moving a task | Refiling |
| Moving it to an archive project | Withdrawing, with a red WITHDRAWN stamp |
| Editing | Retyping |

It comes in two layouts: a desktop page and an iPhone home-screen web app with swipe gestures. Nothing is ever deleted: unwanted cards are withdrawn and unwanted notes are crossed out.

## What's in the repo

| Path | What it is |
| --- | --- |
| [`Vikunja Card Catalogue – design spec.md`](Vikunja%20Card%20Catalogue%20%E2%80%93%20design%20spec.md) | The design: the mapping, both layouts, card anatomy, interactions and visual style |
| [`GLOSSARY.md`](GLOSSARY.md) | The project's vocabulary (cabinet, drawer, card, pencil note, refile, withdraw, …) |
| [`docs/decisions.md`](docs/decisions.md) | Decisions made after the spec, and open questions; where they disagree with the spec, they win |
| [`docs/vikunja-api.md`](docs/vikunja-api.md) | Notes on the Vikunja 2.8 API (`/api/v2`), checked against a real instance |
| [`deploy/`](deploy/) | Example Compose file and Caddy configuration, and the smoke test for the Docker image |
| [`vikunja-card-catalogue-prototype/`](vikunja-card-catalogue-prototype/) | The clickable prototype from a design canvas, with invented sample cards. A reference to port from: it needs the canvas runtime and won't run on its own |

## How it's being built

The project is developed with [Claude Code](https://claude.com/claude-code) and [Matt Pocock's skills](https://github.com/mattpocock/skills). [`CLAUDE.md`](CLAUDE.md) holds the instructions for the agent, and [`docs/agents/`](docs/agents/) configures the skills and holds the steps for a release: work is tracked in this repo's GitHub Issues with the default triage labels, and decisions go into `docs/decisions.md`.

## Requirements

- A self-hosted Vikunja 2.8 or later (the app uses the v2 API).
- The app logs in with your Vikunja username and password; no API token is stored in the frontend.

## Running it with Docker

The image holds the built app and a small web server for it on port 8080. It serves only the app. A reverse proxy in front has to put the app and Vikunja's `/api/v2` on **one address**, because the app calls Vikunja on the address it was opened from. The app expects to be at the root of that address, not in a subfolder.

[`deploy/compose.example.yml`](deploy/compose.example.yml) builds the image and runs it behind Caddy, next to a Vikunja that already runs. From a clone of this repo:

```sh
mkdir -p deploy/config
echo 'VIKUNJA_UPSTREAM=host.docker.internal:3456' > deploy/.env
docker compose -f deploy/compose.example.yml up -d --build
```

Then open `http://localhost:8001` and log in with your Vikunja account.

Settings go in `deploy/.env` (gitignored):

| Variable | What it is |
| --- | --- |
| `VIKUNJA_UPSTREAM` | Host and port where the proxy reaches Vikunja. `host.docker.internal:3456` is a port published on the same machine (on Linux not one published only on `127.0.0.1`); if the proxy shares a Docker network with Vikunja, use its container name, e.g. `vikunja:3456`. Not `localhost`: inside the proxy's container that is the container itself. |
| `CATALOGUE_PORT` | The port to open the catalogue on (default 8001). |

Already have a reverse proxy? Then run only the image:

```sh
docker build -t vikunja-card-catalogue .
docker run -d --name catalogue --restart unless-stopped -p 8081:8080 -v "$PWD/deploy/config:/etc/catalogue:ro" vikunja-card-catalogue
```

and take over the two rules from [`deploy/Caddyfile.example`](deploy/Caddyfile.example): `/api/v2/*` goes to Vikunja, everything else to the catalogue.

**HTTP or HTTPS.** Vikunja marks its login cookie as HTTPS-only when its own `service.publicurl` starts with `https`. If you then open the catalogue over plain HTTP, you can log in but have to log in again after every reload. So with an `https` public URL, serve the catalogue over HTTPS too. That URL should also have no path (`https://example.com/`, not `https://example.com/vikunja/`): Vikunja puts the path into the cookie, and the browser then doesn't send it to the catalogue's `/api/v2`.

**Updating:** `git pull`, then `docker compose -f deploy/compose.example.yml up -d --build --force-recreate`. Without `--force-recreate` the proxy would keep running with its old configuration.

## Withdrawal cabinet

Withdrawn cards go to a withdrawal cabinet: a Vikunja project with a kanban view and a single bucket. For now it is set at deploy time, in a file `catalogue-config.json` shaped like [`catalogue-config.example.json`](catalogue-config.example.json), mapping a Vikunja username to that project's id. Without the file, or without an entry for the user, there is no Withdraw button.

- **With Docker:** put the file in the folder mounted at `/etc/catalogue` (`deploy/config/` in the example). It has to be readable by every user (`chmod 644`), because the container doesn't run as root. A change needs no rebuild or restart; reload the page. Anyone who can open the app can read this file.
- **For `npm run dev`:** put it in `public/`. The Docker build leaves that copy out.

The file is gitignored in both places.

## License

[MIT](LICENSE)
