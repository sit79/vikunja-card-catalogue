# Decisions and open questions

What was decided for the Vikunja Card Catalogue beyond the design spec (`Vikunja Card Catalogue – design spec.md`), as it holds now. It is ordered by topic: list the headings (`grep '^##' docs/decisions.md`) and read the sections you are about to touch. API details are in [vikunja-api.md](vikunja-api.md), the words in [GLOSSARY.md](../GLOSSARY.md). What a decision replaced is in the file's git history; until 2026-12-24 it was a log ordered by date.

## Scope and rules

- **No deletions:** tasks, comments and labels are never deleted, and the app offers no delete action. A card that is no longer wanted is withdrawn, an unwanted pencil note is crossed out. Taking a label off a card is not a deletion: the label stays in Vikunja and on other cards. The only exception is test cards, which are removed once the tests are done.
- **Users:** the app is meant for every account on this Vikunja instance; the first version is built for you. Each user logs in with their own Vikunja account. Other Vikunja servers are out of scope, so the app keeps the same origin as the instance.
- **Words:** the catalogue's words are the official terms. Code that talks to the API keeps Vikunja's words.
- **Left out of the first version:** related tasks (since then the front names them and they can be looked up, see “See also” under “Front of the card”) and uploading images. There is no estimated time.

## Cabinets and drawers

- **Which projects are cabinets:** every project that isn't archived and has a kanban view, including projects shared with the user and sub-projects (each its own cabinet). The app offers however many there are. "Board" and "Dropped" are names of cabinets, never a kind of thing.
- **Withdrawal cabinet:** each user has at most one; yours is Dropped. Without one there is no Withdraw button.
  - Its kanban view should have a single drawer, but the app shows as many as there are.
  - It is set in `catalogue-config.json`, read from next to `index.html` at startup (`{"withdrawalCabinets": {"<username>": <project id>}}`, gitignored, an example in the repo). A missing or malformed file, or an id that isn't a cabinet, means no withdrawal cabinet. In the code it is one swappable function, username → project id, so that it can come from the user's Vikunja settings later.
- **Switching cabinets:** one button per cabinet, in the header on the desktop and in the cabinet sheet on the iPhone; none if there is only one.
- **A cabinet that can't be opened:** an error slip says why, and the cabinet, drawer and card that were on view come back.
- **Many drawers:** drawer fronts are at least 44 px wide; those that don't fit go on a second row.
- **Card tabs** show `#index` and the title without the emoji at its start, cut to 20 characters plus "…" when it is longer than 22. They are a single row that scrolls sideways in both layouts, because real drawers hold many cards. Scrolling stops at the first and last card, while Previous and Next wrap around. The current card's tab is scrolled into view when the card changes.

## Card number, call number and stamps

- **Card number:** `#` plus the task's per-project `index`, the number Vikunja's kanban view shows. It is the user's main reference, because Vikunja doesn't show the global `id`; it also names a card in a conversation with Claude Code.
  - Internally, the app identifies tasks by `id`, because that is stable and the API uses it.
  - A card that changes cabinet gets a new number from Vikunja, and shows it.
  - A number alone is ambiguous across cabinets; look a card up with its project: `GET /projects/{p}/tasks/by-index/{index}`.
- **Call number:** the short form of the card's label + card number + a title cutter, e.g. `AFU 12 S58`. If a card has several labels, the first one Vikunja returns counts.
- **Short form of a label,** at most 6 letters, by the first rule that fits:
  1. The line `Call number: XXX` in the label's description in Vikunja, in any case, cut to 6 letters. The app only reads it.
  2. A label of up to 6 letters is used whole in capitals, even with several words or in CamelCase (Hi Fi → HIFI, MyPC → MYPC).
  3. A longer label of several words or in CamelCase uses the first letter of each word (CoderDojo → CD, Bathroom repairs → BR).
  4. Any other label keeps its first letter, drops the vowels after it and is cut to 6 (Amateurfunk → AMTRFN).

  A card with no label uses `GEN`. Two labels may have the same short form; the Retype view shows the full names.
- **Your labels get:** Amateurfunk AFU, Career CAREER, CoderDojo DOJO, Finances FIN, Home HOME, Homelab HOMLAB, Personal PERS. These are set in the label descriptions, not in the code.
- **Title cutter:** the first letter or digit of the title as shown (without the emoji at its start) in capitals, then 10 + (`id` mod 89), e.g. `S58`; `X` for a title without letters or digits.
- **Stamp words:** the default drawer → Received, the done drawer → Completed, a drawer named Open → Shelved, Doing → On loan, any other → its own name in capitals. Every card in the withdrawal cabinet gets Withdrawn.
- **Stamp dates:** Received uses `created`, Completed `done_at` (without one, `updated`), every other stamp `updated`. That any small edit moves those dates forward is accepted; Vikunja doesn't record when a card was refiled.
- **Dates** print as `14 MAR 2026`, in the user's time zone. Vikunja's zero time (`0001-01-01…`) means a date was never set.
- **Date stamps instead of history:** the back shows only what Vikunja stores: received (`created`), last changed (`updated`) and, for a done card, completed (`done_at`). `done_at` alone doesn't count: when a cabinet's only drawer is also its done drawer, as in Dropped, Vikunja also sets it on a card withdrawn there that isn't done, and it stays when the card is restored (checked on a test card, 2026-12-24). No history is stored anywhere else.

## Front of the card

- **Emoji at the start of a title are hidden,** with the space after them, on the front, on the card tabs and in the Retype view: they are useful in Vikunja's own frontend but don't fit a typewritten card. They stay in Vikunja. All emoji there are hidden, whichever they are; emoji further on, and digits and symbols shown as text (`3D`, `#1`, `©`), stay. A title of only emoji is shown as it is. Emoji outside card titles are shown, and there is no setting.
- **Struck twice:** the title on the front is bold the way a typist made it, with every letter typed a second time slightly to the right. So is bold text in descriptions (table headings included), in whatever is in the typewriter, and on the typewriter's bold key. Special Elite has no bold, and the browser's imitation hardly shows; Courier Prime's real bold looks like a second typewriter. The card tabs are too small for it, the title field in the Retype view stays plain, and pencil notes are handwritten, so they aren't struck twice.
- **See also** is the second line of the front, under the call number and flush with it, and the red line runs under it. It names the related cards: `Cf. #14, #22, #3†.` ("Cf." is short for "compare".) Until December 2026 this line was the tracings, which also held the labels and “I. Title.”; the call number already stands for the label. A card with several labels therefore shows only the first one on the front.
  - A card without related cards has an empty line there, so the red line stays at the same height from card to card.
  - A see-also too long for one line wraps, and the red line, the text below and the DO NOW stamp move down with it. It scrolls away with the text, like the top line.
  - The frame of the priority dropdown reaches further above its letters than below, so that it doesn't reach into it; its touch area stays 44 px.
  - Only the front has the lower red line. On every other card and sheet it stays under the first line.
  - All kinds of Vikunja relation read the same; telling blocking cards apart needs a design of its own.
  - Every related card is named, once: those in the card's own cabinet first, then the other cabinets' in their order, lowest number first in each. None are only counted, because each can be looked up.
  - **A withdrawn card** has a dagger after its number instead of its cabinet's name, also on a card that is withdrawn itself: `Cf. #3†, Board #12.` Special Elite has the dagger, in the latin-ext file the app already includes. Striking the number through was turned down, because Vikunja strikes finished tasks through.
  - A related card in any other cabinet is named with it: `Garden #5`. A card number alone would point to the wrong card. A related task outside every cabinet, such as in an archived project, isn't a card and is left out.
  - Finished cards are named like any others.
  - A Vikunja relation added or removed meanwhile shows on a card after the next saved change to it, because Vikunja's reply, or the card read again after a label or a pencil note, holds its related tasks. It shows on every card when the drawers are read again. A saved change to a related card itself, such as a new title, shows at once on the cards of the open cabinet.
  - The reply with the drawers already holds `related_tasks`, with each task's `index` and `project_id` (checked on the real instance, 2026-12-25), so naming them takes no further call.
- **Looking up a related card:** each number in the see-also is a button that brings that card on view, front up, in whichever drawer or cabinet it is, the withdrawal cabinet included. The focus goes to the card.
  - **The way back** is the see-also of the card looked up: Vikunja keeps relations in both directions, so it names the card the user came from. There is no back button.
  - The numbers are typed like the rest, with a thin underline. The card's title shows on hover and is read out by a screen reader, with the cabinet's name for a withdrawn card ("Dropped #3"). Their touch areas are as large as the numbers beside them allow, which can be less than 44 px, as for links inside a text.
  - While a change is being saved, the numbers wait.
  - A card in the drawers already read is shown from them, without asking Vikunja again, as when its tab is clicked. If it was moved in Vikunja since, that shows once the drawers are read again.
  - **A card that is no longer where the see-also said** is read by its `id` to find where it is now, and opened there. If it can't be found or opened, the card that was on view stays or comes back, and an error slip says why: "Card #14 not looked up: …".
- **Imprint line:** cabinet › drawer, year received and checklist progress.
- **Pencil asterisk:** a card with pencil notes has a handwritten asterisk in pencil grey after its call number, and a smaller one after the card number on its tab. A card without any has none. Until December 2026 the front showed the first line of the newest pencil note at the bottom left; that corner now stays empty.
  - Every pencil note counts, also a crossed-out one and one that holds only an image. One or many look the same.
  - It isn't a button: only Turn turns the card. "Has pencil notes" shows on hover and is read out by a screen reader.
  - On the front it scrolls away with the call number. It hangs in the gap before the priority dropdown, so it never makes a long call number wrap on the iPhone.
  - The numbers in the see-also don't have it: they already use † for withdrawn cards.
- **Description HTML** is sanitised with DOMPurify before it is shown: no scripts, event handlers, styles or form controls except checklist boxes. A box shows Vikunja's `data-checked` on its item. Links open in a new tab.
- **Mentions** show as "@" and the user's name wherever a description or pencil note is read, also in a reply's quote.
- **Images:** Vikunja's editor stores an attached image with its address in `data-src` and `src="#"`; the front, the back and the Retype view all read `data-src` first. Images that are Vikunja attachments (`…/api/v1|v2/tasks/{id}/attachments/{id}`, on any host) need the login, so the app downloads them through the client and shows them from memory; the browser never requests them itself. Other images load as they are.
- **Checklists:** ticking a box changes `data-checked` in the stored HTML (and the box's `checked`, which Vikunja's editor keeps in step) and leaves everything else untouched. The HTML is edited as text, not parsed and rewritten; the result is accepted only if, read again, exactly that one item flipped. A checklist the catalogue can't tick safely, or whose items on screen don't match the stored ones, is left alone with the error slip "this checklist can't be ticked here; tick it in Vikunja". Items that another client stored without a box or a block around the text are shown with both, as in Vikunja's editor; ticking one never writes a box into the stored HTML.
- **A long front:** the card is a frame at least 440 px high that grows with its text up to the height of the window (less the header); it holds the signal clip, the drawer's stamp and the rod hole. The typed text scrolls inside it, also with the keyboard: it is a Tab stop of its own. The DO NOW stamp stays in view while it scrolls.
- **The signal clip** sits at the middle of the card's top edge, since the priority dropdown takes the top right.
- **The priority dropdown** ends at the right margin and has the card's own colour, so only its dashed frame and the arrows set it apart. The browser draws the arrows, so they look different in Safari and Chrome. The card number stood to its right until December 2026; the call number shows it on the front, and so does the card's tab above.

## Back of the card and pencil notes

- **Turning over:** only with the Turn button (it reads Front on the back). A tap or a click on the card doesn't turn it: that got in the way of selecting text. Going to another card shows its front.
- **Pencil notes are read when the back is turned,** all of them, with `comments(taskId)` (Vikunja pages them, 50 a page, oldest first; checked on the real instance). If they can't be read, the back says so and still shows the date stamps. They are read again after every save, and when the page was pulled down to read everything again, so the back is right even if the card was turned meanwhile.
- **Shown as their HTML,** newest first, sanitised like the description; checklists in them are read-only. Each is signed with its author (display name, else username) and date; all are in the same pencil hand. Every one can be read in full from the card.
- **Continuation cards:** the back is a card with continuation cards stapled behind it, instead of scrolling. Each holds as many pencil notes as fit. The first holds the date stamps and the "Add a pencil note" field. "Card 2 of 3" with ‹ › turns them.
- **Room on the back is reckoned in handwritten lines,** not measured, so the split is the same on every screen and testable: about 40 characters a line; a pencil note longer than 4 lines collapses with "read more" and counts as 4; each takes one more line for its date. The back holds 8 lines, each continuation card 14. A pencil note always goes on a card, however long. If the estimate runs over on a narrow card, the back scrolls inside the card.
- **Adding:** text typed in the field stays when the card is turned or Vikunja refuses it, until it is added or the page is reloaded.
- **Only their author can change pencil notes,** because Vikunja allows no one else to. Your own show Edit and Cross out; those by others (e.g. `bot-claude`) show Reply. This replaces "every note" in issues #1 and #10.
- **Cross out / Uncross** is how a pencil note is taken back; it stays visible in place, struck through for everyone.
  - It writes `<s>` around the whole stored HTML, and nothing else; Uncross takes exactly that off. A strike-through inside a pencil note is not crossing out.
  - It first reads the pencil note as Vikunja has it now, so an edit made elsewhere isn't overwritten.
  - If a crossed-out pencil note is edited in Vikunja's own editor, that editor may move the strike-through inside the paragraphs; it then still looks struck through but offers Cross out.
- **Reply:** Vikunja has no comment threads, so a reply is a new pencil note that starts with a quote, in the normal newest-first order. The "Add a pencil note" field turns into "Reply to …" with the quote above it and Cancel reply. The quote is a `<blockquote>` with the first line of the answered pencil note's own words, cut at a word to at most 60 characters. A mention in it is plain text, so replying doesn't mention the user again.
- **Edit** puts the pencil note in the typewriter, in place of the back: the same editor as Retype, with Cancel and "Save pencil note". Afterwards the back returns at the same continuation card, or the last one if there are fewer now. The buttons on the pencil notes wait until the back has read them again.
  - A crossed-out one is edited without its line, and saving puts the line back around the whole of it.
  - An emptied one isn't saved; the error slip points to Cross out. An image or a mention alone counts as something.

## Saving to Vikunja

- **Every change waits for Vikunja.** While a change is on its way, the card stays as it is and its controls are disabled. When Vikunja accepts, the card is rebuilt from the task Vikunja returns, so its dates and number are Vikunja's. A change to a card's fields never changes its pencil notes, so the card keeps the ones read with the drawer, whatever the reply holds. When Vikunja refuses or can't be reached, an error slip says why and the card stays as Vikunja has it.
- **Slips:** a confirmation slip shows for 2.8 seconds ("Priority set to Urgent."). An error slip names what didn't happen and why ("Priority not changed: you don't have permission to change this card.") and stays for 6 seconds, so there is time to read it.
  - **What it blames** is what the catalogue was trying to do when Vikunja refused: "you don't have permission to open this cabinet" when the drawers can't be read again after a refile, although the card itself is fine. The attempts are opening or changing a card, a pencil note or a cabinet, looking up a card, reading the labels and adding a label. Reading the pencil notes counts as opening the card. A refusal that fits none of them, as when logging out, is given in Vikunja's own words, instead of blaming the card. If the drawer a card is filed into is gone in Vikunja, the slip still says that of the card.
  - **When only part of a change worked,** it names what was done and then everything that wasn't, and why: "Restored to Board › Inbox, but not into Open: the drawer is full; the drawers couldn't be read again: …".
  - **Where:** at the bottom centre on the desktop; on the iPhone always at the top, just below the status bar and the Dynamic Island, sliding in from above. There it lies over the drawer fronts, which still take taps. The top edge of the card was turned down, because a slip would cover the call number and the priority just changed.
  - **While a sheet is open** a slip lies on top of everything, above the shade and the sheet, at full brightness, and a screen reader reads it out. It may cover the title of a very long sheet for as long as it shows. A slip from an earlier change leaves the open sheet alone.
  - Tried on a real iPhone (2026-12-27): slips and sheets work well without the keyboard, after a fix for sheets that slid past their place as they opened.
  - **With the on-screen keyboard open** a slip stays within the part of the screen that is still visible, in every view with a text field: on the iPhone at its top, just below the status bar, where it may cover the title or some text while taps still go through it; in the desktop layout (an iPhone on its side, an iPad) at its bottom, just above the keyboard. When the visible part changes, the slip follows until its time is up, without sliding in again; on a page zoomed in with two fingers it follows only up and down. An iPhone pushes the page up instead of making it smaller, so a place fixed to the page isn't enough. Just above the keyboard was turned down for the iPhone layout, because it could cover Cancel, Save card and the formatting keys; so was putting the keyboard away, because the user would lose their place in the text. Tried on a real iPhone (2026-12-27): it works.
- **Changes** go as `PATCH` with `application/merge-patch+json` and only the changed fields. Text is written as HTML, never as Markdown, which loses formatting.
- **A change made elsewhere isn't overwritten:** saving a retyped card or an edited pencil note first reads it again. If what would be sent has changed since it was read, nothing is sent, an error slip says so, and what was typed stays. A retyped title or description is compared with what it was when the Retype view opened, also when saving again after only some of the calls worked: a field that wasn't retyped is never sent, and one that was is refused if Vikunja holds something else by then. A title or description that Vikunja already holds as typed isn't refused; after a label was changed it counts as retyped, even if the reply to that call was lost.
- **After a pencil note is added, edited, crossed out or uncrossed** the card is read again, because that moves the task's `updated`. If that read fails, the pencil note still counts as saved.

## Refiling, withdrawing, restoring

- **Where to:** a card can go to any drawer in any cabinet. The File panel lists the current cabinet's drawers, then each other cabinet's under "Refile to a drawer in “X”"; the withdrawal cabinet appears only as the red "Withdraw to “X”" button. A withdrawn card offers "Restore to a drawer in “X”" for every other cabinet. Other cabinets' drawers are read once at startup, without their cards.
- **Within the cabinet** it is a bucket move. Then the cabinet's drawers are read again, so counts, order and `done` are Vikunja's (the catalogue never sends `done`). If they can't be read, the slip says the card was refiled but the drawers couldn't be read.
- **Into another cabinet** it is `PATCH {project_id}`: Vikunja puts the card in that cabinet's default drawer, or in its done drawer if the card is done (checked on a test card). A bucket move follows if the chosen drawer is another. Withdrawing goes to where Vikunja puts it, with no bucket move.
- **Withdrawing leaves done as it was,** for done cards and others, also when the withdrawal cabinet's only drawer is its done drawer (checked on a test card, 2026-12-24). Restoring a done card to a drawer other than the done drawer clears done; restoring it to the done drawer keeps it.
- **Afterwards** the next card in the drawer comes forward; after the last card, the one before it. If the user went to another card or drawer meanwhile, they stay where they went.
- **Slips** name the cabinet when it changes: "Refiled to Garden › Beds.", "Restored to Board › Open.", "Withdrawn to Dropped." If the cabinet changed but the drawer couldn't: "Restored to Board › Inbox, but not into Open: …".

## The typewriter: retyping a card

- **While something is in the typewriter** (a card, a new card or a pencil note), the drawers, card tabs, cabinet switch and File panel wait and Previous, Turn and Next are hidden, so nothing typed is lost by going to another card. Saved or cancelled, a card comes back front up.
- **The hidden emoji of a title** go back in front of it on Save card, exactly as they were stored. An emoji typed at the start replaces them; taking them off without another is done in Vikunja. A new card is saved as typed, and changing a label doesn't change the emoji.
- **The editor reads and writes the same HTML as Vikunja 2.8's** (checked against Vikunja's public source): TipTap's starter kit plus link, sub- and superscript, tables, checklists, images and typography, checklist items with their `data-task-id`, quotes with their `data-comment-id`, coloured table cells and mentions. Vikunja's pop-ups (commands, emoji, mentions), code colouring and Markdown paste are left out; none of them changes how stored HTML is read. HTML that another client wrote is tidied the way Vikunja's editor tidies it, but only when the text is really changed. Images stored inside the HTML (`data:`) are kept, which Vikunja's own editor doesn't do.
- **Unchanged** means the editor's HTML is what it was when the view opened, not that it equals the stored HTML. Empty lines at the end don't count. Saving with nothing changed sends nothing, closes the view and shows no slip.
- **Keys:** one row of typewriter keys: bold, italic, underline, strikethrough, heading, bullet, numbered and check lists, link, quote, code.
  - Heading makes a second-level heading, or a paragraph again (`# ` to `###### ` give the other levels). Code is for text within a line; three backticks start a block.
  - Link opens a field for the address; `https://` is added when no scheme is typed, an empty address takes the link off, and a kind of address the editor can't keep is refused. As in Vikunja, only full addresses (`https://…`) become links by themselves.
- **`- [ ] ` needs a rule of its own:** TipTap turns the dash into a bullet list before the box is typed. `- [x] ` makes a ticked item. Only the line typed changes: bullets around it stay bullets, and a checklist next to it takes it in.

## Labels

- **One label per card (first version).** The Label field in the Retype view, below the description and also there for a new card, shows the label by its full name with × to take it off, or a field with suggestions to set one. It is saved with "Save card"; Cancel discards it. The front stays read-only.
- **A card with several labels** (set in Vikunja) shows only the first, in the call number, on the front. The Retype view names them all without × or field, with "This card has several labels; edit them in Vikunja." The catalogue never takes labels off on its own.
- **Suggestions** are read when the label field is entered: the labels Vikunja shows the user, by name. While typing, names that start with the text come first, then names that hold it. "New label: …" is offered only when no label has that name, in any case.
- **A name typed but not picked** counts if a label has it, in any case. Otherwise nothing is saved and the error slip points to "New label: …", so a typo never becomes a label.
- **A new label is created on Save card,** without a colour and with an automatic short form. The labels are read again first, so a label that exists by then is used instead of making a second one with the same name. Typos are cleaned up in Vikunja's own frontend.
- **Order of the calls when retyping:** the card is read again and checked; then the label is created if it is new, the old one taken off, the new one put on; the title and description go last. If a later call fails, the slip says what was and wasn't done ("“Home” taken off, but “Garden” not put on: …"), a new label that was created included, the view stays open and Save card does only what is left.
- **Labels changed elsewhere aren't overwritten:** if the card's labels are no longer the ones the catalogue read, a label change is refused like any other change made meanwhile. A change of only the title or description goes through.

## Typing a new card

- **Where:** "Type a new card" is in the File panel (on the iPhone, the File sheet) of every cabinet, the withdrawal cabinet included. An empty drawer has no card to file, so its panel ("File a card") holds only this button and “Find a card”. It opens a blank Retype view.
- **What is saved:** the card goes into the default drawer of the cabinet on view. Priority and the other fields keep Vikunja's defaults; an empty title is not saved. After saving, the drawer the card is in opens with the new card on view, front up; Cancel goes back to the card that was on view.
- **Order of the calls:** the label is looked up, and created if it is new; then the card is created with its title and description; the drawers are read to see where Vikunja put it, because the reply doesn't say; it is refiled to the default drawer if it isn't there; the label is put on; and the drawers are read again if anything changed after the first read. A label that can't be had therefore stops everything before a card exists.
- **The default drawer** is the one Vikunja had when the page was loaded. If it is changed in Vikunja meanwhile, a new card still goes to the old one until the page is reloaded or the drawers are read again by a pull.
- **Once the card exists, the view closes,** whatever fails afterwards, so that Save card can't make the same card twice. The slip names what is missing ("Card #12 typed and filed in Inbox, but “Garden” not put on: …"). If the card itself is refused, what was typed stays; a new label created for it is named in the slip and used when it is saved again.

## Finding cards

Decided and built on 2026-12-27.

- **What it does:** Find narrows the open cabinet to the cards that match, as the filter of Vikunja's kanban view does. All its drawers are searched, the done drawer included; other cabinets are not, because card numbers are per cabinet. A withdrawal cabinet can be used with Find like any other once it is open. A list of matches in the sheet was turned down, because the user wants to page through the found cards.
- **After finding cards or showing all again,** the focus goes to the card on view.
- **It works on the cards already read,** without asking Vikunja, and never writes. Nothing is remembered between sessions.
- **Where:** "Find a card" is below "Type a new card" in the File panel and the File sheet, also for an empty drawer, and waits when the other buttons do. On the iPhone the Find sheet takes the File sheet's place; on the desktop it is a dialog.
- **The `/` key** opens it in the desktop layout too, whatever the keyboard layout needs to type a `/`. It does nothing special while the user is typing in a field, while a dialog is open or while the button waits.
- **The Find sheet** has, from top to bottom: "Card number or words", which has the focus at once; Label ("Any label", then the labels on this cabinet's cards by name, and the filter's own even if no card has it any more); Priority ("Any priority", "Low and above" … "Urgent and above", "DO NOW"); the Show button; Close, which changes nothing. While a filter is on, it opens filled in, with the words selected so that typing replaces them, and also has "Show all cards"; otherwise it opens blank.
- **What matches:** everything filled in has to match.
  - `#64` and `#064` find only the card with that number. A bare `64` or `064` finds that card and the cards with the typed digits in their text.
  - Words are looked for in the title and the description as shown, not in link addresses. Every word has to occur, in any order and any case; parts of words count. Pencil notes aren't searched: only the first 50 of a card are read with the drawers, so some would be missed silently.
  - A label matches any of a card's labels, not just the one in its call number.
- **The Show button** counts while the user types: "Show 12 cards". Enter does the same. With no match it says "No card found"; with nothing filled in, “Show cards”. In both cases it can't be pressed.
- **A single match isn't filtered:** the button says "Show card #64", and that card comes on view with the whole cabinet around it. A filter that was on ends. Going to a card by its number is the most frequent use, and a filter would have to be cleared every time.
- **The card on view when a filter starts:** the one with the number typed; otherwise the present one if it matches; otherwise the first match in the open drawer, or in the first drawer that has one.
- **While a filter is on:**
  - All drawers stay in place and count only the found cards. Those without any are dimmed, can still be opened, and say "No card found in this drawer". Tabs, Previous, Next, swiping and "Card 1 of 3" know only the found cards, within one drawer as always.
  - A typed line between the drawers and the tabs says what was found, e.g. `Found: “antenna”, Homelab, High and above · 12 cards`. Its × shows all cards again; its text opens the Find sheet.
- **Which cards are found is settled when Show is pressed.** A card that stops matching, because its priority was lowered for example, stays, so that none disappears under the user's hands. A refiled card stays found in its new drawer; a card that leaves the cabinet is gone.
- **Reading again** works out the matches afresh. The filter stays even with one match left; with none it ends and the user stays where they are. If the card on view no longer matches, the found card that now lies in its place comes on view.
- **What else ends a filter:** opening another cabinet, looking up a card that isn't among the found ones, typing a new card, and no found card being left.
- Tried on a real iPhone (2026-12-27), in Safari and from the home screen: the keyboard opens at once, and the field and the Show button stay in view above it.

## The iPhone layout

- **When:** a screen up to 600 px wide that is used with a finger (`(max-width: 600px) and (pointer: coarse)`), asked in one place (`useMedia.ts`); the styles follow its `phone` class. A phone on its side and a narrow desktop window get the desktop layout.
- **Bottom bar and File sheet:** the bar is ‹, Turn, the knob, File, ›. The File sheet is a modal dialog, "File card #12", with the same filing actions as the desktop panel; Close, Escape or a tap beside it puts it away, and so does every action. The bar stays in an empty drawer with only File and the knob working, as File is the way to type a new card or find one. While something is in the typewriter there is no bar.
- **No header:** its row goes to the card. The cabinet's name and the "Inbox drawer · Card 1 of 3" line are only read out by a screen reader. Nothing on the main screen names the open cabinet; the front of a card does ("Board › Open, 2026").
- **Knob and cabinet sheet:** the knob is a round, domed brass knob on the bare wood, with the stars of Leo punched into it; a screen reader hears "Cabinets and log out". It opens the cabinet sheet, which looks and closes like the File sheet: the name plate with the open cabinet's full name, a button per cabinet with the open one marked, Log out set apart, Close, and the version at its foot (no longer in the File sheet). Every action in it puts it away, so that the user sees the card and not the sheet.
  - **The stars of Leo** are decoration only, as if struck by hand: the constellation's nine main stars, without lines, each a single slightly uneven punch mark, larger for a brighter star. They lie as seen in the sky, with the head at the upper right, placed by their catalogue coordinates (J2000); its outermost stars are about 35 pt apart on the 52 pt knob, and the figure shrinks with it. They are the same in every cabinet and on the knob on its own, sink with it when it is pressed, and otherwise change only when sunlight hits the knob. A screen reader doesn't mention them.
    - Tried on a real iPhone (2026-12-27): they look right.
    - Turned down, after drawings of each: the same stars joined by lines, the zodiac sign ♌ (plain, struck unevenly, struck twice, in a ring) and the Greek letter lambda, small and capital. Until December 2026 the knob had no symbol.
  - **Sunlight on the knob:** now and then the knob shimmers once, as if a beam of sunlight hit it. A soft, slanting beam sweeps over the brass from left to right in 1.1 s, each star glints for 0.75 s as the light reaches it, and the wood around the knob glows a little; after about 1.6 s all is as before.
    - **When:** once each time the catalogue has opened, after logging in or because the user still was, and after reading again. Not when the user comes back to the app while it is still open, nor when another cabinet is opened.
    - **Only once everything is in place:** the first card (or, without one, what the cabinet shows instead) after opening, and the page slid back after reading again. So the light also says that all is up to date.
    - **Not if it failed:** no shimmer when the catalogue couldn't be loaded or reading again ended in an error slip.
    - **It never gets in the way:** the knob works meanwhile. A sheet or the typewriter ends the shimmer, and it isn't made up for later. With Reduce Motion there is none. A screen reader doesn't mention it.
    - Tried on a real iPhone (2026-12-27), after logging in and after a pull: both look right.
    - Turned down, after trying each: a narrow beam without glinting stars, and a warm light that swells and wanders over the dome, which washed out the stars.
  - **Without a bar** (the catalogue is opening or couldn't be loaded, there are no cabinets, or a cabinet has no drawers) the knob sits alone at the bottom, and its sheet shows what there is, at least Log out. Until the app knows whether the user is logged in, there is no knob either.
  - **While something is in the typewriter** there is no knob, so Log out waits too and nothing typed is lost.
  - Tried on a real iPhone (2026-12-27), before it had the stars: it works well.
  - A knob in the row of drawer fronts was turned down because it makes the drawers narrower, and one floating over the card because it covers text or stamps.
- **The bar's height:** its buttons end 18 pt above the edge of the screen, not above the whole strip that iOS keeps for the home indicator (34 pt): about as low as they can go without touching the indicator's line or being cut into by the rounded corners. The knob on its own and the Retype view end there too, and the card gets the room.
  - **The page's height is `100lvh` in the home-screen app,** because iOS gives a wrong `100dvh` there: short by the status bar (793 instead of 852 pt) from the start until the on-screen keyboard has been open once. `100lvh` was right before and after (measured on a real iPhone, iOS 27.3.1, 2026-12-27); the sheets and slips then use the whole screen too. In Safari the page keeps `100dvh`, because there `100lvh` reaches behind Safari's bars. A similar iOS bug is reported as [WebKit 313800](https://bugs.webkit.org/show_bug.cgi?id=313800).
- **The arrows follow the screen's corners:** the lower outer corner of ‹ (left) and › (right) is rounded by 38 pt, so that the wood between button and screen stays about equally wide around the corner: the 55 pt commonly listed for the user's iPhone (Apple publishes no figure), less the gap of 16 to 18 pt. With 6 pt the corners ended less than 4 pt from the screen's curve; with 38 pt it is about 16. The other corners, the size and the place of the buttons stay, and so do the arrow signs, which don't look off-centre.
  - **Only where iOS keeps a strip for the home indicator** at the bottom, as in the home-screen app. In Safari, whose own bar lies below, and on an iPhone with square screen corners they keep 6 pt.
  - **One value for all iPhones,** because a web app can't ask for the screen's corner radius; on others it is a few points off.
  - The card in the typewriter reaches as low but keeps its 8 pt corners, because it is a paper card.
  - Tried on a real iPhone (2026-12-27), in Safari and from the home screen: both look right.
- **Pull to read again:** pulling the page down reads the cabinets, drawers, cards and the pencil notes on view from Vikunja again; the user stays at the same drawer and card, on the same side, and an unsaved pencil note stays.
  - **Where:** only in the home-screen app held upright, because Safari has a pull of its own and the desktop layout scrolls the page. It starts anywhere on the main screen but the bottom bar, drawer fronts and tabs included, where a tap still opens them; on a card only when its text is at the top. It also works on an empty drawer, in a cabinet without drawers and without any cabinets. "The catalogue could not be loaded" keeps its "Try again" instead.
  - **When not:** while something is in the typewriter, a sheet is open or a change is being saved; nor while a text field is in use, because with the on-screen keyboard open a finger moves the page over it.
  - **What it looks like:** the whole page follows the finger with some resistance and uncovers bare wood with a typed line: "Pull to read again", then "Let go to read again" once it is far enough, then "Reading the drawers…". Until Vikunja has answered, the page stays down a little and the controls wait, as during a save. Then it slides back, without a slip; with Reduce Motion it follows the finger but jumps back. It stays down for at least 0.8 s and slides slowly (0.38 s, gently at both ends), because Vikunja often answers at once, and the page shouldn't jerk up.
  - **If it fails,** an error slip says why and everything stays as it was. The pencil notes are read once the drawers are; if only they can't be read, the back says so, as when it is turned.
  - **If the card on view is no longer in the drawer,** the drawer stays open and shows the card that now lies in its place, or the last one. If the drawer is gone, the cabinet's first drawer opens; if the cabinet is gone, the first cabinet.
  - Tried on a real iPhone (2026-12-27), together with the lower bar: both work, and the page settles and slides back smoothly.
  - Starting the whole app afresh was turned down, because it goes back to the first cabinet and loses unsaved pencil notes. A new version of the app therefore still needs the app closed and opened again.
- **Swiping** works with a finger in both layouts, not with the mouse. The first 10 pt decide whether the finger swipes or scrolls. A second finger ends the swipe. While text on the card is selected, a drag changes the selection and doesn't move the card. On the back a swipe turns the continuation cards; past the last or first one it goes to the next or previous card.
- **Checklist items:** a tap on an item's text on the front ticks it, a drag that starts there swipes, and a long press on the text (over half a second) or dragging the mouse over it selects it without ticking. The box always ticks. In pencil notes checklists are read-only, and a tap does nothing.
- **Text can be selected** with a long press, on the front and on the back. Checked on a real iPhone (PR #50), together with swiping and checklist items.
- **Home screen:** the manifest is `public/manifest.webmanifest`; the PNG icons are drawn from `public/icon.svg`. There is no service worker. The app expects to be served at the root of its address.
- **Checked on a real iPhone** (2026-12-23, issue #34), from the home screen: it opens as a standalone app with its icon, and nothing hides under the status bar, the Dynamic Island or the home indicator; with the on-screen keyboard open, the field being typed in, the formatting keys and Cancel and Save stay within reach, on cards and in pencil notes; and a long press to select text on the back didn't turn the card, when a tap still did.

## Motion, keyboard and touch

- **Going to another card uncovers it:** the other card already lies behind the present one, which moves out of the way in 0.34 s, tilting. It leaves to the right when the user goes back in the drawer (Previous, a swipe to the right, a tab, or a related or found card further left), otherwise to the left, also after filing a card and when another drawer of the cabinet is opened, with an empty drawer's card moving like any other. Going around the end of the drawer keeps the side of the button.
  - **The card behind** is the real one, its complete front, not a preview. It lies slightly crooked and a little smaller, like the upper of the two blank cards, and straightens as the present card moves away. At rest only the two blank cards show.
  - **During a swipe** it is there from the start of the drag: the next card when the finger goes left, the previous one when it goes right, changing over if the finger does. A swipe that is too short (up to 70 px) lets the present card spring back over it. The next swipe doesn't have to wait until the last card is gone.
  - **On the back** the next or previous continuation card lies behind in the same way, and past the last or first one the front of the next or previous card. The ‹ › buttons between continuation cards turn them in place, without movement.
  - **A drawer's only card** has just the blank cards behind it: it follows the finger and springs back, and Previous and Next don't move it.
  - **Simply there, without movement:** the first card after logging in; the first card on view in another cabinet, also when it was looked up, because the desk is empty while the cabinet is read; and a new card just typed.
  - **In the desktop layout** the leaving card goes about one card width, over the filing panel, and fades out towards the end. Until the present card is let go, the card behind is cut to its height, so that a longer one doesn't cover the buttons.
  - Checked on a real iPhone (2026-12-26, PR #76).
  - Tucking the leaving card in at the back of the pile was turned down: closer to a real drawer, but slower and busier when going through many cards.
- **The flip** plays only when the card is turned over, not when another card comes forward.
- **Reduce Motion** is asked in one place (`useMedia.ts`), which leaves the `motion` class off the page; the styles animate only inside that class. That covers cards moving away, flips, the sheets, the slips, the card springing back, the page sliding back after a pull and the sunlight on the knob. A card still follows the finger and uncovers the one behind it, and so does the page when it is pulled down; once it is let go, everything happens at once. The tests load the real stylesheet and check what an element would do.
- **The focus stays put:** controls wait while a change is saved, which takes the focus off them; the same control, or the same checklist box, gets it back unless the user has gone on; if it is gone, as when a drawer's last card is filed, the card gets it. When the typewriter is put away, the focus goes to the card.
  - **Gather the rules before adding another** (decided 2026-12-28): each case has an effect of its own, most of them in `CabinetView.tsx`. That works and is tested, so it stays for now. The next feature that needs a focus rule of its own, such as reordering labels with ↑/↓ buttons, starts by moving them into one module, `useKeepFocus.ts`. Some rules always give the card the focus, others only if nothing else has it; that difference stays.
- **The focus ring** is brass yellow on wood and blue ink on card stock.
- **Touch targets** are at least 44 px, measured in Chrome in both layouts. A checklist box counts with its whole row. Links inside a text are the exception: they are as high as the text. The numbers in the see-also may be smaller too, but are as large as their neighbours allow.

## Session and failures

- **Login:** the app logs in with your Vikunja username and password (and TOTP code if 2FA is on) via `POST /login`. It keeps the short-lived token in memory and renews it with the refresh cookie. No API token is stored in the frontend.
- **Vikunja down when the app opens:** the app can't tell whether the session is still valid, so it shows "The catalogue could not be loaded from Vikunja." with "Try again" instead of the login card. A 5xx answer counts as down, because that is what the proxy sends. The login card comes only when Vikunja says there is no session. If the session is fine but the catalogue can't be loaded, the page is the same. The iPhone home-screen app has no reload button, hence "Try again".
- **Logging out needs Vikunja:** only Vikunja can end the session, because the app can't remove the refresh cookie. If the logout call fails, the user stays logged in and an error slip says so and why.
- **Failures without a message of their own:** an image that can't be downloaded shows its alt text, and a cabinet whose drawers can't be listed at startup isn't offered for refiling. If they can't be listed when everything is read again, the ones known stay.

## Docker image and proxy

- **Hosting:** the app runs next to Vikunja and is served from the same origin. Remote access is through Tailscale, as for the other services.
- **Two containers:** the image serves only the static app (Caddy, port 8080, not as root); a separate Caddy in front passes `/api/v2` to Vikunja and everything else to the image. Other paths under `/api` don't reach Vikunja.
- **The configuration is a mounted folder,** `/etc/catalogue`, not a single mounted file: many editors replace a file when saving, and the container would keep seeing the old one.
- **The refresh cookie depends on Vikunja's `service.publicurl`** (see [vikunja-api.md](vikunja-api.md)); the proxy passes the cookie on unchanged.
- **Plain HTTP is enough:** the app is reached on the home network or through Tailscale, which encrypts the connection itself, and nothing in the app needs HTTPS. A setup with Tailscale Serve was planned and dropped.
- **Checked on a real Vikunja 2.9.1** (2026-12-23), over plain HTTP with an `http` public URL: logging in through the proxy and staying logged in after a reload; and on a test card typing, priority, ticking, a pencil note, retyping, refiling, withdrawing and restoring.

## Versions and releases

- **A version is a git tag on a commit of `main`**, such as `v1.0.0`, set when the user decides that the merged work is worth a number, not on every merge. Every tag gets a GitHub release with notes generated from the merged pull requests, except those labelled `internal`, which change nothing for the user. Only `v` and three numbers count as a version; the build ignores other tags.
- **The first version is `v1.0.0`**, on the first commit with everything a release needs: the app shows its version, also from the Docker image, and the release steps are written down. Earlier commits stay untagged.
- **What the numbers mean:** major: whoever runs the app has to do something when updating (change the configuration, upgrade Vikunja); minor: there is something new to see or do; patch: only fixes.
- **The build reads the tag itself.** For this `.git` goes into the build stage of the Docker image, so updating needs no extra step that could be forgotten; the finished image still holds only the app.
- **What it says:** "Version 1.0.0 · abc1234", the version and the commit's short hash, which shows on a tagged commit too. A build past the tag says by how many commits: "Version 1.0.0+3 · abc1234". Plain text in small, muted typewriter type, like the printer's line on a form. It is called "Version", not a catalogue word such as "Edition", to match the tag and the GitHub release.
- **A missing tag never stops the build.** With a commit but no tag the app says "Unreleased · abc1234"; without git, "Unknown version". So that a broken handover doesn't go unnoticed, the smoke test checks that the version git reports is in the served app.
- **Where it shows:** on the login card in both layouts, at the foot of the page on the desktop, and at the foot of the cabinet sheet on the iPhone, whose main screen is full. The page shown when Vikunja can't be reached at the start, before the app knows whether the user is logged in, doesn't have it.
- **Releases are made by hand:** the user asks for one, the agent proposes a number from what was merged since the last tag, and after the user's OK creates the tag and the GitHub release together with `gh release create`. The steps are in [agents/releases.md](agents/releases.md).
- **`package.json` stays at `0.0.0`:** the package is never published, and the tag is the only place the version is kept.

## Stack, tests and checks

- **Stack:** React + Vite + TypeScript, built as a static single-page app; TipTap (official React bindings) for the typewriter; Vitest + Testing Library + MSW for tests.
- **Four test seams.** Tests never touch the real instance.
  1. The main one is the whole app against an in-memory fake Vikunja that speaks `/api/v2` (via MSW) and rejects any deletion or Markdown write.
  2. The pure rules, tested with input/output tables: the catalogue mapping (`mapping.ts`: call numbers, short forms, stamps) and Vikunja's HTML (`vikunjaHtml.ts`: checklist ticking, crossing out, making it safe to show).
  3. `deploy/smoke-test/run.sh` checks the image and the example proxy over HTTP, with a stand-in for Vikunja, for what the app's own tests can't see. CI runs it.
  4. `scripts/version-from-git.sh`, which says which tags count as a version, runs in throwaway git repositories (`src/versionFromGit.test.ts`).
- **The catalogue is a plain module, without React** (decided 2026-12-28): it owns its state, its actions read that state when they run, and a React hook only subscribes to it. It is split by concept: state, changes, opening, filing, typewriter, pencil notes.
  - **It is no fifth test seam.** It could be tested directly, but that is only for a race that the whole app can't show.
  - **The hook keeps the state in React's own state, not with `useSyncExternalStore`** as first planned: that draws an answer from Vikunja at once, before what a component does on it. After a save, the typewriter worked again for a moment before it was put away.
  - **A find is worked out once:** `find` returns the id of the card that comes on view, or null if there is none, so the view knows which way the card leaves. The Find sheet's count, for every letter typed, stays its own.
- **The layout** is checked by `npm run look` in a real browser, because the app's tests run without one. CI runs its tour, which fails when the parts of the front aren't where they belong; how it looks is for a person to judge from the screenshots.
- **Every client call has a row in `src/failures.test.tsx`** that says what the user sees when it fails.
- **Linter:** `oxlint`, type-aware, run by CI, with four rules only: the two about unhandled promises, and React's two about hooks (`react/rules-of-hooks` and `react/exhaustive-deps`).
- **No formatter.** Prettier at a width of 120 would have turned 991 lines into 3,374 across 63 files, to fix one block whose indentation had slipped. That block was corrected by hand.

## Open questions

- **Repeating cards and the done drawer:** Vikunja treats a repeating task refiled into the done drawer differently: it moves its dates on, leaves it not done and puts it back in the default drawer. The catalogue reads the drawers again after a refile, so it shows what Vikunja did, but the slip would still say "Refiled to Done." Decide the slip for that case when it comes up; the fake doesn't model repeating tasks yet.
- **Later versions:**
  - **Several labels per card:** a primary label gives the call number and labels can be reordered. Vikunja stores no order for a card's labels: either rely on the order they were added (test on a test card) or keep the order in the user's Vikunja settings. Reorder with ↑/↓ buttons in the Retype view was suggested.
  - **Withdrawal cabinet** chosen in the app and saved in the user's Vikunja settings.
  - **Cabinet switcher** in the desktop header's brass name plate, listing the user's cabinets.
