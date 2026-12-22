# Vikunja Card Catalogue

A playful second frontend for a self-hosted [Vikunja](https://vikunja.io). Instead of a kanban board, it shows one task at a time as a typewritten library index card in an oak card-catalogue drawer, for browsing non-urgent tasks the way you'd flip through a real catalogue.

> **Status:** design stage. The design, the decisions and a clickable prototype exist; the app itself isn't built yet, and the tech stack is still open.

## The idea

Every Vikunja concept gets a library counterpart, so the metaphor holds in every action:

| Vikunja | Catalogue |
| --- | --- |
| Project | Cabinet, with a brass name plate |
| Kanban bucket | Drawer |
| Task | Ruled cream index card, typewritten |
| Labels | Tracings and a call number, e.g. `HOME 12 S58` |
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
| [`vikunja-card-catalogue-prototype/`](vikunja-card-catalogue-prototype/) | The clickable prototype from a design canvas, with invented sample cards. A reference to port from: it needs the canvas runtime and won't run on its own |

## How it's being built

The project is developed with [Claude Code](https://claude.com/claude-code) and [Matt Pocock's skills](https://github.com/mattpocock/skills). [`CLAUDE.md`](CLAUDE.md) holds the instructions for the agent, and [`docs/agents/`](docs/agents/) configures the skills: work is tracked in this repo's GitHub Issues with the default triage labels, and decisions go into `docs/decisions.md`.

## Requirements (planned)

- A self-hosted Vikunja 2.8 or later (the app uses the v2 API).
- The app logs in with your Vikunja username and password; no API token is stored in the frontend.

## Withdrawal cabinet

Withdrawn cards go to a withdrawal cabinet: a Vikunja project with a kanban view and a single bucket. For now it is set at deploy time: put a `catalogue-config.json` next to the app (in `public/` for `npm run dev`), shaped like [`catalogue-config.example.json`](catalogue-config.example.json), mapping a Vikunja username to that project's id. Without the file, or without an entry for the user, there is no Withdraw button. The file is gitignored.

## License

[MIT](LICENSE)
