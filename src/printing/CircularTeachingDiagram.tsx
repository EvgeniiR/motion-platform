import type { ReactNode } from 'react'
import { shortestRingDistances } from '../content/exercises/shortestRingDistances'
import { parameterIds, type Lesson, type Scalar } from '../domain/model'
import { q } from '../domain/rational'
import { resolveQuantity, sceneUnits, unitConversion } from '../domain/units'
import { withAppLocale } from '../i18n/locale'
import { tr } from '../i18n/messages'
import { exact } from '../timeline/labels'
import type { TeachingDiagramProps } from './teachingDiagramTypes'
import './CircularTeachingDiagram.css'

function bound({lesson, premises}: TeachingDiagramProps, id: string) {
  if (!lesson.parameters.some(parameter => parameter.id === id && parameter.given)) return undefined
  return premises.valueOf({kind:'parameter', paramId:id, field:'value'})
}

function coordinate(lesson: Lesson, source: Scalar) {
  return resolveQuantity(source, lesson.parameters.filter(parameter => parameter.given), sceneUnits(lesson.scene).quantity)
}

function point(angle: number, radius: number) {
  const radians = angle * Math.PI / 180
  return {x:radius * Math.sin(radians), y:-radius * Math.cos(radians)}
}

function Arc({from, to, radius = 34, arrow = false, className}: {
  from: number; to: number; radius?: number; arrow?: boolean; className?: string
}) {
  const sweep = to - from
  if (Math.abs(sweep) < .01) return null
  const start = point(from, radius), end = point(to, radius)
  const sign = Math.sign(sweep)
  const degrees = to * Math.PI / 180
  const tx = Math.cos(degrees) * sign, ty = Math.sin(degrees) * sign
  const path = 'M' + start.x + ' ' + start.y + 'A' + radius + ' ' + radius + ' 0 ' +
    (Math.abs(sweep) > 180 ? 1 : 0) + ' ' + (sign > 0 ? 1 : 0) + ' ' + end.x + ' ' + end.y
  return <g className={className}>
    <path d={path}/>
    {arrow && <path d={`M${end.x - 5 * tx + 2.5 * ty} ${end.y - 5 * ty - 2.5 * tx}L${end.x} ${end.y}L${end.x - 5 * tx - 2.5 * ty} ${end.y - 5 * ty + 2.5 * tx}`}/>}
  </g>
}

function Figure({title, kind = 'ring', children}: {title:string; kind?: 'ring' | 'clock'; children: ReactNode}) {
  return <figure className="problem-schematic teaching-diagram ctd" data-schematic={kind}>
    <figcaption>{title}</figcaption>
    {children}
  </figure>
}

function Clock({lesson, premises, ...rest}: TeachingDiagramProps) {
  const conventional = premises.valueOf({kind:'clockStart'})
  const ordinaryExercise = premises.catalogId?.startsWith('exercise-clock-coincidences-')
  const start = ordinaryExercise && bound({lesson,premises,...rest}, 'start')
  const elapsedHours = start ? resolveQuantity({param:'start'}, lesson.parameters, 'h') : undefined
  const wholeHour = elapsedHours?.denominator === 1n && elapsedHours.cmp(1) >= 0 && elapsedHours.cmp(12) <= 0
  const time = conventional ?? (wholeHour ? elapsedHours + ':00' : undefined)
  if (!time) return null
  const [hour, minute] = time.split(':').map(Number)
  const hourAngle = (hour % 12) * 30 + minute / 2
  const minuteAngle = minute * 6
  const shift = minute ? tr('От отметки {{0}} на {{1}}°', '{{1}}° past {{0}}', hour, exact(q(minute).div(2))) : undefined
  return <Figure kind="clock" title={tr('Начальное положение · {{0}}','Starting position · {{0}}',time)}>
    <div className="ctd-pair">
      <svg className="ctd-dial" viewBox="-49 -49 98 98" role="img"
        aria-label={tr('На часах {{0}}','Clock face showing {{0}}',time)}>
        <circle r="41"/>
        {Array.from({length:12}, (_, index) => <g key={index}>
          <path d="M0 -40v4" transform={`rotate(${index * 30})`}/>
          <text {...point(index * 30, 32)} dominantBaseline="central">{index || 12}</text>
        </g>)}
        <Arc from={39} to={124} radius={46} arrow />
        <g transform={`rotate(${minuteAngle})`} className="ctd-minute">
          <path d="M0 0V-26m-2.5 4 2.5-4 2.5 4"/>
        </g>
        <g transform={`rotate(${hourAngle})`} className="ctd-hour">
          <path className="ctd-hand-edge" d="M0 0V-16m-2.5 4 2.5-4 2.5 4"/>
          <path d="M0 0V-16m-2.5 4 2.5-4 2.5 4"/>
        </g>
        <circle r="2" className="ctd-solid"/>
      </svg>
      <dl className="ctd-key">
        <div><dt>{tr('Часовая','Hour hand')}</dt><dd><strong>{tr('0,5°/мин','0.5°/min')}</strong>{shift && <small>{shift}</small>}</dd></div>
        <div><dt>{tr('Минутная','Minute hand')}</dt><dd><strong>{tr('6°/мин','6°/min')}</strong></dd></div>
        <div><dt>{tr('Движение','Direction')}</dt><dd>{tr('По часовой стрелке','Clockwise')}</dd></div>
      </dl>
    </div>
  </Figure>
}

type Mark = {label?: string; angle: number; hollow?: boolean; candidate?: boolean}
function Track({marks, children, label}: {marks: Mark[]; children?: ReactNode; label?: string}) {
  const separation = marks.length === 2 ? Math.abs(marks[0].angle - marks[1].angle) : 180
  const close = Math.min(separation, 360 - separation) < 42
  const secondOnRight = marks.length !== 2 || point(marks[1].angle,30).x >= 0
  return <svg className="ctd-track" viewBox="-50 -46 100 92" role={label ? 'img' : undefined}
    aria-label={label} aria-hidden={!label || undefined}>
    <circle r="30" className="ctd-circuit"/>
    {children}
    {marks.map(({label,angle,hollow,candidate}, index) => {
      const mark = point(angle,30)
      const caption = close ? {x:secondOnRight === (index === 1) ? 13 : -13,y:-13} : point(angle,20)
      return <g key={angle} data-point={label} data-candidate={candidate || undefined}>
        {label && close && <line x1={mark.x} y1={mark.y} x2={caption.x} y2={caption.y - 5} className="ctd-leader"/>}
        <circle cx={mark.x} cy={mark.y} r="2.9" className={candidate ? 'ctd-candidate' : hollow ? 'ctd-open' : 'ctd-solid'}/>
        {label && <text {...caption} className="ctd-point-name" dominantBaseline="central">{label}</text>}
      </g>
    })}
  </svg>
}

type SequenceEvent = {
  label: string
  elapsed?: {duration: string; from: string}
}

function EventSequence({events}: {events: SequenceEvent[]}) {
  return <ol className="ctd-events">
    {events.map(({label,elapsed}) => <li key={label}>
      <span className="ctd-event-label">{label}</span>
      {elapsed && <p className="ctd-event-time"><strong>{elapsed.duration}</strong> {elapsed.from}</p>}
    </li>)}
  </ol>
}

const start1 = () => tr('Старт 1-го','Start 1')
const start2 = () => tr('Старт 2-го','Start 2')
const commonStart = () => tr('Общий старт','Shared start')
const firstPass = () => tr('1-й обгон','First pass')
const nextPass = () => tr('2-й обгон','Second pass')
const title = (lap: string) => tr('Длина круга · {{0}}','Lap length · {{0}}',lap)
const oneLap = (lap: string) => tr('1 круг ({{0}})','1 lap ({{0}})',lap)

function FuelDistances(props: TeachingDiagramProps) {
  const evidence = shortestRingDistances(props.lesson)
  if (!evidence) return null
  const arcs = [evidence.fourthStation,...evidence.loop]
  const pairs = arcs.map(({from,to}) => from + to)
  const distances = arcs.map(({paramId}) => bound(props,paramId))
  if (distances.some(distance => !distance)) return null
  const choices = [
    {label:'A',angle:0}, {label:'C',angle:120},
    {label:'D?',angle:56,candidate:true}, {label:'D?',angle:240,candidate:true},
  ]
  return <Figure title={tr('Кратчайшие расстояния по кольцу','Shortest distances around the ring')}>
    <div className="ctd-pair">
      <div className="ctd-short-road">
        <Track marks={choices} label={tr('Два положения точки D для проверки','Two possible positions for D to test')}>
          <Arc from={0} to={120} radius={30} className="ctd-highlight"/>
        </Track>
        <span>{tr('Без масштаба','Not to scale')}</span>
      </div>
      <dl className="ctd-key">
        {pairs.map((pair,index) => <div key={pair}><dt>{pair}</dt><dd>{distances[index]}</dd></div>)}
      </dl>
    </div>
    <p className="ctd-fuel-question">{tr('Где может быть D — на выделенной кратчайшей дуге AC или на другой? Проверьте по CD и DA.',
      'Could D lie on the highlighted shorter arc AC or on the other arc? Check using CD and DA.')}</p>
    <p className="ctd-fuel-question">{tr('Можно ли определить длину кольца? Что расстояние AB говорит о положении B и длине кратчайшей дуги BC?',
      'Can you determine the lap length? What does AB tell you about the location of B and the shorter arc BC?')}</p>
  </Figure>
}

function LateStart(props: TeachingDiagramProps, lap: string) {
  const {catalogId} = props.premises
  const practice = catalogId?.startsWith('ege-ring-observed-overtakes-')
  if (!practice && !catalogId?.startsWith('exercise-two-passes-')) return null
  const delay = bound(props, practice ? 'delayMinutes' : 'late')
  const first = bound(props, practice ? 'firstOvertakeMinutes' : 'first')
  const interval = bound(props, practice ? 'nextOvertakeMinutes' : 'lap')
  if (!delay || !first || !interval) return null
  return <Figure title={title(lap) + ' · ' + tr('Порядок событий','Event sequence')}>
    <EventSequence events={[
      {label:start1()},
      {label:start2(), elapsed:{duration:delay, from:tr('после старта 1-го','after Start 1')}},
      {label:firstPass(), elapsed:{duration:first, from:tr('после старта 2-го','after Start 2')}},
      {label:nextPass(), elapsed:{duration:interval, from:tr('после 1-го обгона','after first pass')}},
    ]}/>
    <div className="ctd-timed-detail">
      <Track marks={[{angle:0}]} label={commonStart()}><Arc from={8} to={67} arrow/></Track>
      <div>
        <p>{tr('Оба стартуют из одной точки. К старту второго путь первого меньше круга.',
          'Both start from the same point. At Start 2, the first has traveled less than one lap.')}</p>
        <p><strong>{tr('От 1-го до 2-го обгона','From first to second pass')}</strong>{' '}
          {tr('второй выигрывает {{0}}.','the second gains {{0}}.',oneLap(lap))}</p>
      </div>
    </div>
  </Figure>
}

function RaceFinish(props: TeachingDiagramProps, lap: string) {
  const {catalogId} = props.premises
  const teams = catalogId === 'ring-finish-gap'
  if (!teams && !catalogId?.startsWith('exercise-race-finishes-')) return null
  const laps = bound(props, teams ? 'laps' : 'count')
  const pass = bound(props, teams ? 'overtake' : 'lap')
  const finish = bound(props, teams ? 'gap' : 'mins')
  if (!laps || !pass || !finish) return null
  return <Figure title={title(lap) + ' · ' + tr('Порядок событий','Event sequence')}>
    <EventSequence events={[
      {label:commonStart()},
      {label:firstPass(), elapsed:{duration:pass, from:tr('от старта','from start')}},
      {label:teams ? tr('Финиш синей','Blue finish') : tr('Финиш 1-го','Finish 1')},
      {label:teams ? tr('Финиш зелёной','Green finish') : tr('Финиш 2-го','Finish 2'),
        elapsed:{duration:finish, from:teams ? tr('после финиша синей','after blue finish') : tr('после финиша 1-го','after Finish 1')}},
    ]}/>
    <div className="ctd-timed-detail">
      <Track marks={[{angle:0}]} label={commonStart()}><Arc from={8} to={346} arrow/></Track>
      <div>
        <p>{tr('К обгону {{0}} выигрывает {{1}}.','At the first pass the {{0}} has gained {{1}}.',
          teams ? tr('синяя команда','blue team') : tr('первый гонщик','first racer'),oneLap(lap))}</p>
        <p>{tr('Каждый проезжает {{0}} кругов.','Each completes {{0}} laps.',laps)}</p>
      </div>
    </div>
  </Figure>
}

function GainOneLap(props: TeachingDiagramProps, lap: string) {
  if (!props.premises.catalogId?.startsWith('exercise-lap-speed-')) return null
  const duration = bound(props,'mins')
  const firstSpeed = bound(props,'a')
  if (!duration || !firstSpeed) return null
  return <Figure title={title(lap)}>
    <div className="ctd-pair">
      <Track marks={[{angle:0}]} label={commonStart()}>
        <Arc from={8} to={346} arrow/>
      </Track>
      <dl className="ctd-key">
        <div><dt>{commonStart()}</dt><dd>{tr('В одну сторону','Same direction')}</dd></div>
        <div><dt>{tr('Скорость 1-го','Speed 1')}</dt><dd>{firstSpeed}</dd></div>
        <div><dt>{tr('За {{0}}','In {{0}}',duration)}</dt><dd>{tr('1-й выигрывает {{0}}','First gains {{0}}',oneLap(lap))}</dd></div>
      </dl>
    </div>
  </Figure>
}

function strictMeetingCutoff({lesson,premises}: TeachingDiagramProps) {
  const {question,parameters} = lesson
  if (!premises.automatic || question.kind !== 'firstCoincidence') return undefined
  const givens = parameters.filter(parameter => parameter.given)
  if (parameterIds(question.afterMinutes).some(id => !givens.some(parameter => parameter.id === id))) return undefined
  const cutoff = resolveQuantity(question.afterMinutes,givens,'min')
  if (cutoff.cmp(0) > 0) return tr('Время — от старта. Встречи — строго после {{0}} мин.',
    'Time from the start. Count meetings strictly after {{0}} min.', exact(cutoff))
}

function DirectionSketch(props: TeachingDiagramProps, lap: string) {
  const {lesson,premises} = props
  const {scene} = lesson
  if (scene.actors.length !== 2) return null
  const units = sceneUnits(scene)
  const opposite = /навстречу|противоположн[а-яё]+ (направлен|сторон)|opposite directions|towards? each other/iu.test(premises.condition)
  const same = /одном направлении|в одну сторону|same direction/iu.test(premises.condition)
  const half = same && /диаметрально противоположн|at opposite points/iu.test(premises.condition)
  const gapSource = lesson.parameters.find(parameter => parameter.id === 'gap' && parameter.given)
  const gap = same && gapSource && unitConversion(gapSource.unit,units.quantity) ? bound(props,'gap') : undefined
  const shared = /из (одной|той же) точки|у отметки|same (point|spot|place)|set off together from/iu.test(premises.condition)
  if (!half && !gap && !((opposite || same) && shared)) return null
  const size = coordinate(lesson,scene.extent)
  const distance = gap && coordinate(lesson,{param:'gap'})
  if (distance && (distance.cmp(0) <= 0 || distance.cmp(size) >= 0)) return null
  const angle = half ? 180 : distance ? distance.div(size).mul(360).toNumber() : 0
  const starts = angle ? [{label:'1',angle:0},{label:'2',angle,hollow:true}] : [{label:tr('Старт','Start'),angle:0}]
  const [first,second] = scene.actors
  const rates = [first,second].map(actor => {
    const stage = actor.stages[0]
    return stage && premises.quantity(stage.rate, units.rate,
      {kind:'stage',actorId:actor.id,stageId:stage.id,field:'rate',absolute:true}, true)
  })
  const advantage = half ? bound(props,'g') : undefined
  const cutoff = strictMeetingCutoff(props)
  return <Figure title={title(lap)}>
    <div className="ctd-pair">
      <Track marks={starts} label={angle ? tr('Две точки старта на кольце','Two starting points on the ring') : commonStart()}>
        {angle && !half ? <Arc from={0} to={angle} radius={30} className="ctd-highlight"/> : null}
        <Arc from={9} to={68} radius={37} arrow />
        {opposite ? <>
          <Arc from={-9} to={-68} radius={37} arrow/>
          <text x="18" y="-6">1</text><text x="-18" y="-6">2</text>
        </> : <Arc from={angle + 9} to={angle + 68} radius={angle ? 37 : 42} arrow/>}
      </Track>
      <dl className="ctd-key">
        <div><dt>{angle ? tr('Старт','Start') : commonStart()}</dt>
          <dd>{half ? tr('Точки напротив','Opposite points') : opposite ? tr('В противоположные стороны','Opposite directions') : tr('В одну сторону','Same direction')}</dd></div>
        {rates.map((speed,index) => speed && <div key={index}>
          <dt><span className={'ctd-key-dot' + (index ? ' ctd-key-open' : '')} />{index+1}</dt><dd>{speed}</dd>
        </div>)}
        {gap && <div><dt>{tr('Дуга 1 → 2','Arc 1 → 2')}</dt><dd>{gap}</dd></div>}
        {advantage && <div><dt>{tr('Разность скоростей','Speed difference')}</dt><dd>{advantage}</dd></div>}
      </dl>
    </div>
    {cutoff && <p className="ctd-cutoff">{cutoff}</p>}
  </Figure>
}

function ChosenArc({lesson,premises}: TeachingDiagramProps, lap: string) {
  if (!/выберем направление обхода|choose the direction around the track/iu.test(premises.condition)) return null
  const {scene} = lesson
  const named = scene.landmarks.filter(mark => premises.has({kind:'landmark',markId:mark.id,field:'name'}))
  const origin = named.find(mark => typeof mark.at === 'string' && q(mark.at).cmp(0) === 0)
  const destination = named.find(mark => mark !== origin)
  if (!origin || !destination || named.length !== 2) return null
  const length = premises.quantity(destination.at, sceneUnits(scene).quantity, {kind:'landmark',markId:destination.id,field:'coordinate'})
  if (!length) return null
  const size = coordinate(lesson,scene.extent), distance = coordinate(lesson,destination.at)
  if (distance.cmp(0) <= 0 || distance.cmp(size) >= 0) return null
  const angle = distance.div(size).mul(360).toNumber()
  const key = origin.label + ' → ' + destination.label
  return <Figure title={title(lap)}>
    <div className="ctd-pair">
      <Track marks={[{label:origin.label,angle:0},{label:destination.label,angle,hollow:true}]} label={key}>
        <Arc from={0} to={angle} radius={37} arrow className="problem-schematic__reference-arc"/>
      </Track>
      <dl className="ctd-key">
        <div><dt>{key}</dt><dd>{length}</dd></div>
        <div><dt>{tr('Стрелка','Arrow')}</dt><dd>{tr('Выбранное направление отсчёта','Chosen direction of measurement')}</dd></div>
      </dl>
    </div>
  </Figure>
}

function circular(props: TeachingDiagramProps) {
  const {lesson,premises} = props
  if (lesson.scene.environment === 'clock') return Clock(props)
  if (lesson.scene.environment !== 'ring') return null
  const fuel = FuelDistances(props)
  if (fuel) return fuel
  const lap = premises.quantity(lesson.scene.extent,sceneUnits(lesson.scene).quantity,{kind:'scene',field:'extent'})
  if (!lap) return null
  return ChosenArc(props,lap) ?? LateStart(props,lap) ?? RaceFinish(props,lap) ?? GainOneLap(props,lap) ?? DirectionSketch(props,lap)
}

export function CircularTeachingDiagram(props: TeachingDiagramProps) {
  return withAppLocale(props.language, () => circular(props))
}
