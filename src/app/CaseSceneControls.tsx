import { appLocale } from '../i18n/locale'
import { tr } from '../i18n/messages'
import { displayLesson } from '../content/builtinLocale'
import {useMemo} from 'react'
import type {Lesson} from '../domain/model'
import {q} from '../domain/rational'
import {resolveScene, type SceneResolution} from '../solver/sceneInference'
import type {ProofMoment} from '../solver/evidence'
import {extendForProof} from './proofPlayback'
import {displayUnit, unitConversion} from '../domain/units'
import type {ProvenCase} from '../solver/facts'
import {exact} from '../timeline/labels'

interface Choice {index:number; evidence:ProvenCase}

type DisplayCase = Choice & {projection: Extract<SceneResolution,{kind:'absolute'}>}

function completionMoments(source: Lesson, {projection, evidence}: DisplayCase) {
  const {lesson,simulation} = projection
  const actors = displayLesson(lesson).scene.actors
  return evidence.checks.flatMap(check => check.soloTimes.flatMap((term, index) => {
    const actor = actors.find(person => person.id === term.actorId)
    const event = simulation.events.find(event => event.actorId === term.actorId)
    const trigger = actor?.stages[0]?.start
    const start = event?.time ?? (trigger?.kind === 'time' && typeof trigger.minutes === 'string' ? q(trigger.minutes) : undefined)
    const factor = unitConversion(term.unit, 'min')
    if (!actor || !start || !factor) return []
    const time = start.add(q(term.duration).mul(factor))
    // The original horizon only proves the visible trajectory. Later events require
    // a fresh absolute projection of this same branch before the jump is offered.
    const view = time.cmp(simulation.duration) <= 0 ? projection :
      resolveScene(extendForProof(source,time.toString()), undefined, {bindings:evidence.bindings})
    if (view.kind !== 'absolute') return []
    const frame = view.simulation.stateAt(time).actors.find(person => person.id === actor.id)
    if (!frame || frame.distance.cmp(term.amount) !== 0) return []
    const amount = exact(q(term.amount)) + ' ' + displayUnit(lesson.scene.unit, appLocale())
    const duration = exact(q(term.duration)) + ' ' + displayUnit(term.unit, appLocale())
    return [{key:check.relationId + '/' + index, amount, label:actor.name + ' · ' + duration, time}]
  }))
}

export function CaseSceneControls({selected, choices, select, close, source, replay}: {
  selected:DisplayCase; choices:Choice[]; select:(value:ProvenCase) => void; close:() => void
  source:Lesson; replay:(moment:ProofMoment) => void
}) {
  const completions = useMemo(() => completionMoments(source,selected), [source,selected])
  const sameAmount = completions.every(cue => cue.amount === completions[0].amount)
  return <div className="cp-case-toolbar">
    <label>{tr('Проверка варианта', 'Check a possible answer')}
      <select data-case-picker aria-label={tr('Какой вариант показать', 'Answer to show in the scene')} value={selected.index} onChange={event => {
        const option = choices.find(item => item.index === Number(event.target.value))
        if (option) select(option.evidence)
      }}>{choices.map(option => <option key={option.index} value={option.index}>{option.evidence.label}</option>)}</select>
    </label>
    <button type="button" className="wb-text" onClick={close}>{tr('К условию', 'Back to problem')}</button>
    {completions.length > 0 && <div className="cp-case-times" role="group" aria-label={tr('Показать готовую партию на сцене', 'Show the completed batch in the scene')}>
      <span>{sameAmount ? tr('Время на {{0}}', 'Time to finish {{0}}', completions[0].amount) : tr('Время на всю партию', 'Time to finish the batch')}</span>
      {completions.map(cue => <button key={cue.key} type="button" className="cp-replay" onClick={() => replay({minutes:cue.time.toString(),caption:cue.label + ' · ' + cue.amount})}>
        {cue.label}{!sameAmount && ' · ' + cue.amount}
      </button>)}
    </div>}
  </div>
}
