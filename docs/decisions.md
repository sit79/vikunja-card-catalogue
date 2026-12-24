# Decisions and open questions

Decisions for the Vikunja Card Catalogue that go beyond the design spec (`Vikunja Card Catalogue – design spec.md`). Newest decisions are added at the end of their section. API details are in [vikunja-api.md](vikunja-api.md).

## Decided

### Setup (2026-12-11)

- **Vikunja:** a self-hosted v2.8.0 instance (single container, SQLite). There is no reverse proxy yet. (Since then: v2.9.1, and the catalogue has its own proxy; see "Docker image and proxy".)
- **Hosting:** the app is served from the same origin as Vikunja. That needs a reverse proxy in front of Vikunja that serves both; it is decided in the hosting ticket.
- **Board and Dropped** are two separate Vikunja projects, each with a kanban view.
- **Development token:** a separate Vikunja API token for this project, stored on the server outside the repo. Claude reads it inside each command and never prints it. (Corrected 2026-12-20: the token is not read-only; it has broad permissions. Nothing is written to the real Vikunja without the user's agreement for that step.)

### No deletions (2026-12-11)

- Nothing is ever deleted: not tasks, comments or labels. A card that is no longer wanted is withdrawn to Dropped. The app offers no delete action.
- **The only exception is test cards.** Cards created for tests are removed once the tests are done.

### Dropped has one drawer (2026-12-11)

- Dropped is where dropped cards go, so its kanban view has a single bucket. Today it has three (To-Do, Doing, Done); you reduce it to one in Vikunja.
- Withdrawing a card puts it in that single bucket.

### Card tabs scroll sideways (2026-12-11)

- On desktop and on the iPhone, the tab row is a single row that scrolls horizontally instead of wrapping. Real drawers hold many cards (Open has 38).
- Scrolling stops at the first card on the left and at the last card on the right; the tab row does not wrap around. Browsing with Previous/Next still wraps around, as in the spec.
- The current card's tab is scrolled into view when the card changes.

### Call numbers and card numbers (2026-12-11)

- **The call number's prefix comes from the label:** either the full label or a fixed short form per label, so it reads like a library classmark. The mapping lives in one place in the code and has a fallback, because labels may be added, renamed or removed:
  - a label with a short form uses it;
  - a label without one uses the full label in capitals;
  - a card with no label uses a neutral prefix (e.g. `GEN`).
- **Every card shows its Vikunja card number**, as Vikunja's own frontend shows it, so a card can be named in a conversation with a Claude Code session.

### The card number is the kanban number (2026-12-11)

- The card shows `#` plus the task's per-project `index`: the number Vikunja's kanban view shows. It is the user's main reference, because Vikunja doesn't show the global `id`.
- Internally, the app identifies tasks by `id`, because that is stable and the API uses it.
- Consequence: when a card is withdrawn to Dropped or restored to Board, Vikunja gives it a new number in the target project, and the card shows that new number, as Vikunja does.
- A number alone is ambiguous across Board and Dropped. To look up a card by number, use the project as well: `GET /projects/{p}/tasks/by-index/{index}`.

### Comments (2026-12-11)

- The front of the card shows only the beginning of the newest comment as the pencil note, e.g. its first line.
- **Every comment must be readable in full from the card.** The back shows them all, on continuation cards (see The back of the card, 2026-12-22).

### From the API check (2026-12-11)

- **Login:** the app logs in with your Vikunja username and password (and TOTP code if 2FA is on) via `POST /login`. It keeps the short-lived token in memory and renews it with the refresh cookie. No API token is stored in the frontend.
- **Checklists:** ticking a box changes `data-checked` in the stored HTML (and the box's `checked`, which Vikunja's editor keeps in step) and leaves everything else untouched. The HTML is edited as text, not parsed and rewritten; the result is accepted only if, read again, exactly that one item flipped. A checklist the catalogue can't tick safely, or whose items on screen don't match the stored ones, is left alone with the error slip "this checklist can't be ticked here; tick it in Vikunja" (2026-12-21). (Retype no longer writes Markdown; see 2026-12-13.)

### From the first grilling session (2026-12-13)

Vocabulary is in [GLOSSARY.md](../GLOSSARY.md).

- **Words:** the catalogue's words (cabinet, drawer, card, pencil note, refile, withdraw, restore, retype) are the official terms. Code that talks to the API keeps Vikunja's words.
- **Cabinet:** the two Vikunja projects are cabinets. "Board" and "Dropped" are names of cabinets, never a kind of thing.
- **Other users:** the app is meant for every account on this Vikunja instance, not only yours; the first version is for you. Each user logs in with their own Vikunja account. Other Vikunja servers are out of scope, so the app keeps the same origin as the instance.
- **Call number:** short form of the card's label + card number (`index`, not `id`) + a title cutter derived from `id`, e.g. `AFU 12 S58`. It changes with the card number when a card is withdrawn or restored.
- **Label short forms:** at most 6 letters.
  - A short form set by the label's owner wins. It is a line `Call number: XXX` in the label's description in Vikunja; the app only reads it.
  - Otherwise a label of up to 6 letters is used whole in capitals; a longer one keeps its first letter, drops the vowels after it and is cut to 6 (Amateurfunk → AMTRFN). A label of several words, or in CamelCase, uses the first letter of each word.
  - A card with no label uses `GEN`. Two labels with the same short form are allowed; the tracings show the full names.
  - Your labels get: Amateurfunk AFU, Career CAREER, CoderDojo DOJO, Finances FIN, Home HOME, Homelab HOMLAB, Personal PERS. These are set in the label descriptions, not in the code.
- **Date stamps instead of history:** the back shows only what Vikunja stores: received (`created`), last changed (`updated`) and completed (`done_at`, when set). No history is stored anywhere else.
- **No estimated time.** The imprint line is cabinet › drawer, year received and checklist progress.
- **Pencil notes on the back:** pages you flip through, like a card with more cards stapled to it, instead of scrolling. Newest first, each with its date; long notes collapse with "read more".
- **Related tasks:** not in the first version.
- **Retype keeps all formatting:** Vikunja stores descriptions as the HTML its TipTap editor produces, and the API accepts HTML as is. Retype therefore edits the HTML with a TipTap editor that offers Vikunja's own formatting, and nothing is written as Markdown. Only fields that changed are sent. This replaces the Markdown rule under "From the API check".
- **Retype view:** the typewriter page gets one row of typewriter-key buttons with Vikunja's formatting (bold, italic, underline, strikethrough, heading, bullet, numbered and check lists, link, quote, code). Typing shortcuts such as `- [ ] ` still work. Images in a description are shown; uploading images is not in the first version.
- **Pencil notes are never deleted.** Each note has a one-click button that strikes the whole note through; striking through is how a note is taken back.
- **Replies:** Vikunja has no comment threads, so a reply is a new note that starts with a short quote of the note it answers. It sits in the normal newest-first order.
- **Editing notes:** only notes you wrote show Edit; notes by others (e.g. `bot-claude`) show Reply. Notes are edited with the same rich editor as Retype.
- **Continuation cards:** the back is a card with continuation cards stapled behind it. Each holds as many notes as fit. The first holds the date stamps and the "Add a pencil note" field. "Card 2 of 3" with ‹ › (swipe on the iPhone) turns them.
- **Stamp words** follow a rule that works for any drawer: the default drawer → Received, the done drawer → Completed, a drawer named Open → Shelved, Doing → On loan, any other → its own name in capitals. Cards that are withdrawn get Withdrawn.
- **Any number of cabinets:** the first version is built for you (Board and Dropped), but the app must not assume two. Another user may have one cabinet or several; the app offers whatever projects Vikunja holds for them. Supporting that is not needed in the first version, only designed for.
- **Which projects are cabinets:** every project that isn't archived and has a kanban view, including projects shared with the user and sub-projects (each its own cabinet).
- **Withdrawal cabinet:** each user has at most one; yours is Dropped (set for your account in the first version, chosen in the app later and saved in the user's Vikunja settings). Without one there is no Withdraw button. Restore offers the drawers of all other cabinets.
- **Refile across cabinets:** Refile can move a card to any drawer in any cabinet; the File panel lists the current cabinet's drawers first. Withdraw and Restore are the special cases into and out of the withdrawal cabinet. A card that changes cabinet gets a new card number.
- **Cabinet switcher:** the brass name plate in the header lists the user's cabinets; with two it still looks like today's toggle. Not needed in the first version.
- **Cross out:** one button per note, Cross out / Uncross, which strikes the whole note through or removes the line. Crossed-out notes stay visible in place.
- **HTTPS through Tailscale Serve,** reachable only within the tailnet (needed for the iPhone home-screen app). Other services on the server keep their current addresses.
- **Stamp dates:** Received uses `created`, Completed uses `done_at`, every other stamp (Withdrawn, Shelved, On loan, other drawers) uses `updated`. That any small edit moves those dates forward is accepted; Vikunja does not record when a card was refiled.
- **Type a new card:** in the first version. It opens a blank Retype view; saving files the card into the default drawer of the cabinet on view. Priority and the other fields keep Vikunja's defaults; an empty title is not saved. Desktop: in the "File this card" panel. iPhone: in the File sheet. Labels can be set on new and existing cards (see below).
- **One label per card (first version):** a card has at most one label, and it gives the call number. In the Retype view (and so also for new cards), a Tracings line shows the label with × to take it off, or a field with suggestions to set one. Changes are saved with "Save card"; Cancel discards them. The front stays read-only. A card that already has several labels (set in Vikunja) shows all of them in the tracings, and its call number uses the first label Vikunja returns; the Retype view shows them without × or field, with the note "This card has several labels; edit them in Vikunja." The catalogue never takes labels off on its own. Editing several labels, with a primary label that can be reordered, is postponed to a later version (see open questions).
- **Taking a label off a card is not a deletion:** the label stays in Vikunja and on other cards. The catalogue never deletes a label.
- **New labels:** typing a name that doesn't exist offers "New label: …", which creates the label in Vikunja (no colour, automatic short form). Typos are cleaned up in Vikunja's own frontend.
- **Hosting:** the app runs as its own Docker container next to Vikunja, behind a Caddy reverse proxy that serves the app and passes `/api/v2` to Vikunja. Remote access is through Tailscale, as for the other services.

### Stack and test seams (2026-12-20)

- **Stack:** React + Vite + TypeScript, built as a static single-page app; TipTap (official React bindings) for Retype and note editing; Vitest + Testing Library + MSW for tests.
- **Test seams:** the main seam is the whole app against an in-memory fake Vikunja that speaks `/api/v2` (via MSW) and rejects any DELETE or Markdown write. The second seam is a pure catalogue-mapping module (call numbers, short forms, stamp words and dates, checklist HTML ticking), tested with input/output tables. Tests never touch the real instance.
- The first version is specified in issue #1.

### Call number details (2026-12-20)

- **Order of the short-form rules:** a `Call number:` line in the label's description wins; then a label of up to 6 letters is used whole, even with several words or in CamelCase (Hi Fi → HIFI, MyPC → MYPC); then a longer label of several words or in CamelCase uses the first letter of each word (CoderDojo → CD, Bathroom repairs → BR); any other longer label keeps its first letter and drops the vowels after it (Amateurfunk → AMTRFN). The `Call number:` line may be written in any case and its value is cut to 6 letters.
- **Title cutter:** the first letter or digit of the title in capitals, then 10 + (`id` mod 89), as in the prototype (e.g. `S58`); `X` for a title without letters or digits.
- **Stamp dates** print as `14 MAR 2026`, in the user's time zone. Vikunja's zero time (`0001-01-01…`) means a date was never set; a Completed card without `done_at` falls back to `updated`.
- **Card tabs** show `#index` and the title, cut to 20 characters plus "…" when it is longer than 22.

### Front of the card (2026-12-21)

- **Pencil note on the front:** the drawers are read with `expand=comments`, which brings each card's first 50 comments, oldest first. The front shows the first non-empty line of the newest one. A card with more than 50 notes would show the 50th; the back reads all notes with `comments(taskId)`.
- **Description HTML** is sanitised with DOMPurify before it is shown: no scripts, event handlers, styles or form controls except checklist boxes. A box shows Vikunja's `data-checked` on its item. Links open in a new tab.
- **Images in a description:** images that are Vikunja attachments (`…/api/v1|v2/tasks/{id}/attachments/{id}`, on any host) need the login, so the app downloads them through the client and shows them from memory; the browser never requests them itself. Other images load as they are.
- **A long front:** the card is a frame at least 440 px high that grows with its text up to the height of the window (less the header); it holds the signal clip, stamps, pencil note and rod hole; the typed text scrolls inside it.
- **Withdrawal cabinet (until its config):** the app takes one swappable function, username → project id. It returns nothing by default, so no cabinet is a withdrawal cabinet; tests pass their own. The deployed app reads `catalogue-config.json` from next to `index.html` at startup (`{"withdrawalCabinets": {"<username>": <project id>}}`, gitignored, an example in the repo); a missing or malformed file, or an id that isn't a cabinet, means no withdrawal cabinet.

### Writing to Vikunja (2026-12-21)

- **Every change waits for Vikunja.** While a change is on its way, the card stays as it is and its controls are disabled. When Vikunja accepts, the card is rebuilt from the task Vikunja returns (so its dates, and later its number, are Vikunja's); a change to a card's fields never changes its notes, so the card keeps the notes read with the drawer, whatever the reply holds. When Vikunja refuses or can't be reached, an error slip says why and the card stays as Vikunja has it.
- **Slips:** a confirmation slip shows for 2.8 seconds ("Priority set to Urgent."). An error slip names what didn't happen and why ("Priority not changed: you don't have permission to change this card.") and stays for 6 seconds, so there is time to read it.
- **Changes** go as `PATCH /tasks/{id}` with `application/merge-patch+json` and only the changed fields.
- **Refiling** moves the card with the bucket call and then reads the cabinet's drawers again, so counts, order and `done` are Vikunja's (the catalogue never sends `done`). The next card in the drawer comes forward; after the last card, the one before it. If the drawers can't be read again, the slip says the card was refiled but the drawers couldn't be read. If the user moved to another card or drawer while the refile was on its way, they stay where they went.
- **The signal clip** sits at the middle of the card's top edge, since the priority dropdown takes the top right.

### Refiling across cabinets, withdrawing, restoring (2026-12-22)

- the File panel lists the current cabinet's drawers, then each other cabinet's under "Refile to a drawer in “X”"; the withdrawal cabinet appears only as the red "Withdraw to “X”" button. A withdrawn card offers "Restore to a drawer in “X”" for every other cabinet.
- Another cabinet's drawers are read once at startup with the bucket list (no cards).
- Changing cabinet is `PATCH {project_id}`: Vikunja gives the card a new number and puts it in that cabinet's default drawer, or in its done drawer if the card is done (checked on a test card, 2026-12-22). Then a bucket move if the chosen drawer is another, which also clears done when it leaves the done drawer. Withdrawing goes to where Vikunja puts it, with no bucket move.
- **Done cards keep done when withdrawn** (checked on a test card): Vikunja leaves `done` as it was when a card changes cabinet, so a done card is still done in Dropped. Restoring it to a drawer other than the done drawer clears done; restoring it to the done drawer keeps it.
- Slips name the cabinet when it changes: "Refiled to Garden › Beds.", "Restored to Board › Open.", "Withdrawn to Dropped." If the cabinet changed but the drawer couldn't: "Restored to Board › Inbox, but not into Open: …".

### The back of the card (2026-12-22)

- **Turning over:** the Turn over button (it reads Front on the back) and, on touch screens, a tap on the card. A mouse click on the card doesn't turn it, and a tap on a control (link, button, field, checkbox) is the control's. Going to another card shows its front.
- **Notes are read when the back is turned**, all of them, with `comments(taskId)` (Vikunja pages them, 50 a page, oldest first; checked on the real instance). If they can't be read, the back says so and still shows the date stamps.
- **Room on the back is reckoned in handwritten lines**, not measured, so the split is the same on every screen and testable: about 40 characters a line; a note longer than 4 lines collapses with "read more" and counts as 4; each note takes one more line for its date. The back holds 8 lines of notes (it also holds the date stamps), each continuation card 14. A note always goes on a card, however long.
- **Pencil notes are shown as their HTML**, sanitised like the description; checklists in them are read-only. Each is signed with its author (display name, else username) and date; all are in the same pencil hand.
- **The flip** plays only when the card is turned over, not when another card comes forward, and not with Reduce Motion. If the line estimate runs over on a narrow card, the back scrolls inside the card.

### Adding, replying to and crossing out pencil notes (2026-12-22)

- **Cross out / Uncross only on your own pencil notes.** Vikunja lets only a comment's author change it, so on pencil notes by others the button could never work; they show Reply instead. This replaces "every note" in issues #1 and #10, and "Each note has a one-click button" and "one button per note" in the decisions of 2026-12-13 above. A pencil note its author crossed out shows struck through for everyone.
- **What crossing out writes:** `<s>` around the whole stored HTML, and nothing else; Uncross takes exactly that off. A strike-through inside a pencil note is not crossing out. If a crossed-out pencil note is edited in Vikunja's own editor, that editor may move the strike-through inside the paragraphs; it then still looks struck through but offers Cross out.
- **Reply** turns the "Add a pencil note" field into "Reply to …" with the quote above it and Cancel reply. The quote is a `<blockquote>` with the first line of the answered pencil note, cut at a word to at most 60 characters.
- **Quotes don't count as the first line:** the front (and a quote of a reply) shows a reply's own words, not the quote it starts with. A crossed-out newest pencil note is struck through on the front too.
- **After a pencil note is added, crossed out or uncrossed** the card is read again, because adding or changing a comment moves the task's `updated`. If that read fails, the pencil note still counts as saved.
- **The back reads its pencil notes again after every save,** so it is right even if the card was turned meanwhile. Cross out and Uncross first read the pencil note as Vikunja has it now, so an edit made elsewhere since the back was turned isn't overwritten.
- **Text typed in the field stays** when the card is turned or Vikunja refuses it, until it is added or the page is reloaded.

### Retyping (2026-12-22)

- **The editor reads and writes the same HTML as Vikunja 2.8's** (checked against Vikunja's public source): TipTap's starter kit plus link, sub- and superscript, tables, checklists, images and typography, checklist items with their `data-task-id`, quotes with their `data-comment-id`, coloured table cells and mentions. Vikunja's pop-ups (commands, emoji, mentions), code colouring and Markdown paste are left out; none of them changes how stored HTML is read. HTML that another client wrote is tidied the way Vikunja's editor tidies it, but only when the description is really changed.
- **Unchanged** means the editor's HTML is what it was when the view opened, not that it equals the stored HTML. Empty lines at the end don't count. Saving with nothing changed sends nothing, closes the view and shows no slip.
- **`- [ ] ` needs a rule of its own:** TipTap turns the dash into a bullet list before the box is typed. `- [x] ` makes a ticked item. Only the line typed changes: bullets around it stay bullets, and a checklist next to it takes it in.
- **While a card is in the typewriter,** the drawers, card tabs, cabinet switch and File panel wait and Previous, Turn over and Next are hidden, so nothing typed is lost by going to another card. Saved or cancelled, the card comes back front up.
- **A change made elsewhere isn't overwritten:** Save card first reads the card again. If a field it would send has changed since the drawer was read, nothing is sent, an error slip says so, and what was typed stays in the view.
- **Keys:** Heading makes a second-level heading, or a paragraph again (`# ` to `###### ` give the other levels). Link opens a field for the address; `https://` is added when no scheme is typed, and an empty address takes the link off, and a kind of address the editor can't keep is refused. As in Vikunja, only full addresses (`https://…`) become links by themselves. Code is for text within a line; three backticks start a block.
- **Attached images:** Vikunja's editor stores them with their address in `data-src` and `src="#"`; the front, the back and the Retype view all read `data-src` first. Images stored inside the HTML (`data:`) are kept, which Vikunja's own editor doesn't do.

### Editing pencil notes (2026-12-23)

- **Edit** puts the pencil note in the typewriter, in place of the back: the same editor as Retype, with Cancel and "Save pencil note". Everything that would take the card away waits, as while retyping. Afterwards the back returns at the same continuation card, or the last one if there are fewer now. The buttons on the pencil notes wait until the back has read them again.
- **A crossed-out pencil note stays crossed out:** it is edited without its line, and saving puts the line back around the whole of it.
- **An emptied pencil note isn't saved;** the error slip points to Cross out. An image or a mention alone counts as something.
- **Unchanged** works as in Retype: nothing is sent and no slip shows.
- **A change made elsewhere isn't overwritten:** saving first reads the pencil note again. If it has changed since the back was turned, nothing is sent, an error slip says so, and what was typed stays.

### Labels in Retype (2026-12-23)

- **Suggestions** are read when the label field is entered: the labels Vikunja shows the user, by name. While typing, names that start with the text come first, then names that hold it. "New label: …" is offered only when no label has that name, in any case.
- **A name typed but not picked** counts if a label has it, in any case. Otherwise nothing is saved and the error slip points to "New label: …", so a typo never becomes a label.
- **A new label is created on Save card.** The labels are read again first, so a label that exists by then is used instead of making a second one with the same name.
- **Order of the calls:** the card is read again and checked; then the label is created if it is new, the old one taken off, the new one put on; the title and description go last. If a later call fails, the slip says what was and wasn't done ("“Home” taken off, but “Garden” not put on: …"), a new label that was created included, the view stays open and Save card does only what is left.
- **Labels changed elsewhere aren't overwritten:** if the card's labels are no longer the ones the catalogue read, a label change is refused like any other change made meanwhile. A change of only the title or description goes through.

### Typing a new card (2026-12-23)

- **Where:** the button is in the File panel of every cabinet, the withdrawal cabinet included. An empty drawer has no card to file, so its panel ("File a card") holds only this button. After saving, the drawer the card is in opens with the new card on view, front up; Cancel goes back to the card that was on view.
- **Order of the calls:** the label is looked up, and created if it is new; then the card is created with its title and description; the drawers are read to see where Vikunja put it, because the reply doesn't say; it is refiled to the default drawer if it isn't there; the label is put on; and the drawers are read again if anything changed after the first read. A label that can't be had therefore stops everything before a card exists.
- **The default drawer** is the one Vikunja had when the page was loaded. If it is changed in Vikunja meanwhile, a new card still goes to the old one until the page is reloaded.
- **Once the card exists, the view closes,** whatever fails afterwards, so that Save card can't make the same card twice. The slip names what is missing ("Card #12 typed and filed in Inbox, but “Garden” not put on: …"). If the card itself is refused, what was typed stays; a new label created for it is named in the slip and used when it is saved again.

### The iPhone layout (2026-12-23)

- **When:** a screen up to 600 px wide that is used with a finger (`(max-width: 600px) and (pointer: coarse)`), asked in one place (`useMedia.ts`); the styles follow its `phone` class. A phone on its side and a narrow desktop window get the desktop layout.
- **Bottom bar and File sheet:** the sheet is a modal dialog, "File card #12", with the same filing actions as the desktop panel; Close, Escape or a tap beside it puts it away, and so does every action. The bar stays in an empty drawer with only File… working, as that is the way to type a new card. While something is in the typewriter there is no bar.
- **Header:** the "Inbox drawer · Card 1 of 3" line is left out, as in the design; it is only read out by a screen reader. Log out stays, smaller.
- **Swiping** works with a finger in both layouts, like the tap that turns the card; the mouse does neither. The first 10 pt decide whether the finger swipes or scrolls. A second finger ends the swipe.
- **On the back** a swipe turns the continuation cards; past the last or first one it goes to the next or previous card.
- **Checklist items:** a tap on an item's text on the front only ticks it and doesn't turn the card; a drag that starts there swipes. In pencil notes, where checklists are read-only, it turns the card.
- **Text on the front can't be selected** in the iPhone layout, so that a drag never selects it.
- **Home screen:** the manifest is `public/manifest.webmanifest`; the PNG icons are drawn from `public/icon.svg`. There is no service worker. The app expects to be served at the root of its address.
- **Checked on a real iPhone** (2026-12-23, issue #34), from the home screen: it opens as a standalone app with its icon, and nothing hides under the status bar, the Dynamic Island or the home indicator; with the on-screen keyboard open, the field being typed in, the formatting keys and Cancel and Save stay within reach, on cards and in pencil notes; and a long press to select text on the back doesn't turn the card.

### Docker image and proxy (2026-12-23)

- **Two containers:** the image serves only the static app (Caddy, port 8080, not as root); a separate Caddy in front passes `/api/v2` to Vikunja and everything else to the image. Other paths under `/api` don't reach Vikunja.
- **The configuration is a mounted folder,** `/etc/catalogue`, not a single mounted file: many editors replace a file when saving, and the container would keep seeing the old one.
- **The refresh cookie depends on Vikunja's `service.publicurl`** (see [vikunja-api.md](vikunja-api.md)); the proxy passes the cookie on unchanged.
- **Checked on a real Vikunja 2.9.1** (2026-12-23), over plain HTTP with an `http` public URL: logging in through the proxy and staying logged in after a reload; and on a test card typing, priority, ticking, a pencil note, retyping, refiling, withdrawing and restoring.
- **Smoke test:** `deploy/smoke-test/run.sh` checks the image and the example proxy over HTTP, with a stand-in for Vikunja. CI runs it; it is a third test seam, for what the app's own tests can't see.

### Motion and keyboard (2026-12-23)

- **Which side a card slides in from:** the left when the user goes back in the drawer (Previous, a swipe to the right, a tab further left), otherwise the right, also after filing a card and when another drawer or cabinet is opened. Going around the end of the drawer keeps the side of the button. The first card after logging in is simply there, and Previous and Next don't move a drawer's only card.
- **Reduce Motion** is asked in one place (`useMedia.ts`), which leaves the `motion` class off the page; the styles animate only inside that class. That covers slides, flips, the File sheet, the slips and the card springing back. A card still follows the finger. The tests load the real stylesheet and check what an element would do.
- **The focus stays put:** controls wait while a change is saved, which takes the focus off them; the same control, or the same checklist box, gets it back unless the user has gone on; if it is gone, as when a drawer's last card is filed, the card gets it. When the typewriter is put away, the focus goes to the card.
- **A long front** can be scrolled with the keyboard: its text is a Tab stop of its own.
- **The focus ring** is brass yellow on wood and blue ink on card stock.
- **Many drawers:** drawer fronts are at least 44 px wide; those that don't fit go on a second row.
- **Touch targets** are at least 44 px, measured in Chrome in both layouts. A checklist box counts with its whole row. Links inside a text are the exception: they are as high as the text.

### After checking the app against the spec (2026-12-23)

- **A cabinet that can't be opened** (issue #39): an error slip says why, and the cabinet, drawer and card that were on view come back. If the catalogue can't be loaded at the start, "Try again" reads it again; the iPhone home-screen app has no reload button.
- **Logging out needs Vikunja** (issue #40): only Vikunja can end the session, because the app can't remove the refresh cookie. If the logout call fails, the user stays logged in and an error slip says so and why.
- **Mentions** (issue #41) show as "@" and the user's name everywhere a description or pencil note is read, also in the pencil note on the front and in a reply's quote. In that quote the name is plain text, so replying doesn't mention the user again.

### When calls to Vikunja fail (2026-12-24)

- **Vikunja down when the app opens:** the app can't tell whether the session is still valid, so it shows "The catalogue could not be loaded from Vikunja." with "Try again" instead of the login card. A 5xx answer counts as down, because that is what the proxy sends. The login card comes only when Vikunja says there is no session.
- **Every call has a row in `src/failures.test.tsx`** that says what the user sees when it fails. Two have no message of their own: an image that can't be downloaded shows its alt text, and a cabinet whose drawers can't be listed isn't offered for refiling.
- **Linter:** only the two rules about unhandled promises (`oxlint`, type-aware), run by CI.

## Open questions

- **Repeating cards and the done drawer:** Vikunja treats a repeating task refiled into the done drawer differently: it moves its dates on, leaves it not done and puts it back in the default drawer. The catalogue reads the drawers again after a refile, so it shows what Vikunja did, but the slip would still say "Refiled to Done." Decide the slip for that case when it comes up; the fake doesn't model repeating tasks yet.

- **HTTPS setup (postponed, 2026-12-13):** a separate step-by-step guide with a test page, done before the app exists. The steps are specific to the server and kept outside the repo.
- **Several labels per card (later version):** a primary label gives the call number and labels can be reordered. Vikunja stores no order for a card's labels: either rely on the order they were added (test on a test card) or keep the order in the user's Vikunja settings. Reorder with ↑/↓ buttons in the Retype view was suggested.
