import type { CSSProperties, ReactElement } from 'react'
import { statementDirection } from '../content/statementNodes'
import { q } from '../domain/rational'
import { resolveQuantity, sceneUnits } from '../domain/units'
import type { AppLocale } from '../i18n/locale'
import { intervalPlacement, qualitativeOffset, type IntervalPlacement } from './roadIntervalPlacement'
import type { TeachingDiagramProps } from './teachingDiagramTypes'
import './roadComparisonTeachingDiagram.css'

type Label = [ru:string, en:string]
type Ends = [from:string, to:string]
type Leg = {distance:string; speed:string}
type Lane = {
  name:string; detail?:string; split?:{at:number; legs:[Leg, Leg]}; durationParts?:[string,string]
  meeting?:{placement:IntervalPlacement; offset:number; label:string}
}

function local(language:AppLocale, [ru,en]:Label) {
  return language === 'ru' ? ru : en
}

const sameRoute:Label = ['Один маршрут', 'The same route']
const arrivalRoute:Label = ['Один маршрут · одинаковое время в пути', 'Same route · equal travel times']
const sameStart:Label = ['Одновременный старт', 'Simultaneous start']
const sameFinish:Label = ['Одновременный финиш', 'Simultaneous finish']
const routeStart:Label = ['Начало маршрута', 'Route start']
const routeFinish:Label = ['Финиш', 'Finish']
const first:Label = ['Первый', 'First']
const second:Label = ['Второй', 'Second']

function labelText(text:string) {
  return text.split(/([−-]?\d+(?:[.,/]\d+)* (?:км\/ч|km\/h|км|km|мин|min|ч|h))(?!\p{L})/gu).map((part,i) =>
    i%2 ? <span key={i} className="road-comparison__quantity">{part}</span> : part)
}

function given(props:TeachingDiagramProps, id:string, unit?:string) {
  const parameter = props.lesson.parameters.find(entry => entry.id === id)
  if (!parameter?.given) return
  const text = props.premises.valueOf({kind:'parameter', paramId:id, field:'value'})
  if (!text) return
  const value = unit ? resolveQuantity({param:id},props.lesson.parameters,unit) : q(parameter.value)
  if (value) return {text, value}
}

function comparison(props:TeachingDiagramProps, id:string, magnitude:string, direction:'faster'|'slower') {
  const value = given(props,id)
  if (!value) return
  return direction === 'faster'
    ? local(props.language,[`на ${value.text} быстрее ${magnitude}`, `${value.text} faster ${magnitude}`])
    : local(props.language,[`на ${value.text} медленнее ${magnitude}`, `${value.text} slower ${magnitude}`])
}

function Tracks({title, ends, lanes, type, mode = 'forward'}: {
  title:string; ends:Ends; lanes:Lane[]; type:string; mode?:'forward'|'facing'|'time'
}) {
  return <figure className="problem-schematic teaching-diagram road-comparison" data-schematic="road-comparison" data-comparison={type}>
    <figcaption>{labelText(title)}</figcaption>
    <div className="road-comparison__ends"><span>{ends[0]}</span><span>{ends[1]}</span></div>
    {lanes.map(({name,detail,split,durationParts,meeting}) => <div className="road-comparison__lane" key={name}>
      <div className="road-comparison__label"><strong>{name}</strong>{detail && <span>{labelText(detail)}</span>}</div>
      {meeting ? <div className="road-comparison__meeting" data-meeting={meeting.placement}
        style={{'--road-meet':(50 + meeting.offset)+'%'} as CSSProperties}>
        <span className="road-comparison__meeting-leg" data-direction="right"><i aria-hidden="true"/></span>
        <span className="road-comparison__meeting-leg" data-direction="left"><i aria-hidden="true"/></span>
        <span className="road-comparison__meeting-mark">{meeting.label}</span>
      </div> : <div className="road-comparison__track" data-track={mode} data-duration-parts={durationParts ? '' : undefined}
        aria-hidden={durationParts ? undefined : true}>
        {mode === 'facing' && <i/>}
        {split && <span className="road-comparison__split" style={{left:split.at+'%'}}/>}
        {durationParts && <><span>{labelText(durationParts[0])}</span><span>+</span><span>{labelText(durationParts[1])}</span></>}
      </div>}
      {split && <div className="road-comparison__legs" style={{'--road-leg':split.at+'%'} as CSSProperties}>
        {split.legs.map((leg,i) => <span className="road-comparison__leg" key={i}>
          <strong>{labelText(leg.distance)}</strong> <span>{labelText(leg.speed)}</span>
        </span>)}
      </div>}
    </div>)}
  </figure>
}

function sameDistance(props:TeachingDiagramProps, id:string) {
  const practice = id.startsWith('ege-road-time-gap-')
  const fipi = id === 'fipi-mr2026-profile-10.5'
  const distance = given(props,practice || fipi ? 'distance' : 'd')
  const gain = given(props,practice || fipi ? 'speedDifference' : 'g')
  const gap = given(props,practice || fipi ? 'timeDifferenceHours' : 'gap')
  if (!distance || !gain || !gap) return null
  const {language} = props
  const driver = id === 'exercise-driver-cyclist'
  const slow = local(language,driver ? ['Велосипедист', 'Cyclist'] : practice ? ['Медленный', 'Slower'] : second)
  const fast = local(language,driver ? ['Автомобиль', 'Car'] : practice ? ['Быстрый', 'Faster'] : first)
  const less = local(language,[
    `на ${gain.text} быстрее · в пути на ${gap.text} меньше`,
    `${gain.text} faster · travels for ${gap.text} less`,
  ])
  return <Tracks type="same-distance" title={local(language,sameRoute)}
    ends={[local(language,fipi ? sameStart : routeStart),local(language,routeFinish)]}
    lanes={[{name:fast,detail:distance.text+' · '+less},{name:slow,detail:distance.text}]}/>
}

const practiceFinishes:Readonly<Record<string,Label>> = {
  'ege-road-equal-arrival-01':['Конец трассы','End of the track'],
  'ege-road-equal-arrival-02':['Ворота порта','Port gates'],
  'ege-road-equal-arrival-03':['Пристань','Dock'],
  'ege-road-equal-arrival-04':['Второй терминал','Second terminal'],
  'ege-road-equal-arrival-05':routeFinish,
}

function practiceArrival(props:TeachingDiagramProps, finish:Label) {
  const lengths = [given(props,'firstSegmentDistance'),given(props,'secondSegmentDistance')] as const
  const speed = given(props,'firstSegmentSpeed')
  const advantage = comparison(props,'secondSpeedAdvantage',local(props.language,['первого','than the first']),'faster')
  if (!lengths[0] || !lengths[1] || !speed || !advantage) return null
  const {language} = props
  const [a,b] = lengths
  if (a.value.cmp(0) <= 0 || b.value.cmp(0) <= 0) return null
  return <Tracks type="equal-arrival" title={local(language,arrivalRoute)}
    ends={[local(language,sameStart),local(language,finish)]}
    lanes={[
      {name:local(language,first),detail:local(language,['постоянная скорость','constant speed'])},
      {name:local(language,second),split:{at:100*a.value.div(a.value.add(b.value)).toNumber(),
        legs:[{distance:a.text,speed:speed.text},{distance:b.text,speed:advantage}]}},
    ]}/>
}

function halfRouteArrival(props:TeachingDiagramProps, id:string) {
  const {language} = props
  const fipi = id === 'fipi-mr2026-profile-10.2'
  const threshold = id === 'exercise-split-speed-threshold'
  const limit = fipi || threshold ? given(props,fipi ? 'lower' : 'low') : undefined
  const fraction = fipi ? given(props,'fraction') : undefined
  const speed = given(props,fipi ? 'lastSpeed' : 'v')
  const compare = comparison(props,fipi ? 'difference' : 'g',local(language,['первого','than the first']),
    fipi || threshold ? 'slower' : 'faster')
  if (!speed || !compare || ((fipi || threshold) && !limit) || (fipi && !fraction)) return null
  if (fraction && (fraction.value.cmp(0)<=0 || fraction.value.cmp(1)>=0)) return null
  const firstLeg = fipi && fraction ? local(language,[`${fraction.text} пути`, `${fraction.text} of the route`])
    : local(language,['Первая половина','First half'])
  const secondLeg = fipi ? local(language,['Оставшийся путь','Rest of the route']) : local(language,['Вторая половина','Second half'])
  const constant = limit
    ? local(language,[`постоянная скорость выше ${limit.text}`,`constant speed above ${limit.text}`])
    : local(language,['постоянная скорость','constant speed'])
  return <Tracks type="equal-arrival" title={local(language,arrivalRoute)}
    ends={fipi ? [local(language,['А · общий старт','A · start together']),local(language,['Б · общий финиш','B · finish together'])] :
      threshold ? [local(language,routeStart),local(language,routeFinish)] :
        [local(language,sameStart),local(language,sameFinish)]}
    lanes={[
      {name:local(language,first),detail:constant},
      {name:local(language,second),split:{at:fraction ? 100*fraction.value.toNumber() : 50,
        legs:[{distance:firstLeg,speed:fipi || threshold ? compare : speed.text},
          {distance:secondLeg,speed:fipi || threshold ? speed.text : compare}]}},
    ]}/>
}

function pairedEncounters(props:TeachingDiagramProps, training:boolean) {
  const {language} = props
  const initial = given(props,training ? 'actualTime' : 'h',training ? undefined : 'h')
  const changed = given(props,training ? 'alternateTime' : 'j',training ? undefined : 'h')
  const distance = given(props,training ? 'distance' : 'd',training ? undefined : 'km')
  const increase = given(props,training ? 'increase' : 'g',training ? undefined : 'km/h')
  const factor = training ? given(props,'factor') : undefined
  if (!initial || !changed || !distance || !increase || (training && !factor)) return null
  const timing = (value:string) => local(language,[`встреча через ${value}`, `meet after ${value}`])
  const change = factor
    ? local(language,[`Оля быстрее на ${increase.text}, скорость Тимура × ${factor.text}`, `Olya ${increase.text} faster, Timur’s speed × ${factor.text}`])
    : local(language,[
      `Первый прибавляет ${increase.text} к своей скорости в первом заезде, второй удваивает свою.`,
      `The first rider adds ${increase.text} to his own speed from the first ride. The second doubles his own.`,
    ])
  let firstMeeting: Lane['meeting']
  let secondMeeting: Lane['meeting']
  if (!training) {
    const whole = distance.value
    const firstTime = initial.value
    const secondTime = changed.value
    if (whole.cmp(0) <= 0 || firstTime.cmp(0) <= 0 || secondTime.cmp(0) <= 0 || increase.value.cmp(0) <= 0) return null
    // Subtract the stated increase from the change in closing speed to infer
    // the second rider’s original speed. Use exact distances only to order
    // the two marks relative to halfway and to one another.
    const initialTotal = whole.div(firstTime)
    const secondRate = whole.div(secondTime).sub(initialTotal).sub(increase.value)
    const firstRate = initialTotal.sub(secondRate)
    if (firstRate.cmp(0) <= 0 || secondRate.cmp(0) <= 0) return null
    const firstDistance = firstRate.mul(firstTime)
    const secondDistance = firstRate.add(increase.value).mul(secondTime)
    const firstPlacement = intervalPlacement(whole,firstDistance)
    const secondPlacement = intervalPlacement(whole,secondDistance)
    const adjustment = firstPlacement === secondPlacement ? 5 * firstDistance.cmp(secondDistance) : 0
    const label = local(language,['Встреча','Meeting'])
    firstMeeting = {placement:firstPlacement,offset:15 * qualitativeOffset(firstPlacement) + adjustment,label}
    secondMeeting = {placement:secondPlacement,offset:15 * qualitativeOffset(secondPlacement) - adjustment,label}
  }
  return <Tracks type="two-encounters" mode="facing"
    title={local(language,[`Два заезда · между стартами ${distance.text}`, `Two rides · starts ${distance.text} apart`]) +
      (training ? '' : local(language,[' · без масштаба',' · not to scale']))}
    ends={training ? [local(language,['Сад · Оля','Garden · Olya']), local(language,['Причал · Тимур','Dock · Timur'])] :
      [local(language,['Первый велосипедист','First cyclist']),local(language,['Второй велосипедист','Second cyclist'])]}
    lanes={[
      {name:local(language,training ? ['Тренировка','Training'] : ['Первый заезд','First ride']),detail:timing(initial.text),meeting:firstMeeting},
      {name:local(language,training ? ['Другой план','Other plan'] : ['Второй заезд','Second ride']),detail:timing(changed.text)+' · '+change,meeting:secondMeeting},
    ]}/>
}

function sameArrivalTime(props:TeachingDiagramProps, appointment:boolean) {
  const {language} = props
  const firstDistance = given(props,'d'), secondDistance = given(props,'e'), speed = given(props,'v'), stop = given(props,'p')
  if (!firstDistance || !secondDistance || !speed || !stop) return null
  const firstDetails = local(language,[
    `Расстояние ${firstDistance.text}, скорость ${speed.text}`,
    `Distance ${firstDistance.text}, speed ${speed.text}`,
  ])
  return <Tracks type="same-arrival-time" mode="time"
    title={local(language,['Время до прибытия · без масштаба','Time to arrival · not to scale'])}
    ends={appointment
      ? [local(language,['Звонок','Call']),local(language,['Намеченное прибытие','Planned arrival'])]
      : [local(language,['Одновременный выезд','Simultaneous departure']),local(language,['Одновременное прибытие','Simultaneous arrival'])]}
    lanes={[
      {name:local(language,appointment ? ['Алексей','Alex'] : ['Автомобиль','Car']),detail:firstDetails},
      {name:local(language,appointment ? ['Иван','Ivan'] : ['Мотоциклист','Motorcyclist']),detail:secondDistance.text,
        durationParts:[local(language,['Время движения','Moving time']),local(language,[`Остановка ${stop.text}`,`${stop.text} stop`])]},
    ]}/>
}

const distanceCases = new Set([
  'ege-road-time-gap-01', 'ege-road-time-gap-02', 'ege-road-time-gap-03', 'ege-road-time-gap-04', 'ege-road-time-gap-05',
  'fipi-mr2026-profile-10.5', 'exercise-driver-cyclist', 'exercise-race-winner', 'exercise-race-runner-up',
])

function runsMatchDirections(props:TeachingDiagramProps, facing:boolean) {
  const {lesson} = props
  const {rate} = sceneUnits(lesson.scene)
  return lesson.scene.actors.every((actor,i) => {
    const firstStage = actor.stages[0]
    if (!firstStage) return false
    const sign = statementDirection(lesson,firstStage.rate,rate)
    // The verified wording supplies the direction when the speed is symbolic.
    return sign === undefined || sign === (facing && i%2 === 1 ? -1 : 1)
  })
}

export function RoadComparisonTeachingDiagram(props:TeachingDiagramProps):ReactElement|null {
  const id = props.premises.catalogId
  if (!id || props.lesson.scene.environment !== 'road') return null
  const facing = id === 'road-training-two-meetings' || id === 'exercise-alternative-meeting'
  if (!runsMatchDirections(props,facing)) return null
  if (distanceCases.has(id)) return sameDistance(props,id)
  if (Object.hasOwn(practiceFinishes,id)) return practiceArrival(props,practiceFinishes[id])
  if (id === 'fipi-mr2026-profile-10.2' || id === 'exercise-split-speed' || id === 'exercise-split-speed-threshold') {
    return halfRouteArrival(props,id)
  }
  if (facing) {
    return pairedEncounters(props,id === 'road-training-two-meetings')
  }
  if (id === 'exercise-motorcycle-stop' || id === 'exercise-meeting-appointment') {
    return sameArrivalTime(props,id === 'exercise-meeting-appointment')
  }
  return null
}
