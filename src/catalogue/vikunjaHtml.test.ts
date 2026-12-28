import { describe, expect, test } from 'vitest'
import { checklist, checklistItemAt, completeChecklistItem, crossOut, editedPencilNote, imageAddress, isCrossedOut, isEmptyPencilNote, replyQuote, sanitiseDescription, toggleChecklistItem, typedPencilNote, uncross, vikunjaAttachment } from './vikunjaHtml'

/** A checklist as Vikunja's editor (TipTap) stores it. */
const taskItem = (text: string, checked: boolean) =>
  `<li data-checked="${checked}" data-task-id="k2HcR0_y" data-type="taskItem"><label><input type="checkbox"${checked ? ' checked="checked"' : ''}><span></span></label><div><p>${text}</p></div></li>`
const taskList = (...items: string[]) => `<ul data-type="taskList">${items.join('')}</ul>`

describe('checklist', () => {
  test.each([
    ['no checklist', '<p>Two thin coats of oil.</p>', [], '0/0'],
    ['empty description', '', [], '0/0'],
    [
      'one ticked and two open items after a paragraph',
      `<p>Old seal is greying.</p>${taskList(taskItem('Buy white silicone', true), taskItem('Scraper &amp; tape', false), taskItem('Remove the old bead', false))}<p></p>`,
      [{ text: 'Buy white silicone', checked: true }, { text: 'Scraper & tape', checked: false }, { text: 'Remove the old bead', checked: false }],
      '1/3',
    ],
    [
      'two checklists in one description count together',
      `${taskList(taskItem('Jazz shelf', true))}<p>later:</p>${taskList(taskItem('Classical', true), taskItem('Everything else', false))}`,
      [{ text: 'Jazz shelf', checked: true }, { text: 'Classical', checked: true }, { text: 'Everything else', checked: false }],
      '2/3',
    ],
    [
      'formatting inside an item keeps its text',
      taskList(taskItem('Tag <em>before</em> copying', false)),
      [{ text: 'Tag before copying', checked: false }],
      '0/1',
    ],
    [
      'a nested checklist: each item keeps only its own text, and all items count',
      taskList(taskItem(`Ship it${taskList(taskItem('Tests', true), taskItem('Docs', false))}`, false)),
      [{ text: 'Ship it', checked: false }, { text: 'Tests', checked: true }, { text: 'Docs', checked: false }],
      '1/3',
    ],
    [
      'items without a box or text block, as other clients write them',
      '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Ship it</p><ul data-type="taskList"><li data-type="taskItem" data-checked="false">Docs</li></ul></li></ul>',
      [{ text: 'Ship it', checked: true }, { text: 'Docs', checked: false }],
      '1/2',
    ],
    [
      'a box without a text block: the label is no part of the text',
      '<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span>box</span></label><p>Ship it</p></li></ul>',
      [{ text: 'Ship it', checked: false }],
      '0/1',
    ],
    [
      'a block that is only part of the text doesn’t hide the rest',
      '<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>Ship it</p><div> today</div></li></ul>',
      [{ text: 'Ship it today', checked: false }],
      '0/1',
    ],
    ['an ordinary bullet list is not a checklist', '<ul><li><p>milk</p></li></ul>', [], '0/0'],
  ])('%s', (_name, html, items, progress) => {
    const result = checklist(html)
    expect(result.items).toEqual(items)
    expect(`${result.done}/${result.total}`).toBe(progress)
  })
})

describe('completeChecklistItem', () => {
  const BOX = '<label><input type="checkbox"></label>'
  test.each([
    ['neither box nor text block', '<p>A</p>', `${BOX}<div><p>A</p></div>`],
    ['plain text', 'A', `${BOX}<div>A</div>`],
    ['as Vikunja’s editor writes it: nothing changes', `${BOX}<div><p>A</p></div>`, `${BOX}<div><p>A</p></div>`],
    ['a box without a text block', `${BOX}<p>A</p>`, `${BOX}<div><p>A</p></div>`],
    ['a text block without a box', '<div><p>A</p></div>', `${BOX}<div><p>A</p></div>`],
    ['a box further in gets no second one', '<p><input type="checkbox"> A</p>', '<div><p><input type="checkbox"> A</p></div>'],
    ['a block that is only part of the text', '<p>A</p><div>more</div>', `${BOX}<div><p>A</p><div>more</div></div>`],
    ['the box of a nested item is not its own', `<p>A</p><ul><li data-type="taskItem">${BOX}<div>B</div></li></ul>`, `${BOX}<div><p>A</p><ul><li data-type="taskItem">${BOX}<div>B</div></li></ul></div>`],
  ])('%s', (_name, html, expected) => {
    const doc = new DOMParser().parseFromString(`<ul><li data-type="taskItem">${html}</li></ul>`, 'text/html')
    const li = doc.querySelector('li')!
    completeChecklistItem(li)
    expect(li.innerHTML).toBe(expected)
  })
})

describe('toggleChecklistItem', () => {
  // Real-looking HTML as Vikunja's editor stores it; the expected output is written out in full,
  // so any other byte that changed would fail the test.
  const open = (id: string, text: string) =>
    `<li data-checked="false" data-task-id="${id}" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>${text}</p></div></li>`
  const done = (id: string, text: string) =>
    `<li data-checked="true" data-task-id="${id}" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>${text}</p></div></li>`

  test.each([
    [
      'ticks an open item',
      `<p>Before it goes:</p><ul data-type="taskList">${open('a1', 'Copy the home folder')}${open('a2', 'Export bookmarks')}</ul><p></p>`,
      1,
      `<p>Before it goes:</p><ul data-type="taskList">${open('a1', 'Copy the home folder')}${done('a2', 'Export bookmarks')}</ul><p></p>`,
    ],
    [
      'unticks a ticked item',
      `<ul data-type="taskList">${done('a1', 'Jazz shelf')}${open('a2', 'Classical')}</ul>`,
      0,
      `<ul data-type="taskList">${open('a1', 'Jazz shelf')}${open('a2', 'Classical')}</ul>`,
    ],
    [
      'counts across several checklists, leaving the text between them alone',
      `<ul data-type="taskList">${open('a1', 'one')}</ul><p>then <strong>later</strong>:</p><ul data-type="taskList">${open('b1', 'two')}${open('b2', 'three')}</ul>`,
      2,
      `<ul data-type="taskList">${open('a1', 'one')}</ul><p>then <strong>later</strong>:</p><ul data-type="taskList">${open('b1', 'two')}${done('b2', 'three')}</ul>`,
    ],
    [
      'keeps mixed formatting inside items untouched',
      `<ul data-type="taskList">${open('a1', 'Tag <em>before</em> copying &amp; <a href="https://example.org">check</a>')}</ul>`,
      0,
      `<ul data-type="taskList">${done('a1', 'Tag <em>before</em> copying &amp; <a href="https://example.org">check</a>')}</ul>`,
    ],
    [
      'a nested item is counted in document order: the parent first, then its children',
      '<ul data-type="taskList"><li data-checked="false" data-task-id="p" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>Ship it</p>' +
        `<ul data-type="taskList">${open('c1', 'Tests')}${open('c2', 'Docs')}</ul></div></li></ul>`,
      2,
      '<ul data-type="taskList"><li data-checked="false" data-task-id="p" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>Ship it</p>' +
        `<ul data-type="taskList">${open('c1', 'Tests')}${done('c2', 'Docs')}</ul></div></li></ul>`,
    ],
    [
      'ticking a parent leaves its nested items alone',
      '<ul data-type="taskList"><li data-checked="false" data-task-id="p" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>Ship it</p>' +
        `<ul data-type="taskList">${open('c1', 'Tests')}</ul></div></li></ul>`,
      0,
      '<ul data-type="taskList"><li data-checked="true" data-task-id="p" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>Ship it</p>' +
        `<ul data-type="taskList">${open('c1', 'Tests')}</ul></div></li></ul>`,
    ],
    [
      'attributes in another order',
      '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><label><input checked="checked" type="checkbox"><span></span></label><div><p>x</p></div></li></ul>',
      0,
      '<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>x</p></div></li></ul>',
    ],
    [
      'a box whose checked attribute disagrees follows data-checked',
      '<ul data-type="taskList"><li data-checked="false" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>x</p></div></li></ul>',
      0,
      '<ul data-type="taskList"><li data-checked="true" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>x</p></div></li></ul>',
    ],
    [
      'a self-closing box',
      '<ul data-type="taskList"><li data-checked="false" data-type="taskItem"><label><input type="checkbox" /><span></span></label><div><p>x</p></div></li></ul>',
      0,
      '<ul data-type="taskList"><li data-checked="true" data-type="taskItem"><label><input type="checkbox" checked="checked" /><span></span></label><div><p>x</p></div></li></ul>',
    ],
    [
      'single-quoted attributes, as another client might write them',
      "<ul data-type='taskList'><li data-checked='false' data-type='taskItem'><label><input type='checkbox'><span></span></label><div><p>x</p></div></li></ul>",
      0,
      "<ul data-type='taskList'><li data-checked=\"true\" data-type='taskItem'><label><input type='checkbox' checked=\"checked\"><span></span></label><div><p>x</p></div></li></ul>",
    ],
    [
      'an item without data-checked counts as open and gets it',
      '<ul data-type="taskList"><li data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>x</p></div></li></ul>',
      0,
      '<ul data-type="taskList"><li data-checked="true" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>x</p></div></li></ul>',
    ],
    [
      'HTML whose items can’t be told apart reliably is left alone (here a taskItem tag hides inside a comment)',
      '<!-- <li data-type="taskItem"> --><ul data-type="taskList"><li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>x</p></div></li></ul>',
      0,
      '<!-- <li data-type="taskItem"> --><ul data-type="taskList"><li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>x</p></div></li></ul>',
    ],
    [
      'the last item without a box gets data-checked only; an input after the list is not touched',
      '<ul data-type="taskList"><li data-checked="false" data-type="taskItem"><div><p>x</p></div></li></ul><p><input type="checkbox"></p>',
      0,
      '<ul data-type="taskList"><li data-checked="true" data-type="taskItem"><div><p>x</p></div></li></ul><p><input type="checkbox"></p>',
    ],
    [
      'an attribute merely ending in data-type="taskItem" is not an item',
      '<ul data-type="taskList"><li x-data-type="taskItem"><p>no</p></li><li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>x</p></div></li></ul>',
      0,
      '<ul data-type="taskList"><li x-data-type="taskItem"><p>no</p></li><li data-checked="true" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>x</p></div></li></ul>',
    ],
    [
      'an attribute value holding ">" makes the text edit unsafe, so nothing changes',
      '<ul data-type="taskList"><li title="a>b" data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>x</p></div></li></ul>',
      0,
      '<ul data-type="taskList"><li title="a>b" data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>x</p></div></li></ul>',
    ],
    ['an ordinary list item is not counted', `<ul><li><p>milk</p></li></ul><ul data-type="taskList">${open('a1', 'eggs')}</ul>`, 0, `<ul><li><p>milk</p></li></ul><ul data-type="taskList">${done('a1', 'eggs')}</ul>`],
    ['an index past the last item changes nothing', `<ul data-type="taskList">${open('a1', 'eggs')}</ul>`, 1, `<ul data-type="taskList">${open('a1', 'eggs')}</ul>`],
  ])('%s', (_name, html, index, expected) => {
    expect(toggleChecklistItem(html, index)).toBe(expected)
  })
})

describe('crossing out', () => {
  test.each([
    ['a paragraph', '<p>call Bob</p>', '<s><p>call Bob</p></s>'],
    ['several blocks', '<p>buy:</p><ul><li><p>nails</p></li></ul>', '<s><p>buy:</p><ul><li><p>nails</p></li></ul></s>'],
    ['words already struck through', '<p><s>Bob</s> Eve</p>', '<s><p><s>Bob</s> Eve</p></s>'],
    ['a pencil note that begins and ends struck through', '<s>Bob</s> or <s>Eve</s>', '<s><s>Bob</s> or <s>Eve</s></s>'],
    ['odd spacing and entities', '<p>a &amp;  b</p>\n', '<s><p>a &amp;  b</p>\n</s>'],
  ])('%s: crossOut wraps the whole pencil note, uncross removes exactly that', (_, html, crossed) => {
    expect(isCrossedOut(html)).toBe(false)
    expect(crossOut(html)).toBe(crossed)
    expect(isCrossedOut(crossed)).toBe(true)
    expect(uncross(crossed)).toBe(html)
  })

  test('a crossed-out pencil note isn’t crossed out twice', () => {
    expect(crossOut('<s><p>call Bob</p></s>')).toBe('<s><p>call Bob</p></s>')
  })

  test('uncross leaves a pencil note alone that isn’t crossed out', () => {
    expect(uncross('<p><s>call Bob</s></p>')).toBe('<p><s>call Bob</s></p>')
    expect(uncross('<s>Bob</s> or <s>Eve</s>')).toBe('<s>Bob</s> or <s>Eve</s>')
  })
})

describe('replyQuote', () => {
  test.each([
    ['a short pencil note whole', '<p>done with the NAS</p>', 'done with the NAS'],
    ['only the first line', '<p>Two things:</p><ul><li><p>one</p></li></ul>', 'Two things:'],
    ['the first line, without empty paragraphs before it', '<p></p><p>  fish &amp; chips  </p>', 'fish &amp; chips'],
    ['the first line, up to a line break in the paragraph', '<p>first<br>second</p>', 'first'],
    ['what it quotes, if there is nothing else', '<blockquote><p>measure twice</p></blockquote>', 'measure twice'],
    ['a long line cut at a word', '<p>The balcony lamp needs a new seal before the winter, otherwise the rain gets in.</p>', 'The balcony lamp needs a new seal before the winter,…'],
    ['a long word cut anywhere', `<p>${'x'.repeat(80)}</p>`, `${'x'.repeat(60)}…`],
    ['a reply’s own words, not what it quotes', '<blockquote><p>is it in stock?</p></blockquote><p>from Monday</p>', 'from Monday'],
    ['a crossed-out pencil note without the line', '<s><p>call Bob</p></s>', 'call Bob'],
    ['text that looks like HTML stays text', '<p>use &lt;b&gt; &amp; co</p>', 'use &lt;b&gt; &amp; co'],
    ['a pencil note without text', '<p><img src="x"></p>', '…'],
    ['a mention as the user’s name', '<p>ask <mention-user data-id="bob" data-label="Bob B."></mention-user></p>', 'ask @Bob B.'],
    ['a mention without a name as the username', '<p>ask <mention-user data-id="bob"></mention-user></p>', 'ask @bob'],
  ])('%s', (_, html, quote) => {
    expect(replyQuote({ html })).toBe(`<blockquote><p>${quote}</p></blockquote>`)
  })
})

describe('typedPencilNote', () => {
  test.each([
    ['typed text as a paragraph', ' ask the neighbours first ', '<p>ask the neighbours first</p>'],
    ['HTML characters as text', 'a < b & <b>c</b>', '<p>a &lt; b &amp; &lt;b&gt;c&lt;/b&gt;</p>'],
    ['nothing typed', '   ', ''],
  ])('%s', (_, text, html) => {
    expect(typedPencilNote(text)).toBe(html)
  })
})

describe('editedPencilNote', () => {
  test.each([
    ['a pencil note', '<p>a</p>', '<p>b</p>', '<p>b</p>'],
    ['a crossed-out pencil note stays crossed out', '<s><p>a</p></s>', '<p>b</p>', '<s><p>b</p></s>'],
    ['a strike-through inside is not crossing out', '<p><s>a</s></p>', '<p><s>a</s> b</p>', '<p><s>a</s> b</p>'],
  ])('%s', (_, stored, typed, html) => {
    expect(editedPencilNote(stored, typed)).toBe(html)
  })
})

describe('isEmptyPencilNote', () => {
  test.each([
    ['nothing', '', true],
    ['an empty line', '<p></p>', true],
    ['only spaces and line breaks', '<p> &nbsp;<br></p><ul><li><p></p></li></ul>', true],
    ['text', '<p>a</p>', false],
    ['only an image', '<img src="https://example.org/a.png">', false],
    ['only a mention', '<p><mention-user data-id="ada" data-label="Ada"></mention-user></p>', false],
  ])('%s', (_, html, empty) => {
    expect(isEmptyPencilNote(html)).toBe(empty)
  })
})

describe('imageAddress', () => {
  test.each([
    ['attached with Vikunja’s editor', 'http://tasks.example/api/v1/tasks/7/attachments/3', '#', 'http://tasks.example/api/v1/tasks/7/attachments/3'],
    ['from the web', null, 'https://example.org/shelf.png', 'https://example.org/shelf.png'],
    ['no address at all', null, null, ''],
  ])('%s', (_name, dataSrc, src, expected) => {
    expect(imageAddress(dataSrc, src)).toBe(expected)
  })
})

describe('vikunjaAttachment', () => {
  test.each([
    ['an attachment on another host (as Vikunja stores it)', 'http://vikunja.example:3456/api/v2/tasks/64/attachments/12', { taskId: 64, attachmentId: 12 }],
    ['an attachment under the v1 API', 'https://tasks.example/api/v1/tasks/64/attachments/12', { taskId: 64, attachmentId: 12 }],
    ['a relative attachment address', '/api/v2/tasks/7/attachments/3', { taskId: 7, attachmentId: 3 }],
    ['an image from the web', 'https://example.org/shelf.png', null],
    ['a path that only looks similar', 'https://example.org/api/v2/tasks/7/attachments/3/preview', null],
    ['a data URL', 'data:image/png;base64,iVBORw0KGgo=', null],
  ])('%s', (_name, src, expected) => {
    expect(vikunjaAttachment(src)).toEqual(expected)
  })
})

describe('checklistItemAt', () => {
  const shown = new DOMParser().parseFromString(
    // Another card's checklist, which doesn't count.
    '<ul data-type="taskList"><li data-type="taskItem">Elsewhere</li></ul><div id="shown"><p id="outside">Before it goes:</p>' +
      '<ul data-type="taskList"><li data-type="taskItem" data-checked="true">Export bookmarks</li>' +
      '<li data-type="taskItem"><label><input id="box" type="checkbox"></label><div><p>Ship <em id="word">it</em></p>' +
      '<ul data-type="taskList"><li data-type="taskItem"><div><p id="nested">Tests</p></div></li></ul></div></li></ul>' +
      '<ul><li id="bullet">milk</li></ul></div>',
    'text/html',
  ).querySelector('#shown')!
  test.each([
    ['the box of an item', 'box', { index: 1, text: 'Ship it' }],
    ['a word in an item', 'word', { index: 1, text: 'Ship it' }],
    ['a nested item, not its parent', 'nested', { index: 2, text: 'Tests' }],
    ['outside the checklist', 'outside', null],
    ['an ordinary bullet', 'bullet', null],
  ])('%s', (_name, id, expected) => {
    const target = shown.querySelector(`#${id}`)!
    const item = checklistItemAt(target, shown)
    expect(item && { index: item.index, text: item.text }).toEqual(expected)
    expect(item?.element.contains(target) ?? null).toBe(expected && true)
  })
})

describe('sanitiseDescription', () => {
  const ATTACHMENT = 'http://vikunja.example:3456/api/v2/tasks/64/attachments/12'
  const box = (text: string, checked = '') => `<label><input type="checkbox"${checked} class="tick" aria-label="${text}"></label>`
  test.each([
    ['nothing', '', ''],
    ['formatting stays', '<h2>Seal</h2><p>two <strong>thin</strong> coats</p>', '<h2>Seal</h2><p>two <strong>thin</strong> coats</p>'],
    ['a script goes, with what it holds', '<p>a</p><script>window.hacked = 1</script>', '<p>a</p>'],
    ['event handlers go', '<p onclick="hack()">a<img src="https://example.org/x.png" onerror="hack()"></p>', '<p>a<img src="https://example.org/x.png"></p>'],
    [
      'form controls go; the words inside them stay',
      '<form action="/hack"><p>a</p><input type="text"><input type="checkbox"><textarea>b</textarea><select><option>c</option></select><button>d</button></form>',
      '<p>a</p>bcd',
    ],
    ['a field inside a checklist item goes, its box stays', '<ul><li data-type="taskItem"><label><input type="checkbox"></label><div>a<input type="text"></div></li></ul>', `<ul><li data-type="taskItem">${box('a')}<div>a</div></li></ul>`],
    ['styles go', '<p style="position: fixed">a</p><style>p { display: none }</style>', '<p>a</p>'],
    ['a javascript: link loses its address', '<p><a href="javascript:hack()">a</a></p>', '<p><a>a</a></p>'],
    ['a link opens in a new tab, whatever is stored', '<a href="https://example.org" target="_self" rel="opener">a</a>', '<a href="https://example.org" rel="noopener noreferrer" target="_blank">a</a>'],
    ['an attached image waits without src', `<img src="${ATTACHMENT}" alt="shelf">`, `<img alt="shelf" data-attachment="${ATTACHMENT}">`],
    ['an image attached with Vikunja’s editor waits without src', `<img data-src="${ATTACHMENT}" src="#">`, `<img data-src="${ATTACHMENT}" data-attachment="${ATTACHMENT}">`],
    ['an image from the web loads by itself', '<img src="https://example.org/shelf.png">', '<img src="https://example.org/shelf.png">'],
    ['an image from the web whose address is in data-src', '<img data-src="https://example.org/shelf.png" src="#">', '<img data-src="https://example.org/shelf.png" src="https://example.org/shelf.png">'],
    ['an image without any address', '<img alt="shelf">', '<img alt="shelf">'],
    [
      'the barest checklist gets boxes, named after their items',
      '<ul data-type="taskList"><li data-type="taskItem" data-checked="true">a</li><li data-type="taskItem">b</li></ul>',
      `<ul data-type="taskList"><li data-type="taskItem" data-checked="true">${box('a', ' checked=""')}<div>a</div></li><li data-type="taskItem">${box('b')}<div>b</div></li></ul>`,
    ],
    [
      'a box shows data-checked, not its own state',
      '<ul><li data-type="taskItem" data-checked="false"><label><input type="checkbox" checked="checked"></label><div>a</div></li></ul>',
      `<ul><li data-type="taskItem" data-checked="false">${box('a')}<div>a</div></li></ul>`,
    ],
    ['the barest mention shows the username', '<p>ask <mention-user data-id="bob"></mention-user></p>', '<p>ask <mention-user data-id="bob">@bob</mention-user></p>'],
    ['a mention shows the user’s name', '<mention-user data-id="bob" data-label="Bob B."></mention-user>', '<mention-user data-id="bob" data-label="Bob B.">@Bob B.</mention-user>'],
  ])('%s', (_name, html, expected) => {
    // Compared as elements: the order of the attributes says nothing.
    const parsed = (h: string) => new DOMParser().parseFromString(h, 'text/html').body
    const safe = parsed(sanitiseDescription(html))
    expect(safe.isEqualNode(parsed(expected)), safe.innerHTML).toBe(true)
  })

  test('a mention’s name that looks like HTML stays text', () => {
    const safe = sanitiseDescription('<mention-user data-id="bob" data-label="&lt;img src=x onerror=hack()&gt;"></mention-user>')
    expect(safe).toContain('>@&lt;img src=x onerror=hack()&gt;</mention-user>')
  })
})
