import { tr } from '../i18n/messages'
import type { EventFact, Lesson } from '../domain/model'
import { displayUnit } from '../domain/units'
import { eventStages } from '../content/eventStage'
import { Choice, ScalarField } from './Fields'
import './eventFacts.css'
import { newId } from './labels'

export function EventFactFields({lesson, set, focusField}: {lesson: Lesson; set: (facts: EventFact[]) => void; focusField: (path: string) => void}) {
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
  return <section className="aw-event-section" aria-labelledby="aw-event-facts-title">
    <h4 className="aw-subheading" id="aw-event-facts-title">{tr('Данные о событиях', 'Givens about events')}</h4>
    {facts.map((fact, index) => <fieldset key={fact.id} className="wb-group">
      <legend>{index + 1}. {fact.kind === 'elapsed' ? tr('Время между событиями', 'Time between events') : tr('Путь к моменту события', 'Distance traveled by the time of an event')}</legend>
      <div className="wb-fields aw-event-fields">
        {fact.kind === 'elapsed' ? <>
          <Choice path={fact.id + '.fromStageId'} label={tr('С какого события считать', 'First event')} value={fact.fromStageId} options={choices}
            set={fromStageId => replace({...fact, fromStageId})}/>
          <Choice path={fact.id + '.toStageId'} label={tr('До какого события считать', 'Second event')} value={fact.toStageId} options={choices}
            set={toStageId => replace({...fact, toStageId})}/>
          <ScalarField path={fact.id + '.minutes'} label={tr('Прошедшее время, мин', 'Elapsed time, min')} unit="min"
            parameters={lesson.parameters} value={fact.minutes} set={minutes => replace({...fact, minutes})}/>
        </> : <>
          <Choice path={fact.id + '.actorId'} label={tr('Чей путь известен', 'Whose distance is given')} value={fact.actorId} options={actors}
            set={actorId => replace({...fact, actorId})}/>
          <Choice path={fact.id + '.stageId'} label={tr('К какому событию известен путь', 'Event when the distance was measured')} value={fact.stageId} options={choices}
            set={stageId => replace({...fact, stageId})}/>
          <ScalarField path={fact.id + '.distance'} label={tr('Пройденный путь, ', 'Distance traveled, ') + displayUnit(lesson.scene.unit)} unit={lesson.scene.unit}
            parameters={lesson.parameters} value={fact.distance} set={distance => replace({...fact, distance})}/>
        </>}
      </div>
      <button type="button" className="wb-text aw-remove" onClick={() => set(facts.filter(entry => entry.id !== fact.id))}>{tr('Удалить данные об этом событии', 'Remove this event given')}</button>
    </fieldset>)}
    <div className="wb-actions">
      <button type="button" className="wb-secondary" disabled={stages.length < 2} onClick={() => {
        if (!first || !end) return
        const id = newId('fact')
        set([...facts, {id, kind: 'elapsed', fromStageId: first.stageId, toStageId: end, minutes: ''}])
        focusField(id + '.minutes')
      }}>{tr('Добавить время между событиями', 'Add time between events')}</button>
      <button type="button" className="wb-secondary" disabled={!stages.length} onClick={() => {
        if (!end || !raft) return
        const id = newId('fact')
        set([...facts, {id, kind: 'distanceAtStage', stageId: end, actorId: raft.id, distance: ''}])
        focusField(id + '.distance')
      }}>{tr('Добавить путь к событию', 'Add distance by event')}</button>
    </div>
    {stages.length < 2 && <p className="wb-hint">{tr('Выберите начало нужного этапа. Новые этапы можно добавить в разделе «Участники».', 'Select a stage start. Add stages in Participants.')}</p>}
  </section>
}
