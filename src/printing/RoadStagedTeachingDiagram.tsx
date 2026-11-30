import type { ReactElement } from 'react'
import { statementDirection } from '../content/statementNodes'
import { minutesPerPeriod, sameScalar, type Actor, type Landmark, type Scalar, type Stage } from '../domain/model'
import { q } from '../domain/rational'
import { resolveQuantity, sameGivenQuantity, sceneUnits, unitConversion } from '../domain/units'
import { tr } from '../i18n/messages'
import { intervalPlacement, qualitativeOffset, type IntervalPlacement } from './roadIntervalPlacement'
import type { TeachingDiagramProps } from './teachingDiagramTypes'
import './roadStagedTeachingDiagram.css'

type Anchor = {label:string; detail?:string; open?:boolean}
type Span = {from:number; to:number; label:string}
type Lane = {from:number; to:number; label:string; drawnPortion?:number; pauseAt?:number; tone?:'dashed'; broken?:boolean}

const walkerLabels = {
  'practice-encounter-ridge': [['Лагерь','Camp'],['Перевал','Mountain pass']],
  'practice-encounter-lighthouse': [['Пристань','Pier'],['Маяк','Lighthouse']],
  'practice-encounter-lookout-stop': [['Станция','Station'],['Смотровая площадка','Lookout']],
  'exercise-walk-to-woods-1': [['Дом','Home'],['Опушка','Edge of the woods']],
  'exercise-walk-to-woods-2': [['Дом','Home'],['Опушка','Edge of the woods']],
  'exercise-walk-to-woods-3': [['Дом','Home'],['Опушка','Edge of the woods']],
} as const
type WalkerId = keyof typeof walkerLabels

function reference(id:string): Scalar {
  return {param:id}
}

function isZero(scalar:Scalar) {
  return typeof scalar === 'string' && q(scalar).cmp(0) === 0
}

function beginsNow(stage:Stage) {
  return stage.start.kind === 'time' && isZero(stage.start.minutes)
}

function reached(stage:Stage | undefined, actor:Actor, mark:Landmark) {
  return stage?.start.kind === 'reaches' && stage.start.actorId === actor.id && stage.start.markId === mark.id
}

function sameRateReturn(out:Stage, back:Stage) {
  return sameScalar(back.rate,{op:'sub',left:'0',right:out.rate})
}

function value(props:TeachingDiagramProps, paramId:string) {
  const parameter = props.lesson.parameters.find(p => p.id === paramId)
  return parameter?.given ? props.premises.valueOf({kind:'parameter',paramId,field:'value'}) : undefined
}

function rate(props:TeachingDiagramProps, actor:Actor, stage:Stage) {
  const {rate} = sceneUnits(props.lesson.scene)
  const ref = {kind:'stage',actorId:actor.id,stageId:stage.id,field:'rate'} as const
  return props.premises.quantity(stage.rate,rate,{...ref,absolute:true},true)
    ?? props.premises.quantity(stage.rate,rate,ref,true)
}

function onset(props:TeachingDiagramProps, actor:Actor, stage:Stage) {
  if (stage.start.kind !== 'time') return
  return props.premises.quantity(stage.start.minutes,'min',{kind:'stage',actorId:actor.id,stageId:stage.id,field:'start'})
}

function markReading(props:TeachingDiagramProps, mark:Landmark) {
  return props.premises.quantity(mark.at,props.lesson.scene.unit,{kind:'landmark',markId:mark.id,field:'coordinate'})
}

function routeLayout(anchors:Anchor[], middle?:IntervalPlacement) {
  const columns = anchors.length === 2 ? 3 : anchors.length
  const column = (i:number) => (anchors.length === 2 ? 2 * i : i) + 1
  const shift = (i:number) => i === 1 ? qualitativeOffset(middle) * 36 : 0
  return {columns,column,shift,x:(i:number) => (column(i) - .5) * 360 / columns + shift(i)}
}

function Arrow({from,to,y,tone,pauseAt,broken}: {
  from:number; to:number; y:number; tone?:Lane['tone']; pauseAt?:number; broken?:boolean
}) {
  const sign = Math.sign(to - from)
  const breakAt = broken ? (from + to) / 2 : undefined
  const gap = breakAt ?? pauseAt
  const halfGap = broken ? 7 : 5
  return <g className="road-stage__arrow">
    <path data-tone={tone} d={gap === undefined ? `M${from} ${y}H${to}`
      : `M${from} ${y}H${gap - halfGap * sign}M${gap + halfGap * sign} ${y}H${to}`}/>
    {breakAt !== undefined && <path data-route-break="" d={`M${breakAt - 3} ${y}h.2m2.8 0h.2m2.8 0h.2`}/>}
    {pauseAt !== undefined && <path d={`M${pauseAt - 2} ${y - 3}v6m4 -6v6`}/>}
    <path d={`M${to - 6 * sign} ${y - 3.1}L${to} ${y}l${-6 * sign} 3.1`}/>
  </g>
}

function Route({type,anchors,spans,lanes,note,middle,raisedMiddleLabel = false}: {
  type:string; anchors:Anchor[]; spans:Span[]; lanes:Lane[]; note?:string; middle?:IntervalPlacement; raisedMiddleLabel?:boolean
}):ReactElement {
  const {columns,column,shift,x} = routeLayout(anchors,middle)
  const endOfLanes = 11 + 23 * lanes.length
  const bottom = endOfLanes + (spans.length > 0 ? 22 : 0)
  const place = (index:number) => ({
    gridColumn:column(index), transform:shift(index) ? `translateX(${shift(index) * columns / 3.6}%)` : undefined,
  })
  return <figure className="problem-schematic teaching-diagram road-stage" data-schematic={type} data-road-middle={middle}>
    <figcaption>{tr('Схема маршрута · без масштаба','Route diagram · not to scale')}</figcaption>
    <div className="road-stage__anchors" style={{gridTemplateColumns:`repeat(${columns}, minmax(0, 1fr))`}}>
      {anchors.map(({label,detail},index) => <div key={index}
        style={{...place(index),gridRow:raisedMiddleLabel ? (index === 1 ? 1 : 2) : undefined}}>
        <strong>{label}</strong>{detail && <span>{detail}</span>}
      </div>)}
      {raisedMiddleLabel && <span className="road-stage__label-guide" style={place(1)} aria-hidden="true"/>}
    </div>
    <svg viewBox={`0 0 360 ${bottom}`} width="360" height={bottom} role="img"
      aria-label={[...lanes.map(lane => lane.label), ...spans.map(span => `${anchors[span.from].label} - ${anchors[span.to].label} ${span.label}`)].join('. ')}>
      <path className="road-stage__line" d={`M${x(0)} 6H${x(anchors.length-1)}`}/>
      {anchors.map((anchor,i) => <g key={i}>
        <path className="road-stage__guide" d={`M${x(i)} 9V${endOfLanes - 8}`}/>
        {anchor.open ? <path className="road-stage__anchor" d={`M${x(i)} 2l4 4-4 4-4-4Z`}/>
          : <circle className="road-stage__anchor" cx={x(i)} cy="6" r="3.2"/>}
      </g>)}
      {lanes.map((lane,i) => {
        const sign = Math.sign(lane.to - lane.from)
        const from = x(lane.from), aimed = x(lane.to)
        const to = from + (aimed - from) * (lane.drawnPortion ?? 1)
        const y = 12 + 23 * i
        return <g key={i}>
          <Arrow from={from + 1.5 * sign} to={to - 1.5 * sign} y={y + 14} tone={lane.tone}
            pauseAt={lane.pauseAt === undefined ? undefined : x(lane.pauseAt)} broken={lane.broken}/>
          <text x={(from + to) / 2} y={y + 9}>{lane.label}</text>
        </g>
      })}
      {spans.map(span => {
        const from = x(span.from) + 2, to = x(span.to) - 2, y = endOfLanes + 9
        return <g key={span.from} className="road-stage__span">
          <path d={`M${from} ${y - 5}v5H${to}v-5`}/>
          <text x={(from + to) / 2} y={y + 10}>{span.label}</text>
        </g>
      })}
    </svg>
    {note && <p className="road-stage__note">{note}</p>}
  </figure>
}

function walkers(props:TeachingDiagramProps,id:WalkerId) {
  const {scene,question} = props.lesson
  const [first,second] = scene.actors
  if (scene.actors.length !== 2 || !isZero(first.initial) || !isZero(second.initial)) return null
  const [walk] = first.stages
  const [out,next,later] = second.stages
  if (!out || !walk || !next || !beginsNow(walk) || !beginsNow(out)) return null
  const waits = id === 'practice-encounter-lookout-stop'
  const back = waits ? later : next
  const [origin,turn] = scene.landmarks
  const curated = scene.landmarks.length === 2 && origin?.id === 'origin' && turn?.id === 'turn'
  if (!back || !sameRateReturn(out,back)) return null
  if (curated) {
    if (question.kind !== 'catch' || first.id !== question.firstId || second.id !== question.secondId ||
        !sameScalar(turn.at,reference('span')) || !reached(next,second,turn)) return null
    if (waits && (!isZero(next.rate) || back.start.kind !== 'afterPrevious' ||
        !sameScalar(back.start.minutes,reference('pause')))) return null
  } else if (!id.startsWith('exercise-') || scene.landmarks.length || question.kind !== 'parameter' ||
      back.start.kind !== 'time' || !sameScalar(back.start.minutes,{op:'div',left:reference('d'),right:out.rate})) return null
  const length = value(props,curated ? 'span' : 'd')
  const pause = waits ? value(props,'pause') : undefined
  const firstSpeed = rate(props,first,walk)
  const secondSpeed = rate(props,second,out)
  const rateUnit = sceneUnits(scene).rate
  if (!length || !firstSpeed || !secondSpeed || waits && !pause ||
      statementDirection(props.lesson,walk.rate,rateUnit) !== 1 || statementDirection(props.lesson,out.rate,rateUnit) !== 1) return null
  const [[originRu,originEn],[turnRu,turnEn]] = walkerLabels[id]
  const start = {label:tr(originRu,originEn),detail:tr('Совместный старт','Start together')}
  const turnaround = {label:tr(turnRu,turnEn),detail:pause
    ? tr('Остановка {{0}}','Stop for {{0}}',pause) : tr('Разворот второго','Second walker turns')}
  if (!curated) {
    const firstRate = resolveQuantity(walk.rate,props.lesson.parameters,rateUnit)
    const secondRate = resolveQuantity(out.rate,props.lesson.parameters,rateUnit)
    if (firstRate.cmp(secondRate) >= 0) return null
    // Equal elapsed times and a combined path of twice the outward distance give
    // the meeting offset as the first walker's share of that combined path.
    const middle = intervalPlacement(firstRate.add(secondRate),firstRate.mul(2))
    return <Route type="road-out-and-back" middle={middle} raisedMiddleLabel={middle !== 'halfway'}
      anchors={[start,{label:tr('Место встречи','Meeting point'),open:true},turnaround]}
      spans={[{from:0,to:2,label:length}]} lanes={[
        {from:0,to:1,broken:true,label:tr('Первый · {{0}}','First · {{0}}',firstSpeed)},
        {from:0,to:2,label:tr('Второй туда · {{0}}','Second out · {{0}}',secondSpeed),tone:'dashed'},
        {from:2,to:1,broken:true,label:tr('Второй обратно · {{0}}','Second back · {{0}}',secondSpeed),tone:'dashed'},
      ]}/>
  }
  return <Route type="road-out-and-back" anchors={[
    start,turnaround,
  ]} spans={[{from:0,to:1,label:length}]} lanes={[
    {from:0,to:1,drawnPortion:.3,label:tr('Первый · {{0}}','First · {{0}}',firstSpeed)},
    {from:0,to:1,label:tr('Второй туда · {{0}}','Second out · {{0}}',secondSpeed),tone:'dashed'},
    {from:1,to:0,drawnPortion:.3,label:tr('Второй обратно · {{0}}','Second back · {{0}}',secondSpeed),tone:'dashed'},
  ]} note={tr('Первый продолжает путь, пока второй идёт обратно. Место встречи нужно найти.',
    'The first walker continues as the second walks back. Find where they meet.')}/>
}

function waitingCyclist(props:TeachingDiagramProps) {
  const {lesson} = props
  const [nadya,ilya] = lesson.scene.actors
  const [start,finish] = lesson.scene.landmarks
  if (lesson.scene.actors.length !== 2 || !start || !finish || nadya.id !== 'nadya' || ilya.id !== 'ilya' ||
      !isZero(start.at) || !sameGivenQuantity(nadya.initial,start.at,lesson.parameters,lesson.scene.unit) ||
      !sameGivenQuantity(ilya.initial,finish.at,lesson.parameters,lesson.scene.unit)) return null
  const [depart,stop] = nadya.stages, [leave] = ilya.stages
  if (!depart || !stop || !leave || stop.start.kind !== 'time' || !beginsNow(depart) ||
      !isZero(stop.rate) || nadya.stages.length !== 2 || ilya.stages.length !== 1) return null
  const waitAt = onset(props,nadya,stop), later = onset(props,ilya,leave)
  const westSpeed = rate(props,nadya,depart), eastSpeed = rate(props,ilya,leave)
  const length = markReading(props,finish)
  const rateUnit = sceneUnits(lesson.scene).rate
  if (!waitAt || !later || !westSpeed || !eastSpeed || !length ||
      statementDirection(lesson,depart.rate,rateUnit) !== 1 || statementDirection(lesson,leave.rate,rateUnit) !== -1) return null
  const travel = resolveQuantity(depart.rate,lesson.parameters,rateUnit).mul(resolveQuantity(stop.start.minutes,lesson.parameters,'min'))
    .div(minutesPerPeriod(lesson.scene.period))
  const span = resolveQuantity(finish.at,lesson.parameters,lesson.scene.unit)
  if (travel.cmp(0) <= 0 || travel.cmp(span) >= 0) return null
  return <Route type="road-waiting-cyclist" middle={intervalPlacement(span,travel)} anchors={[
    {label:start.label},{label:tr('{{0}} ждёт','{{0}} waits',nadya.name),detail:tr('с t = {{0}}','from t = {{0}}',waitAt),open:true},{label:finish.label},
  ]} spans={[{from:0,to:2,label:length}]} lanes={[
    {from:0,to:1,label:nadya.name + ' · ' + westSpeed},
    {from:2,to:1,drawnPortion:.5,label:ilya.name + ' · ' + eastSpeed,tone:'dashed'},
  ]} note={tr('{{0}} выезжает через {{1}} после общего начала отсчёта.','{{0}} sets out {{1}} after the common time origin.',ilya.name,later)}/>
}

function checkpoint(props:TeachingDiagramProps) {
  const {lesson} = props
  const {question,scene} = lesson
  const [rider] = scene.actors
  const [start,point] = scene.landmarks
  if (!rider || scene.actors.length !== 1 || !start || !point || point.id !== 'checkpoint' ||
      question.kind !== 'arrival' || question.markId !== point.id || question.actorId !== rider.id ||
      question.ordinal !== 2 || !sameGivenQuantity(rider.initial,start.at,lesson.parameters,scene.unit)) return null
  const [out,stop,back] = rider.stages
  if (!out || !stop || !back || !beginsNow(out) || stop.start.kind !== 'time' || !isZero(stop.rate)) return null
  const startAt = markReading(props,start), pointAt = markReading(props,point)
  const outRate = rate(props,rider,out), backRate = rate(props,rider,back)
  const stopAt = onset(props,rider,stop), restartAt = onset(props,rider,back)
  const rateUnit = sceneUnits(scene).rate
  if (!startAt || !pointAt || !outRate || !backRate || !stopAt || !restartAt ||
      statementDirection(lesson,out.rate,rateUnit) !== 1 || statementDirection(lesson,back.rate,rateUnit) !== -1) return null
  const gap = resolveQuantity(point.at,lesson.parameters,scene.unit).sub(resolveQuantity(start.at,lesson.parameters,scene.unit))
  const travel = resolveQuantity(out.rate,lesson.parameters,rateUnit).mul(resolveQuantity(stop.start.minutes,lesson.parameters,'min'))
    .div(minutesPerPeriod(scene.period))
  if (gap.cmp(0) <= 0 || travel.cmp(gap) <= 0) return null
  const middle = intervalPlacement(travel,gap)
  return <Route type="road-checkpoint-return" middle={middle} raisedMiddleLabel={middle === 'near-end'} anchors={[
    {label:start.label,detail:startAt},{label:point.label,detail:pointAt},
    {label:tr('Место привала','Rest stop'),detail:tr('с t = {{0}}','from t = {{0}}',stopAt),open:true},
  ]} spans={[]} lanes={[
    {from:0,to:2,label:tr('Туда · {{0}}','Outward · {{0}}',outRate)},
    {from:2,to:1,label:tr('Обратно · {{0}}','Back · {{0}}',backRate),tone:'dashed'},
  ]} note={tr('Обратный выезд через {{0}} после старта.','Return ride starts {{0}} after departure.',restartAt)}/>
}

function returningChase(props:TeachingDiagramProps) {
  const {lesson,premises} = props
  const {scene,question} = lesson
  const [leader,rider] = scene.actors
  const courierCase = premises.catalogId === 'practice-encounter-returning-courier'
  if (scene.actors.length !== 2 || !isZero(leader.initial) || !isZero(rider.initial) || question.kind !== 'parameter') return null
  const [leadOut] = leader.stages
  const [out,back] = rider.stages
  if (!leadOut || !beginsNow(leadOut) || !out || !back || !sameRateReturn(out,back) || out.start.kind !== 'time') return null
  const [start,meeting,finish] = scene.landmarks
  if (courierCase ? !start || !meeting || !finish || !reached(back,rider,meeting) ||
      !sameScalar(meeting.at,reference(question.paramId)) : scene.landmarks.length !== 0 || back.start.kind !== 'time') return null
  const length = value(props,courierCase ? 'span' : 'd')
  const delay = onset(props,rider,out)
  const speed = rate(props,rider,out)
  if (!length || !delay || !speed || statementDirection(lesson,out.rate,sceneUnits(scene).rate) !== 1 ||
      resolveQuantity(out.start.minutes,lesson.parameters,'min').cmp(0) <= 0) return null
  // The late mover is faster and comes back at their outward speed. With
  // equal times from the catch to the two endpoints, the return leg is longer.
  return <Route type="road-turn-at-catch" middle="near-end" anchors={[
    {label:start?.label ?? tr('А','A')},{label:tr('Обгон и разворот','Catch and turn'),open:true},
    {label:finish?.label ?? tr('Б','B')},
  ]} spans={[{from:0,to:2,label:length}]} lanes={[
    {from:0,to:2,label:courierCase ? leader.name : tr('Автомобиль','Car')},
    {from:0,to:1,label:tr('{{0}} · через {{1}}','{{0}} · after {{1}}',speed,delay),tone:'dashed'},
    {from:1,to:0,label:tr('Возврат','Return'),tone:'dashed'},
  ]} note={courierCase ? tr('Курьер возвращается на склад одновременно с прибытием фургона в пункт выдачи.',
    'The courier returns to the warehouse as the van reaches the pickup point.')
    : tr('Мотоциклист возвращается в А одновременно с прибытием автомобиля в Б.',
      'The motorcyclist returns to A as the car reaches B.')}/>
}

function roadTransfer(props:TeachingDiagramProps) {
  const {scene,question} = props.lesson
  const [bus,van] = scene.actors
  const [west,station,warehouse,east] = scene.landmarks
  if (scene.actors.length !== 2 || !west || !station || !warehouse || !east ||
      [west.id,station.id,warehouse.id,east.id].join('/') !== 'west/hub/shop/east' || question.kind !== 'parameter') return null
  const [busOut,busArrive] = bus.stages, [vanOut,wait,resume,vanArrive] = van.stages
  if (!busOut || !vanOut || !wait || !resume || !beginsNow(busOut) || !beginsNow(vanOut) ||
      !reached(busArrive,bus,station) || !reached(vanArrive,van,station) || !reached(wait,van,warehouse) ||
      !isZero(wait.rate) || resume.start.kind !== 'afterPrevious' || !sameScalar(resume.start.minutes,reference('stop'))) return null
  const westSpan = value(props,'westRoad'), eastSpan = value(props,'eastRoad')
  const duration = value(props,'stop'), busRate = rate(props,bus,busOut)
  if (!westSpan || !eastSpan || !duration || !busRate) return null
  return <Route type="road-station-transfer" anchors={[
    {label:west.label},{label:station.label},{label:warehouse.label,detail:tr('Остановка {{0}}','Stop for {{0}}',duration)},{label:east.label},
  ]} spans={[
    {from:0,to:1,label:westSpan},{from:1,to:3,label:eastSpan},
  ]} lanes={[
    {from:0,to:1,label:bus.name + ' · ' + busRate},
    {from:3,to:1,pauseAt:2,label:van.name,tone:'dashed'},
  ]} note={tr('Склад на полпути от восточного посёлка. Выезд и прибытие одновременные.',
    'The warehouse is halfway from the eastern village. Both vehicles depart together and arrive together.')}/>
}

function overtakes(props:TeachingDiagramProps) {
  const {lesson,premises} = props
  const [first,second,third] = lesson.scene.actors
  const {question} = lesson
  if (lesson.scene.actors.length !== 3 || question.kind !== 'parameter' || !lesson.scene.actors.every(actor => isZero(actor.initial))) return null
  const [a] = first.stages, [b] = second.stages, [c] = third.stages
  const curated = premises.catalogId === 'practice-encounter-three-riders'
  const [firstGapId,secondGapId,eventGapId] = curated ? ['secondDelay','thirdDelay','interval'] : ['h','j','k']
  if (!a || !b || !c || !beginsNow(a) || b.start.kind !== 'time' || c.start.kind !== 'time' ||
      !sameScalar(b.start.minutes,reference(firstGapId)) || !sameScalar(c.start.minutes,{
        op:'add',left:reference(firstGapId),right:reference(secondGapId),
      }) || !sameScalar(c.rate,reference(question.paramId))) return null
  const speedA = rate(props,first,a), speedB = rate(props,second,b)
  const delayB = value(props,firstGapId), delayC = value(props,secondGapId), overtakeGap = value(props,eventGapId)
  if (!speedA || !speedB || !delayB || !delayC || !overtakeGap) return null
  const events = [
    [tr('Старт 1-го','Cyclist 1 starts'),speedA],
    [tr('Старт 2-го','Cyclist 2 starts'),speedB],
    [tr('Старт 3-го','Cyclist 3 starts')],
    [tr('Обгон 2-го','Passes cyclist 2')],
    [tr('Обгон 1-го','Passes cyclist 1')],
  ]
  const gaps = [delayB,delayC,undefined,overtakeGap]
  return <figure className="problem-schematic teaching-diagram road-stage" data-schematic="road-overtake-events">
    <figcaption>{tr('Порядок событий · без масштаба','Order of events · not to scale')}</figcaption>
    <div className="road-stage__event-labels">
      {events.map(([label,detail]) => <div key={label}><strong>{label}</strong>{detail && <span>{detail}</span>}</div>)}
    </div>
    <svg viewBox="0 0 360 12" aria-hidden="true" width="360" height="12">
      <path className="road-stage__line" d="M36 6H180M252 6H324"/>
      <path className="road-stage__guide" d="M180 6H252"/>
      {events.map(([label],i) => <circle key={label} className="road-stage__anchor" cx={36 + i*72} cy="6" r="3.2"/>)}
    </svg>
    <div className="road-stage__event-gaps">
      {gaps.map((label,i) => <span key={i}>{label}</span>)}
    </div>
    <p className="road-stage__note">{curated ? tr('Все выезжают от одного дорожного указателя в одном направлении.',
      'All three leave the same road sign in the same direction.') : tr('Все выезжают из одной точки в одном направлении.',
      'All three leave the same point in the same direction.')}</p>
  </figure>
}

export function RoadStagedTeachingDiagram(props:TeachingDiagramProps):ReactElement | null {
  const {lesson,premises} = props
  const source = premises.catalogId
  if (!source || lesson.scene.environment !== 'road' || !unitConversion(lesson.scene.unit,'m')) return null
  if (Object.hasOwn(walkerLabels,source)) return walkers(props,source as WalkerId)
  switch (source) {
    case 'road-meeting-stop': return waitingCyclist(props)
    case 'road-second-checkpoint': return checkpoint(props)
    case 'practice-encounter-returning-courier':
    case 'exercise-motorcycle-turn': return returningChase(props)
    case 'practice-encounter-three-riders':
    case 'exercise-three-cyclists': return overtakes(props)
    case 'practice-route-road-transfer': return roadTransfer(props)
    default: return null
  }
}
