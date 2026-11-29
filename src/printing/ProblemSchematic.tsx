import { type ReactNode } from 'react'
import { displayLesson } from '../content/builtinLocale'
import { statementDirection, type LinkedStatement } from '../content/statementNodes'
import { workRunLabel } from '../content/workComparisonText'
import { sceneUnits, displayQuantityUnit, resolveQuantity } from '../domain/units'
import { riverCurrent, sameScalar, type Actor, type Landmark, type Lesson, type Scalar, type Stage } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { exact } from '../timeline/labels'
import { appLocale } from '../i18n/locale'
import { tr } from '../i18n/messages'
import { CircularTeachingDiagram } from './CircularTeachingDiagram'
import { RailTeachingDiagram } from './RailTeachingDiagram'
import { RoadTeachingDiagram } from './RoadTeachingDiagram'
import { TankTeachingDiagram } from './TankTeachingDiagram'
import { WaterTeachingDiagram } from './WaterTeachingDiagram'
import { BoundGivens, RecordedMeasurements } from './TeachingDiagramFallback'
import type { TeachingDiagramProps } from './teachingDiagramTypes'
import { readPrintPremises, type PrintPremises } from './printPremises'
import './problemSchematic.css'

type Row = { key: string; label: string; value: string; graphic?: ReactNode }
type Props = { lesson: Lesson; premises: PrintPremises }

function Arrow({direction}: {direction: 1 | -1}) {
  return <svg className="problem-schematic__arrow" aria-hidden="true" viewBox="0 0 42 12">
    <path d={direction > 0 ? 'M1 6h38m-5-4 5 4-5 4' : 'M41 6H3m5-4-5 4 5 4'}/>
  </svg>
}

function Panel({title, type, graphic, rows, unscaled = false}: {title: string; type: string; graphic?: ReactNode; rows?: Row[]; unscaled?: boolean}) {
  return <figure className="problem-schematic" data-schematic={type}>
    <figcaption>{title}{unscaled && tr(' · без масштаба',' · not to scale')}</figcaption>
    {graphic}
    {rows && rows.length > 0 && <dl className="problem-schematic__rows">
      {rows.map(({key, label, value, graphic}) => <div key={key}>
        <dt>{graphic}{label}</dt><dd>{value}</dd>
      </div>)}
    </dl>}
  </figure>
}

function amount(value: Rational, unit: string) {
  const suffix = displayQuantityUnit(unit, value)
  return exact(value) + (suffix && suffix !== '1' ? ' ' + suffix : '')
}

function includesTerm(text: string, term: string) {
  if (!term) return false
  const escaped = term.replace(/[.*+?^$(){}|[\]\\]/gu, '\\$&')
  return new RegExp('(?<![\\p{L}\\p{N}])' + escaped + '(?![\\p{L}\\p{N}])', 'iu').test(text)
}

function zeroLiteral(value: Scalar) {
  return typeof value === 'string' && q(value).cmp(0) === 0
}

function stageName(lesson: Lesson, actor: Actor, index: number) {
  const onRoad = (stage: Stage) => !stage.docked && !zeroLiteral(stage.rate)
  if (lesson.scene.environment === 'road' && actor.stages.length > 1 && onRoad(actor.stages[index]) &&
      lesson.question.kind === 'averageSpeed') {
    const leg = actor.stages.slice(0,index+1).filter(onRoad).length
    return tr('{{0}} · участок {{1}}','{{0}} · leg {{1}}',actor.name,leg)
  }
  return actor.name
}

function stageRows({lesson, premises}: Props, actor: Actor): Row[] {
  const {environment} = lesson.scene
  const units = sceneUnits(lesson.scene)
  const water = environment === 'river'
  const accumulation = environment === 'tank' || environment === 'work'
  return actor.stages.flatMap((stage, index) => {
    const previous = actor.stages[index-1]
    const rate = stageRate(lesson, premises, actor, stage)
    const stageRef = {kind:'stage', actorId:actor.id, stageId:stage.id, field:'start'} as const
    const resolvedStart = premises.valueOf(stageRef)
    const start = stage.start
    // When a work transition has no printed rate or closure, keep its given
    // time available for the parameter rows.
    const describesStage = !accumulation || index === 0 || rate || zeroLiteral(stage.rate)
    const elapsed = describesStage && (start.kind === 'time' || start.kind === 'afterPrevious')
      ? premises.quantity(start.minutes, units.time) : undefined
    const followsPause = start.kind === 'afterPrevious' && previous && !previous.graph &&
      (previous.docked || (!water && zeroLiteral(previous.rate)))
    const pauseTime = followsPause && start.kind === 'afterPrevious' &&
      (elapsed || (resolvedStart && premises.quantity(start.minutes, units.time, stageRef)))
    const namedPoint = start.kind === 'reaches' ? lesson.scene.landmarks.find(mark => mark.id === start.markId) : undefined
    const named = namedPoint && markName(premises,namedPoint) && start.kind === 'reaches' && start.actorId === actor.id
      ? namedPoint.label : undefined
    // Only an explicit trigger starts a lane. Reach geometry and stop times may
    // exist solely to seed the animation, even for an entirely authored scene.
    const stageStart = !accumulation && start.kind === 'afterPrevious'
      ? pauseTime && tr('после остановки на {{0}}', 'after a stop of {{0}}', pauseTime)
      : resolvedStart || (elapsed && (start.kind === 'time'
      ? tr('через {{0}} от начала', '{{0}} after the start', elapsed)
      : tr('через {{0}} после начала этапа', '{{0}} after the previous stage began', elapsed)))
    // A catalog model can schedule an event without changing the motion.
    // A repeated rate supplies no additional given at an undisclosed event.
    if (!accumulation && previous && !previous.graph && !stage.graph && !stageStart && !named &&
        previous.docked === stage.docked && sameScalar(previous.rate,stage.rate) &&
        !premises.has({...stageRef,field:'rate'})) return []
    const direction = rate ? motionDirection(lesson, actor, stage) : undefined
    const waterDirection = water && direction ? riverDirection(lesson,premises) : undefined
    const closure = accumulation && !rate && direction === undefined && stageStart &&
      zeroLiteral(stage.rate) && index > 0
    const routeStop = !accumulation && !stage.graph && stageStart && index > 0 &&
      (stage.docked || (!water && zeroLiteral(stage.rate)))
    const routeDeparture = !accumulation && (resolvedStart || elapsed) && index === 0
    const routeReach = !accumulation && resolvedStart && start.kind === 'reaches'
    const joins = environment === 'work' && !lesson.scene.independentStocks && index === 0 && elapsed &&
      /присоединяется|\bjoins\b/iu.test(premises.condition)
    const action = routeStop ? tr('остановка','stop') : routeDeparture ? tr('старт','departure')
      : joins ? tr('присоединяется','joins') : routeReach && !rate ? tr('смена этапа','stage change') : undefined
    if (!rate && !closure && !action) return []
    const rateSource = stage.rate
    const rateParameter = environment === 'work' && lesson.scene.independentStocks && index === 0 && rate &&
      typeof rateSource === 'object' && 'param' in rateSource && lesson.parameters.find(parameter => parameter.id === rateSource.param)
    const subject = rateParameter ? rateParameter.label : stageName(lesson,actor,index)
    const label = subject + (waterDirection ? ' · ' + (waterDirection === direction ? tr('по течению','downstream') :
      tr('против течения', 'upstream')) : '') + (action ? ' · ' + action : '')
    const addsStage = stageStart || (named && tr('от отметки {{0}}','from mark {{0}}',named))
    if (environment === 'tank') {
      if (closure) return [{key:stage.id, label:tr('{{0}} · закрытие','{{0}} · closing',actor.name), value:stageStart}]
      if (rate) return [{key:stage.id, label:tr('{{0}} · расход','{{0}} · flow rate',actor.name), value:[rate,addsStage].filter(Boolean).join(' · ')}]
    }
    const value = closure
      ? tr('{{0}} прекращает работу', 'stops {{0}}', stageStart)
      : [rate && water ? tr('{{0}} отн. воды','{{0}} through water',rate) : rate, addsStage].filter(Boolean).join(' · ')
    if (!value) return []
    return [{key:stage.id, label, value, graphic:!accumulation && direction ? <Arrow direction={direction}/> : undefined}]
  })
}

function motionDirection(lesson: Lesson, actor: Actor, stage: Stage) {
  const {scene} = lesson
  const {rate} = sceneUnits(scene)
  const relative = statementDirection(lesson, stage.rate, rate)
  if (scene.environment !== 'river') return relative
  const current = riverCurrent(scene, actor)
  const drift = statementDirection(lesson, current, rate)
  if (drift === 0 || relative === drift) return relative
  if (relative === 0) return drift
  return statementDirection(lesson, {op:'add', left:stage.rate, right:current}, rate)
}

function stageRate(lesson: Lesson, premises: PrintPremises, actor: Actor, stage: Stage) {
  if (stage.docked || stage.graph) return
  const rate = sceneUnits(lesson.scene).rate
  const ref = {kind:'stage', actorId:actor.id, stageId:stage.id, field:'rate'} as const
  const absoluteRef = {...ref, absolute:true} as const
  const explicitRate = premises.has(ref) || premises.has(absoluteRef)
  // An older scene may hold a vessel in place by cancelling the current. A
  // statement that gives the current alone does not describe that command.
  if (!explicitRate && lesson.scene.environment === 'river' &&
      sameScalar(stage.rate, {op:'sub', left:'0', right:riverCurrent(lesson.scene, actor)})) return
  // In a bound word problem, keep the declared leg-specific parameter label.
  if (!explicitRate && lesson.scene.environment === 'road' && lesson.question.kind === 'parameter' &&
      actor.stages.some(item => !zeroLiteral(item.rate) && !sameScalar(item.rate, stage.rate))) return
  return premises.quantity(stage.rate, rate, absoluteRef, true) ??
    (premises.has(ref) ? premises.quantity(stage.rate, rate, ref, true) : undefined)
}

function markName(premises: PrintPremises, mark: Landmark) {
  if (premises.has({kind:'landmark', markId:mark.id, field:'name'})) return true
  // A bare A can also be an English article. One-letter labels in linked prose
  // need explicit point wording or quotation marks.
  if (mark.label.length === 1) return ['пункт ', 'пункта ', 'отметка ', 'point ', 'mark ', '«', '“']
    .some(prefix => premises.condition.includes(prefix + mark.label))
  return includesTerm(premises.condition,mark.label)
}

function riverDirection(lesson: Lesson, premises: PrintPremises) {
  const {scene} = lesson
  if (scene.current === undefined || scene.actors.some(actor => actor.current !== undefined)) return
  // A scenario can have a real downstream direction although the speed itself
  // is unknown. The text must explicitly establish a current or downstream leg.
  if (!/течени|вниз по реке|верхн[а-я]+ причал|current|downstream|upstream/iu.test(premises.condition)) return
  const sign = statementDirection(lesson,scene.current,sceneUnits(scene).rate)
  return sign || undefined
}

function remainingParameters({lesson, premises}: Props): Row[] {
  return lesson.parameters.flatMap(parameter => {
    if (!parameter.given || premises.usedParameters.has(parameter.id)) return []
    const value = premises.valueOf({kind:'parameter', paramId:parameter.id, field:'value'})
    return value ? [{key:parameter.id, label:parameter.label, value}] : []
  })
}

function WorkComparison({lesson, premises}: Props) {
  const rows = (lesson.workComparison?.facts ?? []).flatMap(fact => {
    if (!premises.has({kind:'workComparisonFact',factId:fact.id})) return []
    const time = q(fact.value)
    const value = amount(time,fact.unit)
    if (fact.kind === 'completion') return [{key:fact.id,label:workRunLabel(lesson,fact.run),value}]
    const longer = workRunLabel(lesson,fact.longer)
    const shorter = workRunLabel(lesson,fact.longer === 'first' ? 'second' : 'first')
    const label = time.cmp(0) === 0 ? tr('{{0}} и {{1}} · разница','{{0}} and {{1}} · difference',longer,shorter)
      : tr('{{0}} дольше, чем {{1}}','{{0}} takes longer than {{1}}',longer,shorter)
    return [{key:fact.id,label,value}]
  })
  return rows.length > 0 ? <Panel title={tr('Время выполнения','Completion times')} type="work-comparison" rows={rows}/> : null
}

function tankSketch({lesson,premises,initialStated,capacityStated}: Props & {initialStated: boolean; capacityStated: boolean}) {
  const {scene} = lesson
  const units = sceneUnits(scene)
  const stock = scene.initialStock ?? '0'
  const volume = initialStated && resolveQuantity(stock,lesson.parameters,units.quantity)
  const capacity = capacityStated && resolveQuantity(scene.extent,lesson.parameters,units.quantity)
  const fraction = volume && capacity && capacity.cmp(0) > 0 ? volume.div(capacity) : undefined
  const waterHeight = fraction && fraction.cmp(0) > 0 && fraction.cmp(1) <= 0 ? fraction.toNumber() * 29 : 0
  function pipe(glyph: 'inlet'|'outlet', sign: 1|-1) {
    const stages = scene.actors.filter(actor => actor.glyph === glyph).flatMap(actor => actor.stages.filter(stage =>
      stageRate(lesson,premises,actor,stage) && statementDirection(lesson,stage.rate,units.rate) === sign))
    if (!stages.length) return
    // Without a stated opening at the start, show the plumbing without a flow
    // arrow. An empty tank likewise has no water yet to send down its outlet.
    const active = stages.some(({start}) => start.kind === 'time' && (zeroLiteral(start.minutes) ||
      premises.quantity(start.minutes,units.time) && statementDirection(lesson,start.minutes,units.time) === 0))
    return {active}
  }
  const inlet = pipe('inlet',1)
  const outlet = pipe('outlet',-1)
  if (!capacityStated && !inlet && !outlet) return null
  return <svg className="problem-schematic__tank" viewBox="0 0 192 62" aria-hidden="true">
    {waterHeight > 0 && <>
      <rect x="68" y={47 - waterHeight} width="60" height={waterHeight} className="problem-schematic__water"/>
      <path d={'M68 ' + (47 - waterHeight) + 'h60'} className="problem-schematic__waterline"/>
    </>}
    <path d={outlet ? 'M68 18v29h44m6 0h10V18' : 'M68 18v29h60V18'}/>
    {inlet && <g>
      <text x="43" y="10">{tr('Подача','Inlet')}</text>
      <path d="M18 15h66v12"/>
      {inlet.active && <path d="M80 23l4 4 4-4"/>}
    </g>}
    {outlet && <g>
      <text x="156" y="45">{tr('Слив','Drain')}</text>
      <path d="M112 47v7h69m-63-7v4h63"/>
      {outlet.active && volume && volume.cmp(0) > 0 && <path d="M177 48l5 4.5-5 4.5"/>}
    </g>}
  </svg>
}

function Accumulation(props: Props) {
  const {lesson,premises} = props
  const {scene} = lesson
  const filtering = scene.actors.length > 0 && scene.actors.every(actor => actor.artwork === 'filter')
  const tank = scene.environment === 'tank' && !filtering
  const rows = scene.actors.flatMap(actor => stageRows(props,actor))
  // Scene extent may be an exercise's target volume or another illustrative
  // bound. Only the generated stock description asserts its physical meaning.
  const extentRef = {kind:'scene',field:'extent'} as const
  const initialRef = {kind:'scene',field:'initialStock'} as const
  const capacity = premises.automatic && premises.has(extentRef)
    ? premises.quantity(scene.extent,scene.unit,extentRef) : undefined
  const initial = premises.automatic && premises.has(initialRef)
    ? premises.quantity(scene.initialStock ?? '0',scene.unit,initialRef) : undefined
  if (capacity) rows.unshift({key:'capacity',label:tank ? tr('Вместимость','Capacity') : tr('Весь заказ','Whole job'),value:capacity})
  if (initial) rows.unshift({key:'initial',label:tank ? tr('В начале','Initial volume') : tr('Готово к началу','Completed at the start'),value:initial})
  const extra = remainingParameters(props)
  if (tank && scene.independentStocks && /двух одинаковых.*(?:цистерн|ёмкост)|(?:two|each of the two) identical .*(?:tank|cistern)/iu.test(premises.condition)) {
    const volume = extra.find(row => /объём первой ёмкости|volume of the first container/iu.test(row.label))
    if (volume) volume.label = tr('Вместимость каждой','Capacity of each tank')
  }
  rows.push(...extra)
  if (!rows.length) return null
  const commonTank = tank && !scene.independentStocks
  const twoTanks = tank && scene.independentStocks && scene.actors.length === 2
  const graphic = commonTank ? tankSketch({...props,initialStated:Boolean(initial),capacityStated:Boolean(capacity)}) : twoTanks ? <svg className="problem-schematic__separate-tanks" viewBox="0 0 170 35" aria-hidden="true">
    <path d="M21 3v18h41V3M108 3v18h41V3"/>
    <text x="41.5" y="32">{tr('Ёмкость 1','Tank 1')}</text><text x="128.5" y="32">{tr('Ёмкость 2','Tank 2')}</text>
  </svg> : undefined
  const hasStages = scene.actors.some(actor => actor.stages.length > 1) || rows.some(row => /присоединяется|joins/iu.test(row.label))
  const title = filtering ? tr('Данные об очистке','Filtration givens') : scene.independentStocks ? (tank ? tr('Отдельные ёмкости','Separate tanks') : tr('Отдельные заказы','Separate jobs'))
    : tank ? tr('Расход и объём воды','Water flow and volume') : hasStages ? tr('Работа по этапам','Work stages') : tr('Данные о работе','Work givens')
  return <Panel title={title} unscaled={Boolean(graphic)}
    type={scene.environment} graphic={graphic} rows={rows}/>
}

function teachingFallback(props: TeachingDiagramProps) {
  props.premises.usedParameters.clear()
  const measurements = RecordedMeasurements(props)
  if (measurements) return measurements
  if (props.premises.catalogId && props.lesson.scene.actors.some(actor => actor.stages.some(stage => stage.graph))) return null
  return BoundGivens(props)
}

export function ProblemSchematic({lesson: source, statement, verifiedStatement, verifiedCatalogId}: {
  lesson: Lesson; statement: string; verifiedStatement?: LinkedStatement; verifiedCatalogId?: string;
}) {
  const lesson = displayLesson(source)
  const premises = readPrintPremises(lesson,statement,verifiedStatement,verifiedCatalogId)
  if (!premises) return null
  const props = {lesson,premises,language:appLocale()}
  if (!premises.automatic && !premises.catalogId) return teachingFallback(props)
  if (lesson.scene.environment === 'road') return RoadTeachingDiagram(props) ?? teachingFallback(props)
  if (lesson.scene.environment === 'rail') return RailTeachingDiagram(props) ?? teachingFallback(props)
  if (lesson.scene.environment === 'ring' || lesson.scene.environment === 'clock')
    return CircularTeachingDiagram(props) ?? teachingFallback(props)
  if (lesson.scene.environment === 'river' || lesson.scene.environment === 'lake')
    return WaterTeachingDiagram(props) ?? teachingFallback(props)
  if (lesson.scene.environment === 'tank') return TankTeachingDiagram(props) ?? teachingFallback(props)
  if (lesson.workComparison) return <WorkComparison {...props}/>
  const measured = RecordedMeasurements(props)
  if (measured) return measured
  switch (lesson.scene.environment) {
    case 'work':
      return <Accumulation {...props}/>
  }
}
