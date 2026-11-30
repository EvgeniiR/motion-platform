import { minutesPerPeriod } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { sceneUnits, unitConversion } from '../domain/units'
import { tr } from '../i18n/messages'
import { encounterParameterEvidence } from './encounterParameter'
import { format as f, type Problem, type Solution, type Step, unitName } from './facts'
import { travelModel } from './modelTable'
import { divisionText } from './notation'

/** The graph and the arithmetic use the same independent reconstruction of the encounter. */
export function roadEncounterProof(problem: Problem, result: Solution): Step[] | undefined {
  const encounter = encounterParameterEvidence(problem, result)
  if (!encounter) return
  const {series, reading, unit} = encounter
  const period = q(minutesPerPeriod(problem.scene.period))
  const timeUnit = unitName(period.cmp(1) === 0 ? 'min' : 'h')
  const rateUnit = unitName(sceneUnits(problem.scene).rate)
  const inMinutes = (v:Rational) => f(v) + ' ' + unitName('min')
  const duration = (v:Rational) => inMinutes(v) + (period.cmp(1) === 0 ? '' : ' = ' + f(v.div(period)) + ' ' + timeUnit)
  const steps: Step[] = []
  const end = q(reading.toMinutes)
  const starts = series.map(s => q(s.startMinutes))
  const origins = series.map(s => q(s.initial))
  const initialGap = origins[0].sub(origins[1]).abs()
  const v = series.map(s => q(s.perMinute).mul(period))
  const opposite = v[0].cmp(0) * v[1].cmp(0) < 0
  const early = starts[0].cmp(starts[1]) <= 0 ? 0 : 1, late = 1 - early
  const delay = starts[late].sub(starts[early])
  const point = q(encounter.rows.at(-1)!.values[0])
  function step(title:string, body:string) { steps.push({title,body}) }
  if (reading.kind === 'slope') {
    const asked = reading.seriesIndex, given = 1 - asked
    const times = starts.map(t => end.sub(t))
    const givenDistance = v[given].abs().mul(times[given].div(period))
    const distance = point.sub(origins[asked]).abs()
    if (delay.cmp(0) > 0) {
      step(tr('Время в пути до встречи', 'Travel times to the meeting'), tr('От второго старта до встречи прошло {{0}}. Первый участник был в пути на {{1}} дольше: {{2}} + {{3}} = {{4}}.',
        'The later starter travelled for {{0}} before the meeting. The earlier starter travelled for another {{1}}, giving {{2}} + {{3}} = {{4}}.',
        duration(times[late]), inMinutes(delay), f(times[late]), f(delay), duration(times[early])))
    }
    if (encounter.givenMeetingPosition && origins[asked].cmp(0) === 0 && point.cmp(0)>0 && v[asked].cmp(0)>0 && delay.cmp(0) === 0) {
      step(tr('Расстояние до места встречи','Distance to the meeting'), tr('От места старта до встречи пройдено {{0}}.',
        'The distance from the starting point to the meeting is {{0}}.',encounter.givenMeetingPosition.calculation))
    } else {
      if (initialGap.cmp(0) !== 0 && (!opposite || distance.add(givenDistance).cmp(initialGap) !== 0)) return
      const calc = f(v[given].abs()) + ' × ' + f(times[given].div(period)) + ' = ' + f(givenDistance) + ' ' + unit
      const sharing = initialGap.cmp(0) === 0 ? tr('От общего старта до встречи оба прошли одинаковое расстояние.', 'Both covered the same distance from the shared starting point to the meeting.') :
        tr('Вместе они прошли всю дорогу. Вычитаем известный путь из общего расстояния: {{0}} − {{1}} = {{2}} {{3}}.', 'Together they covered the whole route. The other traveller covered {{0}} − {{1}} = {{2}} {{3}}.', f(initialGap),f(givenDistance),f(distance),unit)
      step(tr('Путь до встречи','Distance to the meeting'), tr('По известной скорости находим путь за {{0}}: {{1}}. {{2}}','Use the given speed to find the distance in {{0}}: {{1}}. {{2}}', duration(times[given]),calc,sharing))
    }
    const model = travelModel(series.map((participant,i) => ({
      label:participant.name, values:[i === asked ? '?' : f(v[i].abs()),f(i === asked ? distance : givenDistance),f(times[i].div(period))],
    })),rateUnit,unit,timeUnit,tr('Участник','Traveller'))
    const calculate = tr('Делим путь на время движения ({{0}}): {{1}} = {{2}} {{3}}.', 'Divide the distance by the travel time ({{0}}): {{1}} = {{2}} {{3}}.',duration(times[asked]),divisionText(distance,times[asked].div(period)),f(v[asked].abs()), rateUnit)
    if (model) model.followup = calculate
    steps.push({title:tr('Искомая скорость','Find the speed'),body:model ? tr('Сопоставляем пути и время каждого участника до встречи.', 'Match each traveller’s distance to their own time before the meeting.') : calculate,model})
  } else {
    if (delay.cmp(0) <= 0 || (!opposite && initialGap.cmp(0) !== 0)) return
    const head = v[early].abs().mul(delay.div(period))
    const positions = encounter.rows.find(r => q(r.minutes).cmp(starts[late]) === 0)!.values
    const gap = q(positions[0]).sub(positions[1]).abs()
    if (opposite && initialGap.sub(head).cmp(gap) !== 0) return
    step(tr('Расстояние к моменту второго старта','Separation when the second traveller starts'), tr('До второго старта прошло {{0}}. За это время первый участник прошёл {{1}} × {{2}} = {{3}} {{4}}. {{5}}',
      'The second traveller started {{0}} later. In that time the first covered {{1}} × {{2}} = {{3}} {{4}}. {{5}}', duration(delay),f(v[early].abs()),f(delay.div(period)),f(head),unit,
      opposite ? tr('Между ними осталось {{0}} − {{1}} = {{2}} {{3}}.','The remaining separation was {{0}} − {{1}} = {{2}} {{3}}.',f(initialGap),f(head),f(gap),unit) : tr('Это и есть отрыв первого участника.','This was the first traveller’s head start.')))
    const closing = v[late].sub(v[early]).abs(), moving = end.sub(starts[late])
    const speedCalc = opposite ? f(v[early].abs()) + ' + ' + f(v[late].abs()) : f(v[late].abs()) + ' − ' + f(v[early].abs())
    step(tr('Скорость сближения','Closing speed'),tr('{{0}} Скорость сближения равна {{1}} = {{2}} {{3}}.', '{{0}} Their closing speed is {{1}} = {{2}} {{3}}.',
      opposite ? tr('Участники едут навстречу друг другу.','The travellers move towards each other.') : tr('Пока оба движутся, отрыв уменьшается на разность скоростей.','Once both are moving, the faster traveller gains at the difference of their speeds.'),speedCalc,f(closing),rateUnit))
    step(tr('Время после второго старта','Time after the second start'), tr('Делим оставшееся расстояние на скорость сближения: {{0}} = {{1}} {{2}}{{3}}.',
      'Divide the remaining separation by the closing speed: {{0}} = {{1}} {{2}}{{3}}.',divisionText(gap,closing),f(moving.div(period)),timeUnit,period.cmp(1) === 0 ? '' : ' = ' + inMinutes(moving)))
    if (reading.kind === 'interval' && reading.seriesIndex === late && starts[early].cmp(0) === 0) {
      steps.at(-1)!.body += tr(' По шкале сцены от первого выезда прошло {{0}} + {{1}} = {{2}}.',
        ' The scene clock starts at the first departure, so the meeting is marked at {{0}} + {{1}} = {{2}}.',
        f(delay),f(moving),inMinutes(end))
    }
    if (reading.kind === 'interval' && reading.seriesIndex === early) step(tr('От первого старта','From the first departure'),f(delay)+' + '+f(moving)+' = '+inMinutes(end.sub(starts[early]))+'.')
    if (reading.kind === 'position') {
      const total = end.sub(starts[early]), displacement = v[early].mul(total.div(period))
      step(tr('Место встречи','Meeting point'),tr('Первый участник был в пути {{0}} + {{1}} = {{2}}. Его координата в момент встречи: {{3}} = {{4}} {{5}}.',
        'The earlier starter travelled for {{0}} + {{1}} = {{2}}. The meeting position is {{3}} = {{4}} {{5}}.',f(delay),f(moving),duration(total),
        (origins[early].cmp(0) !== 0 ? f(origins[early]) + (displacement.cmp(0) < 0 ? ' − ' : ' + ') : displacement.cmp(0) < 0 ? '−' : '') + f(v[early].abs()) + ' × ' + f(total.div(period)),f(point),unit))
    }
  }
  const target = problem.question.kind === 'parameter' ? problem.question.paramId : undefined
  const requested = problem.parameters.find(p => p.id === target)
  const rawUnit = reading.kind === 'slope' ? sceneUnits(problem.scene).rate : reading.kind === 'interval' ? 'min' : problem.scene.unit
  const conversion = requested && unitConversion(rawUnit,requested.unit)
  if (conversion && conversion.cmp(1) !== 0 && result.status === 'solved') {
    const last = steps.at(-1)!
    const explanation = ' ' + f(q(result.answerKey).div(conversion)) + ' ' + unitName(rawUnit) + ' = ' + result.answer + '.'
    if (last.model?.followup) last.model.followup += explanation
    else last.body += explanation
  }
  const cue = result.steps.find(s => s.moment && q(s.moment.minutes).cmp(end) === 0)?.moment
  if (cue) steps.at(-1)!.moment = cue
  return steps
}
