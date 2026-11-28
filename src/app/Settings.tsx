import { useEffect, useRef, useState } from 'react'
import type { Actor, Environment, Glyph, Landmark, Lesson, Question, Scalar, Trigger } from '../domain/model'
import { compileScene } from '../domain/simulation'
import { displayUnit, sceneUnits } from '../domain/units'
import { describeDomainError } from '../domain/validation'
import { Choice, Field, ScalarField, TextField } from './Fields'
import { ClockStartField, CyclicQuestionFields } from './ClockFields'
import { defaultGlyph, environmentLabels, glyphLabels, newId } from './labels'
import { Dialog, Icon } from './ui'
import { ParameterDomainFields, ParameterTargetField, RelationFields } from './RelationFields'

const sections = ['Сцена', 'Участники', 'Отметки', 'Величины', 'Равенства', 'Вопрос'] as const
type Section = typeof sections[number]
const triggerNames: Record<Trigger['kind'], string> = {
  time: 'В заданный момент', reaches: 'При достижении отметки', distance: 'После пройденного пути',
}
const questionNames: Record<Question['kind'], string> = {
  trainPassage: 'Полный проход поезда',
  parameter: 'Значение величины', position: 'Положение в заданный момент', catch: 'Встреча после начала этапа',
  stockTarget: 'Достижение заданного объёма / работы', firstCoincidence: 'Момент встречи или заданного взаимного положения', custom: 'Свой вопрос',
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
  const [error, setError] = useState('')
  const selectedParameter = useRef<HTMLFieldSetElement>(null)
  useEffect(() => { selectedParameter.current?.querySelector<HTMLInputElement>('[data-value] input')?.focus() }, [initialParameter])
  const scene = draft.scene
  const actor = scene.actors.find(a => a.id === actorId) ?? scene.actors[0]
  const choices = actorChoices(draft)
  const water = ['river', 'lake'].includes(scene.environment)
  const units = sceneUnits(scene)
  const stock = ['work', 'tank'].includes(scene.environment)
  function update(edit: (next: Lesson) => void) {
    const next = structuredClone(draft)
    edit(next)
    setDraft(next)
    setError('')
  }
  function editActor(edit: (a: Actor) => void) {
    update(next => edit(next.scene.actors.find(a => a.id === actor.id)!))
  }
  function scalar(label: string, value: Scalar, set: (v: Scalar) => void) {
    return <ScalarField label={label} value={value} set={set} parameters={draft.parameters}
      editParameter={(id, amount) => update(n => { n.parameters.find(p => p.id === id)!.value = amount })}/>
  }
  function addActor() {
    const id = newId('actor')
    update(next => next.scene.actors.push({ id, name: 'Участник ' + (scene.actors.length + 1),
      glyph: defaultGlyph[scene.environment], color: ['#18786e', '#ba593f', '#625695', '#b07923'][scene.actors.length % 4],
      initial: '0', stages: [{ id: newId('stage'), start: { kind: 'time', minutes: '0' }, rate: '1' }] }))
    setActorId(id)
  }
  function submit() {
    try {
      compileScene(draft)
      onApply(draft)
    } catch (err) { setError(describeDomainError(err)) }
  }
  return <Dialog wide title={isNew ? 'Новый урок' : 'Настроить сцену'} onClose={onClose}>
    <div className="wb-settings-nav" aria-label="Разделы настройки">{sections.map(s =>
      <button type="button" key={s} className={s === section ? 'is-active' : ''} aria-pressed={s === section} onClick={() => setSection(s)}>{s}</button>)}</div>
    <form className="wb-settings-form" onSubmit={e => { e.preventDefault(); submit() }}>
      <div className="wb-settings-body" key={section}>
        {section === 'Сцена' && <>
          <TextField label="Название урока" value={draft.title} set={v => update(n => { n.title = v })} />
          <div className="wb-fields">
            <Choice label="Окружение" value={scene.environment} options={Object.entries(environmentLabels)} set={v => update(n => {
              n.scene.environment = v as Environment
              if (v !== 'rail') n.scene.landmarks.forEach(mark => delete mark.role)
              if (v !== 'river' && v !== 'lake') { delete n.scene.current; n.scene.actors.forEach(a => a.stages.forEach(s => delete s.docked)) }
              if (v !== 'work' && v !== 'tank') delete n.scene.initialStock
            })} />
            <TextField label="Длительность показа, мин" value={scene.duration} set={v => update(n => { n.scene.duration = v })} />
            <TextField label="Единица измерения" value={scene.unit} set={v => update(n => { n.scene.unit = v })} />
            <Choice label="Период скорости / темпа" value={scene.period} options={[['hour','Час'],['minute','Минута']]} set={v => update(n => { n.scene.period = v as 'hour' | 'minute' })} />
            {scalar(stock ? 'Вместимость / объём заказа' : 'Длина маршрута / оборота', scene.extent, v => update(n => { n.scene.extent = v }))}
            <ClockStartField lesson={draft} update={update}/>
            {water && scalar('Скорость течения, ' + displayUnit(units.rate), scene.current ?? '0', v => update(n => { n.scene.current = v }))}
            {stock && scalar('Исходное количество', scene.initialStock ?? '0', v => update(n => { n.scene.initialStock = v }))}
          </div>
        </>}
        {section === 'Участники' && <>
          <div className="wb-row"><Choice label="Выбранный участник" value={actor?.id ?? ''} options={choices} set={setActorId} />
            <button type="button" className="wb-secondary" onClick={addActor}><Icon name="plus"/>Добавить участника</button></div>
          {actor && <>
            <div className="wb-fields">
              <TextField label="Имя участника" value={actor.name} set={v => editActor(a => { a.name = v })} />
              <Choice label="Значок" value={actor.glyph} options={Object.entries(glyphLabels)} set={v => editActor(a => { a.glyph = v as Glyph })} />
              {scalar('Начальное положение, ' + displayUnit(units.quantity), actor.initial, v => editActor(a => { a.initial = v }))}
              <Field label="Цвет участника"><input type="color" value={actor.color} onChange={e => editActor(a => { a.color = e.target.value })}/></Field>
              {(actor.glyph === 'train' || actor.length !== undefined) && scalar('Длина участника', actor.length ?? '0', v => editActor(a => { a.length = v }))}
            </div>
            {actor.stages.map((s,i) => {
              function changeTrigger(value: Trigger) { editActor(a => { a.stages[i].start = value }) }
              const tr = s.start
              return <fieldset key={s.id} className="wb-group"><legend>Этап {i+1}</legend>
                <div className="wb-fields">
                  <Choice label="Начало этапа" value={tr.kind} options={Object.entries(triggerNames)} set={v => {
                    if (v === 'time') changeTrigger({ kind: 'time', minutes: '0' })
                    else if (v === 'distance') changeTrigger({ kind: 'distance', actorId: actor.id, distance: '1' })
                    else changeTrigger({ kind: 'reaches', actorId: actor.id, markId: scene.landmarks[0]?.id ?? '' })
                  }} />
                  {tr.kind === 'time' ? scalar('Время начала, мин', tr.minutes, v => changeTrigger({ ...tr, minutes:v })) :
                    <Choice label="Чьё движение отслеживать" value={tr.actorId} options={choices} set={v => changeTrigger({ ...tr, actorId:v })} />}
                  {tr.kind === 'reaches' && <Choice label="Отметка" value={tr.markId} options={scene.landmarks.map(m => [m.id,m.label])} set={v => changeTrigger({ ...tr, markId:v })}/>}
                  {tr.kind === 'distance' && scalar('Пройденный путь', tr.distance, v => changeTrigger({ ...tr, distance:v }))}
                  {scalar((stock ? 'Темп со знаком' : water ? 'Скорость относительно воды' : 'Скорость со знаком') + ', ' + displayUnit(units.rate), s.rate, v => editActor(a => { a.stages[i].rate=v }))}
                  {water && <label className="wb-check"><input type="checkbox" checked={!!s.docked} onChange={e => editActor(a => { a.stages[i].docked=e.target.checked })}/>Стоит у берега</label>}
                </div>
                <button type="button" className="wb-text" onClick={() => editActor(a => { a.stages.splice(i,1) })}><Icon name="trash"/>Удалить этап</button>
              </fieldset>
            })}
            <div className="wb-actions"><button type="button" className="wb-secondary" onClick={() => editActor(a => a.stages.push({
              id:newId('stage'), start:{kind:'time', minutes:scene.duration}, rate:'0' }))}><Icon name="plus"/>Добавить этап</button>
              <button type="button" className="wb-text" onClick={() => update(n => { n.scene.actors=n.scene.actors.filter(a => a.id !== actor.id) })}><Icon name="trash"/>Удалить участника</button></div>
          </>}
        </>}
        {section === 'Отметки' && <>
          {scene.landmarks.map((m,i) => <fieldset key={m.id} className="wb-group"><legend>{m.label || 'Отметка'}</legend><div className="wb-fields">
            <TextField label="Название отметки" value={m.label} set={v => update(n => { n.scene.landmarks[i].label=v })} />
            {scalar('Координата отметки, ' + displayUnit(units.quantity), m.at, v => update(n => { n.scene.landmarks[i].at=v }))}
            {scene.environment === 'rail' && <Choice label="Назначение отметки" value={m.role ?? ''} options={[['','Обычная отметка'],['bridgeStart','Начало моста'],['bridgeEnd','Конец моста']]} set={v => update(n => {
              if (v) n.scene.landmarks[i].role = v as Landmark['role']
              else delete n.scene.landmarks[i].role
            })}/>}
          </div><button type="button" className="wb-text" onClick={() => update(n => { n.scene.landmarks.splice(i,1) })}><Icon name="trash"/>Удалить отметку</button></fieldset>)}
          <button type="button" className="wb-secondary" onClick={() => update(n => n.scene.landmarks.push({ id:newId('mark'), label:'Отметка '+(scene.landmarks.length+1), at:'0' }))}><Icon name="plus"/>Добавить отметку</button>
        </>}
        {section === 'Величины' && <>
          {draft.parameters.map((p,i) => <fieldset key={p.id} ref={p.id === initialParameter ? selectedParameter : undefined} data-testid={'parameter-'+p.id} className="wb-group"><legend>{p.label || 'Величина'}</legend>
            <TextField label="Название величины" value={p.label} set={v => update(n => { n.parameters[i].label=v })}/>
            <div className="wb-fields"><div data-value><TextField label={p.given ? "Значение" : "Пробное значение для сцены"} value={p.value} set={v => update(n => { n.parameters[i].value=v })}/></div>
              <TextField label="Единица" required={false} value={p.unit} set={v => update(n => { n.parameters[i].unit=v })}/></div>
            <Choice label="Смысл величины" value={p.role ?? 'ordinary'}
              options={[['ordinary','Обычная величина'],['duration','Длительность (≥ 0)']]} set={role => update(n => {
                if (role === 'duration') n.parameters[i].role = 'duration'
                else delete n.parameters[i].role
              })}/>
            <ParameterDomainFields parameter={p} set={domain => update(n => {
              if (domain) n.parameters[i].domain = domain
              else delete n.parameters[i].domain
            })}/>
            <div className="wb-actions"><label className="wb-check"><input type="checkbox" checked={p.given} onChange={e => update(n => { n.parameters[i].given=e.target.checked })}/>Дано в условии</label>
              <button type="button" className="wb-text" onClick={() => update(n => { n.parameters.splice(i,1) })}><Icon name="trash"/>Удалить величину</button></div>
          </fieldset>)}
          <button type="button" className="wb-secondary" onClick={() => update(n => n.parameters.push({ id:newId('p'), label:'Величина '+(n.parameters.length+1), value:'1', unit:scene.unit, given:true }))}><Icon name="plus"/>Добавить величину</button>
        </>}
        {section === 'Равенства' && <RelationFields lesson={draft} set={relations => update(n => { n.relations = relations })}/>}
        {section === 'Вопрос' && <QuestionFields draft={draft} set={q => update(n => { n.question=q })}/>}
      </div>
      {error && <div role="alert" className="wb-error">{error}</div>}
      <div className="wb-dialog-actions"><button type="button" className="wb-secondary" onClick={onClose}>Отмена</button><button className="wb-primary" type="submit">Применить</button></div>
    </form>
  </Dialog>
}

function QuestionFields({ draft, set }: { draft: Lesson; set: (q: Question) => void }) {
  const actors = actorChoices(draft)
  const q = draft.question
  const rail = draft.scene.environment === 'rail'
  const trainChoices = draft.scene.actors
    .filter(actor => actor.glyph === 'train' && actor.length !== undefined)
    .map((actor): [string, string] => [actor.id, actor.name])
  const marks = draft.scene.landmarks
  const markChoices = marks.map((mark): [string, string] => [mark.id, mark.label])
  const first = actors[0]?.[0] ?? ''
  const second = actors[1]?.[0] ?? first
  function defaultQuestion(kind: string) {
    if (kind === 'parameter') set({kind, paramId: (draft.parameters.find(p => !p.given) ?? draft.parameters[0])?.id ?? ''})
    if (kind === 'custom') set({kind, text:''})
    if (kind === 'position') set({kind, actorId:first, minutes:'0'})
    if (kind === 'trainPassage') {
      const entry = marks.find(mark => mark.role === 'bridgeStart') ?? marks[0]
      const exit = marks.find(mark => mark.role === 'bridgeEnd' && mark.id !== entry?.id)
        ?? marks.find(mark => mark.id !== entry?.id) ?? entry
      set({kind, actorId:trainChoices[0]?.[0] ?? '', entryMarkId:entry?.id ?? '', exitMarkId:exit?.id ?? ''})
    }
    if (kind === 'catch') set({kind, firstId:first, secondId:second, afterStageId:draft.scene.actors.find(a => a.id === second)?.stages[0]?.id ?? ''})
    if (kind === 'stockTarget') set({kind, target:draft.scene.extent})
    if (kind === 'firstCoincidence') set({kind, firstId:first, secondId:second, afterMinutes:'0'})
  }
  return <div className="wb-fields">
    <Choice label="Что найти" value={q.kind} set={defaultQuestion} options={Object.entries(questionNames).filter(([kind]) => kind !== 'trainPassage' || rail || q.kind === kind)}/>
    {q.kind === 'parameter' && <ParameterTargetField lesson={draft} value={q.paramId} set={paramId => set({...q, paramId})}/>}
    {q.kind === 'custom' && <Field label="Текст вопроса"><textarea rows={3} value={q.text} onChange={e => set({...q,text:e.target.value})}/></Field>}
    {q.kind === 'position' && <><Choice label="Участник" value={q.actorId} options={actors} set={v => set({...q,actorId:v})}/>
      <ScalarField label="Момент, мин" value={q.minutes} parameters={draft.parameters} set={v => set({...q,minutes:v})}/></>}
    {q.kind === 'trainPassage' && <>
      <Choice label="Поезд" value={q.actorId} options={trainChoices} set={actorId => set({...q, actorId})}/>
      <Choice label="Отметка въезда" value={q.entryMarkId} options={markChoices} set={entryMarkId => set({...q, entryMarkId})}/>
      <Choice label="Отметка выезда" value={q.exitMarkId} options={markChoices} set={exitMarkId => set({...q, exitMarkId})}/>
      {!rail && <p className="wb-hint">Для этой задачи выберите окружение «Железная дорога».</p>}
      {rail && trainChoices.length === 0 && <p className="wb-hint">Задайте длину поезда в разделе «Участники».</p>}
      {rail && markChoices.length === 0 && <p className="wb-hint">Добавьте хотя бы одну отметку в разделе «Отметки».</p>}
      {rail && markChoices.length > 0 && <p className="wb-hint">Для прохода мимо одной отметки выберите её в обоих полях.</p>}
    </>}
    {q.kind === 'stockTarget' && <ScalarField label="Целевое количество" value={q.target} parameters={draft.parameters} set={v => set({...q,target:v})}/>}
    {(q.kind === 'catch' || q.kind === 'firstCoincidence') && <>
      <Choice label="Первый участник" value={q.firstId} options={actors} set={v => set({...q,firstId:v})}/>
      <Choice label="Второй участник" value={q.secondId} options={actors} set={v => set({...q,secondId:v})}/></>}
    {q.kind === 'catch' && <Choice label="После начала этапа" value={q.afterStageId} options={draft.scene.actors.flatMap(a => a.stages.map((s,i): [string,string] => [s.id,a.name+' · этап '+(i+1)]))} set={v => set({...q,afterStageId:v})}/>}
    {q.kind === 'firstCoincidence' && <>
      <CyclicQuestionFields lesson={draft} question={q} set={set}/>
      <ScalarField label="Строго после начала отсчёта, мин" value={q.afterMinutes} parameters={draft.parameters} set={v => set({...q,afterMinutes:v})}/>
    </>}
  </div>
}
