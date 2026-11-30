import { type ReactElement, type ReactNode } from 'react'
import { resolveStatementQuantity, statementDirection } from '../content/statementNodes'
import { DomainError } from '../domain/errors'
import { minutesPerPeriod, parameterIds, riverCurrent, sameScalar, type Actor, type Landmark, type Scalar, type Stage } from '../domain/model'
import { q } from '../domain/rational'
import { displayQuantityUnit, resolveQuantity, sceneUnits } from '../domain/units'
import { withAppLocale } from '../i18n/locale'
import { tr } from '../i18n/messages'
import type { TeachingDiagramProps } from './teachingDiagramTypes'
import './waterTeachingDiagram.css'

type Operation = Extract<Scalar, {op:string}>
type Direction = 1 | -1
type Slot = 'whole' | 'left' | 'right'
type Mark = {name: string; measure?: string}
type Lane = {direction: Direction; label: string; measure?: string; slot?: Slot}
type TimeBand = {name: string; segments: {label: ReactNode; kind?: 'wait' | 'gap'}[]}
type PlacePause = {text: string; side: 'left' | 'right'}
type Detail = {label: string; value: string}

const zero = (term: Scalar) => typeof term === 'string' && q(term).cmp(0) === 0
const op = (term: Scalar | undefined, code: Operation['op']) =>
  typeof term === 'object' && 'op' in term && term.op === code ? term : undefined

function context(props: TeachingDiagramProps) {
  const {lesson, premises, language} = props
  const {scene} = lesson
  const units = sceneUnits(scene)
  const river = scene.environment === 'river'
  const param = (paramId: string) => premises.valueOf({kind:'parameter',paramId,field:'value'})
  const amount = (term: Scalar, unit = units.quantity) => premises.quantity(term,unit)
  const rate = (actor: Actor, stage: Stage) => {
    const ref = {kind:'stage',actorId:actor.id,stageId:stage.id,field:'rate',absolute:true} as const
    const value = premises.quantity(stage.rate,units.rate,ref,true) ??
      premises.quantity(stage.rate,units.rate,{kind:'stage',actorId:actor.id,stageId:stage.id,field:'rate'},true)
    return value && river ? tr('{{0}} отн. воды','{{0}} through water',value) : value
  }
  const disclosed = (term: Scalar) => parameterIds(term).every(id => lesson.parameters.some(p => p.id === id && p.given))
  const direction = (term: Scalar, unit = units.rate) => statementDirection(lesson,term,unit)
  const time = (stage: Stage) => {
    if (stage.start.kind !== 'time' && stage.start.kind !== 'afterPrevious' || zero(stage.start.minutes)) return
    const owner = scene.actors.find(actor => actor.stages.includes(stage))
    const ref = owner && {kind:'stage',actorId:owner.id,stageId:stage.id,field:'start'} as const
    return premises.quantity(stage.start.minutes,'min',ref)
  }
  const mark = (m: Landmark | undefined, fallback: string, withMeasure = false): Mark => {
    if (!m) return {name:fallback}
    const named = premises.has({kind:'landmark',markId:m.id,field:'name'})
      || (m.label.length > 1 && premises.condition.toLocaleLowerCase().includes(m.label.toLocaleLowerCase()))
    const name = named ? m.label : fallback
    const measure = withMeasure
      ? premises.quantity(m.at,units.quantity,{kind:'landmark',markId:m.id,field:'coordinate'}) : undefined
    return {name,measure}
  }
  const point = (term: Scalar) => scene.landmarks.find(m => sameScalar(m.at,term))
  const reach = (stage: Stage) => stage.start.kind === 'reaches'
    ? scene.landmarks.find(m => stage.start.kind === 'reaches' && m.id === stage.start.markId) : undefined
  const distance = (from?: Landmark, to?: Landmark, allowSceneExtent = true) => {
    if (from && to) {
      const start = premises.quantity(from.at,units.quantity,{kind:'landmark',markId:from.id,field:'coordinate'},true)
      const end = premises.quantity(to.at,units.quantity,{kind:'landmark',markId:to.id,field:'coordinate'},true)
      if (zero(from.at) && end) return end
      if (zero(to.at) && start) return start
    }
    return allowSceneExtent ? premises.quantity(scene.extent,units.quantity,{kind:'scene',field:'extent'}) : undefined
  }
  const singleton = (id: string, value: Scalar, unit: string) =>
    premises.quantity(value,unit,{kind:'eventFact',factId:id})
  const factTime = (from: Stage, to?: Stage) => {
    const fact = lesson.eventFacts?.find(f => f.kind === 'elapsed' && f.fromStageId === from.id && f.toStageId === to?.id)
    return fact?.kind === 'elapsed' ? fact : undefined
  }
  const flow = scene.current
  const flowSign = flow === undefined ? undefined : direction(flow)
  const riverDirection = flowSign || (river && flowSign === undefined &&
    /течени|current|downstream|upstream/iu.test(premises.condition) &&
    typeof flow === 'object' && 'param' in flow &&
    lesson.parameters.some(p => p.id === flow.param && !p.given && p.domain?.min !== undefined && q(p.domain.min).cmp(0) >= 0)
      ? 1 : undefined)
  const current = river && flow !== undefined && riverDirection ? {
    direction:riverDirection,
    caption: flowSign === undefined
      ? tr('Течение (если есть)','Current, if present') : tr('Течение','Current'),
    value: premises.quantity(flow,units.rate,{kind:'scene',field:'current',absolute:true},true) ??
      'c ' + displayQuantityUnit(units.rate),
  } : undefined
  const shore = (actor: Actor, stage: Stage) => river
    ? direction({op:'add',left:stage.rate,right:riverCurrent(scene,actor)}) : direction(stage.rate)
  return {lesson,premises,language,scene,units,river,param,amount,rate,disclosed,direction,shore,time,mark,point,reach,distance,singleton,factTime,current}
}
type Water = ReturnType<typeof context>

function Joined({values}: {values: (string | undefined)[]}) {
  return <>{values.filter(Boolean).join(' · ')}</>
}

function Panel({water,kind,title,children,geometric = true}: {
  water: Water; kind: string; title: string; children: ReactNode; geometric?: boolean
}) {
  return <figure className="problem-schematic teaching-diagram water-teaching"
    data-schematic={water.scene.environment} data-water-diagram={kind}>
    <figcaption>{title}{geometric && (water.language === 'ru' ? ' · без масштаба' : ' · not to scale')}</figcaption>
    {children}
  </figure>
}

function Arrow({direction,slot='whole',short,inset}: {
  direction: Direction; slot?: Slot; short?: boolean; inset?: boolean
}) {
  const [left,right] = short ? [2,35] : slot === 'left' ? [3,55] : slot === 'right' ? [65,117] : [inset ? 16 : 3,117]
  return <svg className="water-teaching__arrow" viewBox={short ? '0 0 37 8' : '0 0 120 8'} preserveAspectRatio="none" aria-hidden="true">
    <path vectorEffect="non-scaling-stroke" d={direction === 1
      ? 'M'+left+' 4H'+right+'m-3-2 3 2-3 2'
      : 'M'+right+' 4H'+left+'m3-2-3 2 3 2'}/>
  </svg>
}

function WaterRoute({marks,lanes,distance,current,origin,throughOrigin,pause,language}: {
  marks: [Mark, Mark]; lanes: Lane[]; distance?: string;
  current?: Water['current']; origin?: boolean; throughOrigin?: boolean; pause?: PlacePause; language: TeachingDiagramProps['language']
}) {
  return <div className="water-teaching__route" data-through-origin={throughOrigin || undefined}>
    {current && <div className="water-teaching__current" data-direction={current.direction}>
      <Arrow direction={current.direction} short/><span>{current.caption} · {current.value}</span>
    </div>}
    <div className="water-teaching__ends">
      {marks.map((mark,i) => <div key={i}>
        <strong>{mark.name}</strong>{mark.measure && <span>{mark.measure}</span>}
        {i === 0 && origin && <span>x = 0</span>}
      </div>)}
    </div>
    {distance && <div className="problem-schematic__span">{distance}</div>}
    {origin && <div className="water-teaching__current" data-direction="1"><Arrow direction={1} short/><span>{language === 'ru' ? 'Ось x' : 'Positive x'}</span></div>}
    {lanes.map(({direction,label,measure,slot},i) => <div key={i}>
      <div className="water-teaching__lane" data-direction={direction}>
        <div data-slot={slot ?? 'whole'}><Joined values={[label,measure]}/></div>
        <Arrow direction={direction} slot={slot} inset={throughOrigin && direction === 1}/>
      </div>
      {i === 0 && pause && <p className="water-teaching__turn-pause" data-side={pause.side}>{pause.text}</p>}
    </div>)}
  </div>
}

function Timeline({bands,start,end,sharedEnd,caption}: {
  bands: TimeBand[]; start?: string; end?: string; sharedEnd?: boolean; caption: string
}) {
  return <div className="water-teaching__timeline" data-shared-end={sharedEnd || undefined}>
    <div className="water-teaching__time-ends"><span><Joined values={[caption,start]}/></span><span>{end}</span></div>
    <div className="water-teaching__time-bands">
      {bands.map(({name,segments},i) => <div key={i} className="water-teaching__time-band">
        <strong>{name}</strong>
        <div className="water-teaching__time-track">
          {segments.map(({label,kind},j) => <div key={j} data-phase={kind ?? 'moving'}>{label}</div>)}
        </div>
      </div>)}
    </div>
  </div>
}

function EventSequence({labels}: {labels: ReactNode[]}) {
  return <ol className="water-teaching__sequence">
    {labels.map((label,i) => <li key={i}>{i > 0 && <span className="water-teaching__sequence-arrow" aria-hidden="true">→</span>}
      <span>{label}</span>
    </li>)}
  </ol>
}

function schematicTime() {
  return tr('Время · без масштаба','Time · not to scale')
}

function Details({items}: {items: Detail[]}) {
  return items.length > 0 && <dl className="problem-schematic__rows">
    {items.map(({label,value}) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>
}

function pairTerms(w: Water) {
  return (w.lesson.relations ?? []).flatMap(r => [[r.left,r.right],[r.right,r.left]] as const)
}

function stationary(w: Water, actor: Actor, stage: Stage) {
  return stage.docked || (w.river
    ? sameScalar(stage.rate,{op:'sub',left:'0',right:riverCurrent(w.scene,actor)})
    : zero(stage.rate))
}

function stopAfter(w: Water, stage: Stage) {
  if (stage.start.kind === 'afterPrevious') return w.time(stage)
  if (stage.start.kind !== 'time') return
  const addition = op(stage.start.minutes,'add')
  return addition && w.amount(addition.right,'min')
}

function berth(w: Water, sign: Direction) {
  return w.current ? sign === w.current.direction ? tr('Нижняя пристань','Downstream dock') : tr('Верхняя пристань','Upstream dock')
    : sign === 1 ? tr('Пункт Б','Point B') : tr('Пункт А','Point A')
}

function timingTerms(w: Water, stages: {first: Stage; back: Stage; finished?: Stage; stop?: Stage}) {
  const {first,back,finished,stop} = stages
  const outward = w.factTime(first,stop ?? back)
  const inward = w.factTime(back,finished)
  const whole = w.factTime(first,finished)
  const explicit = (fact: typeof outward) => fact && w.singleton(fact.id,fact.minutes,'min')
  const knownOut = explicit(outward), knownIn = explicit(inward), total = explicit(whole)
  if (knownOut && knownIn) return {knownOut,knownIn}
  if (total) return {total}
  const gap = outward && op(outward.minutes,'add')
  const knownGap = gap && w.amount(gap.right,'min')
  if (knownGap) return {gap:knownGap}
  for (const [left,right] of pairTerms(w)) {
    const difference = op(left,'sub')
    if (difference && op(difference.left,'div') && op(difference.right,'div')) {
      const delta = w.amount(right,'min')
      if (delta) return {gap:delta}
    }
    const combined = op(left,'add')
    const available = op(right,'sub')
    if (combined && available && op(combined.left,'div') && op(combined.right,'div')) {
      const wholeTime = w.amount(available.left,'min')
      if (wholeTime) return {total:wholeTime}
      const limits = op(available.left,'sub')
      const depart = limits && w.amount(limits.right,'min'), arrive = limits && w.amount(limits.left,'min')
      if (depart && arrive) return {clock:[depart,arrive] as const}
    }
  }
  // The distance question uses the already factored form 2(T−p)/(1/v₁+1/v₂).
  for (const [left,right] of pairTerms(w)) {
    const division = op(right,'div')
    const product = division && op(division.left,'mul')
    const available = product && sameScalar(product.left,'2') && op(product.right,'sub')
    if (stop && sameScalar(left,w.lesson.question.kind === 'parameter' ? {param:w.lesson.question.paramId} : '0') && available) {
      const total = w.amount(available.left,'min')
      if (total) return {total}
    }
  }
  return {}
}

function raftReading(w: Water, raft: Actor, finished?: Stage) {
  const fact = w.lesson.eventFacts?.find(f => f.kind === 'distanceAtStage' && f.stageId === finished?.id && f.actorId === raft.id)
  if (fact?.kind === 'distanceAtStage') return w.singleton(fact.id,fact.distance,w.units.quantity)
  for (const [,right] of pairTerms(w)) {
    const time = op(right,'sub'), drift = time && op(time.left,'div')
    if (drift && sameScalar(drift.right,riverCurrent(w.scene,raft))) {
      const distance = w.amount(drift.left)
      if (distance) return distance
    }
  }
}

/** An independently opened card has no catalogue ID. The verified generated
 * condition can still establish a single lake crossing and its return. */
function generatedLakeTrip(w: Water, boat: Actor, home: Landmark | undefined, turn: Landmark | undefined,
  first: Stage, back: Stage, stop: Stage | undefined, finished: Stage | undefined) {
  const {question} = w.lesson
  if (w.river || !w.premises.automatic || w.scene.actors.length !== 1 || w.scene.landmarks.length !== 2 ||
    (question.kind !== 'position' && question.kind !== 'distance') || question.actorId !== boat.id ||
    !home || !turn || home === turn || first.start.kind !== 'time' || w.direction(first.start.minutes,'min') !== 0 ||
    !finished || boat.stages.at(-1) !== finished || !stationary(w,boat,finished) || first.docked || back.docked) return false
  const reaches = (stage: Stage, mark: Landmark) => stage.start.kind === 'reaches' &&
    stage.start.actorId === boat.id && stage.start.markId === mark.id
  if (!reaches(stop ?? back,turn) || !reaches(finished,home) ||
    ![home,turn].every(mark => w.premises.has({kind:'landmark',markId:mark.id,field:'name'})) ||
    !w.rate(boat,first) || !w.rate(boat,back)) return false
  if (!stop) return true
  if (!w.time(back) || back.start.kind === 'reaches' || back.start.kind === 'distance') return false
  if (back.start.kind === 'afterPrevious') return w.direction(back.start.minutes,'min') === 1
  if (![turn.at,home.at,first.rate,back.start.minutes].every(w.disclosed)) return false
  const read = (term: Scalar, unit: string) => resolveQuantity(term,w.lesson.parameters,unit)
  const travel = read(turn.at,w.units.quantity).sub(read(home.at,w.units.quantity)).abs()
  const arrive = travel.mul(minutesPerPeriod(w.scene.period)).div(read(first.rate,w.units.rate).abs())
  return read(back.start.minutes,'min').cmp(arrive) > 0
}

function returnTrip(w: Water) {
  const boats = w.scene.actors.filter(a => a.glyph === 'boat')
  if (boats.length !== 1) return null
  const [boat] = boats, [first,...later] = boat.stages
  if (!first || first.start.kind !== 'time') return null
  const sense = w.direction(first.rate)
  if (!sense) return null
  const reverseIndex = later.findIndex(stage => !stationary(w,boat,stage) && w.direction(stage.rate) === -sense)
  if (reverseIndex < 0 || reverseIndex > 1) return null
  const back = later[reverseIndex], stop = reverseIndex === 1 ? later[0] : undefined
  if (stop && !stationary(w,boat,stop)) return null
  const outwardShore = w.shore(boat,first), returnShore = w.shore(boat,back)
  if (outwardShore !== undefined && outwardShore !== sense || returnShore !== undefined && returnShore !== -sense) return null
  const finished = later[reverseIndex+1]
  const home = w.point(boat.initial), turn = w.reach(stop ?? back)
  const displacement = turn && w.direction({op:'sub',left:turn.at,right:boat.initial},w.units.quantity)
  if (displacement !== undefined && displacement !== sense) return null
  if (!w.premises.catalogId && (displacement !== sense || !generatedLakeTrip(w,boat,home,turn,first,back,stop,finished))) return null
  const destination = w.mark(turn,berth(w,sense))
  const originMark = w.mark(home,berth(w,sense === 1 ? -1 : 1))
  const drawCoordinate = w.lesson.question.kind === 'position' && home !== undefined && zero(home.at) && sense === 1
  const throughOrigin = drawCoordinate && !finished &&
    /проходит исходную отметку без остановки|passes the starting mark without stopping/iu.test(w.premises.condition)
  const coordinates = !w.river && !drawCoordinate && [w.mark(home,originMark.name,true),w.mark(turn,destination.name,true)] as const
  const independentCoordinates = coordinates && coordinates[0].measure !== undefined && coordinates[1].measure !== undefined
  const [startMark,farMark] = independentCoordinates ? coordinates : [originMark,destination]
  const distance = independentCoordinates ? undefined : w.distance(home,turn,Boolean(w.premises.catalogId))
  if (!w.premises.catalogId && !independentCoordinates && !distance) return null
  const raft = w.scene.actors.find(a => a.glyph === 'raft' && sameScalar(a.initial,boat.initial))
  const drift = raft && raftReading(w,raft,finished)
  const delay = drift && w.time(first)
  const boatName = /яхт|yacht/iu.test(w.premises.condition) ? tr('Яхта','Yacht') : boat.name
  const stopDuration = stop && stopAfter(w,back)
  const restart = stop && back.start.kind === 'time' && w.time(back)
  const timing = timingTerms(w,{first,back,finished,stop})
  const routeLeg = (dir: Direction) => w.current
    ? dir === w.current?.direction ? tr('по течению','downstream') : tr('против течения','upstream')
    : undefined
  const outward = tr('Туда','Outward'), returning = tr('Обратно','Return')
  const caption = (label: string, dir: Direction) => [label,routeLeg(dir)].filter(Boolean).join(' · ')
  const outName = caption(outward,sense), backName = caption(returning,sense === 1 ? -1 : 1)
  const outRate = w.rate(boat,first), backRate = w.rate(boat,back)
  const timedStop = stopDuration && tr('Стоянка {{0}}','Stop {{0}}',stopDuration)
  const scheduledStop = restart && tr('Стоянка до {{0}} от старта','Wait until {{0}} after departure',restart)
  const pause = timedStop || scheduledStop
  const unknownDistance = !distance && !independentCoordinates
  const span = distance ?? (unknownDistance ? tr('s · длина каждого участка','s · distance of each leg') : undefined)
  if (!span && !independentCoordinates) return null
  const note = timing.gap && tr('Против течения на {{0}} дольше','Upstream takes {{0}} longer',timing.gap)
  const allTime = timing.total ? tr('Весь рейс · {{0}}','Trip duration including the stop · {{0}}',timing.total)
    : timing.clock ? timing.clock[0] + ' → ' + timing.clock[1] : undefined
  const turnPause: PlacePause | undefined = pause ? {
    text:destination.name + ' · ' + pause, side:sense === 1 ? 'right' : 'left',
  } : undefined
  const marks: [Mark,Mark] = sense === 1 ? [startMark,farMark] : [farMark,startMark]
  const routeLanes: Lane[] = [
    {direction:sense,label:outName,measure:[outRate,timing.knownOut].filter(Boolean).join(' · ')},
    {direction:sense === 1 ? -1 : 1,label:backName,measure:[backRate,timing.knownIn].filter(Boolean).join(' · ')},
  ]
  return <Panel water={w} kind={delay ? 'drift-return' : timing.knownIn ? 'measured-legs' : 'return-trip'}
    title={timing.knownIn ? tr('Расстояние и время переходов','Distance and time for each leg') : tr('Маршрут туда и обратно','Outward and return route')}>
    <WaterRoute marks={marks} distance={span} lanes={routeLanes} current={w.current} origin={drawCoordinate}
      throughOrigin={throughOrigin} pause={turnPause} language={w.language}/>
    {delay && raft
      ? <Timeline end={tr('Судно вернулось','Boat returns')} sharedEnd caption={schematicTime()}
        bands={[
          {name:raft.name,segments:[{label:tr('Путь {{0}}','Distance {{0}}',drift!)}]},
          {name:boatName,segments:[
            {label:tr('Задержка {{0}}','Delay {{0}}',delay),kind:'wait'},
            {label:<EventSequence labels={[outward,returning]}/>},
          ]},
        ]}/>
      : pause && allTime && <div className="water-teaching__voyage-time">
        <strong>{allTime}</strong>
        <EventSequence labels={[outward,tr('Стоянка','Stop'),returning]}/>
      </div>}
    {note && <p className="water-teaching__note">{note}</p>}
  </Panel>
}

function observationClock(w: Water, raft: Actor, boat: Actor) {
  const {question} = w.lesson
  if (question.kind !== 'separation' || !w.premises.automatic) return null
  const [launch] = raft.stages, [departure] = boat.stages
  if (launch.start.kind !== 'time' || departure.start.kind !== 'time' ||
    ![launch.start.minutes,departure.start.minutes,question.minutes].every(w.disclosed)) return null
  const minutes = (term: Scalar) => resolveQuantity(term,w.lesson.parameters,'min')
  if (minutes(launch.start.minutes).cmp(0) !== 0) return null
  const delay = w.time(departure)
  const observation = resolveStatementQuantity(w.lesson,question.minutes,'min')
  if (!delay || observation.status !== 'resolved') return null
  const moment = [
    {at:q(0),caption:tr('Старт плота','Raft leaves'),value:'0 ' + displayQuantityUnit('min')},
    {at:minutes(departure.start.minutes),caption:tr('Старт катера','Boat leaves'),value:delay},
    {at:minutes(question.minutes),caption:tr('Замер расстояния','Measure the gap'),value:observation.text},
  ].sort((a,b) => a.at.cmp(b.at))
  const labels = [...new Set(moment.map(event => event.at.toString()))].map(at => {
    const events = moment.filter(event => event.at.toString() === at)
    return <>{events.map(event => event.caption).join(' / ')} <strong>{[...new Set(events.map(event => event.value))].join(' = ')}</strong></>
  })
  return <div className="water-teaching__observation-clock">
    <strong>{tr('От отправления плота','Time since the raft left')}</strong>
    <EventSequence labels={labels}/>
  </div>
}

function encounter(w: Water) {
  const {question} = w.lesson
  if (question.kind !== 'firstCoincidence' && question.kind !== 'separation') return null
  const pair = [question.firstId,question.secondId].map(id => w.scene.actors.find(a => a.id === id))
  const rafts = pair.filter(actor => actor?.glyph === 'raft')
  if (!w.river || pair.some(a => !a) || rafts.length > 1) return null
  const lanes = pair.flatMap(actor => {
    if (!actor) return []
    const [stage] = actor.stages
    const dir = w.shore(actor,stage)
    return dir ? [{actor,stage,dir}] : []
  })
  const left = lanes.find(x => x.dir === 1), right = lanes.find(x => x.dir === -1)
  if (!left || !right) return null
  const leftMark = w.point(left.actor.initial), rightMark = w.point(right.actor.initial)
  const gap = w.direction({op:'sub',left:right.actor.initial,right:left.actor.initial},w.units.quantity)
  if (gap !== 1) return null
  const distance = w.distance(leftMark,rightMark)
  if (!distance) return null
  const raft = rafts[0]
  const other = raft === left.actor ? right.actor : left.actor
  const clock = raft && observationClock(w,raft,other)
  const label = (actor: Actor, stage: Stage) => {
    const departs = !clock && w.time(stage)
    const departure = departs ? tr('старт через {{0}}','leaves after {{0}}',departs)
      : !clock && rafts.length === 1 && actor.glyph === 'raft' ? tr('старт отсчёта','starts the clock') : undefined
    return [actor.name,w.rate(actor,stage),departure].filter(Boolean).join(' · ')
  }
  return <Panel water={w} kind="converging" title={tr('Движение от двух причалов','Approach from opposite docks')}>
    <WaterRoute current={w.current} distance={distance} language={w.language} lanes={[
      {direction:1,slot:'left',label:label(left.actor,left.stage)},
      {direction:-1,slot:'right',label:label(right.actor,right.stage)},
    ]} marks={[w.mark(leftMark,berth(w,-1)),w.mark(rightMark,berth(w,1))]}/>
    {clock || <p className="water-teaching__note">{question.kind === 'separation'
      ? tr('Искомое расстояние между участниками','Find the gap between them')
      : tr('Отправление навстречу друг другу','They travel toward each other')}</p>}
  </Panel>
}

function journeyComparison(w: Water) {
  if (w.scene.actors.length !== 2 || w.scene.actors.some(a => a.glyph !== 'boat' || a.stages.length !== 2 || a.length)) return null
  const [first,second] = w.scene.actors
  if (!sameScalar(first.initial,second.initial) || first.stages[0].start.kind !== 'time' ||
      second.stages[0].start.kind !== 'time' || !zero(first.stages[0].start.minutes)) return null
  const from = w.point(first.initial), to = w.reach(first.stages[1])
  const distance = w.distance(from,to)
  if (!distance) return null
  const delay = w.time(second.stages[0])
  const fact = w.factTime(first.stages[1],second.stages[1]) ?? w.factTime(second.stages[1],first.stages[1])
  const timedArrival = fact?.kind === 'elapsed' && zero(fact.minutes)
  const compared = pairTerms(w).find(([left,right]) => {
    const durations = op(left,'sub')
    return durations && op(durations.left,'div') && op(durations.right,'div') && w.amount(right,'min')
  })
  const comparisonDelay = compared && w.amount(compared[1],'min')
  const sameArrival = delay && (timedArrival || comparisonDelay === delay)
  const fasterBy = w.param('difference') ?? w.param('g')
  const fasterLabel = w.river
    ? tr('Береговая скорость второго больше на','Second vessel’s shore speed is higher by')
    : tr('Скорость второго больше на','Second vessel is faster by')
  const details = fasterBy ? [{label:fasterLabel,value:fasterBy}] : []
  const start = w.mark(from,'').name, finish = w.mark(to,'').name
  const sharedRoute = start && finish ? start + ' → ' + finish : undefined
  const route = <p className="water-teaching__shared-route"><strong>{tr('Общий маршрут','Shared route')}</strong> ·
    {' '}<Joined values={[sharedRoute,distance]}/>
  </p>
  const underway = {label:tr('В пути','Under way')}
  if (sameArrival) {
    return <Panel water={w} kind="same-arrival" title={tr('Отправление и прибытие','Departures and arrival')}>
      {route}
      <Timeline sharedEnd caption={schematicTime()} start={tr('Старт первого','First departure')}
        end={tr('Одновременное прибытие','Simultaneous arrival')}
        bands={[
          {name:first.name,segments:[underway]},
          {name:second.name,segments:[{label:tr('Задержка {{0}}','Delay {{0}}',delay),kind:'wait'},underway]},
        ]}/>
      <Details items={details}/>
    </Panel>
  }
  const saving = fact && w.singleton(fact.id,fact.minutes,'min') || comparisonDelay
  if (!saving || !zero(second.stages[0].start.minutes)) return null
  return <Panel water={w} kind="duration-comparison" title={tr('Длительности двух рейсов','Duration of each trip')}>
    {route}
    <Timeline caption={schematicTime()} start={tr('Начало каждого рейса','Start of each trip')} bands={[
      {name:first.name,segments:[underway]},
      {name:second.name,segments:[underway,{label:tr('Разница {{0}}','Difference {{0}}',saving),kind:'gap'}]},
    ]}/>
    <Details items={details}/>
  </Panel>
}

function bargeComparison(w: Water) {
  const [first,second] = w.scene.actors
  if (w.river || !first || first.glyph !== 'boat') return null
  const returning = second ?? first
  if (returning.glyph !== 'boat' || !returning.stages[0]) return null
  const stopIndex = returning.stages.findIndex((stage,i) => i > 0 && i < returning.stages.length - 1 && stationary(w,returning,stage))
  if (stopIndex < 0) return null
  const duration = stopAfter(w,returning.stages[stopIndex + 1])
  const faster = w.param('difference') ?? w.param('g')
  const distance = w.distance(w.point(first.initial),w.reach(first.stages[1] ?? first.stages[0]))
  if (!duration || !faster || !distance) return null
  const boundComparison = w.lesson.eventFacts?.some(f => f.kind === 'elapsed' &&
    f.fromStageId === returning.stages[stopIndex-1].id && op(f.minutes,'div'))
  const comparable = pairTerms(w).some(([left,right]) => {
    const a = op(left,'div'), b = op(right,'add'), leg = b && op(b.left,'div')
    return a && b && leg && sameScalar(a.left,leg.left) && w.amount(b.right,'min') === duration
  })
  if (!boundComparison && !comparable) return null
  const island = w.reach(returning.stages[stopIndex])
  const stop = island ? w.mark(island,tr('Остров','Island')).name + ' · ' + duration : tr('Стоянка {{0}}','Stop {{0}}',duration)
  return <Panel water={w} kind="equal-durations" title={tr('Равное время на путь туда и обратно','Equal outward and return durations')}>
    <Timeline sharedEnd caption={schematicTime()} start={tr('Начало каждого пути','Start of each trip')} end={tr('Равная длительность','Same duration')}
      bands={[
        {name:tr('Туда','Outward'),segments:[{label:distance}]},
        {name:tr('Обратно','Return'),segments:[{label:<EventSequence labels={[
          island ? tr('½ пути','Halfway') : tr('Ход','Travel'),
          stop,
          island ? tr('½ пути','Halfway') : tr('Ход','Travel'),
        ]}/>}]},
      ]}/>
    <Details items={[{label:tr('Скорость обратно выше на','Return speed is higher by'),value:faster}]}/>
  </Panel>
}

function mixedJourney(w: Water) {
  const [actor] = w.scene.actors
  if (w.river || w.scene.actors.length !== 1 || actor.glyph !== 'marker' || actor.stages.length < 2 ||
    !/яхт|yacht/iu.test(w.premises.condition) || !/самол[её]т|plane/iu.test(w.premises.condition)) return null
  const [out,back] = actor.stages, outward = w.rate(actor,out), returning = w.rate(actor,back)
  if (!outward || !returning || w.direction(out.rate) !== 1 || w.direction(back.rate) !== -1) return null
  return <Panel water={w} kind="equal-legs" title={tr('Одинаковое расстояние туда и обратно','Equal outward and return distances')}>
    <WaterRoute language={w.language} marks={[{name:tr('Старт и финиш','Start and finish')},{name:tr('Другой берег','Opposite shore')}]}
      distance={tr('s · длина каждого участка','s · distance of each leg')}
      lanes={[
        {direction:1,label:tr('Туда · яхта','Outward · yacht'),measure:outward},
        {direction:-1,label:tr('Обратно · самолёт','Return · plane'),measure:returning},
      ]}/>
  </Panel>
}

function seasonalRatios(w: Water) {
  if (!w.river) return null
  const spring = w.param('springRatio') ?? w.param('spring')
  const summer = w.param('summerRatio') ?? w.param('summer')
  const drop = w.param('drop') ?? w.param('g')
  if (!spring || !summer || !drop || !w.lesson.relations?.length) return null
  return <Panel water={w} kind="seasonal-ratios" title={tr('Два опыта с одним катером','Two trials with the same boat')} geometric={false}>
    <table className="problem-schematic__observations water-teaching__ratios">
      <thead><tr><th scope="col">{tr('Опыт','Trial')}</th><th scope="col">{tr('По течению ÷ против течения','Downstream ÷ upstream')}</th></tr></thead>
      <tbody>
        <tr><th scope="row">{tr('Весна','Spring')}</th><td>{spring}</td></tr>
        <tr><th scope="row">{tr('Лето','Summer')}</th><td>{summer}</td></tr>
      </tbody>
    </table>
    <p className="water-teaching__note">{tr('Собственная скорость одинакова','Same still-water speed')}</p>
    <Details items={[{label:tr('Течение весной − течение летом','Spring current speed − summer current speed'),value:drop}]}/>
  </Panel>
}

function cargoComparison(w: Water) {
  const [one,two] = w.scene.actors
  const before = w.param('before'), after = w.param('after'), elapsed = w.param('elapsed') ?? w.param('mins')
  if (w.river || w.scene.actors.length !== 2 || one.glyph !== 'boat' || two.glyph !== 'boat' ||
    one.length === undefined || two.length === undefined || !before || !after || !elapsed) return null
  const length = (actor: Actor) => actor.length !== undefined && w.amount(actor.length)
  if (!w.disclosed(one.initial) || !w.disclosed(two.initial)) return null
  const initial = (actor: Actor) => resolveQuantity(actor.initial,w.lesson.parameters,w.units.quantity)
  const [lead,fast] = initial(one).cmp(initial(two)) > 0 ? [one,two] : [two,one]
  const a = length(lead), b = length(fast)
  if (!a || !b) return null
  const hull = (actor: Actor, size: string) => <div className="water-teaching__hull">
    <strong>{actor.name}</strong>
    <svg viewBox="0 0 100 14" preserveAspectRatio="none" aria-hidden="true">
      <path vectorEffect="non-scaling-stroke" d="M1 2H99L90 12H1Z"/>
    </svg>
    <span>{size}</span>
  </div>
  const gap = (value: string, label: string) => <div className="water-teaching__vessel-gap" aria-label={label}>
    <span>{value}</span><i aria-hidden="true"/>
  </div>
  return <Panel water={w} kind="cargo-passing" title={tr('Параллельные курсы','Parallel courses')}>
    <div className="water-teaching__cargo">
      <p>{tr('До обгона','Before passing')} →</p>
      <div>
        {hull(fast,b)}
        {gap(before,tr('{{0}} (нос) — {{1}} (корма)','{{0}} bow to {{1}} stern',fast.name,lead.name))}
        {hull(lead,a)}
      </div>
      <p>{tr('Через {{0}}','After {{0}}',elapsed)} →</p>
      <div>
        {hull(lead,a)}
        {gap(after,tr('{{0}} (корма) — {{1}} (нос)','{{0}} stern to {{1}} bow',fast.name,lead.name))}
        {hull(fast,b)}
      </div>
      <p className="water-teaching__note">{tr('Корма слева, нос справа','Stern at left, bow at right')}</p>
    </div>
  </Panel>
}

export function WaterTeachingDiagram(props: TeachingDiagramProps): ReactElement | null {
  const generatedLake = props.premises.automatic && props.lesson.scene.environment === 'lake'
  if ((!props.premises.catalogId && !generatedLake) || props.lesson.observations?.length ||
    props.lesson.scene.actors.some(actor => actor.stages.some(stage => stage.graph))) return null
  const used = new Set(props.premises.usedParameters)
  let drawing: ReactElement | null = null
  try {
    drawing = withAppLocale(props.language, () => {
      const w = context(props)
      if (!w.premises.catalogId) return returnTrip(w)
      return cargoComparison(w) ?? seasonalRatios(w) ?? mixedJourney(w) ?? encounter(w) ??
        journeyComparison(w) ?? bargeComparison(w) ?? returnTrip(w)
    })
    return drawing
  } catch (error) {
    if (error instanceof DomainError || error instanceof RangeError) return null
    throw error
  } finally {
    if (!drawing) for (const id of props.premises.usedParameters) {
      if (!used.has(id)) props.premises.usedParameters.delete(id)
    }
  }
}
