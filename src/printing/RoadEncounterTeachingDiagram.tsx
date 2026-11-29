import type { CSSProperties, ReactNode } from 'react'
import { resolveStatementQuantity, statementDirection } from '../content/statementNodes'
import { minutesPerPeriod, parameterIds, sameScalar, type Actor, type Lesson, type Scalar, type Stage } from '../domain/model'
import { q } from '../domain/rational'
import { resolveQuantity, sceneUnits } from '../domain/units'
import type { AppLocale } from '../i18n/locale'
import type { TeachingDiagramProps } from './teachingDiagramTypes'
import './roadEncounterTeachingDiagram.css'

type RoadDirection = -1 | 1
type Point = { name: string; note?: string }
type Lane = { id: string; label: string; from: number; to: number; note?: string }
type Span = { from: number; to: number; value: string }
type SnapshotRider = { actor: Actor; point: string; action: string; rate: string; coordinate?: string }

function localized(language: AppLocale, ru: string, en: string) {
  return language === 'ru' ? ru : en
}

function known(lesson: Lesson, value: Scalar, unit: string) {
  if (parameterIds(value).every(id => lesson.parameters.some(parameter => parameter.id === id && parameter.given)))
    return resolveQuantity(value, lesson.parameters, unit)
}

function exactStartsAtZero(stage: Stage) {
  return stage.start.kind === 'time' && typeof stage.start.minutes === 'string' && q(stage.start.minutes).cmp(0) === 0
}

function visibleRate({lesson, premises}: TeachingDiagramProps, actor: Actor) {
  const [stage] = actor.stages
  if (!stage) return
  const ref = {kind:'stage',actorId:actor.id,stageId:stage.id,field:'rate'} as const
  const unit = sceneUnits(lesson.scene).rate
  return premises.quantity(stage.rate,unit,{...ref,absolute:true},true) ?? premises.quantity(stage.rate,unit,ref,true)
}

function visibleParameter({premises}: TeachingDiagramProps, id: string) {
  return premises.valueOf({kind:'parameter',paramId:id,field:'value'})
}

function visibleDelay({lesson,premises}: TeachingDiagramProps, actor: Actor) {
  const [stage] = actor.stages
  if (stage?.start.kind !== 'time') return
  const elapsed = known(lesson,stage.start.minutes,'min')
  if (elapsed?.cmp(0) !== 1) return
  return premises.quantity(stage.start.minutes,'min',{kind:'stage',actorId:actor.id,stageId:stage.id,field:'start'})
}

function location(index: number, count: number) {
  return (index + .5) * 100 / count
}

function spanStyle(from: number, to: number, count: number) {
  const start = location(Math.min(from,to),count)
  const end = location(Math.max(from,to),count)
  return {'--road-from':start + '%','--road-width':end - start + '%'} as CSSProperties
}

function Strip({points, lanes, spans = [], language}: {
  points: Point[]; lanes: Lane[]; spans?: Span[]; language: AppLocale
}) {
  const count = points.length
  return <div className="paper-road-strip" style={{'--road-points':count} as CSSProperties}>
    {spans.map(({from,to,value}) => <div className="paper-road-span" key={from + ':' + to} data-road-span={from + ':' + to}
      aria-label={points[from].name + '–' + points[to].name + ' · ' + value}>
      <span className="paper-road-bracket" style={spanStyle(from,to,count)} aria-hidden="true"/>
      <strong style={spanStyle(from,to,count)}>{value}</strong>
    </div>)}
    <div className="paper-road-points">
      <div className="paper-road-baseline" style={spanStyle(0,count-1,count)} aria-hidden="true"/>
      {points.map(({name,note},i) => <div className="paper-road-point" key={i}>
        <span className="paper-road-tick" aria-hidden="true"/>
        <strong>{name}</strong>
        {note && <span>{note}</span>}
      </div>)}
    </div>
    <div className="paper-road-lanes">
      {lanes.map(({id,label,note,from,to}) => <div className="paper-road-lane" key={id}>
        <div className="paper-road-shaft" style={spanStyle(from,to,count)} data-direction={from < to ? 'right' : 'left'}
          role="img" aria-label={localized(language,'Направление','Direction') + ' ' + points[from].name + ' → ' + points[to].name}/>
        <div className="paper-road-lane-label">{label}{note && <span> · {note}</span>}</div>
      </div>)}
    </div>
  </div>
}

function Figure({caption, kind, scaled = false, language, children}: {
  caption: string; kind: string; scaled?: boolean; language: AppLocale; children: ReactNode
}) {
  return <figure className="problem-schematic teaching-diagram paper-road-figure" data-schematic="road" data-road-diagram={kind}>
    <figcaption>{caption}{!scaled && localized(language,' · без масштаба',' · not to scale')}</figcaption>
    {children}
  </figure>
}

function subject(actor: Actor, value?: string) {
  return value ? actor.name + ' · ' + value : actor.name
}

function Snapshot({riders,direction,language,distance}: {
  riders: SnapshotRider[]; direction: RoadDirection; language: AppLocale; distance?: ReactNode
}) {
  return <>
    <div className="paper-road-snapshot">
      {riders.map(({actor,point,action,rate,coordinate}) => <div key={actor.id} className="paper-road-snapshot-person">
        <span>{actor.name} · {action}</span>
        <div className="paper-road-snapshot-motion">
          <span className="paper-road-snapshot-arrow" data-direction={direction > 0 ? 'right' : 'left'} role="img"
            aria-label={localized(language,direction > 0 ? 'Движение вправо' : 'Движение влево',direction > 0 ? 'Moves right' : 'Moves left')}/>
          <strong>{rate}</strong>
        </div>
        <span className="paper-road-snapshot-mark"><strong>{point}</strong>{coordinate && <span> · {coordinate}</span>}</span>
      </div>)}
    </div>
    {distance && <div className="paper-road-snapshot-distance">{distance}</div>}
  </>
}

/** These are the two riders' positions at the exact event given in the condition. */
function pursuitSnapshot(props: TeachingDiagramProps) {
  const {lesson,premises,language} = props
  const {scene,question} = lesson
  if (question.kind !== 'catch' || scene.actors.length !== 2) return null
  const leader = scene.actors.find(actor => actor.id === question.firstId)
  const follower = scene.actors.find(actor => actor.id === question.secondId)
  if (!leader || !follower || leader.stages.length !== 1 || follower.stages.length !== 1) return null
  const [lead] = leader.stages
  const [chase] = follower.stages
  if (!exactStartsAtZero(lead) || chase.start.kind !== 'reaches' || chase.start.actorId !== leader.id ||
      chase.id !== question.afterStageId || leader.trialId !== follower.trialId ||
      !sameScalar(leader.initial,follower.initial) ||
      !premises.has({kind:'stage',actorId:follower.id,stageId:chase.id,field:'start'})) return null
  const markId = chase.start.markId
  const start = scene.landmarks.find(mark => sameScalar(mark.at,leader.initial))
  const target = scene.landmarks.find(mark => mark.id === markId)
  if (!start || !target ||
      !premises.has({kind:'landmark',markId:start.id,field:'name'}) ||
      !premises.has({kind:'landmark',markId:target.id,field:'name'})) return null
  const units = sceneUnits(scene)
  const direction = statementDirection(lesson,lead.rate,units.rate)
  const from = known(lesson,start.at,units.quantity)
  const to = known(lesson,target.at,units.quantity)
  if (!direction || !from || !to || to.cmp(from) !== direction ||
      statementDirection(lesson,chase.rate,units.rate) !== direction) return null
  const startSpeed = visibleRate(props,follower)
  const leaderSpeed = visibleRate(props,leader)
  const endValue = premises.quantity(target.at,units.quantity,{kind:'landmark',markId:target.id,field:'coordinate'})
  const startValue = premises.quantity(start.at,units.quantity,{kind:'landmark',markId:start.id,field:'coordinate'})
  if (!startSpeed || !leaderSpeed || !endValue || (from.cmp(0) !== 0 && !startValue)) return null
  const gap = from.cmp(0) === 0 && direction === 1 ? <>{start.label}–{target.label} · <strong>{endValue}</strong></> : undefined
  const riders = [
    {actor:follower,point:start.label,action:localized(language,'стартует','sets off'),rate:startSpeed,coordinate:startValue},
    {actor:leader,point:target.label,action:localized(language,'достигает отметки','reaches the mark'),rate:leaderSpeed,coordinate:gap ? undefined : endValue},
  ]
  if (direction < 0) riders.reverse()
  return <Figure kind="pursuit-release" language={language} caption={localized(language,'В момент старта второго','At the second rider’s departure')}>
    <Snapshot riders={riders} direction={direction} language={language} distance={gap}/>
  </Figure>
}

const sameRoadStarts = [
  ['Набережная','Waterfront'],
  ['Сортировочный пункт','Sorting centre'],
  ['Депо','Depot'],
  ['Контрольный пункт','Checkpoint'],
  ['Въезд на просеку','Forest track entrance'],
] as const

function delayedPursuit(props: TeachingDiagramProps, id: string) {
  const {lesson,language} = props
  const index = Number(id.slice(-2)) - 1
  const names = sameRoadStarts[index]
  const [first,second] = lesson.scene.actors
  if (!names || !first || !second || !sameScalar(first.initial,second.initial)) return null
  const firstSpeed = visibleRate(props,first)
  const secondSpeed = visibleRate(props,second)
  const delay = visibleDelay(props,second)
  if (!firstSpeed || !delay) return null
  const unit = sceneUnits(lesson.scene).rate
  const firstDirection = statementDirection(lesson,first.stages[0].rate,unit)
  const secondDirection = statementDirection(lesson,second.stages[0].rate,unit)
  if (firstDirection !== 1 || (secondDirection !== undefined && secondDirection !== 1)) return null
  const initial = localized(language,names[0],names[1])
  const late = localized(language,'Старт на ' + delay + ' позже','Starts ' + delay + ' later')
  if (index === 0) {
    if (!secondSpeed) return null
    const riders = [
      {actor:second,point:initial,action:localized(language,'стартует','sets off'),rate:secondSpeed},
      {actor:first,point:localized(language,'Положение первого','First rider’s position'),action:localized(language,'уже в пути','already riding'),rate:firstSpeed},
    ]
    return <Figure kind="pursuit-head-start" language={language} caption={localized(language,'В момент старта второго','At the second departure')}>
      <Snapshot language={language} riders={riders} direction={1} distance={localized(language,
        'Путь первого за ' + delay,'Distance covered by the first rider in ' + delay)}/>
    </Figure>
  }
  const afterStart = visibleParameter(props,'catchAfterMinutes')
  if (!afterStart) return null
  return <Figure kind="pursuit-shared-road" language={language} caption={localized(language,'Один маршрут до встречи','Same route to the meeting point')}>
    <Strip language={language} points={[
      {name:initial}, {name:localized(language,'Встреча','Meeting'),note:localized(language,'Через ' + afterStart + ' после второго старта',afterStart + ' after the second start')},
    ]} lanes={[
      {id:first.id,label:subject(first,firstSpeed),from:0,to:1},
      {id:second.id,label:subject(second,secondSpeed),note:late,from:0,to:1},
    ]}/>
  </Figure>
}

type OpposingFacts = {
  ends: 'starts' | 'towns' | 'station-mill' | 'depots' | 'bases'
  segment?: 'from-a' | 'from-b'
  time?: 'elapsed' | 't' | 'meeting' | 'meetAfterMinutes'
  lateSnapshot?: boolean
}

function opposingFacts(id: string): OpposingFacts | undefined {
  if (id.startsWith('ege-road-opposite-delay-')) return {
    ends:id.endsWith('04') ? 'depots' : id.endsWith('05') ? 'bases' : 'starts',
    time:id.endsWith('01') ? undefined : 'meetAfterMinutes',
  }
  if (id === 'road-courier-rider-duration') return {ends:'station-mill', time:'meeting'}
  if (id === 'fipi-mr2026-basic-20.3') return {ends:'towns', segment:'from-b', time:'elapsed'}
  if (id === 'fipi-mr2026-basic-20.4') return {ends:'towns',lateSnapshot:true}
  if (id === 'exercise-opposing-cars') return {ends:'starts'}
  if (id.startsWith('exercise-meeting-speed-')) return {ends:'towns',segment:'from-b',time:'t'}
  if (id.startsWith('exercise-meeting-position-')) return {ends:'towns'}
  if (id.startsWith('exercise-delayed-meeting-speed-')) return {ends:'towns',segment:'from-a'}
}

function namedStarts({lesson,language}: TeachingDiagramProps, ends: OpposingFacts['ends']): [string,string] {
  const choose = (ru: string,en: string) => localized(language,ru,en)
  if (ends === 'towns') return [choose('А','A'),choose('Б','B')]
  if (ends === 'station-mill') return [
    lesson.scene.landmarks[0]?.label ?? choose('Станция','Station'),
    lesson.scene.landmarks[1]?.label ?? choose('Мельница','Mill'),
  ]
  if (ends === 'depots') return [choose('Первое депо','First depot'),choose('Второе депо','Second depot')]
  if (ends === 'bases') return [choose('Первая база','First base'),choose('Вторая база','Second base')]
  return [choose('Первый старт','First start'),choose('Второй старт','Second start')]
}

function headOn(props: TeachingDiagramProps, facts: OpposingFacts) {
  const {lesson,premises,language} = props
  const {scene} = lesson
  const [first,second] = scene.actors
  const units = sceneUnits(scene)
  const [a,b] = [first,second].map(actor => known(lesson,actor.initial,units.quantity))
  if (!a || !b || a.cmp(b) !== -1) return null
  const aSign = statementDirection(lesson,first.stages[0].rate,units.rate)
  const bSign = statementDirection(lesson,second.stages[0].rate,units.rate)
  // The verified problem establishes direction for an unknown speed. A known
  // sign still has to agree with the approach drawn here.
  if ((aSign !== undefined && aSign !== 1) || (bSign !== undefined && bSign !== -1)) return null
  const span = a.cmp(0) === 0 && sameScalar(second.initial,scene.extent)
    ? premises.quantity(scene.extent,units.quantity,{kind:'scene',field:'extent'}) : undefined
  if (!span && facts.ends !== 'station-mill') return null
  const [left,right] = namedStarts(props,facts.ends)
  const delay = visibleDelay(props,second)
  const observedTime = facts.time && visibleParameter(props,facts.time)
  const fromA = facts.segment === 'from-a' ? visibleParameter(props,'s') : undefined
  const fromB = facts.segment === 'from-b' ? visibleParameter(props,'fromB') ?? visibleParameter(props,'s') : undefined
  const timeNote = observedTime && (facts.time === 'meetAfterMinutes'
    ? localized(language,'Через ' + observedTime + ' после второго старта',observedTime + ' after the second start')
    : localized(language,'Через ' + observedTime + ' после старта',observedTime + ' after setting off'))
  const late = delay && localized(language,'Старт на ' + delay + ' позже','Starts ' + delay + ' later')
  const firstSpeed = visibleRate(props,first)
  const secondSpeed = visibleRate(props,second)
  const atSecondStart = facts.lateSnapshot && delay && firstSpeed && secondSpeed
  const secondStart = second.stages[0].start
  if (atSecondStart && secondStart.kind === 'time') {
    const velocity = known(lesson,first.stages[0].rate,units.rate)
    const wait = known(lesson,secondStart.minutes,'min')
    if (!velocity || !wait || velocity.mul(wait).div(minutesPerPeriod(scene.period)).cmp(b.sub(a)) >= 0) return null
  }
  const spans: Span[] = [
    ...(span ? [{from:0,to:2,value:span}] : []),
    ...(fromA ? [{from:0,to:1,value:fromA}] : []),
    ...(fromB && facts.time === 't' ? [{from:0,to:1,value:localized(language,'? км','? km')}] : []),
    ...(fromB ? [{from:1,to:2,value:fromB}] : []),
  ]
  const namedMiddle = atSecondStart ? localized(language,'Первая машина','First car') : localized(language,'Встреча','Meeting')
  const fullJourney = facts.ends === 'station-mill'
  const lead = fullJourney && visibleParameter(props,'lead')
  return <Figure kind={atSecondStart ? 'opposite-late-start' : 'opposite-approach'} language={language}
    caption={atSecondStart ? localized(language,'В момент выезда второй машины','At the second car’s departure') : localized(language,'Встречное движение','Travelling towards each other')}>
    <Strip language={language} points={[
      {name:left}, {name:namedMiddle,note:atSecondStart ? localized(language,'Через ' + delay + ' после выезда из ' + left,delay + ' after leaving ' + left) : timeNote || undefined},
      {name:right},
    ]} spans={spans} lanes={[
      {id:first.id,label:subject(first,firstSpeed),from:atSecondStart ? 1 : 0,to:atSecondStart || fullJourney ? 2 : 1},
      {id:second.id,label:subject(second,secondSpeed),note:atSecondStart ? localized(language,'Выезжает из ' + right,'Sets off from ' + right) : late,from:2,to:fullJourney ? 0 : 1},
    ]}/>
    {lead && <p className="paper-road-note">{localized(language,'Курьер прибывает на ' + lead + ' раньше','The driver arrives ' + lead + ' earlier')}</p>}
  </Figure>
}

function advantage(a: Actor, b: Actor) {
  const sum = a.stages[0].rate
  if (typeof sum === 'string' || !('op' in sum) || sum.op !== 'add') return
  if (sameScalar(sum.left,b.stages[0].rate)) return sum.right
  if (sameScalar(sum.right,b.stages[0].rate)) return sum.left
}

function givenQuestionQuantity({lesson,premises}: TeachingDiagramProps, scalar: Scalar, unit: string) {
  const amount = premises.quantity(scalar,unit)
  if (amount || !premises.automatic) return amount
  const resolved = resolveStatementQuantity(lesson,scalar,unit)
  if (resolved.status === 'resolved' && premises.condition.includes(resolved.text)) return resolved.text
}

function walkingGap(props: TeachingDiagramProps, id: string) {
  const {lesson,premises,language} = props
  const {question,scene} = lesson
  const [first,second] = scene.actors
  if (!sameScalar(first.initial,second.initial) || !first.stages.every(exactStartsAtZero) || !second.stages.every(exactStartsAtZero)) return null
  const firstAdvantage = advantage(first,second)
  const secondAdvantage = advantage(second,first)
  if (!!firstAdvantage === !!secondAdvantage) return null
  const [faster,slower,difference] = firstAdvantage ? [first,second,firstAdvantage] : [second,first,secondAdvantage!]
  const units = sceneUnits(scene)
  const gain = premises.quantity(difference,units.rate)
  const direction = statementDirection(lesson,slower.stages[0].rate,units.rate)
  if (!gain || direction === -1 || direction === 0 || known(lesson,difference,units.rate)?.cmp(0) !== 1) return null
  const gap = question.kind === 'firstCoincidence' && question.separation
    ? givenQuestionQuantity(props,question.separation,units.quantity) : visibleParameter(props,'metres')
  if (!gap) return null
  const point = id === 'road-walking-gap' ? scene.landmarks[0]?.label : undefined
  const fastNote = localized(language,'На ' + gain + ' быстрее',gain + ' faster')
  return <Figure kind="same-direction-gap" language={language} caption={localized(language,'Из одной точки в одном направлении','Same start and direction')}>
    <Strip language={language} points={[
      {name:point ?? localized(language,'Общий старт','Shared start')},
      {name:slower.name},{name:faster.name},
    ]} spans={[{from:1,to:2,value:gap}]} lanes={[
      {id:slower.id,label:slower.name,from:0,to:1},
      {id:faster.id,label:faster.name,note:fastNote,from:0,to:2},
    ]}/>
  </Figure>
}

function afterOvertake(props: TeachingDiagramProps, id: string) {
  const {lesson,language} = props
  const {question,scene} = lesson
  const [first,second] = scene.actors
  if (!sameScalar(first.initial,second.initial) || !first.stages.every(exactStartsAtZero) || !second.stages.every(exactStartsAtZero)) return null
  const unit = sceneUnits(scene).rate
  if ([first,second].some(actor => statementDirection(lesson,actor.stages[0].rate,unit) !== 1)) return null
  const fast = known(lesson,first.stages[0].rate,unit)
  const slow = known(lesson,second.stages[0].rate,unit)
  const firstSpeed = visibleRate(props,first)
  const secondSpeed = visibleRate(props,second)
  const elapsed = question.kind === 'separation' ? givenQuestionQuantity(props,question.minutes,'min') : visibleParameter(props,'mins')
  if (!firstSpeed || !secondSpeed || !fast || !slow || fast.cmp(slow) !== 1) return null
  const start = id === 'road-gap-after-pass'
    ? localized(language,'Дорожный знак · момент обгона','Road sign · moment of overtaking')
    : localized(language,'Момент обгона','Moment of overtaking')
  return <Figure kind="overtake-separation" language={language} caption={localized(language,'После обгона','After the overtake')}>
    <Strip language={language} points={[
      {name:start}, {name:second.name}, {name:first.name},
    ]} lanes={[
      {id:first.id,label:subject(first,firstSpeed),from:0,to:2},
      {id:second.id,label:subject(second,secondSpeed),from:0,to:1},
    ]}/>
    {elapsed && <p className="paper-road-note">{localized(language,'От момента обгона прошло ' + elapsed,elapsed + ' since the overtake')}</p>}
  </Figure>
}

function accelerationData(props: TeachingDiagramProps, braking: boolean) {
  const {lesson,language} = props
  const ids = braking ? ['initial','brake','metres'] : ['acc','v']
  const rows = lesson.parameters.filter(parameter => ids.includes(parameter.id)).flatMap(parameter => {
    const value = visibleParameter(props,parameter.id)
    return value ? [{id:parameter.id,label:parameter.label,value}] : []
  })
  if (rows.length !== ids.length) return null
  return <Figure kind="acceleration-givens" language={language} scaled caption={braking
    ? localized(language,'Данные о торможении','Braking data') : localized(language,'Данные о разгоне','Acceleration data')}>
    <dl className="problem-schematic__rows">
      {rows.map(({id,label,value}) => <div key={id}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
  </Figure>
}

export function RoadEncounterTeachingDiagram(props: TeachingDiagramProps) {
  const {lesson,premises} = props
  const id = premises.catalogId
  if (id === 'exercise-acceleration-distance' || id === 'exercise-braking-time') return accelerationData(props,id === 'exercise-braking-time')
  if (lesson.scene.actors.length !== 2 || lesson.scene.actors.some(actor => !actor.stages.length || actor.trialId !== undefined)) return null
  if (lesson.question.kind === 'catch') {
    const snapshot = pursuitSnapshot(props)
    if (snapshot) return snapshot
  }
  if (!id) return null
  if (id.startsWith('ege-road-delayed-catch-')) return delayedPursuit(props,id)
  if (id === 'road-walking-gap' || id === 'exercise-walking-gap') return walkingGap(props,id)
  if (id === 'road-gap-after-pass' || id === 'exercise-cars-after-passing') return afterOvertake(props,id)
  const opposing = opposingFacts(id)
  return opposing ? headOn(props,opposing) : null
}
