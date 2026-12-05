import { tr } from '../i18n/messages'
import type { Lesson } from '../domain/model'
import { resolveStatementReference, statementTextNode, type StatementNode } from '../content/statementBindings'

type ReferenceNode = Extract<StatementNode, {kind:'reference'}>
export type ReferenceMap = Map<string, ReferenceNode>
export type EditorSelection = {start: number; end: number}

function chip(lesson: Lesson, node: ReferenceNode) {
  const resolved = resolveStatementReference(lesson,node.reference,node.form)
  const element = document.createElement('span')
  element.className = 'sa-chip sa-editor-chip'
  element.contentEditable = 'false'
  element.dataset.referenceId = node.id
  element.dataset.status = resolved.status
  element.setAttribute('role','button')
  element.setAttribute('aria-label',tr('Связь «{{0}}»', 'Linked value “{{0}}”', resolved.text))
  element.tabIndex = 0
  element.textContent = resolved.text
  return element
}

export function paintEditor(root: HTMLElement, lesson: Lesson, nodes: readonly StatementNode[]) {
  root.replaceChildren(...nodes.map(node => {
    if (node.kind === 'reference') return chip(lesson,node)
    const span = document.createElement('span')
    span.dataset.textId = node.id
    span.textContent = node.text
    return span
  }))
  keepTerminalLine(root)
}

function walkEditor(root: Node, text: (value: string, id?: string) => void, reference: (id: string) => boolean) {
  function visit(element: Node, textId?: string) {
    if (element.nodeType === Node.TEXT_NODE) { text(element.textContent ?? '',textId); return }
    if (!(element instanceof HTMLElement)) return
    const referenceId = element.dataset.referenceId
    if (referenceId && reference(referenceId)) return
    if (element.tagName === 'BR') {
      // Chromium leaves one layout break in an empty editing host or empty line.
      if (!element.hasAttribute('data-editor-tail') && element.parentNode?.childNodes.length !== 1) text('\n',textId)
      return
    }
    if (/^(DIV|P)$/.test(element.tagName) && element.previousSibling) text('\n',textId)
    for (const child of element.childNodes) visit(child,element.dataset.textId ?? textId)
  }
  for (const child of root.childNodes) visit(child)
}

function keepTerminalLine(root: HTMLElement) {
  root.querySelector('[data-editor-tail]')?.remove()
  let endsWithLineBreak = false
  walkEditor(root,value => {
    if (value) endsWithLineBreak = /[\r\n]$/u.test(value)
  }, () => { endsWithLineBreak = false; return true })
  if (endsWithLineBreak) {
    // Blink needs a visible empty line after a terminal literal newline for the next keystroke.
    const tail = document.createElement('br')
    tail.dataset.editorTail = ''
    root.append(tail)
  }
}

function endOffset(root: HTMLElement) {
  const last = root.lastChild
  return root.childNodes.length - (last instanceof HTMLElement && last.hasAttribute('data-editor-tail') ? 1 : 0)
}

/** Browser text edits retain literal characters. A noneditable chip contributes its reference exactly once. */
export function readEditor(root: HTMLElement, references: ReferenceMap): StatementNode[] {
  const nodes: StatementNode[] = []
  const ids = new Set<string>()
  function text(value: string, id?: string) {
    if (!value) return
    const last = nodes.at(-1)
    if (last?.kind === 'text' && (!id || last.id === id)) { last.text += value; return }
    const node: StatementNode = id && !ids.has(id) ? {kind:'text',id,text:value} : statementTextNode(value)
    ids.add(node.id)
    nodes.push(node)
  }
  walkEditor(root,text,id => {
    const ref = references.get(id)
    if (ref) nodes.push(ref)
    return !!ref
  })
  return nodes
}

export function currentRange(root: HTMLElement) {
  const selection = window.getSelection()
  if (!selection?.rangeCount) return
  const range = selection.getRangeAt(0)
  if (!root.contains(range.commonAncestorContainer)) return
  const normalized = range.cloneRange()
  // Native selection occasionally anchors to text inside an atomic token.
  const containingChip = (node: Node) => (node instanceof Element ? node : node.parentElement)?.closest('[data-reference-id]')
  const start = containingChip(range.startContainer)
  const end = containingChip(range.endContainer)
  if (range.collapsed && start) normalized.setStartAfter(start)
  else {
    if (start) normalized.setStartBefore(start)
    if (end) normalized.setEndAfter(end)
  }
  return normalized
}

function placeCaret(root: HTMLElement, range: Range) {
  root.focus({preventScroll:true})
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
}

// Count each linked value as one position regardless of the text it displays.
export function selectionOffsets(root: HTMLElement, range = currentRange(root)): EditorSelection | undefined {
  if (!range || !root.contains(range.commonAncestorContainer)) return
  const prefix = document.createRange()
  prefix.selectNodeContents(root)
  function offset(container: Node, position: number) {
    prefix.setEnd(container,position)
    let length = 0
    walkEditor(prefix.cloneContents(), value => { length += value.length }, () => { length++; return true })
    return length
  }
  const start = offset(range.startContainer,range.startOffset)
  return {start,end:range.collapsed ? start : offset(range.endContainer,range.endOffset)}
}

/** Restore a range after paintEditor has rebuilt the one-span-per-node layout. */
export function restoreSelection(root: HTMLElement, selection?: EditorSelection) {
  function boundary(position: number): [Node, number] {
    for (let i = 0; i < root.children.length; i++) {
      const element = root.children[i] as HTMLElement
      if (position === 0) return [root,i]
      if (element.dataset.referenceId) position--
      else {
        const literal = element.firstChild
        const length = literal?.textContent?.length ?? 0
        if (literal && position <= length) return [literal,position]
        position -= length
      }
    }
    return [root,endOffset(root)]
  }
  const range = document.createRange()
  const end: [Node, number] = [root,endOffset(root)]
  range.setStart(...(selection ? boundary(selection.start) : end))
  range.setEnd(...(selection ? boundary(selection.end) : end))
  placeCaret(root,range)
}

export function insertAtRange(root: HTMLElement, saved: Range | undefined, node: Node) {
  let range = currentRange(root)
  if (!range && saved && root.contains(saved.commonAncestorContainer)) range = saved.cloneRange()
  if (!range) {
    range = document.createRange()
    range.setStart(root,endOffset(root))
  }
  range.deleteContents()
  range.insertNode(node)
  range.setStartAfter(node)
  range.collapse(true)
  keepTerminalLine(root)
  placeCaret(root,range)
}

export function findChip(root: HTMLElement, id: string) {
  return [...root.querySelectorAll<HTMLElement>('[data-reference-id]')].find(el => el.dataset.referenceId === id)
}

export function insertReference(root: HTMLElement, lesson: Lesson, saved: Range | undefined, node: ReferenceNode) {
  insertAtRange(root,saved,chip(lesson,node))
}

export function caretAfterChip(root: HTMLElement, id: string) {
  const element = findChip(root,id)
  if (!element) return
  const range = document.createRange()
  range.setStartAfter(element)
  range.collapse(true)
  placeCaret(root,range)
}

export function replaceChip(root: HTMLElement, lesson: Lesson, id: string, replacement?: ReferenceNode) {
  const previous = findChip(root,id)
  if (!previous) return
  const range = document.createRange()
  range.setStartBefore(previous)
  if (replacement) {
    const next = chip(lesson,replacement)
    previous.replaceWith(next)
    range.setStartAfter(next)
  } else previous.remove()
  range.collapse(true)
  placeCaret(root,range)
}
