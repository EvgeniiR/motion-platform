import type { EventFact, Lesson } from '../domain/model'
import { displayUnit } from '../domain/units'
import { eventStages } from '../content/eventStage'
import { Choice, ScalarField } from './Fields'
import './eventFacts.css'
import { newId } from './labels'

export function EventFactFields({lesson, set}: {lesson: Lesson; set: (facts: EventFact[]) => void}) {
  const facts = lesson.eventFacts ?? []
  const stages = eventStages(lesson)
  const choices = stages.map((event): [string, string] => [event.stageId, event.label])
  const actors = lesson.scene.actors.map((actor): [string, string] => [actor.id, actor.name])
  const traveller = lesson.scene.actors.find(actor => actor.stages.length > 1)
  const first = stages.find(stage => stage.actorId === traveller?.id) ?? stages[0]
  const last = stages.filter(stage => stage.actorId === first?.actorId).at(-1)
  const end = (last === first ? stages.at(-1) : last)?.stageId
  const raft = lesson.scene.actors.find(actor => actor.glyph === 'raft') ?? lesson.scene.actors[0]
  function replace(next: EventFact) {
    set(facts.map(fact => fact.id === next.id ? next : fact))
  }
  return <section aria-labelledby="aw-event-facts-title">
    <h4 id="aw-event-facts-title">Данные о событиях</h4>
    {facts.map((fact, index) => <fieldset key={fact.id} className="wb-group">
      <legend>{index + 1}. {fact.kind === 'elapsed' ? 'Время между событиями' : 'Путь к событию'}</legend>
      <div className="wb-fields aw-event-fields">
        {fact.kind === 'elapsed' ? <>
          <Choice path={fact.id + '.fromStageId'} label="Начальное событие" value={fact.fromStageId} options={choices}
            set={fromStageId => replace({...fact, fromStageId})}/>
          <Choice path={fact.id + '.toStageId'} label="Конечное событие" value={fact.toStageId} options={choices}
            set={toStageId => replace({...fact, toStageId})}/>
          <ScalarField path={fact.id + '.minutes'} label="Прошедшее время, мин" unit="min"
            parameters={lesson.parameters} value={fact.minutes} set={minutes => replace({...fact, minutes})}/>
        </> : <>
          <Choice path={fact.id + '.actorId'} label="Чей путь измерен" value={fact.actorId} options={actors}
            set={actorId => replace({...fact, actorId})}/>
          <Choice path={fact.id + '.stageId'} label="Событие измерения" value={fact.stageId} options={choices}
            set={stageId => replace({...fact, stageId})}/>
          <ScalarField path={fact.id + '.distance'} label={'Пройденный путь, ' + displayUnit(lesson.scene.unit)} unit={lesson.scene.unit}
            parameters={lesson.parameters} value={fact.distance} set={distance => replace({...fact, distance})}/>
        </>}
      </div>
      <button type="button" className="wb-text" onClick={() => set(facts.filter(entry => entry.id !== fact.id))}>Удалить данное о событии</button>
    </fieldset>)}
    <div className="wb-actions">
      <button type="button" className="wb-secondary" disabled={stages.length < 2} onClick={() => {
        if (first && end) set([...facts, {id: newId('fact'), kind: 'elapsed', fromStageId: first.stageId, toStageId: end, minutes: ''}])
      }}>Добавить время между событиями</button>
      <button type="button" className="wb-secondary" disabled={!stages.length} onClick={() => {
        if (end && raft) set([...facts, {id: newId('fact'), kind: 'distanceAtStage', stageId: end, actorId: raft.id, distance: ''}])
      }}>Добавить путь к событию</button>
    </div>
    {stages.length < 2 && <p className="wb-hint">Событие — начало этапа. Добавьте этапы в разделе «Участники».</p>}
  </section>
}
