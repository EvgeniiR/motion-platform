import { type ReactNode } from 'react'
import { displayLesson } from '../content/builtinLocale'
import { statementDirection, type LinkedStatement } from '../content/statementNodes'
import { workRunLabel } from '../content/workComparisonText'
import { sameGivenQuantity, sceneUnits, displayQuantityUnit, resolveQuantity, unitConversion } from '../domain/units'
import { parameterIds, riverCurrent, sameScalar, type Actor, type Landmark, type Lesson, type Observation, type Scalar, type Stage } from '../domain/model'
import { conventionalClockStart } from '../domain/clock'
import { q, type Rational } from '../domain/rational'
import { exact } from '../timeline/labels'
import { tr } from '../i18n/messages'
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

type RouteMark = {id?: string; label: string; value?: string}

function VisibleMarks({marks, continues, span}: {marks: RouteMark[]; continues?: 1 | -1; span?: string}) {
  return <><div className="problem-schematic__marks">
    {marks.map(({label, value}, index) => <div key={index}>
      <span className="problem-schematic__mark" aria-hidden="true">
        {continues === -1 && index === 0 && <span className="problem-schematic__extension" data-side="left"/>}
        {continues === 1 && index === marks.length - 1 && <span className="problem-schematic__extension" data-side="right"/>}
      </span>
      <span>{label}</span>
      {value && <span className="problem-schematic__mark-value">{value}</span>}
    </div>)}
  </div>
    {span && <div className="problem-schematic__span">{span}</div>}
  </>
}

function routeContinuation({lesson,premises}: Props, marks: RouteMark[]) {
  const {question,scene} = lesson
  if (question.kind !== 'catch' || marks.length < 2 || scene.environment !== 'road') return
  const follower = scene.actors.find(actor => actor.id === question.secondId)
  const trigger = follower?.stages.find(stage => stage.id === question.afterStageId)
  if (!follower || trigger?.start.kind !== 'reaches' || trigger.start.actorId !== question.firstId ||
    !premises.has({kind:'stage',actorId:follower.id,stageId:trigger.id,field:'start'})) return
  const leader = scene.actors.find(actor => actor.id === question.firstId)
  if (!leader || leader.stages.length !== 1 || !stageRate(lesson,premises,leader,leader.stages[0])) return
  const direction = statementDirection(lesson,leader.stages[0].rate,sceneUnits(scene).rate)
  const edge = direction === 1 ? marks.at(-1) : direction === -1 ? marks[0] : undefined
  if (edge?.id === trigger.start.markId) return direction || undefined
}

function Route(props: Props) {
  const {lesson, premises} = props
  const {scene} = lesson
  const units = sceneUnits(scene)
  const separateTrials = scene.actors.some(actor => actor.trialId !== undefined || actor.current !== undefined)
  let marks: RouteMark[] = separateTrials ? [] : scene.landmarks.filter(mark => markName(premises,mark)).flatMap(mark => {
    const value = premises.quantity(mark.at, units.quantity, {kind:'landmark', markId:mark.id, field:'coordinate'})
    const origin = zeroLiteral(mark.at)
    return value || origin ? [{id:mark.id, label:mark.label, value, at: resolveQuantity(mark.at,lesson.parameters,units.quantity)}] : []
  }).sort((a,b) => a.at.cmp(b.at)).map(({id,label,value}) => ({id,label,value}))
  const starts = scene.actors.map(actor => actor.initial)
  const same = starts.length === 2 && sameGivenQuantity(starts[0], starts[1], lesson.parameters, units.quantity)
  const road = scene.environment === 'road'
  const river = scene.environment === 'river'
  const parallelVessels = scene.actors.length > 1 && scene.actors.every(actor => actor.glyph === 'boat' && actor.length !== undefined) &&
    /параллельн[а-я]+ курс|parallel course/iu.test(premises.condition)
  if (parallelVessels) {
    const sameDirection = /одном направлении|same direction/iu.test(premises.condition)
    const rows = scene.actors.flatMap(actor => {
      const length = actor.length && premises.quantity(actor.length,units.quantity)
      return length ? [{key:actor.id,label:actor.name,value:length, graphic:<TrackGlyph kind={actor.artwork === 'cargoShip' ? 'cargoShip' : 'ship'} direction={sameDirection ? 1 : undefined}/>}] : []
    })
    const [lead, fast] = ['lead','fast'].map(id => scene.actors.find(actor => actor.id === id))
    const measurements = remainingParameters(props)
    if (lead && fast) {
      const before = measurements.find(row => row.key === 'before')
      const after = measurements.find(row => row.key === 'after')
      if (before && /нос .+ позади корм|bow .+ behind .+ stern/iu.test(premises.condition)) {
        before.label = tr('До обгона · «{{0}}» (нос) — «{{1}}» (корма)', 'Before passing · {{0}} bow to {{1}} stern',fast.name,lead.name)
      }
      if (after && /корма .+ впереди нос|stern .+ ahead of .+ bow/iu.test(premises.condition)) {
        after.label = tr('После обгона · «{{0}}» (корма) — «{{1}}» (нос)', 'After passing · {{0}} stern to {{1}} bow',fast.name,lead.name)
      }
    }
    return <Panel title={tr('Параллельные курсы','Parallel courses')} type="ship" unscaled
      rows={[...rows,...measurements]}/>
  }
  let span: string | undefined
  if (!separateTrials && !marks.length && river && scene.landmarks.filter(mark => mark.appearance === 'pier').length === 2 &&
    /причал|пристан|piers?|docks?/iu.test(premises.condition) && riverDirection(lesson,premises)) {
    const [starting,ending] = scene.landmarks.filter(mark => mark.appearance === 'pier')
    const value = premises.quantity(ending.at,units.quantity)
    if (zeroLiteral(starting.at)) span = value
    marks = [
      {label:tr('Верхний причал','Upstream pier'), value:undefined},
      {label:tr('Нижний причал','Downstream pier'), value:span ? undefined : value},
    ]
  } else if (river && marks.length === 2 && marks[0].id && !marks[0].value &&
    /Расстояние между ними —|The two points are |ниже верхней пристани по течению|lies .* downstream from/iu.test(premises.condition)) {
    span = marks[1].value
    marks[1] = {...marks[1],value:undefined}
  }
  if (!marks.length && road && same && /из одной точки|from the same (point|place)/iu.test(premises.condition)) {
    marks = [{label:tr('Общий старт','Shared starting point'), value:undefined}]
  }
  // A road model can use its coordinate to illustrate a different quantity,
  // such as the evolving speed of a car. Its rate is not a route speed.
  let rows = unitConversion(units.quantity, 'm') ? scene.actors.flatMap(actor => stageRows(props,actor)) : []
  if (scene.actors.length === 1 && /яхт[еы]|yacht/iu.test(premises.condition) && /самолёт|самолет|plane/iu.test(premises.condition) && rows.length === 2) {
    rows = [{...rows[0],label:tr('Туда · яхта','Outward · yacht')}, {...rows[1],label:tr('Обратно · самолёт','Return · plane')}]
  }
  const direction = river ? riverDirection(lesson,premises) : undefined
  const carriesCurrent = /течени|вниз по реке|current|downstream|upstream/iu.test(premises.condition)
  if (!separateTrials && river && carriesCurrent && scene.current !== undefined && (direction || marks.length === 2)) {
    const current = premises.quantity(scene.current,units.rate,{kind:'scene',field:'current',absolute:true},true)
    rows.unshift({key:'current', label:tr('Течение','Current'), value:current ?? '', graphic:direction ? <Arrow direction={direction}/> : undefined})
  }
  // Roles and descriptive labels provide a compact table for inverse problems
  // whose numeric inputs are not tied to individual motion stages.
  const shown = [...rows, ...remainingParameters(props)]
  if (!marks.length && !shown.length) return null
  const title = river ? tr('Речной маршрут · схема','River journey schematic') : tr('Схема маршрута','Route schematic')
  const shownMarks = marks.slice(0,6)
  return <Panel title={title} type={scene.environment} rows={shown} unscaled
    graphic={shownMarks.length > 0 && <VisibleMarks marks={shownMarks} span={span} continues={routeContinuation(props,shownMarks)}/>}/>
}

type TrackDrawing = 'train' | 'ship' | 'cargoShip' | 'bridge' | 'pole' | 'signal' | 'viaduct' | 'tunnel' | 'gallery' | 'platform' | 'measurementZone' | 'woods'

function TrackGlyph({kind,direction}: {kind:TrackDrawing; direction?:1|-1}) {
  return <svg className="problem-schematic__vehicle" data-track-drawing={kind} aria-hidden="true" viewBox="0 0 56 18">
    <g transform={direction === -1 ? 'translate(56 0) scale(-1 1)' : undefined}>
      {kind === 'train' && <>
        <path d={direction ? 'M4 13V6h28l7 5v2Z' : 'M4 13V6h35v7Z'}/>
        <circle cx="10" cy="14" r="2"/><circle cx="32" cy="14" r="2"/>
      </>}
      {kind === 'ship' && <path d="M4 10h35l-5 5H10Zm8 0V5h13v5m-9-5V2h5v3"/>}
      {kind === 'cargoShip' && <path d="M4 10h35l-5 5H10Zm3 0V3h7v7m3 0V6h7v4m3 0V6h8v4"/>}
      {kind === 'viaduct' && <path d="M4 16V6h35v10M4 16q6-14 12 0m0 0q6-14 12 0m0 0q6-14 11 0"/>}
      {kind === 'tunnel' && <path d="M4 15V9q3-8 13-8h9q10 0 13 8v6M10 15V9q3-5 11-5t12 5v6M4 15h35"/>}
      {kind === 'gallery' && <path d="M4 16V4h35v12M4 2h35M13 5v11m9-11v11m9-11v11M4 16h35"/>}
      {kind === 'platform' && <path d="M4 15h35M4 12V7h35v5M8 9h3m4 0h3m4 0h3m4 0h3"/>}
      {kind === 'measurementZone' && <path d="M4 14h35M10 13V3m24 10V3M11 5h3m3 0h3m3 0h3m3 0h3"/>}
      {kind === 'woods' && <path d="M4 15h35m-31 0V9m-4 0 4-7 4 7Zm17 6V8m-5 0 5-7 5 7Zm13 7V9m-4 0 4-7 4 7Z"/>}
      {kind === 'signal' && <><path d="M4 14h35M21 14V9m-3 0V2h6v7Z"/><circle cx="21" cy="4.5" r=".68"/><circle cx="21" cy="7" r=".68"/></>}
      {kind === 'bridge' && <path d="M4 16V9h35v7M4 5h35M4 2v5m35-5v5"/>}
      {kind === 'pole' && <path d="M4 14h35m-17 0V4m-3 3h6"/>}
      {direction && <path d="M42 10h12m-4-3 4 3-4 3"/>}
    </g>
  </svg>
}

function PassageSketch({direction}: {direction:1|-1}) {
  return <svg className="problem-schematic__passage" viewBox="0 0 340 100" role="img"
    aria-label={tr('Положения состава в начале и конце проезда','Train positions at the start and end of passage')}>
    {[tr('Въезд головы','Front enters'),tr('Выход хвоста','Rear clears')].map((label,index) => {
      const trainStart = index === 0 ? 127 : 259
      const trainCentre = trainStart + 28
      const mirror = direction < 0 ? 'translate(442 0) scale(-1 1)' : undefined
      return <g key={label} transform={`translate(0 ${50 * index})`}>
        <text className="problem-schematic__passage-event" x="4" y="29">{label}</text>
        <path d="M112 28h218"/>
        <path className="problem-schematic__bridge-deck" d="M183 30h76M186 31v14m70-14v14M188 33l12 12m54-12-12 12"/>
        <text x="221" y="45">{tr('Мост','Bridge')}</text>
        <g transform={mirror}>
          <g transform={`translate(${trainStart} 0)`}>
            <path className="problem-schematic__train-body" d="M0 25v-9h23v9ZM25 25v-9h11v-4h12l8 7v6Z"/>
            {[7,18,32,49].map(x => <circle className="problem-schematic__ink" key={x} cx={x} cy="26.5" r="1.5"/>)}
          </g>
          <path className="problem-schematic__passage-direction" d={`M${trainCentre + 19} 6h28m-4-4 4 4-4 4`}/>
        </g>
        <text x={direction > 0 ? trainCentre : 442 - trainCentre} y="9">{tr('Поезд','Train')}</text>
      </g>
    })}
  </svg>
}

function Rail(props: Props) {
  const {lesson, premises} = props
  const {scene, question} = lesson
  const quantities = sceneUnits(scene)
  const trains = scene.actors.filter(actor => actor.glyph === 'train')
  const rows: Row[] = trains.flatMap(actor => {
    const length = actor.length && premises.quantity(actor.length, quantities.quantity)
    const rate = actor.stages[0] && stageRate(lesson,premises,actor,actor.stages[0])
    const motion = rate && statementDirection(lesson,actor.stages[0].rate,quantities.rate)
    return [{
      key:actor.id, label:actor.name, value:[length && tr('длина {{0}}','length {{0}}',length),rate].filter(Boolean).join(' · '),
      graphic:<TrackGlyph kind="train" direction={motion || undefined}/>,
    }]
  })
  let passage: ReactNode
  if (question.kind === 'trainPassage') {
    const start = scene.landmarks.find(mark => mark.id === question.entryMarkId)
    const end = scene.landmarks.find(mark => mark.id === question.exitMarkId)
    const isBridge = start?.role === 'bridgeStart' && end?.role === 'bridgeEnd'
    if (isBridge) {
      const explicitLength = premises.quantity(end.at,quantities.quantity,{kind:'landmark',markId:end.id,field:'coordinate'},true)
      const startsAtOrigin = zeroLiteral(start.at)
      if (explicitLength && startsAtOrigin) {
        const train = trains.find(actor => actor.id === question.actorId)
        const first = train?.stages[0]
        const speed = train && first && stageRate(lesson,premises,train,first)
        const direction = speed && first && statementDirection(lesson,first.rate,quantities.rate)
        if (train && direction && direction === statementDirection(lesson,end.at,quantities.quantity)) {
          passage = <PassageSketch direction={direction}/>
          const row = rows.find(row => row.key === train.id)
          if (row) delete row.graphic
        }
        rows.push({key:'bridge',label:tr('Длина моста','Bridge length'),value:explicitLength,
          graphic:passage ? undefined : <TrackGlyph kind="bridge"/>})
      }
    }
  }
  if (/столб|мачт|светофор|pole|mast|signal/iu.test(premises.condition)) {
    const signal = scene.landmarks.some(mark => mark.artwork === 'signal')
    rows.push({key:'pole',label:tr('Отметка на пути','Track reference mark'),value:'',graphic:<TrackGlyph kind={signal ? 'signal' : 'pole'}/>})
  }
  rows.push(...remainingParameters(props).map(row => {
    const exit = scene.landmarks.find(mark => mark.id.endsWith('-exit') && parameterIds(mark.at).includes(row.key));
    const art = exit?.artwork;
    const span = art === 'viaduct' || art === 'tunnel' || art === 'gallery' || art === 'platform' || art === 'measurementZone' || art === 'woods';
    return span ? {...row, graphic:<TrackGlyph kind={art}/>} : row;
  }))
  if (!rows.some(row => row.value) || !trains.length) return null
  return <Panel title={tr('Схема проезда','Train passage schematic')} type="rail" rows={rows} graphic={passage} unscaled/>
}

function Clock({lesson, premises}: Props) {
  const time = premises.valueOf({kind:'clockStart'})
  if (!time || time !== conventionalClockStart(lesson)) return null
  const [hour, minute] = time.split(':').map(Number)
  const graphic = <svg className="problem-schematic__clock" viewBox="-38 -38 76 76" role="img"
    aria-label={tr('На часах {{0}}','Clock face showing {{0}}', time)}>
    <circle r="33"/>
    {Array.from({length:12},(_,i) => <path key={i} d={i % 3 === 0 ? 'M0-31v5' : 'M0-31v3'} transform={'rotate(' + i * 30 + ')'}/>)}
    <text y="-19">12</text><text x="22" y="3">3</text><text y="24">6</text><text x="-22" y="3">9</text>
    <path d="M0 0v-15" transform={'rotate(' + (hour*30 + minute/2) + ')'} strokeWidth="2.8"/>
    <path d="M0 0v-24" transform={'rotate(' + minute*6 + ')'}/>
    <circle r="2" className="problem-schematic__ink"/>
  </svg>
  return <Panel title={tr('Начальное положение стрелок · {{0}}','Starting hand positions · {{0}}',time)} type="clock" graphic={graphic}/>
}

function ReferenceArc({angle}: {angle:number}) {
  const radius = 30
  const sin = Math.sin(angle), cos = Math.cos(angle)
  const x = radius*sin, y = -radius*cos
  const backX = x - 5*cos, backY = y - 5*sin
  return <path className="problem-schematic__reference-arc"
    d={['M',0,-radius,'A',radius,radius,0,angle > Math.PI ? 1 : 0,1,x,y,
      'M',backX + 2.4*sin,backY - 2.4*cos,'L',x,y,'L',backX - 2.4*sin,backY + 2.4*cos].join(' ')}/>
}

function Ring(props: Props) {
  const {lesson,premises} = props
  const {scene} = lesson
  const units = sceneUnits(scene)
  const extent = premises.quantity(scene.extent, units.quantity, {kind:'scene', field:'extent'})
  if (!extent) return null
  const marks = scene.landmarks.filter(mark => markName(premises,mark))
  const place = (mark: Landmark) => {
    const recorded = premises.quantity(mark.at, units.quantity,{kind:'landmark', markId:mark.id, field:'coordinate'})
    if (!recorded && !zeroLiteral(mark.at)) return []
    const size = resolveQuantity(scene.extent,lesson.parameters,units.quantity)
    if (size.cmp(0) <= 0) return []
    const angle = resolveQuantity(mark.at,lesson.parameters,units.quantity).div(size).mod(1).toNumber() * 2 * Math.PI
    return [{mark, angle, x: 24 * Math.sin(angle), y: -24 * Math.cos(angle)}]
  }
  const points = marks.flatMap(place)
  const origin = points.length === 2 ? points.find(point => point.angle === 0) : undefined
  const destination = origin && /выберем направление обхода|choose the direction around the track/iu.test(premises.condition)
    ? points.find(point => point.angle > 0) : undefined
  const opposite = /навстречу|противоположн[а-я]+ направлен|opposite direction|toward[ s]+each other/iu.test(premises.condition)
  const same = /одном направлении|same direction/iu.test(premises.condition)
  const twoMarkers = !points.length && same && scene.actors.length === 2 &&
    /впереди|отрыв|ahead of|initial (lead|gap)/iu.test(premises.condition)
  const gapSource = twoMarkers && zeroLiteral(scene.actors[0].initial) ? scene.actors[1].initial : undefined
  const givenGap = gapSource === undefined ? undefined : premises.quantity(gapSource,units.quantity)
  const size = resolveQuantity(scene.extent,lesson.parameters,units.quantity)
  const separation = givenGap && gapSource !== undefined && size.cmp(0) > 0
    ? resolveQuantity(gapSource,lesson.parameters,units.quantity).div(size).mod(1).toNumber() : 0
  const graphic = <svg className="problem-schematic__ring" viewBox="-35 -35 70 70" aria-hidden="true">
    <circle r="24"/>
    {destination && <ReferenceArc angle={destination.angle}/>}
    {points.slice(0,4).map(({mark,x,y}) => <g key={mark.id}>
      <circle cx={x} cy={y} r="2" className="problem-schematic__ink"/>
      <text x={x*.58} y={y*.58} dominantBaseline="central">{mark.label.length < 4 ? mark.label : ''}</text>
    </g>)}
    {!points.length && /из одной точки|same point|same spot/iu.test(premises.condition) && <circle cy="-24" r="2.4" className="problem-schematic__ink"/>}
    {separation && <>
      <circle cy="-24" r="2.4" className="problem-schematic__ink"/>
      <circle cx={24 * Math.sin(separation * 2 * Math.PI)} cy={-24 * Math.cos(separation * 2 * Math.PI)} r="2.4" className="problem-schematic__ink"/>
    </>}
    {(opposite || same) && <path d="M8-29a30 30 0 0 1 21 23m-4-4 4 4 2-5"/>}
    {opposite && <path d="M-8-29a30 30 0 0 0-21 23m4-4-4 4-2-5"/>}
  </svg>
  const rows = remainingParameters(props)
  if (givenGap) rows.push({key:'initial-gap',label:tr('Начальный отрыв вдоль круга','Initial gap along the track'),value:givenGap})
  if (origin && destination) {
    const value = premises.quantity(destination.mark.at,units.quantity,{kind:'landmark',markId:destination.mark.id,field:'coordinate'})
    if (value) rows.push({key:'reference-arc',label:origin.mark.label + ' → ' + destination.mark.label,value})
  } else if (!rows.length && points.length > 1) {
    for (const mark of marks) {
      const value = premises.quantity(mark.at,units.quantity,{kind:'landmark',markId:mark.id,field:'coordinate'})
      if (value) rows.push({key:mark.id, label:mark.label, value})
    }
  }
  return <Panel title={tr('Длина круга · {{0}}','Lap length · {{0}}',extent)} type="ring" graphic={graphic} rows={rows}/>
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

function observedName({lesson,premises}: Props, quantity: Observation['quantity']) {
  const {scene} = lesson
  if (quantity.kind === 'stock') return scene.environment === 'tank' ? tr('Объём воды','Water volume') : tr('Объём работы','Work completed')
  const actor = scene.actors.find(item => item.id === quantity.actorId)
  const name = actor?.name
  const trainEnd = actor?.glyph === 'train' && actor.length && quantity.kind !== 'distance'
  const stage = trainEnd && actor.stages.length === 1 ? actor.stages[0] : undefined
  const direction = actor && stage && stageRate(lesson,premises,actor,stage) ? motionDirection(lesson,actor,stage) : undefined
  const label = quantity.kind === 'distance' ? tr('Путь','Distance') :
    direction ? ((quantity.kind === 'leftEnd') === (direction > 0) ? tr('Хвост','Rear') : tr('Голова','Front')) :
    quantity.kind === 'leftEnd' ? tr('Левый конец','Left end') : trainEnd ? tr('Правый конец','Right end') : tr('Координата','Position')
  return name ? name + ' · ' + label : label
}

function Observations(props: Props) {
  const {lesson,premises} = props
  const units = sceneUnits(lesson.scene)
  const records = (lesson.observations ?? []).flatMap(observation => {
    const minutes = q(observation.minutes)
    const seconds = minutes.mul(60)
    const timeLabels = [amount(minutes,units.time)]
    if (premises.automatic && observation.quantity.kind === 'leftEnd' && seconds.denominator === 1n)
      timeLabels.push(amount(seconds, 's'))
    const value = amount(q(observation.value),units.quantity)
    // Match the time and reading within one declarative sentence of the condition.
    const time = timeLabels.find(label => premises.condition.split(/(?<=[.!?])\s+/u).some(line =>
      !line.trim().endsWith('?') && includesTerm(line,label) && includesTerm(line,value)))
    return time ? [{observation,time,value}] : []
  })
  if (!records.length) return null
  return <figure className="problem-schematic" data-schematic="observations">
    <figcaption>{tr('Данные измерений','Recorded measurements')}</figcaption>
    <table className="problem-schematic__observations">
      <thead><tr><th scope="col">{tr('Время','Time')}</th><th scope="col">{tr('Что измеряли','Quantity')}</th><th scope="col">{tr('Значение','Reading')}</th></tr></thead>
      <tbody>{records.map(({observation,time,value}) => <tr key={observation.id}>
        <td>{time}</td><td>{observedName(props,observation.quantity)}</td><td>{value}</td>
      </tr>)}</tbody>
    </table>
  </figure>
}

export function ProblemSchematic({lesson: source, statement, verifiedStatement, verifiedCatalogId}: {
  lesson: Lesson; statement: string; verifiedStatement?: LinkedStatement; verifiedCatalogId?: string;
}) {
  const lesson = displayLesson(source)
  const premises = readPrintPremises(lesson,statement,verifiedStatement,verifiedCatalogId)
  if (!premises) return null
  const props = {lesson,premises}
  if (lesson.workComparison) return <WorkComparison {...props}/>
  if (lesson.observations?.length) {
    const measured = Observations(props)
    if (measured) return measured
  }
  switch (lesson.scene.environment) {
    case 'road':
    case 'river':
    case 'lake':
      return <Route {...props}/>
    case 'rail':
      return <Rail {...props}/>
    case 'ring':
      return <Ring {...props}/>
    case 'clock':
      return <Clock {...props}/>
    case 'work':
    case 'tank':
      return <Accumulation {...props}/>
  }
}
