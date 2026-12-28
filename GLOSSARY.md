# Vikunja Card Catalogue

A second frontend for a Vikunja instance that shows a user's tasks as typewritten library index cards in an oak cabinet, one card at a time. Catalogue words are the official terms; each definition names the Vikunja thing it stands for.

## The furniture

**Catalogue**:
The whole app as one user sees it: all of their cabinets.

**Cabinet**:
A Vikunja project, shown as a piece of furniture with a brass name plate. A user has as many cabinets as Vikunja holds projects for them.
_Avoid_: board (as a common noun), project

**Withdrawal cabinet**:
The one cabinet, if a user has one, where withdrawn cards are kept. It has a single drawer.

**Board**:
The name of your main cabinet. A proper name, never a kind of thing.

**Dropped**:
The name of your withdrawal cabinet.

**Drawer**:
A Vikunja kanban bucket, shown as a drawer front with its name and card count.
_Avoid_: column, bucket

**Knob**:
The round brass knob at the bottom of the iPhone's screen, in the middle of the bottom bar when there is one; it opens the cabinet sheet.
_Avoid_: menu button, hamburger

**Cabinet sheet**:
The sheet with the name plate of the open cabinet, a button for each cabinet, and Log out.
_Avoid_: menu

**Find sheet**:
The sheet where the user says which cards to find. The desktop shows it as a dialog.
_Avoid_: search form, filter dialog

## The card

**Card**:
A Vikunja task, shown as a ruled cream index card.
_Avoid_: task, ticket

**Card number**:
The number a card is known by, written `#12`: Vikunja's per-project task number. It changes when a card moves to the other cabinet.
_Avoid_: ID, task ID

**Call number**:
The classmark in the top left corner, made of the short form of the card's label, the card number and a cutter from the title (e.g. `AFU 12 S58`). It is where the front shows the card number.

**Short form**:
The up-to-six-letter form of a label used in call numbers, e.g. AFU for Amateurfunk. Either set by the label's owner or derived automatically.
_Avoid_: abbreviation, prefix

**See also**:
The line under the call number on the front that names a card's related cards by card number, e.g. `Cf. #14, #22, #3†.`; the dagger marks a withdrawn card. It stands for every kind of Vikunja task relation.
_Avoid_: tracings, relation, link

**Struck twice**:
Typed a second time slightly to the right of the first: the typewriter's bold, used for the title on the front and for typed bold text.

**Continuation card**:
A further card stapled behind a card's back to hold more pencil notes; you flip through them like pages.
_Avoid_: page

**Pencil note**:
A Vikunja comment, shown handwritten with its date on the back of the card.
_Avoid_: comment, note

**Pencil asterisk**:
The handwritten asterisk after a card's call number, and after the card number on its tab, that says the card has pencil notes, crossed out or not.
_Avoid_: mark, indicator, star

**Stamp**:
The ink stamp on the front showing which drawer the card is in and since when, e.g. Shelved, Completed, or the red WITHDRAWN.

**Date stamps**:
The dates a card can actually account for, listed on the back: received, last changed, completed. Not a full history.
_Avoid_: history, activity log

**Signal clip**:
The coloured clip on a card's top edge that marks High, Urgent or DO NOW priority.

## Actions

**Look up**:
Go to a related card by its number in the see-also, whichever drawer or cabinet it is in.
_Avoid_: open, follow, jump to

**Find**:
Narrow the open cabinet to the cards that match a card number, words, a label or a lowest priority. Only the open cabinet is meant; going to a card named in a see-also is looking up.
_Avoid_: search

**Filter**:
What is on while the open cabinet shows only the found cards, until it is cleared or ends by itself. A single found card is just brought on view, without one.

**Refile**:
Move a card to another drawer, in the same cabinet or another one.
_Avoid_: move

**Withdraw**:
Refile a card into the withdrawal cabinet. The catalogue's only way to get rid of a card; nothing is ever deleted.
_Avoid_: delete, drop, archive

**Restore**:
Refile a withdrawn card out of the withdrawal cabinet into any other cabinet's drawer.

**Cross out**:
Strike a whole pencil note through, the catalogue's way of taking a note back. Uncross removes the line.
_Avoid_: delete, erase

**Edit**:
Change what one of the user's own pencil notes says. Pencil notes by others are replied to instead.

**Retype**:
Change a card's title, description and label.
_Avoid_: edit (that is for pencil notes)

**Tick**:
Mark a checklist item in a card's description as done; untick takes the mark off. The catalogue's word for Vikunja's checked task item.
_Avoid_: check, complete

**Read again**:
Ask Vikunja afresh for the cabinets, drawers, cards and the pencil notes on view, while the user stays where they are. On the iPhone, the user does it by pulling the page down.
_Avoid_: refresh (that renews the login), reload (that starts the app afresh)

## Feedback

**Slip**:
A paper slip that says what just happened. A confirmation slip says a change was saved to Vikunja; an error slip says that a change, or part of it, did not happen, and why.
_Avoid_: toast, notification
