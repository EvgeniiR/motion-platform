import { useEffect, useRef, useState } from 'react'
import type { Actor, Environment, Glyph, Landmark, Lesson, Scalar, Trigger } from '../domain/model'
import { compileScene } from '../domain/simulation'
import { displayUnit, sceneUnits } from '../domain/units'
import { describeDomainError, DomainError, validateLesson } from '../domain/validation'
import { Choice, Field, QuantityContext, ScalarField, TextField } from './Fields'
import { elapsedLabel, timedStopStages } from './timedStop'
import { ClockStartField } from './ClockFields'
import { defaultGlyph, environmentLabels, glyphLabels, newId } from './labels'
import { EventFactFields } from './EventFactFields'
import { QuestionFields } from './QuestionFields'
import { Dialog, Icon } from './ui'
import { ParameterDomainFields, RelationFields } from './RelationFields'

import { errorDestination, extentName, parameterUses, sections, type Destination, type Section } from './authoringNavigation'
import './authoring.css'

const headings: Record<Section, string> = {
  Сцена: 'Параметры сцены', Участники: 'Участники и этапы', Отметки: 'Отметки на маршруте',
  Величины: 'Величины задачи', Равенства: 'Равенства задачи', Вопрос: 'Вопрос задачи',
}
const sectionIcons = ['landscape','compass','diagram','sliders','layers','bulb'] as const
const defaults: Record<Environment, [string, 'hour' | 'minute', string]> = {
  road:['km','hour','30'], rail:['m','minute','1000'], river:['km','hour','30'], lake:['km','hour','30'],
  ring:['km','hour','1'], clock:['deg','minute','360'], work:['job','hour','1'], tank:['L','minute','60'],
}
const triggerNames: Record<Trigger['kind'], string> = {
  afterPrevious: 'По длительности предыдущего этапа', time: 'В заданный момент', reaches: 'При достижении отметки', distance: 'После пройденного пути',
}
function actorChoices(lesson: Lesson): [string, string][] {
  return lesson.scene.actors.map(a => [a.id, a.name])
}
export function blankLesson(): Lesson {
  return { id: newId('lesson'), title: 'Новый урок', parameters: [],
    scene: { environment: 'road', unit: 'km', period: 'hour', extent: '30', duration: '120',
      landmarks: [], actors: [] }, question: {kind: 'custom', text: ''} }
}

export function Settings({ lesson, initialActor, initialSection, initialParameter, isNew, onClose, onApply }: {
  lesson: Lesson; initialActor?: string; initialSection?: Section; initialParameter?: string; isNew?: boolean; onClose: () => void; onApply: (value: Lesson) => void
}) {
  const [draft, setDraft] = useState(() => structuredClone(lesson))
  const [section, setSection] = useState<Section>(initialActor ? 'Участники' : initialSection ?? 'Сцена')
  const [actorId, setActorId] = useState(initialActor ?? draft.scene.actors[0]?.id)
  const [unitNotice, setUnitNotice] = useState('')
  const [error, setError] = useState('')
  const [parameterId, setParameterId] = useState(initialParameter ?? draft.parameters[0]?.id)
  const [target, setTarget] = useState<Destination | undefined>(initialParameter
    ? {section:'Величины', parameter:initialParameter, path:initialParameter + '.value'} : undefined)
  const body = useRef<HTMLDivElement>(null)
  const pristineScale = useRef(!!isNew)
  const returnTo = useRef<Destination | undefined>(undefined)
  const currentParameter = draft.parameters.find(p => p.id === parameterId) ?? draft.parameters[0]
  function navigate(to: Destination) {
    const incomplete = body.current?.querySelector<HTMLInputElement>('input[data-transient]:invalid')
    if (incomplete && section !== to.section) { incomplete.reportValidity(); return }
    setSection(to.section)
    if (to.actor) setActorId(to.actor)
    if (to.parameter) setParameterId(to.parameter)
    setTarget({...to})
  }
  useEffect(() => {
    if (!target || !body.current) return
    const field = target.path && Array.from(body.current.querySelectorAll<HTMLElement>('[data-field]')).find(node => node.dataset.field === target.path)
    if (!field) { body.current.querySelector<HTMLElement>('h3')?.focus(); return }
    let parent = field.closest('details')
    while (parent) { parent.open = true; parent = parent.parentElement?.closest('details') ?? null }
    const control = field.querySelector<HTMLElement>('input, select, textarea, button') ?? field
    control.focus()
    field.scrollIntoView({block:'nearest'})
  }, [target])
  const scene = draft.scene
  const actor = scene.actors.find(a => a.id === actorId) ?? scene.actors[0]
  const choices = actorChoices(draft)
  const water = ['river', 'lake'].includes(scene.environment)
  const units = sceneUnits(scene)
  const stock = ['work', 'tank'].includes(scene.environment)
  const actorNoun = scene.environment === 'tank' ? 'Труба' : scene.environment === 'work' ? 'Исполнитель' : 'Участник'
  const rateName = scene.environment === 'tank' ? 'Расход со знаком' : stock ? 'Темп со знаком' : water ? 'Скорость относительно воды' : 'Скорость со знаком'
  function update(edit: (next: Lesson) => void) {
    const next = structuredClone(draft)
    edit(next)
    if (next.scene.unit !== draft.scene.unit || next.parameters.some((p,i) => p.unit !== draft.parameters[i]?.unit) || unitNotice) {
      let message = ''
      try { validateLesson(next) } catch (err) { if (err instanceof DomainError && err.code === 'unit') message = describeDomainError(err) }
      setUnitNotice(message)
    }
    setDraft(next)
    setError('')
  }
  function editActor(edit: (a: Actor) => void) {
    update(next => edit(next.scene.actors.find(a => a.id === actor.id)!))
  }
  function scalar(path: string, label: string, value: Scalar, unit: string, set: (v: Scalar) => void) {
    return <ScalarField path={path} label={label} value={value} set={set} unit={unit} parameters={draft.parameters}/>
  }
  function environment(value: Environment) {
    update(n => {
      if (pristineScale.current && !scene.actors.length && !scene.landmarks.length && !draft.parameters.length &&
          !draft.observations?.length && !draft.relations?.length && draft.question.kind === 'custom' && !draft.question.text) {
        const [unit, period, extent] = defaults[value]
        Object.assign(n.scene, {unit, period, extent})
      }
      n.scene.environment = value
      if (value !== 'rail') n.scene.landmarks.forEach(mark => delete mark.role)
      if (value !== 'river' && value !== 'lake') { delete n.scene.current; n.scene.actors.forEach(a => a.stages.forEach(s => delete s.docked)) }
      if (value !== 'work' && value !== 'tank') delete n.scene.initialStock
    })
  }
  function addStage(stopped: boolean) {
    const id = newId('stage')
    editActor(a => a.stages.push({id, start:{kind:'time', minutes:''}, rate:stopped ? '0' : '', ...(stopped && water ? {docked:true} : {})}))
    navigate({section:'Участники', actor:actor.id, path:id + '.minutes'})
  }
  function addTimedStop(index: number) {
    const previous = actor.stages[index]
    if (!previous) return
    const [stop, resume] = timedStopStages(previous, scene.environment)
    editActor(a => a.stages.splice(index + 1, 0, stop, resume))
    navigate({section:'Участники', actor:actor.id, path:stop.id + '.start'})
  }
  function addActor() {
    const id = newId('actor')
    update(next => next.scene.actors.push({ id, name: actorNoun + ' ' + (scene.actors.length + 1),
      glyph: defaultGlyph[scene.environment], color: ['#18786e', '#ba593f', '#625695', '#b07923'][scene.actors.length % 4],
      initial: '0', stages: [{ id: newId('stage'), start: { kind: 'time', minutes: '0' }, rate: '1' }] }))
    setActorId(id)
  }
  function submit() {
    try {
      compileScene(draft)
      onApply(draft)
    } catch (err) {
      const destination = errorDestination(err, draft)
      if (destination) navigate(destination)
      setError(describeDomainError(err))
    }
  }
  return <Dialog wide title={isNew ? 'Новый урок' : 'Настроить сцену'} onClose={onClose}>
    <QuantityContext.Provider value={{
      change:(id, value) => update(n => { n.parameters.find(p => p.id === id)!.value = value }),
      navigate:to => {
        const path = document.activeElement?.closest<HTMLElement>('[data-field]')?.dataset.field
        returnTo.current = to.parameter && path ? {section, path, actor:section === 'Участники' ? actorId : undefined} : undefined
        navigate(to)
      }, uses:id => parameterUses(draft, id),
    }}>
    <form className="aw-workbench" onSubmit={e => { e.preventDefault(); submit() }}>
      <nav className="aw-nav" aria-label="Разделы настройки">
        <label className="aw-nav-compact">Раздел <select aria-label="Раздел настройки" value={section} onChange={e => navigate({section:e.target.value as Section})}>
          {sections.map(s => <option key={s}>{s}</option>)}
        </select></label>
        {[sections.slice(0,3), sections.slice(3)].map((group, i) => <div className="aw-nav-group" key={i}>
          <strong>{i === 0 ? 'Модель' : 'Условие задачи'}</strong>
          {group.map(s => <button type="button" key={s} aria-current={s === section ? 'page' : undefined}
            onClick={() => { returnTo.current = undefined; navigate({section:s}) }}><Icon name={sectionIcons[sections.indexOf(s)]}/>{s}</button>)}
        </div>)}
      </nav>
      <div className="aw-body" key={section} ref={body}>
        <h3 tabIndex={-1}>{headings[section]}</h3>
        {section === 'Сцена' && <>
          <div className="wb-fields">
            <TextField path="lesson.title" label="Название урока" value={draft.title} set={v => update(n => { n.title = v })} />
            <Choice path="environment" label="Окружение" value={scene.environment} options={Object.entries(environmentLabels)} set={v => environment(v as Environment)}/>
          </div>
          <div className="wb-fields">
            {scalar('extent', extentName(scene) + ', ' + displayUnit(units.quantity), scene.extent, units.quantity, v => {
              pristineScale.current = false; update(n => { n.scene.extent = v })
            })}
            <TextField path="duration" label="Длительность показа, мин" value={scene.duration} set={v => update(n => { n.scene.duration = v })}/>
            <ClockStartField lesson={draft} update={update}/>
            {water && scalar('current', 'Скорость течения, ' + displayUnit(units.rate), scene.current ?? '0', units.rate, v => update(n => { n.scene.current = v }))}
            {stock && scalar('initialStock', 'Исходное количество, ' + displayUnit(units.quantity), scene.initialStock ?? '0', units.quantity, v => update(n => { n.scene.initialStock = v }))}
          </div>
          <details className="aw-details"><summary>Единицы измерения · {displayUnit(units.quantity)}, {displayUnit(units.rate)}</summary>
            <div className="wb-fields">
              <TextField path="unit" label="Единица измерения" value={scene.unit} set={v => { pristineScale.current = false; update(n => { n.scene.unit = v }) }}/>
              <Choice path="period" label="Период скорости / темпа" value={scene.period} options={[['hour','Час'],['minute','Минута']]}
                set={v => { pristineScale.current = false; update(n => { n.scene.period = v as 'hour' | 'minute' }) }}/>
            </div>
          </details>
        </>}
        {section === 'Участники' && <>
          <div className="wb-row">{actor && <Choice label="Выбранный участник" value={actor.id} options={choices} set={setActorId} />}
            <button type="button" className="wb-secondary" onClick={addActor}><Icon name="plus"/>{scene.environment === 'tank' ? 'Добавить трубу' : scene.environment === 'work' ? 'Добавить исполнителя' : 'Добавить участника'}</button></div>
          {actor && <>
            <div className="wb-fields">
              <TextField path={actor.id + '.name'} label="Имя участника" value={actor.name} set={v => editActor(a => { a.name = v })} />
              <Choice label="Значок" value={actor.glyph} options={Object.entries(glyphLabels)} set={v => editActor(a => { a.glyph = v as Glyph })} />
              {scalar(actor.id + '.initial', 'Начальное положение, ' + displayUnit(units.quantity), actor.initial, units.quantity, v => editActor(a => { a.initial = v }))}
              <Field label="Цвет участника"><input type="color" value={actor.color} onChange={e => editActor(a => { a.color = e.target.value })}/></Field>
              {(actor.glyph === 'train' || actor.length !== undefined) && scalar(actor.id + '.length', 'Длина участника, ' + displayUnit(units.quantity), actor.length ?? '0', units.quantity, v => editActor(a => { a.length = v }))}
            </div>
            {actor.stages.map((s,i) => {
              function changeTrigger(value: Trigger) { editActor(a => { a.stages[i].start = value }) }
              const tr = s.start
              return <fieldset key={s.id} className="wb-group"><legend>Этап {i+1}</legend>
                <div className="wb-fields">
                  <Choice path={s.id + '.start'} label="Начало этапа" value={tr.kind} options={Object.entries(triggerNames).filter(([kind]) => i > 0 || kind !== 'afterPrevious')} set={v => {
                    if (v === 'time') changeTrigger({ kind: 'time', minutes: '0' })
                    else if (v === 'afterPrevious') changeTrigger({kind:'afterPrevious', minutes:'5'})
                    else if (v === 'distance') changeTrigger({ kind: 'distance', actorId: actor.id, distance: '1' })
                    else changeTrigger({ kind: 'reaches', actorId: actor.id, markId: scene.landmarks[0]?.id ?? '' })
                  }} />
                  {tr.kind === 'time' || tr.kind === 'afterPrevious' ? scalar(s.id + '.minutes', tr.kind === 'time' ? 'Время начала, мин' : elapsedLabel(actor.stages[i-1], scene.environment), tr.minutes, units.time, v => changeTrigger({ ...tr, minutes:v })) :
                    <Choice path={s.id + '.actorId'} label="Чьё движение отслеживать" value={tr.actorId} options={choices} set={v => changeTrigger({ ...tr, actorId:v })} />}
                  {tr.kind === 'reaches' && <Choice path={s.id + '.markId'} label="Отметка" value={tr.markId} options={scene.landmarks.map(m => [m.id,m.label])} set={v => changeTrigger({ ...tr, markId:v })}/>}
                  {tr.kind === 'distance' && scalar(s.id + '.distance', 'Пройденный путь', tr.distance, units.quantity, v => changeTrigger({ ...tr, distance:v }))}
                  {scalar(s.id + '.rate', rateName + ', ' + displayUnit(units.rate), s.rate, units.rate, v => editActor(a => { a.stages[i].rate=v }))}
                  {water && <label className="wb-check"><input type="checkbox" checked={!!s.docked} onChange={e => editActor(a => { a.stages[i].docked=e.target.checked })}/>Стоит у берега</label>}
                </div>
                {i < actor.stages.length - 1 && <button type="button" className="wb-secondary" onClick={() => addTimedStop(i)}>
                  {stock ? 'Вставить перерыв на время' : 'Вставить остановку на время'}
                </button>}
                <button type="button" className="wb-text" onClick={() => editActor(a => { a.stages.splice(i,1) })}><Icon name="trash"/>Удалить этап</button>
              </fieldset>
            })}
            <div className="wb-actions"><button type="button" className="wb-secondary" onClick={() => addStage(false)}><Icon name="plus"/>Добавить этап</button>
              <button type="button" className="wb-secondary" onClick={() => addStage(true)}>Добавить остановку</button>
              {actor.stages.length > 0 && <button type="button" className="wb-secondary" onClick={() => addTimedStop(actor.stages.length - 1)}>{stock ? 'Перерыв на время' : 'Остановка на время'}</button>}
              <button type="button" className="wb-text" onClick={() => update(n => { n.scene.actors=n.scene.actors.filter(a => a.id !== actor.id) })}><Icon name="trash"/>Удалить участника</button></div>
          </>}
        </>}
        {section === 'Отметки' && <>
          {scene.landmarks.map((m,i) => <fieldset key={m.id} className="wb-group"><legend>{m.label || 'Отметка'}</legend><div className="wb-fields">
            <TextField path={m.id + '.label'} label="Название отметки" value={m.label} set={v => update(n => { n.scene.landmarks[i].label=v })} />
            {scalar(m.id + '.at', 'Координата отметки, ' + displayUnit(units.quantity), m.at, units.quantity, v => update(n => { n.scene.landmarks[i].at=v }))}
            {scene.environment === 'rail' && <Choice path={m.id + '.role'} label="Назначение отметки" value={m.role ?? ''} options={[['','Обычная отметка'],['bridgeStart','Начало моста'],['bridgeEnd','Конец моста']]} set={v => update(n => {
              if (v) n.scene.landmarks[i].role = v as Landmark['role']
              else delete n.scene.landmarks[i].role
            })}/>}
          </div><button type="button" className="wb-text" onClick={() => update(n => { n.scene.landmarks.splice(i,1) })}><Icon name="trash"/>Удалить отметку</button></fieldset>)}
          <button type="button" className="wb-secondary" onClick={() => update(n => n.scene.landmarks.push({ id:newId('mark'), label:'Отметка '+(scene.landmarks.length+1), at:'0' }))}><Icon name="plus"/>Добавить отметку</button>
        </>}
        {section === 'Величины' && <>
          {returnTo.current && <button type="button" className="aw-link" onClick={() => {
            const destination = returnTo.current!
            returnTo.current = undefined
            navigate(destination)
          }}>← Вернуться к полю</button>}
          <div className="wb-row">{currentParameter && <Choice label="Выбранная величина" value={currentParameter.id}
            options={draft.parameters.map(p => [p.id, p.label])} set={id => { returnTo.current = undefined; setParameterId(id) }}/>}
            <button type="button" className="wb-secondary" onClick={() => {
              const id = newId('p')
              update(n => n.parameters.push({id, label:'Величина '+(n.parameters.length+1), value:'1', unit:scene.unit, given:true}))
              navigate({section:'Величины', parameter:id, path:id + '.label'})
            }}><Icon name="plus"/>Добавить величину</button>
          </div>
          {currentParameter && (() => {
            const p = currentParameter
            const i = draft.parameters.indexOf(p)
            const uses = parameterUses(draft, p.id)
            return <fieldset key={p.id} data-testid={'parameter-'+p.id} className="wb-group"><legend>{p.label || 'Величина'}</legend>
              <TextField path={p.id+'.label'} label="Название величины" value={p.label} set={v => update(n => { n.parameters[i].label=v })}/>
              <div className="wb-fields">
                <TextField path={p.id+'.value'} label={p.given ? 'Значение' : 'Пробное значение для сцены'} value={p.value} set={v => update(n => { n.parameters[i].value=v })}/>
                <TextField path={p.id+'.unit'} label="Единица" required={false} value={p.unit} set={v => update(n => { n.parameters[i].unit=v })}/>
              </div>
              <label className="wb-check"><input type="checkbox" checked={p.given} onChange={e => update(n => { n.parameters[i].given=e.target.checked })}/>Дано в условии</label>
              {uses.length > 0 && <div className="aw-uses"><strong>Где используется</strong>
                {uses.map(use => <button key={use.path} type="button" className="aw-link" onClick={() => navigate(use)}>{use.label}</button>)}
              </div>}
              <details className="aw-details" open={p.role || p.domain ? true : undefined}><summary>Смысл и границы величины</summary>
                <Choice label="Смысл величины" value={p.role ?? 'ordinary'}
                  options={[['ordinary','Обычная величина'],['duration','Длительность (≥ 0)']]} set={role => update(n => {
                    if (role === 'duration') n.parameters[i].role = 'duration'
                    else delete n.parameters[i].role
                  })}/>
                <ParameterDomainFields parameter={p} set={domain => update(n => {
                  if (domain) n.parameters[i].domain = domain
                  else delete n.parameters[i].domain
                })}/>
              </details>
              <button type="button" className="wb-text" onClick={() => update(n => { n.parameters.splice(i,1) })}><Icon name="trash"/>Удалить величину</button>
            </fieldset>
          })()}
        </>}
        {section === 'Равенства' && <>
          <RelationFields lesson={draft} set={relations => update(n => { n.relations = relations })}/>
          {(scene.environment === 'river' || !!draft.eventFacts?.length) &&
            <EventFactFields lesson={draft} set={facts => update(n => {
              if (facts.length) n.eventFacts = facts
              else delete n.eventFacts
            })}/>}
        </>}
        {section === 'Вопрос' && <QuestionFields draft={draft} selectedActorId={actor?.id} set={q => update(n => { n.question=q })}/>}
      </div>
      <div className="aw-footer">{(error || unitNotice) && <div role="alert" className="wb-error">{error || unitNotice}</div>}
      <div className="wb-dialog-actions"><button type="button" className="wb-secondary" onClick={onClose}>Отмена</button><button className="wb-primary" type="submit">Применить</button></div></div>
    </form></QuantityContext.Provider>
  </Dialog>
}
