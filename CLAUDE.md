# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

The Vikunja Card Catalogue: a playful second frontend for the user's self-hosted Vikunja that shows one task at a time as a typewritten library index card in an oak drawer. The stack is React + Vite + TypeScript with TipTap for rich text, tested with Vitest, Testing Library and MSW (see `docs/decisions.md`); the first version is specified in GitHub issue 1 and split into its sub-issues.

## Commands

- `npm test`: run all tests once (`npm run test:watch` to keep them running; `npx vitest run <file>` for one file).
- `npm run check`: the tests, the lint and the build with its typecheck, side by side; prints only what failed. Use it before a commit.
- `scripts/red-once.sh <file> <sed expression> <test file>`: breaks a rule in a scratch copy, to see that its test goes red.
- `npm run typecheck`: TypeScript, no output files.
- `npm run lint`: finds promises whose failure nobody handles, hooks called conditionally and hook dependencies left out. Write `void` before a call only if it can't reject. There is no formatter, on purpose.
- `npm run build`: typecheck and build the static app into `dist/`.
- `npm run dev`: dev server. With `VIKUNJA_URL=http://host:port npm run dev` it passes `/api/v2` to that Vikunja, so login works on the same origin.
- `npm run look`: goes through the app in headless Chrome against the fake Vikunja, in both layouts, and saves screenshots; look at them after a change to the UI, as the script only sees what it measures. Run it outside the sandbox (it opens a port and starts Chrome), and on its own, as it measures movement. The head of `scripts/look.mjs` has the options: one layout, your own steps (give their full path), and `--serve-lan` to try the app with invented cards on a real iPhone.
- `deploy/smoke-test/run.sh <base url> <configuration folder>`: checks the running Docker image behind the example proxy; CI runs it (job `image` in `.github/workflows/ci.yml` shows how). Needs Docker, and has to run in the checkout the image was built from, with its history and tags.
- `scripts/version-from-git.sh`: says which version this checkout is; the build, the smoke test and the release steps use it.

## How the code is laid out

- `src/vikunja/`: the thin Vikunja client (Vikunja's words, no catalogue logic). The access token lives only in memory.
- `src/catalogue/mapping.ts`: pure rules from `docs/decisions.md` (input → output), tested with tables in `mapping.test.ts`.
- `src/catalogue/vikunjaHtml.ts`: everything that reads, edits or shows the HTML Vikunja stores: checklists, mentions, image addresses, crossing out, reply quotes, its plain text, and making it safe to show. Tested with tables in `vikunjaHtml.test.ts`.
- `src/catalogue/failures.ts`: what went wrong with a call, in the error slip's words, and what is missing from a change of several calls when one fails. A call whose reason goes on a slip is made with `trying`, which says what it was trying to do; without it, as when logging out, the slip gives Vikunja's own words.
- `src/catalogue/state.ts`: the state's types and its pure transitions, such as what is on view and what finding leads to.
- `src/catalogue/changes.ts`: the current state, sending a change to Vikunja, and the slips with their timers. The other parts read and change the state through it. An answer from Vikunja goes through its `whenAnswered`, which ignores it once the catalogue is closed and notices when the session has ended.
- `src/catalogue/opening.ts`: reading everything, reading again, opening a cabinet and looking up a related card.
- `src/catalogue/filing.ts`: refiling, withdrawing and restoring.
- `src/catalogue/typewriter.ts`: retyping a card, typing a new one, and the label to put on.
- `src/catalogue/pencilNotes.ts`: reading, adding, crossing out, uncrossing and editing pencil notes.
- `src/catalogue/store.ts`: the catalogue's interface, without React. It puts the parts together and holds the short actions (browsing, find, show all, priority, checklist, loading an attachment). All actions read the state when they run.
- `src/catalogue/useCatalogue.ts`: the React hook that opens and closes the catalogue with the component and subscribes to it. It holds no rules.
- `src/ui/`: React components. `editorExtensions.ts` decides which HTML the TipTap editor keeps; it has to match Vikunja's own editor. `useMedia.ts` decides between the desktop and iPhone layouts and whether anything moves (Reduce Motion), and knows whether the app was opened from the home screen; `useLoadAttachment.ts` is the context through which `Description` and `TypewriterEditor` load attached images; `usePull.ts` holds the pull that reads everything again; `useSunlight.ts` decides when the knob shimmers; `useSlashKey.ts` opens the Find sheet with `/`; `useKeepFocus.ts` keeps the focus in place while a change is saved; `useCardGestures.ts` holds the swipe; `Pile.tsx` holds the card behind and the cards moving out of the way.
- `src/test/fakeVikunja.ts`: the in-memory fake Vikunja (MSW) that the app tests run against. It fails any test that deletes a task, comment or label, or writes Markdown; taking a label off a task is allowed. When the app needs a new endpoint, add it here, behaving as Vikunja 2.8 does.
- `src/test/driver.tsx`: how the app tests open the catalogue, log in and find the card, the drawers and the card tabs. When the markup of one of these changes, change its lookup here, and in `scripts/look.mjs`, which has its own. Each test file keeps its own invented cards.
- `src/failures.test.tsx`: one row per client method for what the user sees when that call fails; the typecheck asks for a row when a method is added.
- `Dockerfile` and `deploy/`: the image (static files only) and the example Compose file and Caddy proxy that puts the app and `/api/v2` on one address.

## Where things are

- `Vikunja Card Catalogue – design spec.md`: the design. It covers the mapping from Vikunja to the catalogue, both layouts (desktop and iPhone home-screen app), card anatomy, interactions and the visual style.
- `GLOSSARY.md`: the project's vocabulary. Use its terms (cabinet, drawer, card, pencil note, refile, withdraw, …) when talking about the app.
- `docs/decisions.md`: decisions that go beyond or override the spec, by topic, and open questions. Before designing or building, list its headings and read the sections you are about to touch; the whole file is long. Where it disagrees with the spec, it wins. When building changes a decision the user agreed to, name the change to them before the pull request.
- `CODING_STANDARDS.md`: what a review checks. Every pull request that changes app code gets one (`/mattpocock-skills:code-review main`) before it is merged; its description says so, or says that it is still to come. Before the review, look at the final state of a UI change with `npm run look`, then commit, and leave the files alone until the reports are in. One reviewer also checks every later commit that changes app code, however small and whatever led to it.
- `docs/vikunja-api.md`: the Vikunja 2.8 API as checked against a real instance: example board and bucket IDs, which call each card action needs, rich-text handling, login, token permissions.
- `vikunja-card-catalogue-prototype/`: the clickable prototype from a design canvas. It is a **reference to port from, not code to ship**; it won't run outside the canvas. `extracted/styles.css` and `extracted/logic.js` hold its CSS and all logic; its README explains the `.dc.html` template format.

## Rules that are easy to get wrong

- **No deletions.** The app never deletes tasks, comments or labels; unwanted cards are withdrawn to the user's withdrawal cabinet (Dropped, for the user), and unwanted pencil notes are crossed out. Taking a label off a card is not a deletion. The only exception is test cards, which are removed once the tests are done.
- **The card number is Vikunja's per-project `index`**, shown as `#index` like Vikunja's kanban view; it is how the user refers to tasks. Internally, identify tasks by the global `id`. The index changes when a task moves to another project (cabinet), e.g. when it is withdrawn or restored.
- **Vikunja descriptions and comments are HTML** (TipTap). Tick checklist items by changing `data-checked` in the HTML. Retype edits the HTML too, with a TipTap editor. Never write Markdown (`X-Vikunja-Format: markdown`): it loses formatting.
- **The API is `/api/v2`**, not v1.

## Working with the real Vikunja

- How to reach the user's instance, the development token and the hosting setup are in `CLAUDE.local.md` (gitignored, not in the repo).
- The user's Vikunja holds their real tasks. Don't write to it unless the user has agreed to that step; test writes go on test cards.
- **This repo is public.** Keep server names, addresses, account names, file paths and other homelab details out of tracked files, issues and commit messages; they go in `CLAUDE.local.md`.

## Agent skills

### Issue tracker

Issues and specs are GitHub Issues on `sit79/vikunja-card-catalogue`, via the `gh` CLI. Run each `gh` call as a command of its own, with nothing before or after it, or the sandbox stops it. Read `docs/agents/issue-tracker.md` before creating issues or pull requests and before waiting for CI.

### Triage labels

The five default triage roles as GitHub labels. See `docs/agents/triage-labels.md`.

### Releases

Made by hand, only when the user asks, and tagged only after their OK. See `docs/agents/releases.md`.

### Domain docs

Single-context: `GLOSSARY.md` at the root, decisions in `docs/decisions.md` (no `docs/adr/`). See `docs/agents/domain.md`.
