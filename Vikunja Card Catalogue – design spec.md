# Vikunja Card Catalogue – design spec

Dec 11, 2026 · @sit79

Later decisions are in `docs/decisions.md` and the vocabulary in `GLOSSARY.md`; where they disagree with this spec, they win. The wording below was brought in line with them on Dec 13, 2026.

## Concept

The Card Catalogue is a playful frontend for an existing Vikunja database that shows each task as a typewritten library index card in an oak drawer. It is for browsing non-urgent tasks one card at a time, the way you would flip through a real catalogue drawer, rather than scanning a kanban board.

The design has two clickable prototypes on one canvas: a desktop page and an iPhone 15 Pro home-screen web app (393 × 852 pt). Both share the same logic and sample data. Changes in the prototype live in memory only and reset on reload.

## Vikunja mapped onto the catalogue

Every Vikunja concept has a library counterpart, so the metaphor holds in every action.

| Vikunja | Catalogue | Shown as |
| --- | --- | --- |
| Project (any number; yours are “Board” and “Dropped”) | Cabinet | Brass plate with the project name |
| Project “Dropped” | Withdrawal cabinet | Brass plate reading DROPPED; one drawer |
| Columns Inbox, Open, Doing, Done | Drawers | Wooden drawer fronts with brass labels and card counts |
| Task | Catalogue card | Ruled cream card, typewriter text |
| Label short form + card number (`#index`) + title cutter | Call number | e.g. HOME 12 S58 |
| Related tasks | See also | “Cf. #14, #22, #3†.”; the dagger marks a withdrawn card |
| Column | Stamp | Received, Shelved, On loan, Completed, Withdrawn |
| Priority | Signal clip + dropdown | Orange clip for High, red for Urgent and DO NOW |
| Comments | Pencil notes | Handwritten on the back; an asterisk after the call number and on the card tab says there are some |
| Description checklist | Typed checkboxes | X typed in the box, item struck through |
| `created`, `updated`, `done_at` | Date stamps | Listed on the back of the card |
| Moving a task to any drawer | Refiling | “File” sheet or panel |
| Moving to Dropped | Withdrawing | Red WITHDRAWN stamp |
| Editing title and description | Retyping | Typewriter-style edit form |

The stamp date is the creation date in Inbox and the date of the last change in every other column.

## Screens

Both screens stack the same regions from top to bottom; they differ in where the filing actions live and how you move between cards.

| Region | Desktop (fluid page, content max 1040 px) | iPhone 15 Pro home-screen app (393 × 852 pt) |
| --- | --- | --- |
| Header | Brass plate with the board name, “Inbox drawer · Card 1 of 3”, board toggle on the right | None; the brass plate, the boards and Log out are in the cabinet sheet |
| Drawers | Row of drawer fronts (64 px) with name and card count; the open drawer sits lower and lighter | Same row, 52 pt high |
| Card tabs | Row of tabs (card number + short title) along the drawer edge that scrolls sideways | Strip that scrolls sideways |
| Card | Stack of cards, at least 440 px high, two slightly crooked cards behind | Card fills the remaining height |
| Navigation | Buttons: ‹ Previous, Turn, Next › | Swipe; bottom bar ‹, Turn, brass knob, File, › (52 pt); the knob opens the cabinet sheet |
| Filing | “File this card” panel beside the card; wraps below it on narrow screens | “File” sheet that slides up from the bottom |
| Confirmation | Paper slip at the bottom centre | Paper slip at the top, below the status bar; on top of an open sheet |

The iPhone layout reserves 59 pt at the top for the status bar and Dynamic Island and 34 pt at the bottom for the home indicator, into which the real app's bottom bar reaches: it ends 18 pt above the edge. The real app should take these from `env(safe-area-inset-*)` with `viewport-fit=cover`, and set `apple-mobile-web-app-capable`, a black-translucent status bar, a dark wood `theme-color` and an apple-touch-icon.

## Card anatomy

A card has three faces: the front for reading, the back for date stamps and pencil notes, and a retype view for editing.

**Front**, top to bottom:

1. Call number on the left, **priority dropdown** on the right (Unset, Low, Medium, High, Urgent, DO NOW).
2. See also: “Cf. #14, #22.” for the related cards, each of which can be looked up; empty without any. The red line runs below it.
3. Title.
4. Imprint line: cabinet › drawer, year received, and checklist progress when there is one (“Checklist 1/3”).
5. Description: paragraphs, plus checklist items as real checkboxes.
6. Pencil asterisk: handwritten after the call number if the card has pencil notes, also after the number on its card tab.
7. Column stamp (bottom right) in the ink colour; a larger red WITHDRAWN stamp on dropped cards.
8. Rod hole at the bottom centre.

High priority adds an orange **signal clip** on the top edge, Urgent a red one; the same colour marks the card’s tab. DO NOW also gets a red DO NOW stamp across the card. A long front scrolls vertically.

**Back:** “Card #index” with its date stamps (received, last changed, completed), an “Add a pencil note” field with an Add button, then “Pencil notes”: all comments, newest first, each with its date, or “no notes yet”. Long notes collapse with “read more”. Each note has Reply and Cross out, and Edit on your own notes. Notes that don't fit go on continuation cards, turned with “Card 2 of 3” and ‹ ›.

**Retype view:** “Retyping card #index” with a title field, a rich-text description field with a row of typewriter-key formatting buttons (typing “- \[ \] ” still makes a checkbox), and the card's label. Buttons: Cancel and Save card. “Type a new card” opens the same view, blank.

**Empty drawer:** a card reading “This drawer is empty.” with the pencil note “nothing filed here yet”.

## Interactions

Moving, retyping, priority changes and new notes show a confirmation slip for 2.8 seconds. There is no stored history; the date stamps come from Vikunja's own dates.

| Action | Desktop | iPhone | Result |
| --- | --- | --- | --- |
| Switch board | Board / Dropped toggle | Knob → board in the cabinet sheet | Opens the board’s first drawer |
| Open a drawer | Drawer front | Drawer front | Shows that column’s first card |
| Browse cards | Previous / Next buttons, card tabs | Swipe, ‹ › buttons, card tabs | The card on view moves out of the way of the next one, which lies behind it; wraps around at the ends |
| Turn over | Turn button | Same | 3D flip to the back and back again |
| Move to another column | Drawer button in “File this card” | File → drawer button | “Refiled to X”; next card in the drawer comes forward |
| Move to Dropped | Withdraw to “Dropped” | Same, in the File sheet | “Withdrawn to Dropped”; red WITHDRAWN stamp |
| Move back from Dropped | Drawer button on the Dropped board | Same | “Restored to X” |
| Change priority | Dropdown on the card | Same | “Priority set to X”; clip and stamp update |
| Tick a checklist item | Checkbox or its text | Same | X typed in the box, item struck through, progress updates |
| Add a comment | Pencil notes → field on the back | Same | Note appears on the back; the front and the card tab show the pencil asterisk |
| Read everything again | Reload in the browser | Pull the page down (home-screen app) | “Pull to read again”, “Let go to read again”, “Reading the drawers…”; the same card stays on view |
| Edit title and description | Retype title & description | File → Retype card | “Retyped”; empty titles are not saved |

On the iPhone the card follows your finger and tilts while dragging, and the next or previous card shows behind it. A drag over 70 pt switches cards; a shorter one springs back. Tapping the card doesn’t turn it. The drawer button for the card’s current column is shown as “X · here” and does nothing.

## Visual style

The look is an oak card cabinet: dark wood, brass labels and cream card stock with faint blue rules and one red heading line.

| Element | Value |
| --- | --- |
| Wood background | #3a281b with a fine vertical grain |
| Drawer fronts | #5a3e29; open drawer #8a6340 |
| Brass | #c9a85a, edge #7d6228 |
| Card stock | #f4ecd6; cards behind #e8ddbf and #ddd0ae |
| Text | #2b2620 |
| Ruling | Blue lines every 22 px, red line under the first row, on the front under the see-also (#c8604f) |
| Stamp ink | #5e3a86 by default; blue #2f4f8f and red #a3352b as alternatives (a tweak) |
| Withdrawn and DO NOW stamps | #a3352b and #c0392b |
| Signal clips | High #d9822b, Urgent and DO NOW #c0392b |
| Typewriter text | Special Elite, 15 px on 22 px lines |
| Buttons and interface | Courier Prime, bold |
| Pencil notes | Reenie Beanie |

Motion: a card moves out of the way of the one behind it in 0.34 s; cards turn with a 3D flip in 0.28 s, and the File sheet, the cabinet sheet and the Find sheet slide up in 0.28 s. On the iPhone a beam of light passes over the brass knob once the catalogue was read (1.6 s). All animation is off when Reduce Motion is on. Touch targets are at least 44 px.

## Handover to Claude Code

The prototype proves the look and the interactions; the real app still has to connect to Vikunja and settle the points below.

- [x] **Related tasks:** not designed yet. One idea: typed cross-references such as “See also: #142” that open that card. Decided: not in the first version; since then the see-also names them and looks them up.
- [x] **Vikunja API:** each action needs a call (move to a column, move to the Dropped project, priority, comments, title and description). The endpoints for the installed Vikunja version are not checked yet. Done: see `docs/vikunja-api.md`.
- [ ] **Priority:** Vikunja stores it as a number from 0 (Unset) to 5 (DO NOW), as far as known; new cards default to Low.
- [x] **Checklists:** the prototype uses “- \[ \] item” lines. Vikunja saves descriptions as HTML from its editor, so the checklist markup must be read and written back in that format. Decided: read and written as HTML.
- [ ] **Dropped board:** assumed to have a single column. If it has more, the drawer row shows them the same way.
- [x] **Decoration only:** the estimated time and the call numbers are not Vikunja fields. Decide whether to drop them or fill them from labels or the description. Decided: estimated time dropped; call numbers come from the label's short form and the card number.
- [ ] **Persistence:** prototype state lives in memory and resets on reload.

The sample data has 13 invented household tasks: 3 in Inbox, 4 in Open, 2 in Doing, 2 in Done and 2 in Dropped. They include examples of every stamp, a High and an Urgent priority, three checklists and several pencil notes.
