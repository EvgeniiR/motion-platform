import type { ReactNode } from 'react'
import { statementDirection } from '../content/statementNodes'
import type { Actor, Lesson, Scalar } from '../domain/model'
import { q } from '../domain/rational'
import { displayQuantityUnit, resolveQuantity, sceneUnits } from '../domain/units'
import { exact } from '../timeline/labels'
import { withAppLocale } from '../i18n/locale'
import type { TeachingDiagramProps } from './teachingDiagramTypes'
import './railTeachingDiagram.css'

type Translate = (ru: string, en: string) => string
type Row = [label: string, value: string]
type Direction = 1 | -1

const artwork = {
  signal: ['Сигнальная мачта','Signal mast'], pole: ['Столб','Pole'],
  bridge: ['Мост','Bridge'], tunnel: ['Тоннель','Tunnel'], woods: ['Лесополоса','Wooded stretch'],
  viaduct: ['Путепровод','Viaduct'], gallery: ['Галерея','Gallery'],
  platform: ['Платформа','Platform'], measurementZone: ['Участок','Section'],
} as const

function asParameter(value: Scalar | undefined) {
  return value && typeof value === 'object' && 'param' in value ? value.param : undefined
}

function parameter({lesson,premises}: TeachingDiagramProps, id: string) {
  const source = lesson.parameters.find(item => item.id === id && item.given)
  return source && premises.quantity({param:id},source.unit)
}

function parameterRow(props: TeachingDiagramProps, id: string): Row[] {
  const value = parameter(props,id)
  const label = props.lesson.parameters.find(item => item.id === id)?.label
  return value && label ? [[label,value]] : []
}

function trainLength({lesson,premises}: TeachingDiagramProps, actor: Actor) {
  if (!actor.length) return
  const paramId = asParameter(actor.length)
  if (paramId && !lesson.parameters.find(p => p.id === paramId)?.given) return
  return premises.quantity(actor.length,lesson.scene.unit)
}

function speed({lesson,premises}: TeachingDiagramProps, actor: Actor, index = 0) {
  const stage = actor.stages[index]
  if (!stage || stage.graph || stage.docked) return
  return premises.quantity(stage.rate,sceneUnits(lesson.scene).rate,
    {kind:'stage',actorId:actor.id,stageId:stage.id,field:'rate',absolute:true},true)
}

function direction(lesson: Lesson, train: Actor, index = 0) {
  const stage = train.stages[index]
  return stage && statementDirection(lesson,stage.rate,sceneUnits(lesson.scene).rate)
}

function rateOrder(lesson: Lesson, first: Actor, second: Actor) {
  const unit = sceneUnits(lesson.scene).rate
  // Call only after both rates are available from printed premises.
  return resolveQuantity(first.stages[0].rate,lesson.parameters,unit).cmp(
    resolveQuantity(second.stages[0].rate,lesson.parameters,unit))
}

function Rows({rows}: {rows:Row[]}) {
  return rows.length ? <dl className="problem-schematic__rows">{rows.map(([label,value],i) =>
    <div key={i}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> : null
}

function Panel({kind,title,t,rows,children}: {kind:string; title:string; t:Translate; rows:Row[]; children:ReactNode}) {
  return <figure className="problem-schematic teaching-diagram rail-teaching" data-schematic="rail" data-rail-diagram={kind}>
    <figcaption>{title} · {t('без масштаба','not to scale')}</figcaption>
    {children}
    <Rows rows={rows}/>
  </figure>
}

function Drawing({height,label,children}: {height:number; label:string; children:ReactNode}) {
  return <svg className="rail-teaching__drawing" viewBox={`0 0 360 ${height}`} role="img" aria-label={label}>
    <title>{label}</title>{children}
  </svg>
}

function Arrow({from,to,y}: {from:number; to:number; y:number}) {
  const sign = Math.sign(to-from)
  return <path d={`M${from} ${y}H${to}m${-6*sign} -4 ${6*sign} 4 ${-6*sign} 4`} fill="none"/>
}

function Train({left,right,y,heading}: { left:number; right:number; y:number; heading:Direction }) {
  return <g data-rail-train="" data-left={left} data-right={right} data-heading={heading}>
    <g transform={`translate(${heading > 0 ? left : right} ${y}) scale(${heading} 1)`}>
      <path className="rail-teaching__body" d={`M0 0v-10h${right-left-7}l7 5v5Z`}/>
      <circle cx="9" cy="2" r="2"/><circle cx={right-left-9} cy="2" r="2"/>
    </g>
  </g>
}

function TrainEnd({at,y,heading,end}: { at:number; y:number; heading:Direction; end:'front'|'rear' }) {
  const front = end === 'front'
  const extension = front ? -1 : 1
  return <g data-rail-train="" data-train-end={end} data-at={at} data-heading={heading}
    transform={`translate(${at} ${y}) scale(${heading} 1)`}>
    <path className="rail-teaching__body" d={front
      ? 'M-31 -10H-7L0 -5V0H-31l3-2-3-3 3-3Z'
      : 'M0 0V-10H31l-3 2 3 3-3 3 3 2Z'}/>
    <circle cx={12*extension} cy="2" r="2"/>
    {[36,42,48].map(x => <circle className="problem-schematic__ink" key={x} cx={x*extension} cy="-5" r=".8"/>)}
  </g>
}

function TrainEndNote({t}: {t:Translate}) {
  return <p className="rail-teaching__snapshot-note">{t('Показаны только концы поезда у отметок.','Only the train ends at the marks are shown.')}</p>
}

function Guide({at,top,bottom,label}: {at:number; top:number; bottom:number; label?:string}) {
  return <path data-contact={label} data-at={at} className="rail-teaching__guide" d={`M${at} ${top}V${bottom}`}/>
}

function Passage({t,heading,sections,knownLength}: {
  t:Translate; heading:Direction; knownLength?:string;
  sections:{name:string; span?:string; time?:string; longer?:boolean; art?:string}[]
}) {
  return <>{sections.map(({name,span,time,longer,art},index) => {
    const pole = !span
    const entry = pole ? t('Передний конец у отметки','Front at the mark') : t('Въезд головы','Front enters')
    const exit = pole ? t('Задний конец у отметки','Rear at the mark') : t('Выход хвоста','Rear clears')
    const half = longer === undefined ? 53 : longer ? 66 : 33
    const near = pole ? 180 : 180-heading*half
    const far = 360-near
    const segment = pole ? undefined : [Math.min(near,far),Math.max(near,far)]
    const events = [
      {name:entry, at:near, end:'front'},
      {name:exit + (time ? ' · ' + time : ''), at:far, end:'rear'},
    ] as const
    return <div key={index} className="rail-teaching__passage">
      <Drawing height={104} label={name + ' · ' + events.map(event => event.name).join(' → ')}>
        <text x="180" y="12">{name}{span && ' · ' + span}</text>
        {events.map(({name:event,at,end},i) => {
          const y = 46+i*43
          return <g key={event} data-passage-phase={i === 0 ? 'entry' : 'clearance'}>
            <path className="rail-teaching__track" d={`M14 ${y+4}H346`}/>
            <Guide at={at} top={y-14} bottom={y+8} label={i === 0 ? 'front-entry' : 'rear-clearance'}/>
            {segment ? <path data-track-drawing={art} className="rail-teaching__section" d={`M${segment[0]} ${y+7}v-7m0 7H${segment[1]}v-7`}/>
              : <path data-track-drawing={art} d={`M180 ${y-14}v18m-4 -18h8`}/>}
            <TrainEnd at={at} y={y} heading={heading} end={end}/>
            <text x="180" y={y-17}>{event}</text>
            <Arrow from={heading > 0 ? 307 : 53} to={heading > 0 ? 337 : 23} y={y+9}/>
          </g>
        })}
      </Drawing>
      {span && <div className="rail-teaching__front-travel" data-front-travel="">
        <div>{t('Путь головы поезда','Distance travelled by the front')}</div>
        <div className="rail-teaching__front-sum rail-teaching__length-sum">
          <span><strong>{span}</strong><span>{t('Длина участка','Section length')}</span></span>
          <strong>+</strong>
          <span><strong>{knownLength ?? t('? м','? m')}</strong><span>{t('Длина поезда','Train length')}</span></span>
        </div>
      </div>}
    </div>
  })}<TrainEndNote t={t}/></>
}

function pairDiagram(props: TeachingDiagramProps, t: Translate) {
  const {lesson} = props
  const [first,second] = lesson.scene.actors
  const time = parameter(props,props.premises.catalogId?.startsWith('ege-') ? 'seconds' : 'sec')
  const firstSpeed = speed(props,first), secondSpeed = speed(props,second)
  const firstDirection = direction(lesson,first), secondDirection = direction(lesson,second)
  if (!time || !firstSpeed || !secondSpeed || !firstDirection || !secondDirection) return null
  const last = trainLength(props,second)
  if (!last) return null
  const oncoming = firstDirection !== secondDirection
  const order = rateOrder(lesson,first,second)
  if (!order) return null
  const firstLeft = order > 0
  const title = oncoming ? t('Разъезд поездов','Trains passing in opposite directions') : t('Полный обгон','Complete overtake')
  const opening = oncoming ? t('Передние концы поравнялись','Fronts align') : t('Голова быстрого у хвоста медленного','Faster train’s front at the slower train’s rear')
  const closing = oncoming ? t('Хвосты поравнялись','Rears align') : t('Хвост быстрого у головы медленного','Faster train’s rear at the slower train’s front')
  const facts: Row[] = [['1 · ' + first.name,firstSpeed + ' · ' + t('длина ?','length ?')],
    ['2 · ' + second.name,secondSpeed + ' · ' + t('длина ','length ') + last]]
  return <Panel kind={oncoming ? 'head-on' : 'overtake'} title={title} rows={facts} t={t}>
    <div className="rail-teaching__snapshots">
      {[{label:opening,firstOnLeft:firstLeft},{label:closing + ' · ' + time,firstOnLeft:!firstLeft}].map(({label,firstOnLeft},index) =>
        <div className="rail-teaching__snapshot" key={label} data-passage-phase={index === 0 ? 'entry' : 'clearance'}>
          <div className="rail-teaching__snapshot-label">{label}</div>
          <svg className="rail-teaching__drawing" viewBox="0 0 180 57" role="img" aria-label={label}>
            <Guide at={90} top={3} bottom={51} label={index === 0 ? 'first-contact' : 'last-contact'}/>
            {([
              {left:firstOnLeft,y:18,heading:firstDirection,unknown:true,label:'1'},
              {left:!firstOnLeft,y:43,heading:secondDirection,unknown:false,label:'2'},
            ] as const).map(train => <g key={train.label}>
              <path className="rail-teaching__track" d={`M38 ${train.y+4}H143`}/>
              {train.unknown
                ? <TrainEnd at={90} y={train.y} heading={train.heading} end={train.left === (train.heading > 0) ? 'front' : 'rear'}/>
                : <Train left={train.left ? 45 : 90} right={train.left ? 90 : 135} y={train.y} heading={train.heading}/>}
              <text x="11" y={train.y}>{train.label}</text>
              <Arrow from={train.heading > 0 ? 148 : 34} to={train.heading > 0 ? 170 : 20} y={train.y-4}/>
            </g>)}
          </svg>
          {oncoming && <div className="rail-teaching__snapshot-distance" data-rear-gap={index === 0 ? 'combined-lengths' : 'closed'}>
            <span>{t('Между хвостами','Between the rears')}</span>
            {index === 0 ? <strong className="rail-teaching__length-sum">
              <span aria-label={t('Длина первого поезда','Length of Train 1')}>{t('? м','? m')}</span>
              {' + '}
              <span aria-label={t('Длина второго поезда','Length of Train 2')}>{last}</span>
            </strong> : <strong>{t('0 м','0 m')}</strong>}
          </div>}
        </div>)}
    </div>
    <p className="rail-teaching__snapshot-note">{t('У каждой схемы своя точка отсчёта.','Each snapshot has its own reference point.')}{' '}
      {t('У первого поезда показан только совмещённый конец.','Only the aligned end of Train 1 is shown.')}</p>
  </Panel>
}

function fixedSections(props: TeachingDiagramProps,t: Translate) {
  const {lesson} = props
  const [train] = lesson.scene.actors
  const id = props.premises.catalogId!
  const pair = id.startsWith('ege-rail-two-crossings-')
  const exercise = id.startsWith('exercise-')
  const pole = id === 'ege-rail-passage-01' || id === 'exercise-train-pole'
  const planned = pair ? [['firstObstruction','firstSeconds'],['secondObstruction','secondSeconds']]
    : [[exercise ? 'length' : 'lengthObstruction',exercise ? 'sec' : 'seconds']]
  const kinds = pair ? ['viaduct','tunnel','measurementZone','gallery','platform'] as const
    : ['signal','viaduct','gallery','platform','tunnel'] as const
  const marked = exercise ? (pole ? 'pole' : 'woods') : (kinds[Number(id.slice(-2)) - 1] ?? 'measurementZone')
  const [ru,en] = artwork[marked]
  const label = marked === 'viaduct' && !pair ? t('Виадук','Viaduct') : t(ru,en)
  const sections = planned.flatMap(([length,elapsed],index) => {
    const time = parameter(props,elapsed)
    const span = pole ? undefined : parameter(props,length)
    const name = pair ? label + ' ' + (index+1) : label
    return time && (pole || span) ? [{name,span,time,length,art:marked}] : []
  })
  if (sections.length !== planned.length) return null
  const widths = pair ? sections.map(({length}) =>
    resolveQuantity({param:length},lesson.parameters,lesson.scene.unit)) : []
  const comparison = widths.length === 2 ? widths[0].cmp(widths[1]) : 0
  const passages = sections.map((section,index) => ({...section,
    longer:comparison === 0 ? undefined : (index === 0 ? comparison > 0 : comparison < 0)}))
  const rate = speed(props,train)
  const knownLength = trainLength(props,train)
  return <Panel kind={pole ? 'pole' : pair ? 'two-sections' : 'section'} title={t('Проезд поезда','Train passage')} t={t}
    rows={[[train.name,[rate,t('длина ','length ') + (knownLength ?? '?')].filter(Boolean).join(' · ')]]}>
    <Passage t={t} heading={1} sections={passages}/>
  </Panel>
}

function routeDiagram(props: TeachingDiagramProps,t:Translate) {
  const {lesson} = props
  const [first,second] = lesson.scene.actors
  const id = props.premises.catalogId!
  const exercise = id.startsWith('exercise-')
  const distance = parameter(props,exercise ? 'd' : 'distance')
  if (!distance) return null
  const midpoint = id.endsWith('midpoint') || id.endsWith('midpoint-trains')
  const title = midpoint ? t('Встреча посередине','Meeting halfway') : t('Один перегон, два времени','One route, two travel times')
  const [origin,destination] = id === 'practice-route-rail-midpoint'
    ? [lesson.scene.landmarks[0].label,lesson.scene.landmarks.at(-1)!.label]
    : id === 'exercise-midpoint-trains' ? [t('Город 1','First city'),t('Город 2','Second city')]
    : [t('Начало маршрута','Route start'),t('Конец маршрута','Route end')]
  const advantage = midpoint && parameter(props,exercise ? 'g' : 'difference')
  const delay = midpoint && parameter(props,'delay')
  const rows: Row[] = midpoint ? [
    ...(advantage ? [[second.name + t(' · быстрее',' · faster by'),advantage] as Row] : []),
    ...(delay ? [[second.name + t(' · отправился позже',' · departs later by'),delay] as Row] : []),
  ] : ['difference','saving','g'].flatMap(id => parameterRow(props,id))
  const gap = parameter(props,exercise ? 'gap' : 'saving')
  return <Panel kind={midpoint ? 'midpoint' : 'equal-route'} title={title} rows={rows} t={t}>
    <Drawing height={midpoint ? 79 : 144} label={title + ' · ' + distance}>
      <path className="rail-teaching__section" d="M25 19v-5H335v5"/>
      <text x="180" y="11">{distance}</text>
      <text x="25" y="32" className="rail-teaching__start">{origin}</text>
      <text x="335" y="32" className="rail-teaching__end">{destination}</text>
      {[{actor:first,y:50,from:25,to:midpoint ? 180 : 335},{actor:second,y:72,from:midpoint ? 335 : 25,to:midpoint ? 180 : 335}]
        .map(({actor,y,from,to}) => <g key={actor.id} data-route-lane={actor.id}>
          <Arrow from={from} to={to} y={y}/>
          <text x={(from+to)/2} y={y-6}>{actor.name}</text>
        </g>)}
      {midpoint ? <g data-route-midpoint="">
        <Guide at={180} top={35} bottom={77}/>
        <circle cx="180" cy="50" r="2.5"/><circle cx="180" cy="72" r="2.5"/>
        <path d="M95 11v6m170-6v6"/>
        <text x="180" y="30">{t('Место встречи','Meeting point')}</text>
      </g> : gap && <>
        <text x="25" y="91" className="rail-teaching__start">{t('Время в пути','Travel time')}</text>
        <path className="rail-teaching__track" d="M165 97v26"/>
        <path className="rail-teaching__body" d="M165 98h152v6H165Zm0 16h73v6H165Z"/>
        <text x="25" y="105" className="rail-teaching__start">{first.name}</text>
        <text x="25" y="121" className="rail-teaching__start">{second.name}</text>
        <path className="rail-teaching__section" d="M238 122v4H317v-4"/>
        <text x="278" y="139">{gap}</text>
      </>}
    </Drawing>
  </Panel>
}

function nativePassage(props: TeachingDiagramProps,t: Translate) {
  const {lesson,premises} = props
  const question = lesson.question
  if (question.kind !== 'trainPassage') return null
  const train = lesson.scene.actors.find(actor => actor.id === question.actorId && actor.glyph === 'train')
  const entry = lesson.scene.landmarks.find(mark => mark.id === question.entryMarkId)
  const exit = lesson.scene.landmarks.find(mark => mark.id === question.exitMarkId)
  if (!train || !entry || !exit) return null
  const knownLength = trainLength(props,train)
  const rate = speed(props,train)
  const heading = rate && direction(lesson,train)
  if (!heading || !knownLength) return null
  const pole = entry.id === exit.id
  const unit = lesson.scene.unit
  const bridge = [entry.role,exit.role].includes('bridgeStart') && [entry.role,exit.role].includes('bridgeEnd')
  let span: string | undefined
  if (bridge) {
    if (train.stages.length !== 1 || typeof train.initial !== 'string' || !train.length) return null
    const endAtOrigin = exit.at === '0'
    const remote = endAtOrigin ? entry : exit
    if (entry.at !== '0' && !endAtOrigin) return null
    span = premises.quantity(remote.at,unit,{kind:'landmark',markId:remote.id,field:'coordinate'},true)
    if (!span) return null
    const remoteAt = resolveQuantity(remote.at,lesson.parameters,unit)
    const entryAt = endAtOrigin ? remoteAt : q(0)
    const required = remoteAt.cmp(0) * (endAtOrigin ? -1 : 1)
    const nose = heading > 0 ? q(train.initial) : q(train.initial).sub(resolveQuantity(train.length,lesson.parameters,unit))
    const ascending = remoteAt.cmp(0) === (remote.role === 'bridgeEnd' ? 1 : -1)
    if (!ascending || heading !== required || nose.sub(entryAt).cmp(0) * heading > 0) return null
  }
  if (!pole && !span) return null
  const after = speed(props,train,1)
  const slowdown = parameter(props,'slowdown-time')
  const near = premises.quantity(entry.at,lesson.scene.unit,{kind:'landmark',markId:entry.id,field:'coordinate'})
  const change = train.stages[1]?.start
  const approach = pole && near && train.initial === '0' && heading === 1 && after && slowdown &&
    train.stages.length === 2 && direction(lesson,train,1) === heading &&
    change?.kind === 'time' && asParameter(change.minutes) === 'slowdown-time'
  if (pole && !approach) return null
  const rows: Row[] = [[train.name,approach ? knownLength : knownLength + ' · ' + rate]]
  if (span) rows.push([t('Длина моста','Bridge length'),span])
  if (approach) {
    const [elapsed,initial,next] = [slowdown,rate,after].map(reading => reading.replaceAll(' ','\u00a0'))
    rows.push([
      t('От начала наблюдения','From the start of observation'),
      t(`Первые ${elapsed} — ${initial}, затем — ${next}`, `First ${elapsed} at ${initial}, then ${next}`),
    ])
  }
  const label = pole ? entry.label : t('Мост','Bridge')
  return <Panel kind={pole ? 'slowdown' : 'bridge'} title={t('Проезд поезда','Train passage')} t={t} rows={rows}>
    {approach && <Drawing height={40} label={t('Начальное расстояние от головы до столба','Initial distance from the front to the pole') + ' · ' + near}>
      <text x="180" y="12">{t('До столба в начале','Initial distance to the pole')} · {near}</text>
      <path className="rail-teaching__track" d="M14 33H346"/>
      <TrainEnd at={110} y={29} heading={1} end="front"/>
      <Guide at={250} top={16} bottom={37}/>
      <path d="M250 17v16m-4-16h8"/>
      <Arrow from={110} to={250} y={26}/>
    </Drawing>}
    <Passage t={t} sections={[{name:label,span,art:pole ? 'pole' : 'bridge'}]} heading={heading} knownLength={knownLength}/>
  </Panel>
}

function tailObservation(props: TeachingDiagramProps,t: Translate) {
  const {lesson,premises} = props
  const [train] = lesson.scene.actors
  const point = lesson.observations?.find(reading => reading.quantity.kind === 'leftEnd' && reading.quantity.actorId === train.id)
  if (!point || !premises.automatic || q(point.value).cmp(0) <= 0) return null
  const format = (value: string, unit: string) => exact(q(value)) + ' ' + displayQuantityUnit(unit,q(value))
  const position = format(point.value,lesson.scene.unit)
  const minutes = q(point.minutes)
  const shownTimes = [format(point.minutes,'min'),format(minutes.mul(60).toString(),'s')]
  const time = shownTimes.find(candidate => premises.condition.split(/(?<=[.!?])\s+/u).some(sentence =>
    !sentence.endsWith('?') && sentence.includes(candidate) && sentence.includes(position)))
  if (!time) return null
  const title = t('Положение хвоста','Position of the rear')
  return <Panel kind="rear-observation" title={title} t={t} rows={[[train.name,t('длина ?','length ?')]]}>
    <Drawing height={65} label={title + ' · ' + time + ' · ' + position}>
      <text x="180" y="12">{t('Через ','After ') + time}</text>
      <path className="rail-teaching__track" d="M20 40H340"/>
      <Guide at={34} top={21} bottom={52}/>
      <Guide at={230} top={21} bottom={52} label="observed-rear"/>
      <TrainEnd at={230} y={36} heading={1} end="rear"/>
      <path className="rail-teaching__section" d="M34 44v5h196v-5"/>
      <text x="130" y="59">{position}</text>
      <text className="rail-teaching__start" x="35" y="28">{lesson.scene.landmarks[0]?.label ?? t('Начало моста','Bridge start')}</text>
    </Drawing>
  </Panel>
}

export function RailTeachingDiagram(props: TeachingDiagramProps) {
  const {lesson,language} = props
  const t: Translate = (ru,en) => language === 'ru' ? ru : en
  return withAppLocale(language, () => {
    if (lesson.scene.environment !== 'rail') return null
    if (lesson.question.kind === 'trainPassage') return nativePassage(props,t)
    const id = props.premises.catalogId
    if (!id) return null
    if (id === 'train-length-observation') return tailObservation(props,t)
    if (id.startsWith('ege-rail-passage-') || id.startsWith('ege-rail-two-crossings-') || id === 'exercise-train-pole' || id === 'exercise-train-wood') return fixedSections(props,t)
    if (id.startsWith('ege-rail-train-crossing-') || id === 'exercise-train-crossing' || id === 'exercise-train-overtake') return pairDiagram(props,t)
    if (id === 'practice-route-rail-freight' || id === 'practice-route-rail-midpoint' || id === 'exercise-train-times' || id === 'exercise-midpoint-trains') return routeDiagram(props,t)
    return null
  })
}
