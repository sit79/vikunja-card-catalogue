# Coding standards

For reviewing a change. These are the judgement calls that no tool makes; each has let a bug or a wrong claim through before. The vocabulary is in `GLOSSARY.md`, decided behaviour in `docs/decisions.md`, and the hard rules in `CLAUDE.md` ("Rules that are easy to get wrong").

## Writing to Vikunja

- **Half done.** For a change that takes several calls, walk through a failure at each one. The slip names what was done and what wasn't, including a label that was created along the way, and trying again does only what is left. (Issues #13 and #14.)
- **Moved on.** While a change is saving, the user can turn the card, swipe, or open another drawer or cabinet. The result lands on the card it was for, wherever that is by then; what is on view, the focus and the typewriter stay with the user. (Issues #7, #10 and #16.)

## Showing Vikunja's HTML

- **Kept means shown.** Whatever `editorExtensions.ts` keeps also shows on the front, on the back and in a reply's quote. A new element or attribute gets a test in each. (Mentions, issue #41.)
- **One reading.** A rule for reading the HTML, such as which item is the third or where an image's address is, has one function in `mapping.ts` that every view uses. Two readings of the same HTML end up disagreeing. (Issues #6 and #11.)

## Tests and the fake

- **Both sides.** A test of a change checks what the user sees and what the fake holds afterwards.
- **Checked or assumed.** Where the fake copies Vikunja's behaviour, a comment says how that is known: checked on a test card, or read in Vikunja's docs or source. An assumption is called one, in the comment and in the test's name. (Error codes, issue #7; done cards, issue #8.)

## Words and docs

- **Glossary words** hold for what the user reads, test names, comments and docs. Names in code may be shorter where the type makes the meaning plain, such as `note: PencilNote`.
- **Docs follow the change.** Search the docs for what the diff renames, moves or decides differently, and correct the old line; a newer entry further down doesn't make it right.
