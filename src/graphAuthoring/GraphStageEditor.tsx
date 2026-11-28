import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { GraphMotionError, applyGraphMotion, graphMotionSpans, graphMotionSubspan, validateGraphMotionVertices, type GraphMotionSource, type GraphMotionSpan, type GraphVertex } from '../domain/graphMotion'
import { type Lesson } from '../domain/model'
import { displayUnit, sceneUnits } from '../domain/units'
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
  const spans = useMemo(() => graphMotionSpans(lesson, actorId, quantity), [lesson,actorId,quantity])
  const span = spans.find(s => s.id === chosenSpan)
    ?? spans.find(s => initial.stageId && (s.id === initial.stageId || s.vertices.some(v => v.stageId === initial.stageId)))
    ?? spans.find(s => s.editable) ?? spans[0]
  const choices = <>
      <div className="gm-choices">
        <label>Участник<select disabled={editing} value={actorId} onChange={e => {setActor(e.target.value); chooseSpan(undefined)}}>
          {lesson.scene.actors.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label>Закон движения<select disabled={editing} value={quantity}
          onChange={e => {setQuantity(e.target.value as GraphChoice['quantity']); chooseSpan(undefined)}}>
          <option value="position">Координата x(t)</option><option value="distance">Пройденный путь s(t)</option></select></label>
        {spans.length > 1 && span && <label>Участок<select disabled={editing} value={span.id} onChange={e => chooseSpan(e.target.value)}>
          {spans.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>}
      </div>
      {span && span.sources.length > 0 && <div className="gm-sources">
        <strong>Исходные правила</strong>
        {span.sources.map(source => <button type="button" className="wb-secondary" disabled={editing}
          key={source.path+'-'+source.label} onClick={() => openSource(destination(source))}><Icon name="edit" size={15}/>{source.label}</button>)}
      </div>}
    </>
  return <Dialog title="Задать ломаной" wide onClose={close}>
      {span?.editable ? <EditableRun choices={choices} editing={editing} key={actorId+'/'+quantity+'/'+span.id} {...{span,quantity,lesson,actorId,apply,close}} markEditing={setEditing}/> :
        <div className="gm-editor"><div className="gm-scroll">{choices}<p>{span?.sources.length ? 'Этот участок зависит от исходных правил. Откройте правило, чтобы изменить его.' :
          'Для этого участника нет участка, который можно задать ломаной.'}</p></div>
          <div className="gm-actions"><button type="button" className="wb-secondary" onClick={close}>Закрыть редактор</button></div></div>}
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
    {!span.declared && stages.length > 1 && <details className="gm-range"><summary>Границы участка · {selected.label}</summary>
      <div className="gm-choices">
        <label>С вершины<select value={first} disabled={editing} onChange={e => {
          const i = +e.target.value
          setFirst(i); if (i>last) setLast(i)
        }}>{stages.map((v,i) => <option key={v.stageId} value={i}>{v.minutes} мин</option>)}</select></label>
        <label>До вершины<select value={last} disabled={editing} onChange={e => setLast(+e.target.value)}>
          {stages.map((v,i) => i >= first && <option key={v.stageId} value={i}>{span.vertices[i+1].minutes} мин</option>)}</select></label>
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
  const unit = displayUnit(sceneUnits(lesson.scene).quantity)
  const dirty = vertices.length !== span.vertices.length || vertices.some((v,i) => {
    const old = span.vertices[i]
    return v.minutes !== old.minutes || v.value !== old.value || v.direction !== old.direction
  })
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
    catch (e) { return {row:e instanceof GraphMotionError ? e.row : undefined, message:e instanceof Error ? e.message : 'Проверьте координаты вершин.'} }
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
    catch (e) {setApplyError(e instanceof Error ? e.message : 'Не удалось применить закон движения.')}
  }}>
    <div className="gm-scroll">{choices}
    {span.vertices.some(v => v.value === '') && <p className="gm-interval-note">Значения к началу или концу участка неизвестны. Введите вершины как новые данные условия.</p>}
    <div className="gm-data-layout"><VertexPlot {...{vertices,selected,quantity,unit,change,focusRow}} select={setSelected} lockStartValue={span.lockStartValue} lockEndValue={!!span.lockEndValue}/>
    <div className="gm-grid-editor"><table ref={table} className="gm-table">
      <caption>Вершины ломаной</caption>
      <thead><tr><th scope="col">№</th><th scope="col">Время, мин</th><th scope="col">{quantity === 'position' ? 'x' : 's'}, {unit}</th>
        {quantity === 'distance' && <th scope="col">По оси x</th>}</tr></thead>
      <tbody>{vertices.map((v,i) => <tr key={v.stageId ?? 'row-'+i} data-selected={i===selected || undefined} onFocus={() => setSelected(i)}>
        <th scope="row"><button type="button" className="gm-index" aria-pressed={selected===i}
          aria-label={'Выбрать вершину '+(i+1)} onClick={() => setSelected(i)}>{i+1}</button></th>
        <td><input aria-label={'Время вершины '+(i+1)+', мин'} value={v.minutes} autoComplete="off" spellCheck={false}
          aria-invalid={error?.row===i || undefined} aria-describedby={error?.row===i ? issueId : undefined}
          readOnly={i===0 || i===vertices.length-1} onChange={e => change(i,{minutes:e.target.value})}/></td>
        <td><input aria-label={(quantity === 'position' ? 'Координата' : 'Путь')+' вершины '+(i+1)+', '+unit}
          autoComplete="off" spellCheck={false} aria-invalid={error?.row===i || undefined} aria-describedby={error?.row===i ? issueId : undefined} readOnly={(i===0 && span.lockStartValue) || (i===vertices.length-1 && span.lockEndValue)} value={v.value}
          onChange={e => change(i,{value:e.target.value})}/></td>
        {quantity === 'distance' && <td>{i < vertices.length-1 && <select aria-label={'Направление после вершины '+(i+1)} value={v.direction ?? ''}
          onChange={e => change(i,{direction:e.target.value === '' ? undefined : e.target.value === '1' ? 1 : -1})}>
          <option value="">Выбрать</option><option value="1">К +x</option><option value="-1">К −x</option>
        </select>}</td>}
      </tr>)}</tbody>
    </table>
    <div className="gm-row-actions"><button type="button" className="wb-secondary" disabled={!!error}
      onClick={insert}><Icon name="plus" size={15}/>Вставить между {interval+1} и {interval+2}</button>
      {selected>0 && selected<vertices.length-1 && !vertices[selected].stageId &&
      <button type="button" className="wb-text" onClick={remove}>Убрать вершину {selected+1}</button>}
    </div>
    </div></div>
    <p className="gm-interval-note">Между вершинами движение равномерное. После последней вершины сохраняется прежнее правило движения.</p>
    {(error || applyError) && <p id={issueId} className="wb-error" role="alert">{error?.message || applyError}</p>}
    </div>
    <div className="gm-actions"><button type="button" className="wb-secondary" onClick={close}>Отмена</button>
      <button type="submit" disabled={!!error} className="wb-primary">Применить ломаную</button></div>
  </form>
}
