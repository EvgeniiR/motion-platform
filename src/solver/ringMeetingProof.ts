import { actorProseName } from '../content/actorProseName'
import { tr } from '../i18n/messages'
import { q, Rational } from '../domain/rational'
import { sceneUnits } from '../domain/units'
import { format, reader, unitName, type Problem, type Solution, type Step } from './facts'
import { participant, premises } from './intervals'
import { differenceText, divisionText, signedValue } from './notation'
import { modelTable } from './modelTable'

/** With constant velocities, the first directed gap and the lap length determine
 * every meeting. The common unknown velocity may cancel in the difference. */
export function ringMeetingProof(problem: Problem, result: Extract<Solution, {status:'solved'}>): Step[] | undefined {
  const {question, scene} = problem
  if (question.kind !== 'firstCoincidence') return
  const read = reader(problem)
  const units = sceneUnits(scene)
  if (read(question.separation ?? '0', units.quantity).exact().cmp(0) !== 0) return
  const {intervals, extent:lap, period} = premises(problem)
  if (intervals.length !== 1) return
  const first = participant(intervals[0], question.firstId), second = participant(intervals[0], question.secondId)
  const difference = first.rate.minus(second.rate).exact()
  if (difference.cmp(0) === 0) return
  const relative = difference.abs()
  const symbolic = first.rate.terms.size > 0 || second.rate.terms.size > 0
  const opposing = !symbolic && first.rate.constant.mul(second.rate.constant).cmp(0) < 0
  const negativeDirection = !symbolic && first.rate.constant.cmp(0) <= 0 && second.rate.constant.cmp(0) <= 0
  const direction = negativeDirection ? -1 : 1
  const [advancing, other] = difference.mul(direction).cmp(0) > 0 ? [first, second] : [second, first]
  const from = advancing.position.times(q(direction)).exact().mod(lap)
  const to = other.position.times(q(direction)).exact().mod(lap)
  const gap = to.sub(from).mod(lap)
  const sameStart = gap.cmp(0) === 0
  const cutoff = read(question.afterMinutes, 'min').exact()
  const count = q(question.ordinal ?? 1)
  const firstArc = sameStart ? lap : gap
  const firstTime = firstArc.div(relative).mul(period)
  const repeat = lap.div(relative).mul(period)
  const excluded = cutoff.cmp(firstTime) < 0 ? 0n : 1n + cutoff.sub(firstTime).div(repeat).floor()
  const index = count.add(new Rational(excluded))
  const additional = index.sub(1)
  const distance = firstArc.add(lap.mul(additional))
  const answer = distance.div(relative).mul(period)
  if (answer.toString() !== result.answerKey) return

  const lengthUnit = unitName(units.quantity), rateUnit = unitName(units.rate)
  const periodWord = period.cmp(60) === 0 ? tr('час','hour') : tr('минуту','minute')
  const fixed = !symbolic && other.rate.constant.cmp(0) === 0
  const rateBody = opposing
    ? tr('Участники движутся в противоположные стороны. За {{0}} они в сумме проходят {{1}} + {{2}} = {{3}} {{4}}.',
      'They travel in opposite directions. In one {{0}} their distances add up to {{1}} + {{2}} = {{3}} {{4}}.',
      periodWord, format(first.rate.constant.abs()), format(second.rate.constant.abs()), format(relative), lengthUnit)
    : symbolic
      ? tr('{{0}} движется относительно соперника в выбранном направлении. Вычтем их направленные скорости и получим {{1}} = {{2}} {{3}}.',
        '{{0}} moves in the chosen direction relative to the other participant. Subtracting their signed velocities gives {{1}} = {{2}} {{3}}.',
        actorProseName(advancing.actor,'start'),differenceText(advancing.rate,other.rate,problem),format(relative),rateUnit)
      : fixed
        ? tr('Один участник стоит на месте, поэтому расстояние по дорожке до него меняется со скоростью {{0}} {{1}}.',
          'One participant is stationary, so the other covers the gap along the track at {{0}} {{1}}.',format(relative),rateUnit)
        : tr('Оба движутся в одну сторону. {{0}} за {{1}} проходит на {{2}} = {{3}} {{4}} больше соперника.',
          'Both travel in the same direction. Each {{1}}, {{5}} covers {{2}} = {{3}} {{4}} more than the other participant.',
          actorProseName(advancing.actor,'start'),periodWord,differenceText(advancing.rate.times(q(direction)),other.rate.times(q(direction)),problem),
          format(relative),lengthUnit,actorProseName(advancing.actor))
  const relativeExpression = opposing
    ? format(first.rate.constant.abs()) + ' + ' + format(second.rate.constant.abs())
    : differenceText(advancing.rate.times(q(direction)), other.rate.times(q(direction)), problem)
  const rates = modelTable(tr('Скорость сближения по кругу', 'Closing speed along the track'),
    [opposing ? tr('Скорость, {{0}}', 'Speed, {{0}}', rateUnit)
      : symbolic ? tr('Скорость в выбранном направлении, {{0}}', 'Velocity in the chosen direction, {{0}}', rateUnit)
        : tr('Скорость по ходу сближения, {{0}}', 'Velocity in the closing direction, {{0}}', rateUnit)], [
      {label:advancing.actor.name, values:[opposing ? format(advancing.rate.constant.abs()) : signedValue(advancing.rate.times(q(direction)), problem)]},
      {label:other.actor.name, values:[opposing ? format(other.rate.constant.abs()) : signedValue(other.rate.times(q(direction)), problem)]},
      {label:tr('Скорость сближения', 'Closing speed'), values:[relativeExpression + ' = ' + format(relative)], total:true},
    ])
  const steps:Step[] = [{title:opposing ? tr('Сумма скоростей','Combined speed') : symbolic ? tr('Относительная скорость','Relative velocity') : tr('Разность скоростей','Speed difference'), body:rateBody, model:rates}]
  const duration = (arc:Rational, time:Rational) => {
    const calculation = divisionText(arc, relative) + ' = '
    return calculation + (period.cmp(60) === 0 ? format(time.div(60)) + ' ' + unitName('h') + ' = ' : '') + format(time) + ' ' + unitName('min')
  }
  const countedTimes = count.cmp(1) > 0 && count.cmp(5) <= 0
    ? tr(' В счёт входят встречи в {{0}} мин от старта.', 'The counted meetings occur at {{0}} min from the start.',
      Array.from({length:Number(count.numerator)}, (_, i) => format(firstTime.add(repeat.mul(new Rational(excluded + BigInt(i)))))).join(', '))
    : ''
  if (sameStart) {
    const body = opposing
      ? tr('От общей точки старта участники проходят две дуги, которые к первой встрече составят целый круг. Поэтому время до встречи равно',
        'From their common starting point they cover two arcs that make up one lap when they first meet. The time to that meeting is')
      : tr('На старте участники в одной точке. Первый раз после старта они окажутся вместе, когда один выиграет у другого целый круг. На это уйдёт',
        'They start at the same point. They first meet again when one gains a full lap on the other. This takes')
    const repeatReason = tr(' При каждой встрече участники снова в одной точке и продолжают с прежними скоростями. Поэтому следующий промежуток такой же.',
      'At each meeting they are together again and keep the same speeds, so the next interval has the same length.')
    steps.push({title:tr('Время между встречами', 'Time between meetings'),body:body + ' ' + duration(lap, repeat) + '.' + (index.cmp(1) > 0 ? repeatReason : ''),
      moment:{minutes:firstTime.toString(),caption:tr('Первая встреча после старта', 'First meeting after the start')}})
    if (index.cmp(1) > 0) {
      const last = repeat.mul(new Rational(excluded))
      const when = excluded
        ? tr('Встречи повторяются через {{3}} мин. Счёт начинается строго после {{1}} мин, поэтому встречу в {{0}} мин пропускаем. Прибавим к {{0}} мин время до нужной встречи. Получим {{0}} + {{2}} × {{3}} = {{4}} мин от старта.',
          'They meet every {{3}} min. The meeting at {{0}} min falls outside the count, which starts after {{1}} min. Counting {{2}} more intervals gives {{0}} + {{2}} × {{3}} = {{4}} min from the start.',
          format(last),format(cutoff),format(count),format(repeat),format(answer))
        : tr('Между каждыми двумя встречами участники {{3}}. Значит, встреча № {{0}} после старта произойдёт через {{0}} × {{1}} = {{2}} мин.',
          'Between successive meetings {{3}}. Meeting {{0}} after the start is therefore at {{0}} × {{1}} = {{2}} min.',
          format(count),format(repeat),format(answer),opposing ? tr('вновь проходят в сумме один круг','their distances again add up to one lap') :
            tr('вновь расходятся на полный круг по пройденному пути','one participant gains another full lap'))
      steps.push({title:tr('Время нужной встречи', 'Time of the requested meeting'),body:when + countedTimes,moment:result.moment})
    }
    return steps
  }

  // A lead is measured along the direction in which the gap closes. It may
  // exceed half a lap, unlike the shorter arc displayed by the scene.
  const closed = to.cmp(0) === 0 ? format(from) : '(' + format(from) + ' − ' + format(to) + ')'
  const gapCalculation = from.cmp(to) > 0 ? format(lap) + ' − ' + closed + ' = ' : from.cmp(0) === 0 ? '' : format(to) + ' − ' + format(from) + ' = '
  const headStart = opposing
    ? tr('До первой встречи участникам предстоит вместе пройти дугу {{0}}{{1}} {{2}}.', 'Before the first meeting their distances must add up to the arc of {{0}}{{1}} {{2}}.', gapCalculation, format(gap), lengthUnit)
    : symbolic
      ? tr('Если смотреть с места соперника, он остаётся неподвижен. До встречи нужно пройти по кругу в выбранном направлении ещё {{0}}{{1}} {{2}}.',
        'From the other participant’s point of view, the arc still to cover in the chosen direction is {{0}}{{1}} {{2}}.', gapCalculation,format(gap),lengthUnit)
      : tr('Чтобы в первый раз догнать соперника, нужно отыграть расстояние до него по ходу движения — {{0}}{{1}} {{2}}.',
      'For the first catch, the gap to close is the distance ahead along the track, {{0}}{{1}} {{2}}.', gapCalculation, format(gap), lengthUnit)
  if (excluded) {
    const last = firstTime.add(repeat.mul(new Rational(excluded - 1n)))
    const body = tr('До первой встречи пройдёт {{0}}. Затем встречи повторяются через {{1}}. К моменту {{2}} мин последней была встреча № {{3}} в {{4}} мин. Следующая приходится на {{5}} мин. Значит, от старта нужна встреча № {{3}} + {{6}} = {{7}}.',
      'The first meeting takes place after {{0}}. Subsequent meetings are spaced {{1}} apart. By {{2}} min the last meeting was number {{3}} at {{4}} min, and the next is at {{5}} min. Counting from the start, the requested meeting is number {{3}} + {{6}} = {{7}}.',
      duration(gap, firstTime), duration(lap,repeat), format(cutoff), String(excluded), format(last), format(last.add(repeat)), format(count), format(index))
    steps.push({title:tr('Какие встречи входят в счёт', 'Which meetings count'),body:headStart + ' ' + body})
    const wait = repeat.mul(count)
    steps.push({title:tr('Время от начала', 'Time from the start'),moment:result.moment,
      body:tr('После встречи в {{0}} мин пройдёт ещё {{1}} × {{2}} = {{3}} мин. От старта это {{0}} + {{3}} = {{4}} мин.',
        'After the meeting at {{0}} min, another {{1}} × {{2}} = {{3}} min elapse. The time from the start is {{0}} + {{3}} = {{4}} min.',
        format(last),format(count),format(repeat),format(wait),format(answer)) + countedTimes})
    return steps
  }
  const extraLap = opposing
    ? tr('От каждой встречи до следующей участники снова проходят в сумме один круг.',
      'Between each meeting and the next, their distances again add up to one lap.')
    : symbolic
      ? tr('После каждой встречи следующая произойдёт через полный круг относительного движения.',
        'After each meeting, another full lap of relative motion brings them together again.')
      : tr('После обгона быстрый участник оказывается впереди. Чтобы догнать соперника снова, ему нужно пройти на целый круг больше.',
        'After passing, the faster participant is ahead. To catch the other again, the faster one must cover a whole lap more.')
  const more = additional.cmp(0) === 0 ? '' : ' ' + extraLap + tr(' До встречи № {{0}} требуется {{1}} + {{2}}{{3}} = {{4}} {{5}}.',
    ' This gives {{1}} + {{2}}{{3}} = {{4}} {{5}} by meeting {{0}}.',
    format(index), format(gap), additional.cmp(1) === 0 ? '' : format(additional) + ' × ', format(lap), format(distance), lengthUnit)
  steps.push({title:tr('До встречи', 'Distance to the meeting'),body:headStart + more})
  steps.push({title:tr('Время от начала', 'Time from the start'),body:duration(distance,answer) + '.' + countedTimes,moment:result.moment})
  return steps
}
