import { velocitySceneUnits } from '../domain/velocityScene'
import { q, type Rational } from '../domain/rational'
import { tr } from '../i18n/messages'
import { type Problem, type Solution, Unproved } from './facts'

export const speedProfileMinutesPerHour = 60
export const speedProfileHourCount = 5
export const speedProfileHourBoundaries: readonly number[] = Array.from({length:speedProfileHourCount + 1}, (_, hour) => hour * speedProfileMinutesPerHour)

export const speedProfileQuestion = () => tr(
  'Для второго, третьего, четвёртого и пятого часа поездки подберите по графику описание. 1 — машина не разгонялась и некоторое время ехала с постоянной скоростью. 2 — скорость всё время снижалась. 3 — машина некоторое время стояла. 4 — достигнута наибольшая скорость за поездку. Запишите четыре цифры по порядку, используя каждую один раз.',
  'Match hours two, three, four and five to the speed graph descriptions. 1 — the car never sped up and spent some time at a constant speed. 2 — speed decreased throughout. 3 — the car spent time at rest. 4 — speed reached its maximum for the trip. Write the four digits in order, using each once.')

export function speedProfileAnswer(problem: Problem, actorId: string): Solution {
  if (!velocitySceneUnits(problem.scene)) throw new Unproved(tr('По вертикали должна быть отложена скорость.', 'The vertical axis must measure speed.'))
  const actor = problem.scene.actors.find(a => a.id === actorId)
  let previousTime = q(0)
  let previousValue: Rational | undefined
  const segments = (actor?.stages ?? []).flatMap(stage => {
    if (!stage.graph) return []
    const {from,to,endMinutes,quantity} = stage.graph
    if (stage.start.kind !== 'time' || typeof stage.start.minutes !== 'string' || quantity !== 'position' ||
      q(stage.start.minutes).cmp(previousTime) !== 0 || (previousValue && previousValue.cmp(from) !== 0) ||
      q(from).cmp(0) < 0 || q(to).cmp(0) < 0 || q(endMinutes).cmp(previousTime) <= 0)
      throw new Unproved(tr('Нужен непрерывный график неотрицательной скорости.', 'A continuous nonnegative speed graph is required.'))
    const start = previousTime
    previousTime = q(endMinutes)
    previousValue = q(to)
    return [{start,end:previousTime,from:q(from),to:previousValue}]
  })
  if (previousTime.cmp(speedProfileHourCount * speedProfileMinutesPerHour) < 0) throw new Unproved(tr('Нужен график как минимум за пять часов.', 'The graph must cover at least five hours.'))
  const peak = segments.flatMap(s => [s.from,s.to]).reduce((a,b) => a.cmp(b) > 0 ? a : b)
  const askedHours = speedProfileHourBoundaries.slice(1, -1)
  const matches = askedHours.map(minute => {
    const left = q(minute), right = left.add(speedProfileMinutesPerHour)
    const parts = segments.filter(s => s.start.cmp(right) < 0 && s.end.cmp(left) > 0)
    const falls = parts.every(s => s.to.cmp(s.from) < 0)
    const flat = parts.some(s => s.from.cmp(s.to) === 0 && s.from.cmp(0) > 0)
    const rests = parts.some(s => s.from.cmp(0) === 0 && s.to.cmp(0) === 0)
    const atPeak = parts.some(s => (s.from.cmp(peak) === 0 && s.start.cmp(left) >= 0) ||
      (s.to.cmp(peak) === 0 && s.end.cmp(right) <= 0) || (s.from.cmp(peak) === 0 && s.to.cmp(peak) === 0))
    return [flat && parts.every(s => s.to.cmp(s.from) <= 0),falls,rests,atPeak].flatMap((ok,j) => ok ? [String(j+1)] : [])
  })
  const codes = matches.reduce<string[]>((prefixes,options) =>
    prefixes.flatMap(prefix => options.filter(option => !prefix.includes(option)).map(option => prefix+option)),[''])
  if (codes.length !== 1) throw new Unproved(tr('По графику нельзя однозначно выбрать четыре разные характеристики.', 'The graph does not determine a unique assignment of four different descriptions.'))
  const answer = codes[0]
  const reasons = [
    tr('На горизонтальном участке выше нуля машина едет с постоянной скоростью. Остальные участки идут вниз или горизонтально.', 'On the horizontal stretch above zero, the car travels at constant speed. The other stretches slope down or stay horizontal.'),
    tr('На всех участках линия идёт вниз.', 'Every segment slopes downwards.'),
    tr('На части промежутка скорость равна нулю.', 'Speed stays at zero for part of the interval.'),
    tr('На этом промежутке находится самая высокая точка графика.', 'This interval contains the highest point on the graph.'),
  ]
  return {status:'solved',answer,answerKey:answer,steps:[...answer].map((digit,i) => ({
    title:tr('От {{0}} до {{1}} мин', 'From {{0}} to {{1}} min', String(askedHours[i]),String(askedHours[i] + speedProfileMinutesPerHour)),
    body:reasons[Number(digit)-1]+' '+tr('Выбираем {{0}}.', 'Choose {{0}}.',digit),
  }))}
}
