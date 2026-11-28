import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { generatedStatementNodes } from '../content/generatedStatementNodes'
import { resolveStatementReference, statementReferenceNode, statementReferenceOptions, statementTextNode,
  type StatementNode, type StatementReference } from '../content/statementBindings'
import type { LessonDocument } from '../library/storage'
import { caretAfterChip, currentRange, insertAtRange, insertReference, paintEditor, readEditor, replaceChip, type ReferenceMap } from './statementEditorDom'
import { Dialog, Icon } from './ui'

type AuthoredFields = Pick<LessonDocument, 'statementOverride' | 'statement'>

export function StatementDialog({doc, onClose, apply}: {
  doc: LessonDocument; onClose: () => void; apply: (fields: AuthoredFields) => void
}) {
  const [initial] = useState(() => doc.statement?.nodes ?? (doc.statementOverride === undefined ? generatedStatementNodes(doc.lesson) : [statementTextNode(doc.statementOverride)]))
  const [nodes,setNodes] = useState<StatementNode[]>(initial)
  const [automatic,setAutomatic] = useState(!doc.statement && doc.statementOverride === undefined)
  const [active,setActive] = useState(() => initial.find(n => n.kind === 'reference' &&
    resolveStatementReference(doc.lesson,n.reference).status === 'missing')?.id)
  const [sourceKey,setSourceKey] = useState('')
  const host = useRef<HTMLDivElement>(null)
  const savedRange = useRef<Range>(undefined)
  const registry = useRef<ReferenceMap>(new Map(initial.flatMap(n => n.kind === 'reference' ? [[n.id,n]] : [])))
  const sources = useMemo(() => statementReferenceOptions(doc.lesson),[doc.lesson])
  const groups = [...new Set(sources.map(s => s.group))]
  const selected = active ? nodes.find(n => n.kind === 'reference' && n.id === active) : undefined
  const option = sources.find(s => s.key === sourceKey)

  useLayoutEffect(() => {
    if (host.current) paintEditor(host.current,doc.lesson,initial)
  }, [doc.lesson,initial])
  useLayoutEffect(() => {
    for (const el of host.current?.querySelectorAll<HTMLElement>('[data-reference-id]') ?? [])
      el.setAttribute('aria-pressed', String(el.dataset.referenceId === active))
  }, [active,nodes])
  useEffect(() => {
    function remember() {
      const range = host.current && currentRange(host.current)
      if (range) savedRange.current = range
    }
    document.addEventListener('selectionchange',remember)
    return () => document.removeEventListener('selectionchange',remember)
  }, [])

  function rememberRange() {
    const range = host.current && currentRange(host.current)
    if (range) savedRange.current = range
  }
  function read() {
    const next = readEditor(host.current!,registry.current)
    setNodes(next)
    setAutomatic(false)
    rememberRange()
    return next
  }
  function insertText(value: string) {
    insertAtRange(host.current!,savedRange.current,document.createTextNode(value))
    setActive(undefined)
    read()
  }
  function chooseChip(id?: string) {
    setActive(id)
    if (!id) return
    const node = registry.current.get(id)
    if (!node) return
    const match = sources.find(s => Object.entries(node.reference).every(([key,value]) => Reflect.get(s.reference,key) === value))
    setSourceKey(match?.key ?? '')
  }
  function insert(ref: StatementReference) {
    const node = statementReferenceNode(ref)
    registry.current.set(node.id,node)
    const root = host.current!
    insertReference(root,doc.lesson,savedRange.current,node)
    const next = read()
    // A selection can bisect a literal. Materialize the new segment IDs before the next edit.
    paintEditor(root,doc.lesson,next)
    caretAfterChip(root,node.id)
    rememberRange()
    setActive(undefined)
  }
  function replace(ref?: StatementReference) {
    if (!active) return
    const node = ref ? {kind:'reference' as const,id:active,reference:ref} : undefined
    if (node) registry.current.set(node.id,node)
    replaceChip(host.current!,doc.lesson,active,node)
    read()
    setActive(undefined)
  }
  function restore() {
    const generated = generatedStatementNodes(doc.lesson)
    for (const node of generated) if (node.kind === 'reference') registry.current.set(node.id,node)
    paintEditor(host.current!,doc.lesson,generated)
    setNodes(generated)
    setAutomatic(true)
    setActive(undefined)
    savedRange.current = undefined
  }
  function save() {
    if (automatic) { apply({}); return }
    if (nodes.some(n => n.kind === 'reference')) apply({statement:{version:1,nodes}})
    else apply({statementOverride:nodes.map(n => n.kind === 'text' ? n.text : '').join('')})
  }
  const activePart = selected?.kind === 'reference' ? resolveStatementReference(doc.lesson,selected.reference) : undefined
  return <Dialog wide title="Редактировать условие" onClose={onClose}>
    <div className="wb-dialog-form sa-dialog-body">
      <div className="sa-editor-top"><strong id="sa-text-label">Текст условия</strong>
        <span>{automatic ? 'Из сцены' : 'Авторское условие'}</span></div>
      <div ref={host} className="sa-editor" role="textbox" aria-labelledby="sa-text-label" aria-multiline="true"
        contentEditable suppressContentEditableWarning spellCheck
        onBeforeInput={e => {
          const kind = (e.nativeEvent as InputEvent).inputType
          if (kind === 'insertParagraph' || kind === 'insertLineBreak') { e.preventDefault(); insertText('\n') }
        }}
        onInput={() => { setActive(undefined); read() }}
        onPaste={e => { e.preventDefault(); insertText(e.clipboardData.getData('text/plain')) }}
        onDrop={e => e.preventDefault()}
        onPointerUp={rememberRange}
        onKeyUp={rememberRange}
        onBlur={rememberRange}
        onClick={e => {
          const el = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-reference-id]') : null
          chooseChip(el?.dataset.referenceId)
          rememberRange()
        }}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return
          const id = e.target instanceof HTMLElement && e.target.dataset.referenceId
          if (id && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); chooseChip(id); return }
          if (id && (e.key === 'Backspace' || e.key === 'Delete')) {
            e.preventDefault(); replaceChip(host.current!,doc.lesson,id); read(); setActive(undefined); return
          }
          if (e.key === 'Enter') { e.preventDefault(); insertText('\n') }
        }}/>
      <div className="sa-insert">
        {activePart && <p className="sa-selected">{activePart.status === 'missing' ? 'Исправление связи' : 'Выбрана связь'} · <strong>{activePart.text}</strong></p>}
        <label><span>Значение из настроек</span>
          <select aria-label="Значение из настроек" value={sourceKey} onChange={e => setSourceKey(e.target.value)}>
            <option value="">Выберите источник</option>
            {groups.map(group => <optgroup key={group} label={group}>{sources.filter(s => s.group === group).map(s =>
              <option key={s.key} value={s.key}>{s.label}</option>)}</optgroup>)}
          </select>
        </label>
        {activePart ? <div className="sa-insert-actions">
          <button type="button" className="wb-secondary" disabled={!option} onClick={() => option && replace(option.reference)}>Заменить связь</button>
          <button type="button" className="wb-text" onClick={() => replace()}>Удалить связь</button>
        </div> : <button type="button" className="wb-secondary" disabled={!option} onClick={() => option && insert(option.reference)}>
          <Icon name="plus" size={16}/>Вставить в текст</button>}
        <p>{activePart ? 'Выберите новый источник для этой вставки или удалите её из текста.' :
          'Поставьте курсор в текст или выделите фрагмент для замены. Связанная вставка обновится при изменении сцены.'}</p>
      </div>
      {!automatic && <button type="button" className="wb-text sa-restore" onClick={restore}><Icon name="undo"/>Вернуть текст из сцены</button>}
      <div className="wb-dialog-actions"><button className="wb-secondary" type="button" onClick={onClose}>Отмена</button>
        <button type="button" className="wb-primary" onClick={save}>Применить</button></div>
    </div>
  </Dialog>
}
