import { act } from '@testing-library/react'

/** Selects text in a rich-text editor, from the start of one piece to the end of another (or the same). */
export function selectText(editor: HTMLElement, from: string, to = from) {
  const texts: Text[] = []
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT)
  // A checkbox has a hidden label with its item's text; that isn't the text typed.
  while (walker.nextNode()) if (!walker.currentNode.parentElement!.closest('label')) texts.push(walker.currentNode as Text)
  const start = texts.find((t) => t.data.includes(from))!
  const end = texts.find((t) => t.data.includes(to))!
  act(() => {
    editor.focus()
    window.getSelection()!.setBaseAndExtent(start, start.data.indexOf(from), end, end.data.indexOf(to) + to.length)
    document.dispatchEvent(new Event('selectionchange'))
  })
}

/** Puts the cursor in a rich-text editor right after this text. */
export function putCursorAfter(editor: HTMLElement, text: string) {
  selectText(editor, text)
  act(() => {
    window.getSelection()!.collapseToEnd()
    document.dispatchEvent(new Event('selectionchange'))
  })
}
