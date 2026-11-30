import type { ReactElement, ReactNode } from 'react'
import { sameScalar, type Scalar, type Stage } from '../domain/model'
import { q } from '../domain/rational'
import { unitConversion } from '../domain/units'
import type { TeachingDiagramProps } from './teachingDiagramTypes'
import './roadJourneyTeachingDiagram.css'

type Labels = readonly [russian: string, english: string]
type Props = TeachingDiagramProps
const text = (language: Props['language'], [russian, english]: Labels) => language === 'ru' ? russian : english
const reference = (id: string): Scalar => ({param:id})
const operation = (value: Scalar, op: 'add'|'sub'|'mul'|'div'): value is Extract<Scalar,{op:string}> =>
  typeof value !== 'string' && 'op' in value && value.op === op
const parameter = (value: Scalar): string | undefined =>
  typeof value !== 'string' && 'param' in value ? value.param : undefined

function stated(props: Props, id: string, unit: string) {
  const field = props.lesson.parameters.find(item => item.id === id)
  if (!field?.given || !unitConversion(field.unit, unit)) return
  const label = props.premises.valueOf({kind:'parameter',paramId:id,field:'value'})
  if (label) return {label, value:q(field.value)}
}

function positive(props: Props, id: string, unit: string) {
  const fact = stated(props,id,unit)
  return fact && fact.value.cmp(0) > 0 ? fact.label : undefined
}

function rate(props: Props, stage: Stage) {
  const id = parameter(stage.rate)
  return id && positive(props,id,'km/h')
}

function Panel({language, title, kind, unscaled, children}: {
  language: Props['language']; title: Labels; kind: string; unscaled?: boolean; children: ReactNode
}) {
  return <figure className="problem-schematic teaching-diagram road-journey-print" data-schematic={kind}>
    <figcaption>{text(language,title)}{unscaled && text(language,[' · без масштаба',' · not to scale'])}</figcaption>
    {children}
  </figure>
}

function DataTable({columns, rows}: {columns?: string[]; rows: string[][]}) {
  return <table className="road-journey-data">
    {columns && <thead><tr>{columns.map(column => <th scope="col" key={column}>{column}</th>)}</tr></thead>}
    <tbody>{rows.map(([label,...values]) => <tr key={label}>
      <th scope="row">{label}</th>
      {values.map((value,i) => <td key={i}>{value}</td>)}
    </tr>)}</tbody>
  </table>
}

const stageNames = {time:['Этап', 'Stage'], distance:['Участок','Leg'], pause:['Остановка','Stop']} as const

function StageTable(props: Props, rows: string[][], mode: 'time'|'distance', share = false) {
  const {language} = props
  return <Panel language={language} title={mode === 'time' ? ['Данные по этапам','Stage data'] : ['Данные по участкам','Leg data']}
    kind="road-journey-stages">
    <DataTable rows={rows} columns={[
      text(language,stageNames[mode]), text(language,['Скорость','Speed']),
      text(language,mode === 'time' ? share ? ['Доля времени','Share of time'] : ['Длительность','Duration']
        : share ? ['Доля пути','Share of distance'] : ['Длина','Distance']),
    ]}/>
  </Panel>
}

function stageCaption(language: Props['language'], mode: 'time'|'distance', index: number) {
  return text(language,stageNames[mode])+' '+(index+1)
}

function EqualLegs(props: Props, speeds: string[]) {
  const {language} = props
  return <Panel language={language} title={['Скорости на трёх равных участках','Speeds on three equal legs']} kind="road-equal-legs">
    <ol className="road-journey-equal-legs">
      {speeds.map((speed,index) => <li key={index}>{speed}</li>)}
    </ol>
  </Panel>
}

function linkedAverage(props: Props): ReactElement | null {
  const {lesson,language,premises} = props
  if (lesson.question.kind !== 'averageSpeed' || !('toStageId' in lesson.question)) return null
  const [actor, extraActor] = lesson.scene.actors
  if (!actor || extraActor || actor.id !== lesson.question.actorId || actor.stages.at(-1)?.id !== lesson.question.toStageId) return null
  const stages = actor.stages.slice(0,-1)
  const legs = stages.filter(stage => stage.rate !== '0')
  if (legs.length < 2 || !legs.every((stage,index) => stage.id === 'leg-'+(index+1))) return null
  const speeds = legs.map(stage => rate(props,stage))
  if (speeds.some(speed => speed === undefined)) return null

  if (legs.length === 3 && stages.length === 3 &&
      legs.every((stage,index) => parameter(stage.rate) === ['firstSpeed','secondSpeed','thirdSpeed'][index]) &&
      premises.catalogId === 'fipi-mr2026-basic-20.2')
    return EqualLegs(props,speeds as string[])

  if (!legs.every((stage,index) => parameter(stage.rate) === 'speeds'+index)) return null
  const mode = actor.stages.at(-1)?.start.kind === 'reaches' ? 'distance' : 'time'
  const share = premises.has({kind:'parameter',paramId:'fractions0',field:'value'})
  const rows: string[][] = []
  let index = 0
  for (const [stageIndex,stage] of stages.entries()) {
    if (stage.rate === '0') {
      const next = stages[stageIndex+1]?.start
      const pause = next?.kind === 'afterPrevious' && parameter(next.minutes) === 'stopMinutes' &&
        positive(props,'stopMinutes','min')
      if (!pause) return null
      // Only an absolute-duration column can hold the pause duration.
      rows.push(mode === 'time' && !share
        ? [text(language,stageNames.pause),'—',pause]
        : [text(language,[`Остановка на ${pause}`,`Stop for ${pause}`]),'',''])
      continue
    }
    const prefix = share ? 'fractions' : mode === 'time' ? 'minutes' : 'distances'
    const size = positive(props,prefix+index,share ? '1' : mode === 'time' ? 'min' : 'km')
    if (!size) return null
    rows.push([stageCaption(language,mode,index),speeds[index]!,size])
    index++
  }
  return StageTable(props,rows,mode,share)
}

function modelAverage(props: Props): ReactElement | null {
  const {lesson,language,premises} = props
  const target = lesson.question
  if (target.kind !== 'parameter' || target.paramId !== 'x' || lesson.scene.actors.length !== 1) return null
  const stages = lesson.scene.actors[0].stages
  if (![2,3].includes(stages.length) ||
    !stages.every((stage,index) => parameter(stage.rate) === ['a','b','c'][index])) return null
  const speeds = stages.map(stage => rate(props,stage))
  if (speeds.some(speed => speed === undefined)) return null
  if (stages.length === 2) {
    if (premises.catalogId !== 'exercise-equal-driving-times') return null
    return <Panel language={language} title={['Скорости по этапам','Speeds by stage']} kind="road-journey-stages">
      <DataTable columns={[text(language,['Этап','Stage']),text(language,['Скорость','Speed']),text(language,['Доля времени','Share of time'])]}
        rows={speeds.map((speed,index) => [stageCaption(language,'time',index),speed!,'½'])}/>
    </Panel>
  }
  if (premises.catalogId === 'exercise-equal-road-sections-1' || premises.catalogId === 'exercise-equal-road-sections-2')
    return EqualLegs(props,speeds as string[])
  for (const [mode,ids,unit] of [['time',['h','j','k'],'h'],['distance',['d','e','f'],'km']] as const) {
    const quantities = ids.map(id => positive(props,id,unit))
    if (quantities.every(size => size !== undefined)) return StageTable(props,
      speeds.map((speed,index) => [stageCaption(language,mode,index),speed!,quantities[index]!]),mode)
  }
  return null
}

function delayedDeparture(props: Props): ReactElement | null {
  const {lesson,language} = props
  if (!props.premises.catalogId?.startsWith('ege-road-recover-delay-')) return null
  const [plan, actual, extra] = lesson.scene.actors
  if (extra || plan?.id !== 'plan' || actual?.id !== 'actual') return null
  const [planned, plannedEnd] = plan.stages
  const [departure, actualEnd] = actual.stages
  if (departure?.start.kind !== 'time' || parameter(departure.start.minutes) !== 'delayMinutes' ||
      plannedEnd?.start.kind !== 'reaches' || actualEnd?.start.kind !== 'reaches' ||
      plannedEnd.start.markId !== actualEnd.start.markId || actualEnd.start.actorId !== actual.id) return null
  const delay = positive(props,'delayMinutes','min')
  const distance = positive(props,'remainingDistance','km')
  const speed = planned && rate(props,planned)
  if (!delay || !distance || !speed) return null
  return <Panel language={language} title={['Отправление и прибытие','Departure and arrival']} kind="road-departure-delay" unscaled>
    <div className="road-journey-schedules">
      <span className="road-journey-lane-label">{text(language,['По расписанию','Scheduled'])}</span>
      <div className="road-journey-lane" data-run="scheduled"><span>{distance} · {speed}</span></div>
      <span className="road-journey-lane-label">{text(language,['Фактически','Actual'])}</span>
      <div className="road-journey-lane" data-run="actual">
        <span className="road-journey-late">{text(language,['Задержка','Delay'])} · {delay}</span><span>{distance}</span>
      </div>
      <div className="road-journey-arrival">{text(language,['Прибытие вовремя','On-time arrival'])}</div>
    </div>
  </Panel>
}

function roundTrip(props: Props): ReactElement | null {
  const {lesson,language,premises} = props
  if (!['fipi-mr2026-profile-10.3','exercise-bike-return','exercise-bike-outward'].includes(premises.catalogId ?? '')) return null
  if (lesson.scene.actors.length !== 2 || lesson.scene.actors.some(actor => actor.glyph !== 'cyclist' || !actor.trialId)) return null
  const [out,back] = lesson.scene.actors
  if (!back.stages.some((stage,i) => i>0 && stage.rate === '0' && i < back.stages.length-1)) return null
  const relation = lesson.relations?.find(({left,right}) => operation(left,'div') && operation(right,'add') &&
    operation(right.left,'div') && sameScalar(left.left,right.left.left) && sameScalar(out.initial,'0') && sameScalar(back.initial,left.left))
  if (!relation || !operation(relation.left,'div') || !operation(relation.right,'add')) return null
  const distanceId = parameter(relation.left.left)
  const pauseId = parameter(relation.right.right)
  const distance = distanceId && positive(props,distanceId,'km')
  const pause = pauseId && positive(props,pauseId,'h')
  const gain = positive(props,'extra','km/h') ?? positive(props,'g','km/h')
  if (!distance || !pause || !gain) return null
  return <Panel language={language} title={['Одинаковая длительность поездок','Equal journey times']} kind="road-round-trip" unscaled>
    <div className="road-journey-comparison">
      <span>{text(language,['Туда А → Б','Outward A → B'])}</span><div><span>{text(language,['Движение','Moving'])} · {distance}</span></div>
      <span>{text(language,['Обратно Б → А','Return B → A'])}</span><div>
        <span>{text(language,['Движение','Moving'])} · {distance}</span>
        <span aria-hidden="true" className="road-journey-sum">+</span>
        <span className="road-journey-pause">{text(language,stageNames.pause)} · {pause}</span>
      </div>
    </div>
    <p>{text(language,['Скорость обратно выше на','Return speed is higher by'])} {gain}</p>
  </Panel>
}

function hillside(props: Props): ReactElement | null {
  const {lesson,language,premises} = props
  if (lesson.scene.actors.length !== 1 || lesson.scene.actors[0].glyph !== 'runner' ||
     !/спуск[аеу]?|downhill|descen[dt]/iu.test(premises.condition)) return null
  const distance = positive(props,'distance','km') ?? positive(props,'d','km')
  const total = positive(props,'totalTime','h') ?? positive(props,'t','h')
  const descent = positive(props,'descentTime','h') ?? positive(props,'h','h')
  const gain = positive(props,'gain','km/h') ?? positive(props,'g','km/h')
  if (!distance || !total || !descent || !gain) return null
  return <Panel language={language} title={['Данные задачи','Given measurements']} kind="road-hillside">
    <DataTable rows={[
      [text(language,['Вся тропа','Whole trail']),distance],
      [text(language,['Общее время','Total time']),total],
      [text(language,['Время спуска','Time downhill']),descent],
      [text(language,['Прибавка скорости на спуске','Speed increase downhill']),gain],
    ]}/>
  </Panel>
}

function meetingDuration(props: Props): ReactElement | null {
  const {lesson,language,premises} = props
  if (premises.catalogId !== 'exercise-cycle-duration') return null
  const [motor,cycle,extra] = lesson.scene.actors
  const delay = positive(props,'t','min')
  const gap = positive(props,'gap','h')
  if (!motor || cycle?.glyph !== 'cyclist' || extra || !delay || !gap ||
      !sameScalar(motor.initial,'0') || !sameScalar(cycle.initial,lesson.scene.extent)) return null
  const left = text(language,['Мотоциклист','Motorcyclist'])
  const right = text(language,['Велосипедист','Cyclist'])
  return <Panel language={language} title={['Движение до встречи','Travel until the meeting']} kind="road-meeting-duration" unscaled>
    <div className="road-journey-meeting">
      <span>{left} · {delay}</span><span>{right} · {delay}</span>
      <div className="road-journey-arrow" data-direction="right"/>
      <span className="road-journey-meet-point" aria-hidden="true"/>
      <div className="road-journey-arrow" data-direction="left"/>
      <span className="road-journey-meet-label">{text(language,['Встреча','Meeting'])}</span>
    </div>
    <DataTable columns={[text(language,['Участник','Traveller']),text(language,['Время на всю дорогу','Time for the full route'])]}
      rows={[[left,'T₁'],[right,'T₂']]}/>
    <p>{text(language,['Разность полных времён','Difference in full-route times'])} · <strong>T₂ − T₁ = {gap}</strong></p>
    <p>{text(language,[
      'Доля дороги на каждой стрелке = время до встречи ÷ время на всю дорогу',
      'Share of the route on each arrow = time to meet ÷ time for the full route',
    ])}</p>
  </Panel>
}

function cycleMotion(props: Props): ReactElement | null {
  const {lesson,language} = props
  if (!lesson.scene.repeatRoute || lesson.scene.actors.length !== 1 ||
      lesson.question.kind !== 'arrival' || lesson.question.answerQuantity !== 'cycle') return null
  const height = positive(props,'height','m')
  const climb = positive(props,'up','m')
  const slide = positive(props,'down','m')
  if (height && climb && slide) return <Panel language={language} title={['Подъём и спуск улитки','Snail’s climb and slide']} kind="road-snail" unscaled>
    <div className="road-journey-snail">
      <div className="road-journey-tree"><span>{text(language,['Вершина','Top'])} · {height}</span>
        <span>{text(language,['Основание · 0 м','Base · 0 m'])}</span></div>
      <div className="road-journey-climb">
        <span><b aria-hidden="true">↑</b> {text(language,['День','Day'])} · {climb}</span>
        <span><b aria-hidden="true">↓</b> {text(language,['Ночь','Night'])} · {slide}</span>
      </div>
    </div>
  </Panel>

  const target = positive(props,'target','m')
  const ahead = positive(props,'forwardTime','min')
  const behind = positive(props,'returnTime','min')
  const forwardRate = positive(props,'forwardRate','m/min')
  const returnRate = positive(props,'returnRate','m/min')
  if (!target || !ahead || !behind || !forwardRate || !returnRate) return null
  return <Panel language={language} title={['Один полный цикл движения','One complete motion cycle']} kind="road-repeated-cycle" unscaled>
    <div className="road-journey-cycle">
      <span>{text(language,['Вперёд','Forward'])} · {ahead} · {forwardRate}</span>
      <div className="road-journey-arrow" data-direction="right"/>
      <div className="road-journey-arrow" data-direction="left"/>
      <span>{text(language,['Назад','Back'])} · {behind} · {returnRate}</span>
    </div>
    <p>{text(language,['Сигнальная метка','Signal mark'])} · {target}</p>
  </Panel>
}

function JumpPair({language, rightFirst}: {language: Props['language']; rightFirst: boolean}) {
  const description = rightFirst ? ['Вправо, затем влево, снова в нуле','Right, then left, back at zero'] as const
    : ['Влево, затем вправо, снова в нуле','Left, then right, back at zero'] as const
  return <svg className="road-jump-example" role="img" aria-label={text(language,description)} viewBox="0 0 96 45">
    <path className="road-jump-reference" d="M14 20H82"/>
    <g transform={rightFirst ? undefined : 'translate(96 0) scale(-1 1)'}>
      <path d="M48 20 Q65 -7 82 20 M70 16 L82 20 L79 9 M82 20 Q65 47 48 20 M60 24 L48 20 L51 31"/>
      <circle cx="48" cy="20" r="2"/>
      <circle cx="82" cy="20" r="2"/>
    </g>
    <text x="48" y="43" textAnchor="middle">0</text>
    <text x={rightFirst ? 82 : 14} y="43" textAnchor="middle">{rightFirst ? '1' : '−1'}</text>
  </svg>
}

function jumps(props: Props): ReactElement | null {
  const {lesson,language,premises} = props
  if (premises.catalogId !== 'exercise-grasshopper' || lesson.scene.actors.length !== 2 ||
      lesson.scene.actors[0].id !== 'left' || lesson.scene.actors[1].id !== 'right' ||
      lesson.question.kind !== 'parameter' || lesson.question.paramId !== 'x') return null
  const count = stated(props,'n','1')
  if (!count || count.value.denominator !== 1n || count.value.cmp(1) < 0) return null
  const steps = count.value.numerator
  const radius = Number(steps > 8n ? 8n : steps)
  const ticks = Array.from({length:2*radius+1},(_,index) => index-radius)
  return <Panel language={language} title={['Прыжки по числовой прямой','Jumps on the number line']} kind="road-jumps">
    {steps > 2n && <div className="road-jump-pairs">
      <div>{text(language,['Примеры двух прыжков','Two-jump examples'])}</div>
      <JumpPair language={language} rightFirst={false}/>
      <JumpPair language={language} rightFirst/>
    </div>}
    <p>{text(language,['Всего прыжков','Total jumps'])} · <strong>{count.label}</strong></p>
    <p>{text(language,['Отметьте возможные конечные точки','Mark the possible endpoints'])}</p>
    <svg className="road-jump-line" role="img" viewBox="0 0 300 30"
      aria-label={text(language,['Пустая числовая прямая с началом в нуле','Blank number line with the start at zero'])}>
      <path d="M3 10H297 M8 6L3 10L8 14 M292 6L297 10L292 14"/>
      {ticks.map(tick => {
        const x = 150 + tick*17
        return <g key={tick}>
          <path d={`M${x} 7v6`}/>
          {tick === 0 && <circle cx={x} cy="10" r="2"/>}
          {Math.abs(tick) <= 1 && <text x={x} y="27" textAnchor="middle">{tick < 0 ? '−1' : tick}</text>}
        </g>
      })}
    </svg>
  </Panel>
}

/** The positions used only for playback never enter these figures. */
export function RoadJourneyTeachingDiagram(props: Props): ReactElement | null {
  if (props.lesson.scene.environment !== 'road' || !props.premises.catalogId) return null
  return linkedAverage(props) ?? modelAverage(props) ?? delayedDeparture(props) ?? roundTrip(props)
    ?? cycleMotion(props) ?? hillside(props) ?? meetingDuration(props) ?? jumps(props)
}
