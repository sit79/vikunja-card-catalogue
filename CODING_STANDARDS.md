# Coding standards

For reviewing a change. These are the judgement calls that no tool makes; each has let a bug or a wrong claim through before. The vocabulary is in `GLOSSARY.md`, decided behaviour in `docs/decisions.md`, and the hard rules in `CLAUDE.md` ("Rules that are easy to get wrong").

## Writing to Vikunja

- **Half done.** For a change that takes several calls, walk through a failure at each one. The slip names what was done and what wasn't, including a label that was created along the way, and trying again does only what is left. (Issues #13 and #14.)
- **Moved on.** While a change is saving, the user can turn the card, swipe, or open another drawer or cabinet. The result lands on the card it was for, wherever that is by then; what is on view, the focus and the typewriter stay with the user. (Issues #7, #10 and #16.)

## Motion

- **Interrupted.** For anything that moves, walk through the user acting again before it has arrived: another swipe, turning the card over, the typewriter, a save that lands. What was moving is gone afterwards, and an end event counts only for the element it came from. (Cards left behind, pull request #76.) Also: a flick that is over before React draws, a finger that comes back mid-slide, and what is under the finger disappearing. A slide is measured frame by frame in `npm run look`; a screenshot doesn't show a jump. (The pull, pull request #83.)

## Showing Vikunja's HTML

- **Kept means shown.** Whatever `editorExtensions.ts` keeps also shows on the front, on the back and in a reply's quote. A new element or attribute gets a test in each. (Mentions, issue #41.)
- **One reading.** A rule for reading the HTML, such as which item is the third or where an image's address is, has one function in `src/catalogue/vikunjaHtml.ts` that every view uses. Other files ask it, or take an element's name from it, instead of writing a selector of their own. Two readings of the same HTML end up disagreeing. (Issues #6 and #11.)
- **Any client's HTML.** Other clients store the same content with fewer elements than Vikunja's editor does. A rule that reads stored HTML gets a test with the barest form Vikunja keeps. (Checklists without boxes, pull request #63.)

## Tests and the fake

- **Both sides.** A test of a change checks what the user sees and what the fake holds afterwards.
- **Red once.** Break each fix, and each condition of a new rule on its own, in a scratch copy (`scripts/red-once.sh`): its test or `npm run look` check goes red. One that stays green guards nothing, and doesn't show that the condition is needless either. (The pull, pull request #83; the typewriter and the sunlight, pull request #88.)
- **Checked or assumed.** Where the fake copies Vikunja's behaviour, a comment says how that is known: checked on a test card, or read in Vikunja's docs or source. An assumption is called one, in the comment and in the test's name. (Error codes, issue #7; done cards, issue #8.)
- **Through the driver.** A new test opens the catalogue and finds the card, the drawers and the card tabs with `src/test/driver.tsx`, not with a copy of its own. Otherwise a changed name or role is edited in every file. A test of what happens before the catalogue is read, or of a reload, renders the app itself, and `keyboard.test.tsx` logs in by keyboard, as that is what it tests.
- **Still saving.** A test that acts during a save holds the reply with `fake.delay` and lets it go with `fake.release()`; otherwise the save may already be over. (Pull request #76.)
- **Focus after a save.** The app sets it just after the screen changes, so the test waits for it with `waitFor`. Right after a click or a key press it is there at once. (Pull request #62.)

## Words and docs

- **Glossary words** hold for what the user reads, test names, comments and docs. Names in code may be shorter where the type makes the meaning plain, such as `note: PencilNote`.
- **Docs follow the change.** Search the docs for what the diff renames, moves or decides differently, and correct the old line; a newer entry further down doesn't make it right.
