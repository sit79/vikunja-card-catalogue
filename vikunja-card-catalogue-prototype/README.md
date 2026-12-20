# Vikunja Card Catalogue – prototype source

These are the source files of the clickable prototype from the Claude design canvas, as of 11 Dec 2026. They are a **reference to port from**, not code to ship: they need the canvas's own runtime and won't run if you open them in a browser.

## Files

| File | What it is |
| --- | --- |
| `prototype/desktop.dc.html` | Desktop page (fluid, content max 1040 px) |
| `prototype/iphone.dc.html` | iPhone 15 Pro home-screen web app, fixed 393 × 852 pt |
| `extracted/styles.css` | The CSS from the `<style>` block (the same in both files) |
| `extracted/logic.js` | The script: sample data, Vikunja-to-catalogue mapping and all handlers (the same in both files) |

The two prototype files share the same CSS, script and card markup. They differ only in the page layout around the card. The desktop has a "File this card" side panel; the iPhone has a bottom bar, swipe gestures and a "File" sheet that slides up.

## How the `.dc.html` format reads

Each file is one component, close to a React class component with a template:

- The markup inside `<x-dc>` is the template. `{{ path }}` inserts a value returned by `renderVals()`; it is a plain property lookup, never an expression.
- `<sc-if value="{{ flag }}">…</sc-if>` renders its content when `flag` is truthy.
- `<sc-for list="{{ items }}" as="item">…</sc-for>` repeats its content for each item.
- Events use React names, e.g. `onClick="{{ handler }}"`, `onChange`, `onSubmit`, `onPointerDown`.
- `<helmet>` holds the page `<head>` content: the Google Fonts link (Special Elite, Courier Prime, Reenie Beanie) and the `<style>` block.
- The `<script type="text/x-dc" data-dc-script>` block holds `class Component extends DCLogic`. That is a React class component (`this.state`, `this.setState`, `this.props`) without `render()`. `renderVals()` returns everything the template uses.
- `data-props` declares one design tweak: `stampInk`, the stamp ink colour (default `#5e3a86`).
- `<script src="./support.js">` loads the canvas runtime. A real app doesn't need it.

## Key points for the port

- All prototype state lives in memory and resets on reload. Every handler in `logic.js` (`moveTo`, `withdraw`, `setPrio`, `addNote`, `saveEdit`, checklist `toggle`) is a place where the real app calls the Vikunja API.
- Priority is 0–5 (Unset, Low, Medium, High, Urgent, DO NOW), as far as we know matching Vikunja's own values.
- In the prototype, checklists are `- [ ] item` lines in a plain-text description. Vikunja saves descriptions as HTML from its editor, so parsing (`parseDesc`) and toggling must work on that HTML.
- The time estimate and call numbers are decoration; they aren't Vikunja fields.
- Related tasks aren't designed yet.
- On the iPhone, the fixed 59 pt top and 34 pt bottom padding should become `env(safe-area-inset-top/bottom)` with `viewport-fit=cover`.

The design spec doc ("Vikunja Card Catalogue – design spec") describes the mapping, screens, card anatomy, interactions and colours in full.
