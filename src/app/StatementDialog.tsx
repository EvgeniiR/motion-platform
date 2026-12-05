import { tr } from '../i18n/messages'
import { useEffect, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { generatedStatementNodes } from '../content/generatedStatementNodes'
import { canonicalJson } from '../domain/canonicalJson'
import { resolveStatementReference, statementReferenceNode, statementReferenceOptions, statementTextNode,
  type StatementNode, type StatementReference } from '../content/statementBindings'
import type { Lesson } from '../domain/model'
import { displayDocument } from '../content/builtinLocale'
import type { LessonDocument } from '../library/storage'
import { caretAfterChip, currentRange, findChip, insertAtRange, insertReference, paintEditor, readEditor, replaceChip,
  restoreSelection, selectionOffsets, type EditorSelection, type ReferenceMap } from './statementEditorDom'
import { statementSourceDestination, type Destination } from './authoringNavigation'
import { Settings } from './Settings'
import { Dialog, Icon } from './ui'

type AuthoredFields = Pick<LessonDocument, 'statementOverride' | 'statement'>
type StatementSnapshot = {nodes: StatementNode[]; automatic: boolean; selection?: EditorSelection}
type HistoryMove = 'undo' | 'redo'
type TypingGroup = {input: string; caret: number; time: number}

function nativeHistoryMove(input: string): HistoryMove | undefined {
  if (input === 'historyUndo') return 'undo'
  if (input === 'historyRedo') return 'redo'
}

function referenceKey(ref: StatementReference) {
  if (!('absolute' in ref)) return canonicalJson(ref)
  const {absolute, ...source} = ref
  return canonicalJson(source)
}

function fragmentExcerpt(text: string) {
  const compact = text.replace(/\s+/g, ' ').trim()
  if (compact.length <= 36) return compact
  return compact.slice(0, 34).trimEnd() + '…'
}

function fragmentContext(nodes: StatementNode[], index: number) {
  const before = nodes[index - 1]
  const after = nodes[index + 1]
  if (before?.kind === 'text' && before.text.trim()) {
    const excerpt = before.text.replace(/\s+/g, ' ').trim()
    return tr('после «{{0}}»', 'after “{{0}}”', excerpt.length > 24 ? '…' + excerpt.slice(-24) : excerpt)
  }
  if (after?.kind === 'text' && after.text.trim()) return tr('перед «{{0}}»', 'before “{{0}}”', fragmentExcerpt(after.text))
  return undefined
}

export function StatementDialog({doc, sceneDraft, onClose, apply}: {
  doc: LessonDocument; sceneDraft?: Lesson; onClose: () => void; apply: (fields: AuthoredFields, lesson: Lesson) => void
}) {
  const [initial] = useState(() => {
    const displayed = displayDocument(doc)
    return displayed.statement?.nodes ?? (displayed.statementOverride === undefined
      ? generatedStatementNodes(doc.lesson) : [statementTextNode(displayed.statementOverride)])
  })
  const [lesson,setLesson] = useState(sceneDraft ?? doc.lesson)
  const [editSource,setEditSource] = useState<Destination>()
  const [nodes,setNodes] = useState<StatementNode[]>(initial)
  const [automatic,setAutomatic] = useState(!doc.statement && doc.statementOverride === undefined)
  const [active,setActive] = useState(() => initial.find(n => n.kind === 'reference' &&
    resolveStatementReference(lesson,n.reference,n.form).status === 'missing')?.id)
  const [linksOpen,setLinksOpen] = useState(!!active)
  const [sourceKey,setSourceKey] = useState('')
  const [status,setStatus] = useState('')
  const [saveIssue,setSaveIssue] = useState<'blank' | 'links'>()
  const host = useRef<HTMLDivElement>(null)
  const linksPane = useRef<HTMLElement>(null)
  const linksHeading = useRef<HTMLHeadingElement>(null)
  const editSourceButton = useRef<HTMLButtonElement>(null)
  const sourceChoice = useRef<HTMLSelectElement>(null)
  const editorLabel = useId()
  const editorError = useId()
  const linksLabel = useId()
  const savedRange = useRef<Range>(undefined)
  const history = useRef<{past: StatementSnapshot[]; future: StatementSnapshot[]; typing?: TypingGroup}>({past:[],future:[]})
  const beforeInput = useRef<StatementSnapshot>(undefined)
  const registry = useRef<ReferenceMap>(new Map(initial.flatMap(n => n.kind === 'reference' ? [[n.id,n]] : [])))
  const sources = useMemo(() => statementReferenceOptions(lesson),[lesson])
  const groups = [...new Set(sources.map(s => s.group))]
  const links = useMemo(() => {
    const byReference = new Map(sources.map(source => [referenceKey(source.reference), source]))
    return nodes.flatMap((node,index) => {
      if (node.kind !== 'reference') return []
      const source = byReference.get(referenceKey(node.reference))
      const part = resolveStatementReference(lesson,node.reference,node.form)
      const label = source?.label ?? (part.status === 'missing' ? tr('Недоступная связь', 'Unavailable link') : fragmentExcerpt(part.text))
      return [{node,source,part,label,position:index,context:fragmentContext(nodes,index)}]
    })
  }, [lesson,nodes,sources])
  const missing = links.filter(link => link.part.status === 'missing')
  const selected = links.find(link => link.node.id === active)
  const blankError = saveIssue === 'blank'
  const linkError = saveIssue === 'links' && missing.length > 0
  const repairLinks = linkError || !!sceneDraft
  const option = sources.find(s => s.key === sourceKey)
  const sceneEdited = useMemo(() => lesson !== doc.lesson && canonicalJson(lesson) !== canonicalJson(doc.lesson), [lesson,doc.lesson])
  const draftStatus = sceneDraft ? tr('Сцена и условие применятся вместе.', 'Scene and statement will be applied together.')
    : sceneEdited && !automatic
    ? tr('Сцена изменена. Сверьте числа, набранные вручную.', 'Scene changed. Check numbers entered by hand.')
    : status || (sceneEdited ? tr('Правки сцены пока в черновике', 'Scene changes are in the draft') : '')
  const canUndoRestore = automatic && history.current.past.at(-1)?.automatic === false
  const undoLabel = tr('Отменить правку', 'Undo edit')
  const redoLabel = tr('Повторить правку', 'Redo edit')

  useLayoutEffect(() => {
    if (host.current) paintEditor(host.current,sceneDraft ?? doc.lesson,initial)
  }, [doc.lesson,initial,sceneDraft])
  useLayoutEffect(() => {
    if (sceneDraft) sourceChoice.current?.focus()
  }, [sceneDraft])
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
  function snapshot(): StatementSnapshot {
    const root = host.current!
    return {nodes,automatic,selection:selectionOffsets(root,currentRange(root) ?? savedRange.current)}
  }
  function rememberEdit(previous: StatementSnapshot, input?: string) {
    const value = history.current
    const before = previous.selection
    const after = input ? selectionOffsets(host.current!) : undefined
    const now = Date.now()
    const group = input && before && after && before.start === before.end && after.start === after.end &&
      ['insertText','insertCompositionText','deleteContentBackward','deleteContentForward'].includes(input)
      ? {input,caret:after.start,time:now} : undefined
    const last = value.typing
    const continued = group && last && last.input === group.input && last.caret === before?.start && now - last.time < 1000
    if (!continued) {
      value.past.push(previous)
      if (value.past.length > 100) value.past.shift()
    }
    value.future.length = 0
    value.typing = group
    beforeInput.current = undefined
  }
  function read() {
    const next = readEditor(host.current!,registry.current)
    setNodes(next)
    setAutomatic(false)
    setSaveIssue(undefined)
    setStatus('')
    rememberRange()
    return next
  }
  function insertText(value: string) {
    const previous = snapshot()
    insertAtRange(host.current!,savedRange.current,document.createTextNode(value))
    rememberEdit(previous)
    chooseChip()
    read()
  }
  function chooseChip(id?: string) {
    setActive(id)
    setSourceKey('')
  }
  function showLinks(id?: string, focus = false) {
    if (id) chooseChip(id)
    setLinksOpen(true)
    requestAnimationFrame(() => {
      if ((id || !linksOpen) && linksPane.current) linksPane.current.scrollTop = 0
      if (focus) (editSourceButton.current ?? linksHeading.current)?.focus({preventScroll:true})
    })
  }
  function showText() {
    setLinksOpen(false)
    const root = host.current!
    requestAnimationFrame(() => {
      const chip = active && findChip(root,active)
      if (chip) chip.focus()
      else root.focus()
    })
  }
  function insert(ref: StatementReference) {
    const previous = snapshot()
    flushSync(() => setLinksOpen(false))
    const node = statementReferenceNode(ref)
    registry.current.set(node.id,node)
    const root = host.current!
    insertReference(root,lesson,savedRange.current,node)
    rememberEdit(previous)
    const next = read()
    // A selection can bisect a literal. Materialize the new segment IDs before the next edit.
    paintEditor(root,lesson,next)
    caretAfterChip(root,node.id)
    rememberRange()
    chooseChip()
  }
  function replace(ref?: StatementReference) {
    if (!active) return
    const previous = snapshot()
    const nextMissing = selected?.part.status === 'missing' ? missing.find(link => link.node.id !== active) : undefined
    if (!nextMissing) flushSync(() => setLinksOpen(false))
    const node = ref ? {kind:'reference' as const,id:active,reference:ref} : undefined
    if (node) registry.current.set(node.id,node)
    replaceChip(host.current!,lesson,active,node)
    rememberEdit(previous)
    read()
    chooseChip(nextMissing?.node.id)
    if (nextMissing) {
      if (linksPane.current) linksPane.current.scrollTop = 0
      linksHeading.current?.focus({preventScroll:true})
    }
  }
  function replaceText(next: StatementNode[], generated: boolean) {
    for (const node of next) if (node.kind === 'reference') registry.current.set(node.id,node)
    paintEditor(host.current!,lesson,next)
    setNodes(next)
    setAutomatic(generated)
    setSaveIssue(undefined)
    chooseChip()
    savedRange.current = undefined
  }
  function replay(entry: StatementSnapshot) {
    const next = entry.automatic ? generatedStatementNodes(lesson) : entry.nodes
    replaceText(next,entry.automatic)
    restoreSelection(host.current!,entry.selection)
    rememberRange()
    setStatus('')
  }
  function moveHistory(move: HistoryMove, previous = snapshot()) {
    const value = history.current
    const from = move === 'undo' ? value.past : value.future
    const to = move === 'undo' ? value.future : value.past
    const entry = from.pop()
    value.typing = undefined
    beforeInput.current = undefined
    if (!entry) return false
    to.push(previous)
    replay(entry)
    return true
  }
  const handleBeforeInput = useEffectEvent((event: InputEvent) => {
    const move = nativeHistoryMove(event.inputType)
    if (move && event.cancelable) {
      event.preventDefault()
      moveHistory(move)
      return
    }
    if (event.cancelable && (event.inputType === 'insertParagraph' || event.inputType === 'insertLineBreak')) {
      event.preventDefault()
      insertText('\n')
      return
    }
    beforeInput.current = snapshot()
  })
  useEffect(() => {
    const root = host.current!
    const listener = (event: InputEvent) => handleBeforeInput(event)
    root.addEventListener('beforeinput',listener)
    return () => root.removeEventListener('beforeinput',listener)
  }, [])

  function restore() {
    rememberEdit(snapshot())
    replaceText(generatedStatementNodes(lesson),true)
    setStatus(tr('Текст восстановлен по данным сцены.', 'Restored the text from scene settings.'))
  }
  function undoRestore() {
    if (moveHistory('undo')) setStatus(tr('Ваш текст восстановлен.', 'Your wording has been restored.'))
  }
  function save() {
    if (automatic) { apply({}, lesson); return }
    if (!nodes.some(node => node.kind === 'reference' || node.text.trim())) {
      flushSync(() => { setSaveIssue('blank'); setLinksOpen(false) })
      host.current?.focus()
      return
    }
    if (missing.length > 0) {
      setSaveIssue('links')
      if (selected?.part.status !== 'missing') showLinks(missing[0].node.id)
      else setLinksOpen(true)
      requestAnimationFrame(() => sourceChoice.current?.focus())
      return
    }
    if (JSON.stringify(nodes) === JSON.stringify(initial)) {
      apply({statement:doc.statement, statementOverride:doc.statementOverride}, lesson)
      return
    }
    if (nodes.some(n => n.kind === 'reference')) apply({statement:{version:1,nodes}}, lesson)
    else apply({statementOverride:nodes.map(n => n.kind === 'text' ? n.text : '').join('')}, lesson)
  }
  const selectedReference = selected?.node.reference
  const activePart = selected?.part
  const dataDestination = selectedReference && activePart?.status !== 'missing'
    ? statementSourceDestination(lesson,selectedReference) : undefined
  const editsUnknownSymbol = activePart?.status === 'unknown' && dataDestination?.parameter !== undefined &&
    dataDestination.path === dataDestination.parameter + '.value'
  const sourceDestination = editsUnknownSymbol
    ? {...dataDestination,path:dataDestination.parameter + '.label'}
    : dataDestination

  function applySource(next: Lesson) {
    const root = host.current!
    const updated = automatic ? generatedStatementNodes(next) : nodes
    for (const node of updated) if (node.kind === 'reference') registry.current.set(node.id,node)
    paintEditor(root,next,updated)
    savedRange.current = undefined
    history.current.typing = undefined
    if (automatic && selected) {
      const keptLink = updated.find(node => node.kind === 'reference' && node.id === active &&
        referenceKey(node.reference) === referenceKey(selected.node.reference))
      if (!keptLink) chooseChip()
    }
    setNodes(updated)
    setLesson(next)
    setStatus('')
    setSaveIssue(undefined)
    closeSource()
  }
  function closeSource() {
    setEditSource(undefined)
    requestAnimationFrame(() => {
      (editSourceButton.current ?? linksHeading.current)?.focus()
    })
  }

  return <Dialog wide className="sa-dialog" title={tr('Редактировать условие', 'Edit statement')} onClose={onClose}>
    <nav className="sa-nav" aria-label={tr('Разделы редактора условия', 'Statement editor sections')}>
      <button type="button" aria-pressed={!linksOpen} onClick={showText}>{tr('Текст', 'Text')}</button>
      <button type="button" aria-pressed={linksOpen} onClick={() => showLinks(undefined,true)}>{tr('Связи с данными', 'Scene links')}</button>
    </nav>
    <div className="sa-dialog-body" data-links-open={linksOpen}>
      <section className="sa-writing" aria-labelledby={editorLabel}>
        <div className="sa-editor-top">
          <div className="sa-text-heading"><h3 id={editorLabel}>{tr('Текст условия', 'Statement text')}</h3>
            <span>{automatic ? tr('По данным сцены', 'Generated from scene settings') : tr('Авторское условие', 'Written statement')}</span>
          </div>
          <div className="sa-history" role="group" aria-label={tr('История правок текста', 'Statement edit history')}>
            <button className="wb-secondary" type="button" aria-label={undoLabel} title={undoLabel}
              disabled={history.current.past.length === 0} onClick={() => moveHistory('undo')}><Icon name="undo"/></button>
            <button className="wb-secondary sa-redo" type="button" aria-label={redoLabel} title={redoLabel}
              disabled={history.current.future.length === 0} onClick={() => moveHistory('redo')}><Icon name="undo"/></button>
          </div>
        </div>
        {links.length > 0 && <p className="sa-hint">{tr('Нажмите выделенный фрагмент, чтобы открыть его источник.', 'Select a highlighted fragment to inspect its source.')}</p>}
        {blankError && <p id={editorError} className="wb-error" role="alert">{tr(
          'Введите текст условия или верните условие по данным сцены.', 'Enter statement text or restore the generated statement.'
        )}</p>}
        <div ref={host} className="sa-editor" role="textbox" aria-labelledby={editorLabel} aria-multiline="true"
          aria-invalid={blankError || undefined} aria-describedby={blankError ? editorError : undefined}
          contentEditable suppressContentEditableWarning spellCheck
          onInput={e => {
            const kind = (e.nativeEvent as InputEvent).inputType
            const previous = beforeInput.current ?? snapshot()
            const move = nativeHistoryMove(kind)
            if (move) {
              if (!moveHistory(move,previous)) replay(previous)
              return
            }
            rememberEdit(previous,kind)
            chooseChip()
            read()
          }}
          onPaste={e => { e.preventDefault(); insertText(e.clipboardData.getData('text/plain')) }}
          onDrop={e => e.preventDefault()}
          onPointerUp={() => { history.current.typing = undefined; rememberRange() }}
          onKeyUp={rememberRange}
          onBlur={() => { history.current.typing = undefined; rememberRange() }}
          onClick={e => {
            const el = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-reference-id]') : null
            rememberRange()
            const id = el?.dataset.referenceId
            if (id) showLinks(id, !linksHeading.current?.checkVisibility())
            else chooseChip()
          }}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing) return
            if ((e.ctrlKey || e.metaKey) && !e.altKey) {
              const key = e.key.toLowerCase()
              if (key === 'z' || key === 'я' || key === 'y' || key === 'н') {
                e.preventDefault()
                moveHistory(key === 'y' || key === 'н' || e.shiftKey ? 'redo' : 'undo')
                return
              }
            }
            if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key)) history.current.typing = undefined
            const id = e.target instanceof HTMLElement && e.target.dataset.referenceId
            if (id && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); showLinks(id,true); return }
            if (id && (e.key === 'Backspace' || e.key === 'Delete')) {
              e.preventDefault()
              const previous = snapshot()
              replaceChip(host.current!,lesson,id)
              rememberEdit(previous)
              read()
              chooseChip()
              return
            }
            if (e.key === 'Enter') { e.preventDefault(); insertText('\n') }
          }}/>
        {(!automatic || canUndoRestore) && <div className="sa-writing-actions">
          {canUndoRestore
            ? <button type="button" className="wb-text" onClick={undoRestore}><Icon name="undo"/>{tr('Вернуть мой текст', 'Restore my wording')}</button>
            : <button type="button" className="wb-text" onClick={restore}>{tr('Вернуть условие по данным сцены', 'Restore generated statement')}</button>}
        </div>}
      </section>
      <section className="sa-links" ref={linksPane} aria-labelledby={linksLabel}>
        <h3 id={linksLabel} ref={linksHeading} tabIndex={-1}>{tr('Связи с данными', 'Scene links')}</h3>
        {missing.length > 0 && <div className="sa-missing">
          <span>{tr('Недоступных связей: {{0}}', 'Unavailable links: {{0}}', missing.length)}</span>
          {(!selected || selected.part.status !== 'missing' || missing.length > 1) &&
            <button type="button" className="wb-text" onClick={() => chooseChip(
              (missing.find(link => link.position > (selected?.position ?? -1)) ?? missing[0]).node.id
            )}>{selected?.part.status === 'missing' ? tr('К следующей связи', 'Next unavailable link') : tr('Перейти к связи', 'Go to unavailable link')}</button>}
          {activePart?.status === 'missing' && <p id={repairLinks ? editorError : undefined} role={linkError ? 'alert' : undefined}>{selected?.context && <strong className="sa-missing-context">
            {tr('Фрагмент {{0}}', 'Fragment {{0}}', selected.context)}
          </strong>}{sceneDraft
            ? tr('Исправьте или удалите недоступные связи, чтобы применить сцену.', 'Repair or remove unavailable links before applying the scene.')
            : linkError
            ? tr('Исправьте или удалите недоступные связи, чтобы применить условие.', 'Repair or remove unavailable links before applying the statement.')
            : tr('Выберите другой источник или уберите этот фрагмент из текста.', 'Choose a different source or remove this fragment from the text.')}</p>}
        </div>}
        {activePart && activePart.status !== 'missing' && <div className="sa-source" data-status={activePart.status}>
          <strong>{selected?.source?.label ?? tr('Источник фрагмента', 'Fragment source')}</strong>
          {sourceDestination && selectedReference && <button ref={editSourceButton} type="button" className="wb-secondary" aria-haspopup="dialog"
            onClick={() => setEditSource(sourceDestination)}><Icon name="edit" size={16}/>
            {editsUnknownSymbol ? tr('Изменить обозначение', 'Edit symbol') : sourceEditLabel(selectedReference)}</button>}
          <SourcePreview key={active} text={activePart.text}/>
          {activePart.status === 'unknown' && <p>{editsUnknownSymbol
            ? tr('В условии показано обозначение неизвестной величины.', 'The statement shows the symbol for the unknown quantity.')
            : tr('В условии — неизвестная величина.', 'Shown in the statement as an unknown.')}</p>}
        </div>}
        {links.length > 0 && <label className="sa-choice">
          <span>{tr('Фрагмент в тексте', 'Fragment in the text')}</span>
          <select value={active ?? ''} onChange={event => {
            const id = event.target.value
            if (id) showLinks(id)
            else chooseChip()
          }}>
            <option value="">{tr('Новая связь', 'New link')}</option>
            {links.map(({node,label,context},index) => <option key={node.id} value={node.id}>
              {index + 1}. {label}{context && links.some(other => other.node !== node && other.label === label) ? ' · ' + context : ''}
            </option>)}
          </select>
        </label>}
        <div className="sa-insert">
          {!activePart && <p>{tr('Поставьте курсор в текст или выделите фрагмент для замены.', 'Place the cursor in the text or select the text to replace.')}</p>}
          <label className="sa-choice"><span>{activePart ? tr('Новый источник', 'New source') : tr('Значение из настроек', 'Value from settings')}</span>
            <select ref={sourceChoice} aria-describedby={repairLinks && activePart?.status === 'missing' ? editorError : undefined}
              value={sourceKey} onChange={e => setSourceKey(e.target.value)}>
              <option value="">{tr('Выберите источник', 'Choose a source')}</option>
              {groups.map(group => <optgroup key={group} label={group}>{sources.filter(s => s.group === group).map(s =>
                <option key={s.key} value={s.key} disabled={s === selected?.source}>{s.label}</option>)}</optgroup>)}
            </select>
          </label>
          {activePart ? <div className="sa-insert-actions">
            <button type="button" className="wb-secondary" disabled={!option} onClick={() => option && replace(option.reference)}>{tr('Заменить связь', 'Replace link')}</button>
            <button type="button" className="wb-text" onClick={() => replace()}>{tr('Удалить фрагмент', 'Remove fragment')}</button>
          </div> : <button type="button" className="wb-secondary" disabled={!option} onClick={() => option && insert(option.reference)}>
            <Icon name="plus" size={16}/>{tr('Вставить в текст', 'Insert into statement')}</button>}
          {option && <p className="sa-insert-value">{tr('В тексте: {{0}}', 'In the text: {{0}}', resolveStatementReference(lesson,option.reference).text)}</p>}
        </div>
      </section>
    </div>
    <footer className="sa-footer">
      <p role="status">{draftStatus}</p>
      <div className="wb-dialog-actions"><button className="wb-secondary" type="button" onClick={onClose}>
        {sceneDraft ? tr('К настройкам', 'Back to settings') : tr('Отмена', 'Cancel')}
      </button>
        <button className="wb-primary" type="button" onClick={save}>{tr('Применить', 'Apply')}</button></div>
    </footer>
    {editSource && <Settings lesson={lesson} initialDestination={editSource}
      initialParameter={editSource.path?.endsWith('.value') ? editSource.parameter : undefined}
      authoredStatement={automatic ? undefined : {statement:{version:1,nodes}}}
      onClose={closeSource} onApply={applySource}/>}
  </Dialog>
}

function SourcePreview({text}: {text:string}) {
  const [expanded,setExpanded] = useState(false)
  const [truncated,setTruncated] = useState(false)
  const preview = useRef<HTMLSpanElement>(null)
  const id = useId()
  const action = expanded ? tr('Свернуть фрагмент', 'Collapse fragment') : tr('Показать весь фрагмент', 'Show full fragment')

  useLayoutEffect(() => {
    const element = preview.current
    if (!element || expanded) return
    const measure = () => setTruncated(element.scrollHeight > element.clientHeight + 1)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [expanded,text])

  return <div className="sa-source-preview" data-expanded={expanded}>
    <span className="sa-source-value" id={id} ref={preview}>{text}</span>
    {(expanded || truncated) && <button type="button" className="wb-secondary" aria-label={action} title={action}
      aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(!expanded)}><Icon name="chevron"/></button>}
  </div>
}

function sourceEditLabel(ref: StatementReference) {
  if (ref.kind === 'question') return tr('Изменить вопрос', 'Edit question')
  if (ref.kind === 'workComparisonFact' || ref.kind === 'workComparisonSetup') return tr('Изменить данные опыта', 'Edit trial data')
  if (ref.kind === 'stage' && ref.field === 'graph') return tr('Открыть настройки графика', 'Open graph settings')
  if (ref.kind === 'parameter' && ref.field === 'unit') return tr('Изменить единицу', 'Edit unit')
  if (ref.kind === 'parameter' && ref.field === 'integer') return tr('Изменить допустимые значения', 'Edit allowed values')
  if (ref.kind === 'actor' || (ref.kind === 'landmark' && ref.field === 'name') ||
      (ref.kind === 'parameter' && ref.field === 'label')) return tr('Изменить название', 'Edit name')
  if (ref.kind === 'parameter' || ref.kind === 'scene' || ref.kind === 'landmark' ||
      (ref.kind === 'stage' && ref.field === 'rate') || ref.kind === 'clockStart') return tr('Изменить значение', 'Edit value')
  return tr('Изменить в настройках', 'Edit in settings')
}
