import { velocitySceneUnits } from '../domain/velocityScene'
import { q, type Rational } from '../domain/rational'
import { tr } from '../i18n/messages'
import { format, type Problem, type Solution, unitName, Unproved } from './facts'
import { modelTable } from './modelTable'

export const speedProfileMinutesPerHour = 60
export const speedProfileHourCount = 5
export const speedProfileHourBoundaries: readonly number[] = Array.from({length:speedProfileHourCount + 1}, (_, hour) => hour * speedProfileMinutesPerHour)

export const speedProfileQuestion = () => tr(
  'Для второго, третьего, четвёртого и пятого часа поездки подберите по графику описание. 1 — машина не разгонялась и некоторое время ехала с постоянной скоростью. 2 — скорость всё время снижалась. 3 — машина некоторое время стояла. 4 — достигнута наибольшая скорость за поездку. Запишите четыре цифры по порядку, используя каждую один раз.',
  'Match hours two, three, four and five to the speed graph descriptions. 1 — the car never sped up and spent some time at a constant speed. 2 — speed decreased throughout. 3 — the car spent time at rest. 4 — speed reached its maximum for the trip. Write the four digits in order, using each once.')

export function speedProfileAnswer(problem: Problem, actorId: string): Solution {
  const units = velocitySceneUnits(problem.scene)
  if (!units) throw new Unproved(tr('По вертикали должна быть отложена скорость.', 'The vertical axis must measure speed.'))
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
  const descriptions = askedHours.map(minute => {
    const left = q(minute), right = left.add(speedProfileMinutesPerHour)
    const parts = segments.filter(s => s.start.cmp(right) < 0 && s.end.cmp(left) > 0)
    const flat = parts.find(s => s.from.cmp(s.to) === 0 && s.from.cmp(0) > 0)
    const stop = parts.find(s => s.from.cmp(0) === 0 && s.to.cmp(0) === 0)
    const high = parts.find(s => (s.from.cmp(peak) === 0 && s.start.cmp(left) >= 0) ||
      (s.to.cmp(peak) === 0 && s.end.cmp(right) <= 0) || (s.from.cmp(peak) === 0 && s.to.cmp(peak) === 0))
    return {left, right, flat, stop, high, falls:parts.every(s => s.to.cmp(s.from) < 0), neverRises:parts.every(s => s.to.cmp(s.from) <= 0)}
  })
  const matches = descriptions.map(({flat, stop, high, falls, neverRises}) =>
    [flat && neverRises, falls, stop, high].flatMap((ok,j) => ok ? [String(j+1)] : []))
  const codes = matches.reduce<string[]>((prefixes,options) =>
    prefixes.flatMap(prefix => options.filter(option => !prefix.includes(option)).map(option => prefix+option)),[''])
  if (codes.length !== 1) throw new Unproved(tr('По графику нельзя однозначно выбрать четыре разные характеристики.', 'The graph does not determine a unique assignment of four different descriptions.'))
  const answer = codes[0]
  const model = modelTable(tr('Скорость по часам поездки', 'Speed in each hour of the trip'), [
    tr('Что видно на графике', 'What the graph shows'), tr('Номер', 'Number'),
  ], [...answer].map((digit,i) => {
    const {left, right, flat, stop, high} = descriptions[i]
    const rangeStart = (time: Rational) => format(time.cmp(left) < 0 ? left : time)
    const rangeEnd = (time: Rational) => format(time.cmp(right) > 0 ? right : time)
    let reason: string
    switch (digit) {
      case '1':
        reason = tr('От {{0}} до {{1}} мин машина едет с постоянной скоростью {{2}} {{3}} (горизонтальный отрезок). Остальные отрезки этого часа идут горизонтально или вниз.',
          'From {{0}} to {{1}} min the car holds a speed of {{2}} {{3}} (a horizontal segment). The other segments in this hour are horizontal or slope down.',
          rangeStart(flat!.start), rangeEnd(flat!.end), format(flat!.from), unitName(units.speed))
        break
      case '3':
        reason = tr('От {{0}} до {{1}} мин скорость равна нулю.', 'Speed is zero from {{0}} to {{1}} min.',
          rangeStart(stop!.start), rangeEnd(stop!.end))
        break
      case '4': {
        const time = high!.from.cmp(peak) === 0 ? high!.start : high!.end
        reason = tr('При t = {{0}} мин скорость равна {{1}} {{2}}. Это максимум за всю поездку.',
          'At t = {{0}} min the speed is {{1}} {{2}}, the maximum for the whole trip.', rangeStart(time), format(peak), unitName(units.speed))
        break
      }
      default:
        reason = tr('Каждый отрезок графика идёт вниз. Скорость снижается весь час.', 'Every segment slopes downwards, so speed decreases throughout the hour.')
    }
    return {label:tr('{{0}}–{{1}} мин', '{{0}}–{{1}} min', format(left), format(right)), values:[reason, digit]}
  }), tr('Время', 'Time'))!
  model.columnAlignment = ['start', 'center']
  model.followup = tr('Записываем номера по порядку, от второго часа к пятому: {{0}}.',
    'Read the numbers in order from the second hour to the fifth: {{0}}.', answer)
  return {status:'solved',answer,answerKey:answer,steps:[{
    title:tr('Сопоставляем участки и описания', 'Match each interval to a description'),
    body:tr('Рассматриваем каждый час отдельно. Каждое описание используем один раз.',
      'Look at each hour separately. Use each description once.'), model,
  }]}
}
