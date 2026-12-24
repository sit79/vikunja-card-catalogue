/** Whether the user has selected text in this element, or text that reaches into it. */
export function hasSelectedText(element: Element): boolean {
  const selection = window.getSelection()
  return selection !== null && !selection.isCollapsed && selection.getRangeAt(0).intersectsNode(element)
}
