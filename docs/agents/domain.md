# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root: the project's vocabulary (cabinet, drawer, card, pencil note, refile, withdraw, …).
- **`docs/decisions.md`**: the project's decision log. This repo keeps its decisions there instead of in `docs/adr/`. Read the entries that touch the area you're about to work in. Where it disagrees with the design spec, it wins.
- **`Vikunja Card Catalogue – design spec.md`** and **`docs/vikunja-api.md`**, when the work touches the design or the Vikunja API.

If any of these files don't exist, **proceed silently**. Don't flag their absence; don't suggest creating them upfront.

## Recording decisions

When a decision gets resolved (e.g. by `/domain-modeling`, `/grill-with-docs` or `/improve-codebase-architecture`), add it to `docs/decisions.md`: a dated `###` entry at the end of `## Decided`, in the style of the existing entries. When the decision settles something listed under `## Open questions`, remove it there. **Don't create `docs/adr/`.**

## File structure

Single-context repo:

```
/
├── GLOSSARY.md
├── Vikunja Card Catalogue – design spec.md
└── docs/
    ├── decisions.md        ← decision log (in place of docs/adr/)
    ├── vikunja-api.md
    └── agents/
```

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in `GLOSSARY.md`. Don't drift to synonyms the glossary explicitly avoids.

If the concept you need isn't in the glossary yet, that's a signal: either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`).

## Flag decision conflicts

If your output contradicts an entry in `docs/decisions.md`, surface it explicitly rather than silently overriding:

> _Contradicts the decision "Dropped has one drawer" (docs/decisions.md, 2026-12-11), but worth reopening because…_
