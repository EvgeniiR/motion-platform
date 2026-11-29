import { tr } from '../i18n/messages'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { generatedStatementNodes } from '../content/generatedStatementNodes'
import { resolveStatementReference, statementReferenceNode, statementReferenceOptions, statementTextNode,
  type StatementNode, type StatementReference } from '../content/statementBindings'
import type { Lesson } from '../domain/model'
import { displayDocument } from '../content/builtinLocale'
import type { LessonDocument } from '../library/storage'
import { caretAfterChip, currentRange, findChip, insertAtRange, insertReference, paintEditor, readEditor, replaceChip, type ReferenceMap } from './statementEditorDom'
import { statementSourceDestination, type Destination } from './authoringNavigation'
import { Settings } from './Settings'
import { Dialog, Icon } from './ui'

type AuthoredFields = Pick<LessonDocument, 'statementOverride' | 'statement'>

export function StatementDialog({doc, onClose, apply}: {
  doc: LessonDocument; onClose: () => void; apply: (fields: AuthoredFields, lesson: Lesson) => void
}) {
  const [initial] = useState(() => {
    const displayed = displayDocument(doc)
    return displayed.statement?.nodes ?? (displayed.statementOverride === undefined
      ? generatedStatementNodes(doc.lesson) : [statementTextNode(displayed.statementOverride)])
  })
  const [lesson,setLesson] = useState(doc.lesson)
  const [editSource,setEditSource] = useState<Destination>()
  const [nodes,setNodes] = useState<StatementNode[]>(initial)
  const [automatic,setAutomatic] = useState(!doc.statement && doc.statementOverride === undefined)
  const [active,setActive] = useState(() => initial.find(n => n.kind === 'reference' &&
    resolveStatementReference(lesson,n.reference).status === 'missing')?.id)
  const [sourceKey,setSourceKey] = useState('')
  const host = useRef<HTMLDivElement>(null)
  const savedRange = useRef<Range>(undefined)
  const registry = useRef<ReferenceMap>(new Map(initial.flatMap(n => n.kind === 'reference' ? [[n.id,n]] : [])))
  const sources = useMemo(() => statementReferenceOptions(lesson),[lesson])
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
    insertReference(root,lesson,savedRange.current,node)
    const next = read()
    // A selection can bisect a literal. Materialize the new segment IDs before the next edit.
    paintEditor(root,lesson,next)
    caretAfterChip(root,node.id)
    rememberRange()
    setActive(undefined)
  }
  function replace(ref?: StatementReference) {
    if (!active) return
    const node = ref ? {kind:'reference' as const,id:active,reference:ref} : undefined
    if (node) registry.current.set(node.id,node)
    replaceChip(host.current!,lesson,active,node)
    read()
    setActive(undefined)
  }
  function restore() {
    const generated = generatedStatementNodes(lesson)
    for (const node of generated) if (node.kind === 'reference') registry.current.set(node.id,node)
    paintEditor(host.current!,lesson,generated)
    setNodes(generated)
    setAutomatic(true)
    setActive(undefined)
    savedRange.current = undefined
  }
  function save() {
    if (automatic) { apply({}, lesson); return }
    if (JSON.stringify(nodes) === JSON.stringify(initial)) {
      apply({statement:doc.statement, statementOverride:doc.statementOverride}, lesson)
      return
    }
    if (nodes.some(n => n.kind === 'reference')) apply({statement:{version:1,nodes}}, lesson)
    else apply({statementOverride:nodes.map(n => n.kind === 'text' ? n.text : '').join('')}, lesson)
  }
  const selectedReference = selected?.kind === 'reference' ? selected.reference : undefined
  const activePart = selectedReference && resolveStatementReference(lesson,selectedReference,selected?.kind === 'reference' ? selected.form : undefined)
  const sourceDestination = selectedReference && activePart?.status !== 'missing'
    ? statementSourceDestination(lesson,selectedReference) : undefined

  function applySource(next: Lesson) {
    const root = host.current!
    const updated = automatic ? generatedStatementNodes(next) : nodes
    for (const node of updated) if (node.kind === 'reference') registry.current.set(node.id,node)
    paintEditor(root,next,updated)
    savedRange.current = undefined
    if (automatic) setActive(undefined)
    setNodes(updated)
    setLesson(next)
    setEditSource(undefined)
    requestAnimationFrame(() => {
      if (active && !automatic) findChip(root,active)?.focus()
      else root.focus()
    })
  }

  return <Dialog wide className="sa-dialog" title={tr('Редактировать условие', 'Edit statement')} onClose={onClose}>
    <div className="wb-dialog-form sa-dialog-body">
      <div className="sa-editor-top"><strong id="sa-text-label">{tr('Текст условия', 'Statement text')}</strong>
        <span>{automatic ? tr('По данным сцены', 'Generated from scene settings') : tr('Авторское условие', 'Written statement')}</span></div>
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
            e.preventDefault(); replaceChip(host.current!,lesson,id); read(); setActive(undefined); return
          }
          if (e.key === 'Enter') { e.preventDefault(); insertText('\n') }
        }}/>
      {activePart && <div className="sa-source">
        <span>{activePart.status === 'missing' ? tr('Исправление связи', 'Repair linked value') : tr('Данные сцены', 'Scene data')}
          <strong>{activePart.text}</strong></span>
        {sourceDestination && selectedReference && <button type="button" className="wb-secondary" aria-haspopup="dialog"
          onClick={() => setEditSource(sourceDestination)}><Icon name="edit" size={16}/>
          {sourceEditLabel(selectedReference)}</button>}
      </div>}
      <div className="sa-insert">
        <label><span>{tr('Значение из настроек', 'Value from settings')}</span>
          <select aria-label={tr('Значение из настроек', 'Value from settings')} value={sourceKey} onChange={e => setSourceKey(e.target.value)}>
            <option value="">{tr('Выберите источник', 'Choose a source')}</option>
            {groups.map(group => <optgroup key={group} label={group}>{sources.filter(s => s.group === group).map(s =>
              <option key={s.key} value={s.key}>{s.label}</option>)}</optgroup>)}
          </select>
        </label>
        {activePart ? <div className="sa-insert-actions">
          <button type="button" className="wb-secondary" disabled={!option} onClick={() => option && replace(option.reference)}>{tr('Заменить связь', 'Replace link')}</button>
          <button type="button" className="wb-text" onClick={() => replace()}>{tr('Удалить связь', 'Remove link')}</button>
        </div> : <button type="button" className="wb-secondary" disabled={!option} onClick={() => option && insert(option.reference)}>
          <Icon name="plus" size={16}/>{tr('Вставить в текст', 'Insert into statement')}</button>}
        {!activePart && <p>{tr('Поставьте курсор в текст или выделите фрагмент для замены.', 'Place the cursor in the text or select the text to replace.')}</p>}
      </div>
      {!automatic && <button type="button" className="wb-text sa-restore" onClick={restore}><Icon name="undo"/>{tr('Вернуть условие по данным сцены', 'Restore generated statement')}</button>}
    </div>
    <div className="wb-dialog-actions sa-footer"><button className="wb-secondary" type="button" onClick={onClose}>{tr('Отмена', 'Cancel')}</button>
      <button type="button" className="wb-primary" onClick={save}>{tr('Применить', 'Apply')}</button></div>
    {editSource && <Settings lesson={lesson} initialDestination={editSource}
      initialParameter={editSource.path?.endsWith('.value') ? editSource.parameter : undefined}
      authoredStatement={automatic ? undefined : {statement:{version:1,nodes}}}
      onClose={() => setEditSource(undefined)} onApply={applySource}/>}
  </Dialog>
}

function sourceEditLabel(ref: StatementReference) {
  if (ref.kind === 'question') return tr('Изменить вопрос', 'Edit question')
  if (ref.kind === 'actor' || (ref.kind === 'landmark' && ref.field === 'name') ||
      (ref.kind === 'parameter' && ref.field === 'label')) return tr('Изменить название', 'Edit name')
  if (ref.kind === 'parameter' || ref.kind === 'scene' || ref.kind === 'landmark' ||
      (ref.kind === 'stage' && ref.field === 'rate') || ref.kind === 'clockStart') return tr('Изменить значение', 'Edit value')
  return tr('Изменить в настройках', 'Edit in settings')
}
