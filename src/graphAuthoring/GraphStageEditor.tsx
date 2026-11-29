import { tr } from '../i18n/messages'
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { displayLesson } from '../content/builtinLocale'
import { usePendingLanguageEdit } from '../display/DisplayPreferences'
import { describeGraphMotionError, GraphMotionError, applyGraphMotion, graphMotionSpans, graphMotionSubspan, validateGraphMotionVertices, type GraphMotionSource, type GraphMotionSpan, type GraphVertex } from '../domain/graphMotion'
import { type Lesson } from '../domain/model'
import { displayQuantityUnit, sceneUnits } from '../domain/units'
import { velocitySceneUnits } from '../domain/velocityScene'
import { q } from '../domain/rational'
import { Dialog, Icon } from '../app/ui'
import type { Destination } from '../app/authoringNavigation'
import { VertexPlot } from './VertexPlot'
import './graphAuthoring.css'

export interface GraphChoice {actorId:string; quantity:'position'|'distance'; stageId?:string}
interface Props {
  lesson:Lesson; initial:GraphChoice
  apply:(lesson:Lesson) => void; close:() => void; openSource:(destination:Destination) => void
}
function destination(source:GraphMotionSource):Destination {
  if (source.parameterId) return {section:'Величины', parameter:source.parameterId, path:source.parameterId + '.value'}
  if (source.path === 'current' || source.path === 'environment') return {section:'Сцена',path:source.path}
  return source.actorId ? {section:'Участники',actor:source.actorId,path:source.path} : {section:'Сцена',path:source.path}
}

export function GraphStageEditor({lesson, initial, apply, close, openSource}:Props) {
  const [actorId,setActor] = useState(initial.actorId)
  const [quantity,setQuantity] = useState(initial.quantity)
  const [chosenSpan,chooseSpan] = useState<string>()
  const [editing,setEditing] = useState(false)
  const velocity = !!velocitySceneUnits(lesson.scene)
  const shown = useMemo(() => displayLesson(lesson), [lesson])
  const spans = useMemo(() => graphMotionSpans(shown, actorId, quantity), [shown,actorId,quantity])
  const span = spans.find(s => s.id === chosenSpan)
    ?? spans.find(s => initial.stageId && (s.id === initial.stageId || s.vertices.some(v => v.stageId === initial.stageId)))
    ?? spans.find(s => s.editable) ?? spans[0]
  const choices = <>
      <div className="gm-choices">
        <label>{tr('Участник', 'Participant')}<select disabled={editing} value={actorId} onChange={e => {setActor(e.target.value); chooseSpan(undefined)}}>
          {shown.scene.actors.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label>{tr('Что показать на графике', 'Graph quantity')}<select disabled={editing} value={quantity}
          onChange={e => {setQuantity(e.target.value as GraphChoice['quantity']); chooseSpan(undefined)}}>
          <option value="position">{velocity ? tr('Скорость v(t)', 'Velocity v(t)') : tr('Координата x(t)', 'Position x(t)')}</option>
          {(!velocity || quantity === 'distance') && <option value="distance">{velocity ? tr('Суммарное изменение скорости', 'Total variation in velocity') : tr('Пройденный путь s(t)', 'Distance traveled s(t)')}</option>}</select></label>
        {spans.length > 1 && span && <label>{tr('Участок', 'Interval')}<select disabled={editing} value={span.id} onChange={e => chooseSpan(e.target.value)}>
          {spans.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>}
      </div>
      {span && span.sources.length > 0 && <div className="gm-sources">
        <strong>{tr('От чего зависит этот участок', 'What determines this interval')}</strong>
        {span.sources.map(source => <button type="button" className="wb-secondary" disabled={editing}
          key={source.path+'-'+source.label} onClick={() => openSource(destination(source))}><Icon name="edit" size={15}/>{source.label}</button>)}
      </div>}
    </>
  return <Dialog title={tr('Задать ломаной', 'Define motion by graph')} wide onClose={close}>
      {span?.editable ? <EditableRun choices={choices} editing={editing} key={actorId+'/'+quantity+'/'+span.id} {...{span,quantity,lesson,actorId,apply,close}} markEditing={setEditing}/> :
        <div className="gm-editor"><div className="gm-scroll">{choices}<p>{span?.sources.length ? tr('Измените данные этого участка в настройках сцены.', 'Open the scene settings to change the givens for this interval.') :
          tr('Для этого участника сейчас нельзя задать движение ломаной.', 'For this participant, motion can’t currently be defined by a graph.')}</p></div>
          <div className="gm-actions"><button type="button" className="wb-secondary" onClick={close}>{tr('Закрыть', 'Close')}</button></div></div>}
  </Dialog>
}

type RunProps = Pick<Props,'lesson'|'apply'|'close'> & {choices:ReactNode; span:GraphMotionSpan; actorId:string; quantity:GraphChoice['quantity']; markEditing:(value:boolean) => void}

function EditableRun({editing,...props}:RunProps & {editing:boolean}) {
  const {span} = props
  const stages = span.vertices.slice(0,-1)
  const [first,setFirst] = useState(0)
  const [last,setLast] = useState(stages.length-1)
  const selected = useMemo(() => graphMotionSubspan(span,stages[first].stageId!,stages[last].stageId!), [span,first,last])
  const choices = <>{props.choices}
    {!span.declared && stages.length > 1 && <details className="gm-range"><summary>{tr('Границы участка ·', 'Time interval ·')} {selected.label}</summary>
      <div className="gm-choices">
        <label>{tr('Начало участка', 'Start time')}<select value={first} disabled={editing} onChange={e => {
          const i = +e.target.value
          setFirst(i); if (i>last) setLast(i)
        }}>{stages.map((v,i) => <option key={v.stageId} value={i}>{v.minutes} {tr('мин', 'min')}</option>)}</select></label>
        <label>{tr('Конец участка', 'End time')}<select value={last} disabled={editing} onChange={e => setLast(+e.target.value)}>
          {stages.map((v,i) => i >= first && <option key={v.stageId} value={i}>{span.vertices[i+1].minutes} {tr('мин', 'min')}</option>)}</select></label>
      </div></details>}
  </>
  return <GraphSpanForm {...props} span={selected} choices={choices}/>
}

function GraphSpanForm({span,quantity,lesson,actorId,apply,close,markEditing,choices}:RunProps) {
  const [previousSpan,setPreviousSpan] = useState(span)
  const [vertices,setVertices] = useState<GraphVertex[]>(span.vertices)
  const [selected,setSelected] = useState(0)
  const issueId = useId()
  const [applyError,setApplyError] = useState('')
  // Keep range selectors mounted while resetting the exact rows to the new interval.
  if (previousSpan !== span) {
    setPreviousSpan(span)
    setVertices(span.vertices)
    setSelected(0)
    setApplyError('')
  }
  const table = useRef<HTMLTableElement>(null)
  const focusNew = useRef(false)
  const unit = displayQuantityUnit(sceneUnits(lesson.scene).quantity)
  const velocity = !!velocitySceneUnits(lesson.scene)
  const dirty = vertices.length !== span.vertices.length || vertices.some((v,i) => {
    const old = span.vertices[i]
    return v.minutes !== old.minutes || v.value !== old.value || v.direction !== old.direction
  })
  usePendingLanguageEdit(dirty)
  useEffect(() => {markEditing(dirty)}, [dirty,markEditing])
  function focusRow(index:number) {
    const row = table.current?.tBodies[0]?.rows[index]
    const control = row?.querySelector<HTMLElement>('input:not([readonly]),select') ?? row?.querySelector('button')
    control?.focus()
  }
  useEffect(() => {
    if (!focusNew.current) return
    focusNew.current = false
    focusRow(selected)
  },[selected,vertices])
  const error = useMemo(() => {
    try { validateGraphMotionVertices(span, quantity, vertices) }
    catch (e) { return {row:e instanceof GraphMotionError ? e.row : undefined, message:describeGraphMotionError(e)} }
  },[span,quantity,vertices])
  function change(index:number, edit:Partial<GraphVertex>) {
    setVertices(rows => rows.map((v,i) => i === index ? {...v,...edit} : v))
    setApplyError('')
  }
  const interval = Math.min(selected,vertices.length-2)
  function insert() {
    const a = vertices[interval], b = vertices[interval+1]
    const mid = (first:string, second:string) => q(first).add(second).div(2).toString()
    const vertex = {minutes:mid(a.minutes,b.minutes), value:mid(a.value,b.value), direction:a.direction}
    setVertices([...vertices.slice(0,interval+1),vertex,...vertices.slice(interval+1)])
    focusNew.current = true
    setSelected(interval+1)
    setApplyError('')
  }
  function remove() {
    if (vertices[selected].stageId || selected === 0 || selected === vertices.length-1) return
    setVertices(vertices.filter((_,i) => i !== selected))
    setSelected(selected-1)
    setApplyError('')
  }
  return <form className="gm-editor" onSubmit={e => {
    e.preventDefault()
    if (error) return
    try {apply(applyGraphMotion(lesson,actorId,quantity,span.id,vertices))}
    catch (e) {setApplyError(e instanceof GraphMotionError ? describeGraphMotionError(e) : tr('Не удалось сохранить график движения.', 'Couldn’t save the motion graph.'))}
  }}>
    <div className="gm-scroll">{choices}
    {span.vertices.some(v => v.value === '') && <p className="gm-interval-note">{tr('Для построения не хватает значений на концах участка. Введите их в таблицу, чтобы добавить в условие.', 'The graph needs values at both endpoints. Enter them in the table to add them to the problem.')}</p>}
    <div className="gm-data-layout"><VertexPlot {...{vertices,selected,quantity,unit,change,focusRow,velocity}} select={setSelected} lockStartValue={span.lockStartValue} lockEndValue={!!span.lockEndValue}/>
    <div className="gm-grid-editor"><table ref={table} className="gm-table">
      <caption>{tr('Вершины ломаной', 'Polyline vertices')}</caption>
      <thead><tr><th scope="col">№</th><th scope="col">{tr('Время, мин', 'Time, min')}</th><th scope="col">{quantity === 'position' ? velocity ? 'v' : 'x' : 's'}, {unit}</th>
        {quantity === 'distance' && <th scope="col">{tr('Направление', 'Direction along x')}</th>}</tr></thead>
      <tbody>{vertices.map((v,i) => <tr key={v.stageId ?? 'row-'+i} data-selected={i===selected || undefined} onFocus={() => setSelected(i)}>
        <th scope="row"><button type="button" className="gm-index" aria-pressed={selected===i}
          aria-label={tr('Выбрать вершину {{0}}', 'Select vertex {{0}}', i+1)} onClick={() => setSelected(i)}>{i+1}</button></th>
        <td><input aria-label={tr('Время вершины {{0}}, мин', 'Time at vertex {{0}}, min', i+1)} value={v.minutes} autoComplete="off" spellCheck={false}
          aria-invalid={error?.row===i || undefined} aria-describedby={error?.row===i ? issueId : undefined}
          readOnly={i===0 || i===vertices.length-1} onChange={e => change(i,{minutes:e.target.value})}/></td>
        <td><input aria-label={quantity === 'position' ? velocity ? tr('Скорость в вершине {{0}}, {{1}}', 'Velocity at vertex {{0}}, {{1}}', i+1, unit) : tr('Координата вершины {{0}}, {{1}}', 'Position at vertex {{0}}, {{1}}', i+1, unit) : tr('Пройденный путь в вершине {{0}}, {{1}}', 'Distance traveled at vertex {{0}}, {{1}}', i+1, unit)}
          autoComplete="off" spellCheck={false} aria-invalid={error?.row===i || undefined} aria-describedby={error?.row===i ? issueId : undefined} readOnly={(i===0 && span.lockStartValue) || (i===vertices.length-1 && span.lockEndValue)} value={v.value}
          onChange={e => change(i,{value:e.target.value})}/></td>
        {quantity === 'distance' && <td>{i < vertices.length-1 && <select aria-label={tr('Направление после вершины {{0}}', 'Direction after vertex {{0}}', i+1)} value={v.direction ?? ''}
          onChange={e => change(i,{direction:e.target.value === '' ? undefined : e.target.value === '1' ? 1 : -1})}>
          <option value="">{tr('Выбрать', 'Select')}</option><option value="1">{tr('В сторону +x', 'Toward +x')}</option><option value="-1">{tr('В сторону −x', 'Toward −x')}</option>
        </select>}</td>}
      </tr>)}</tbody>
    </table>
    <div className="gm-row-actions"><button type="button" className="wb-secondary" disabled={!!error}
      onClick={insert}><Icon name="plus" size={15}/>{tr('Добавить вершину между {{0}} и {{1}}', 'Add vertex between {{0}} and {{1}}', interval+1, interval+2)}</button>
      {selected>0 && selected<vertices.length-1 && !vertices[selected].stageId &&
      <button type="button" className="wb-text" onClick={remove}>{tr('Убрать вершину', 'Remove vertex')} {selected+1}</button>}
    </div>
    </div></div>
    <p className="gm-interval-note">{velocity ? tr('Между вершинами ускорение постоянно. После последней вершины действуют прежние этапы.', 'Acceleration is constant between vertices. After the final vertex, the existing stages still apply.') : tr('Между вершинами скорость постоянна. После последней вершины действуют прежние этапы движения.', 'Velocity is constant between vertices. After the final vertex, the existing stages still apply.')}</p>
    {(error || applyError) && <p id={issueId} className="wb-error" role="alert">{error?.message || applyError}</p>}
    </div>
    <div className="gm-actions"><button type="button" className="wb-secondary" onClick={close}>{tr('Отмена', 'Cancel')}</button>
      <button type="submit" disabled={!!error} className="wb-primary">{tr('Применить график', 'Apply graph')}</button></div>
  </form>
}
