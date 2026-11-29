import { actorProseName } from '../content/actorProseName'
import { tr } from '../i18n/messages'
import { q, Rational } from '../domain/rational'
import { sceneUnits } from '../domain/units'
import { format, reader, unitName, type Problem, type Solution, type Step } from './facts'
import { participant, premises } from './intervals'
import { differenceText, divisionText } from './notation'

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
  const rateBody = opposing
    ? tr('Участники движутся навстречу друг другу. Скорость сближения равна {{0}} + {{1}} = {{2}} {{3}}.',
      'They travel in opposite directions, so their closing speed is {{0}} + {{1}} = {{2}} {{3}}.',
      format(first.rate.constant.abs()), format(second.rate.constant.abs()), format(relative), rateUnit)
    : symbolic
      ? tr('Разность скоростей равна {{0}} = {{1}} {{2}}. {{3}} за {{4}} смещается относительно соперника на {{1}} {{5}} по направлению отсчёта.',
        'The velocity difference is {{0}} = {{1}} {{2}}. This is how much ground {{3}} gains in the positive direction each {{4}}.',
        differenceText(advancing.rate,other.rate,problem),format(relative),rateUnit,actorProseName(advancing.actor),
        period.cmp(60) === 0 ? tr('час','hour') : tr('минуту','minute'),lengthUnit)
      : tr('Вычтем меньшую скорость из большей. Получим {{0}} = {{1}} {{2}}.',
        'The faster participant gains on the slower one at {{0}} = {{1}} {{2}}.',
        differenceText(advancing.rate.times(q(direction)), other.rate.times(q(direction)), problem), format(relative), rateUnit)
  const steps:Step[] = [{title:opposing ? tr('Скорость сближения', 'Closing speed') : tr('Разность скоростей', 'Speed difference'), body:rateBody}]
  const duration = (arc:Rational, time:Rational) => divisionText(arc, relative) + (period.cmp(60) === 0 ? ' × 60' : '') + ' = ' + format(time) + ' ' + unitName('min')
  if (sameStart) {
    const body = opposing
      ? tr('После общего старта они впервые встретятся, когда вместе пройдут один круг. Столько же они проходят до каждой следующей встречи.',
        'After starting together, they first meet when their distances add up to one lap. Together they cover another lap between successive meetings.')
      : tr('После общего старта первая встреча произойдёт, когда один участник опередит другого на целый круг. Каждый следующий обгон требует ещё одного круга отрыва.',
        'After starting together, they first meet when one gains a full lap on the other. Each further meeting requires another full lap gained.')
    steps.push({title:tr('Время между встречами', 'Time between meetings'),body:body + ' ' + duration(lap, repeat) + '.',
      moment:{minutes:firstTime.toString(),caption:tr('Первая встреча после старта', 'First meeting after the start')}})
    if (index.cmp(1) > 0) {
      const skipped = excluded ? tr('Встреча № {{0}} приходится на {{1}} мин. Отсчёт после {{2}} мин начнётся со следующей встречи. ',
        'Meeting {{0}} occurs at {{1}} min. The count after {{2}} min begins with the following meeting. ',
        String(excluded), format(repeat.mul(new Rational(excluded))), format(cutoff)) : ''
      const multiplier = excluded ? '(' + excluded + ' + ' + format(count) + ')' : format(count)
      steps.push({title:tr('Время нужной встречи', 'Time of the requested meeting'),body:skipped +
        tr('От старта до нужной встречи пройдёт {{0}} × {{1}} = {{2}} мин.',
          'The time from the start to the requested meeting is {{0}} × {{1}} = {{2}} min.', multiplier, format(repeat), format(answer)), moment:result.moment})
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
      ? tr('По направлению отсчёта до точки старта соперника остаётся дуга {{0}}{{1}} {{2}}. Таким должно стать относительное смещение к первой встрече.',
        'The arc ahead to the other starting point is {{0}}{{1}} {{2}}. This is how much ground must be gained before the first meeting.', gapCalculation,format(gap),lengthUnit)
      : tr('До первого обгона нужно отыграть начальный отрыв по трассе — {{0}}{{1}} {{2}}.',
      'The gap to close along the track before the first pass is {{0}}{{1}} {{2}}.', gapCalculation, format(gap), lengthUnit)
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
        format(last),format(count),format(repeat),format(wait),format(answer))})
    return steps
  }
  const more = additional.cmp(0) === 0 ? '' : tr(' Между соседними встречами {{0}}. До встречи № {{1}} это {{2}} + {{3}}{{4}} = {{5}} {{6}}.',
    ' {{0}} between successive meetings. For meeting {{1}}, the total is {{2}} + {{3}}{{4}} = {{5}} {{6}}.',
    opposing ? tr('они вместе проходят ещё один круг', 'Together they cover one more lap') : tr('обгоняющий выигрывает ещё один круг', 'The overtaking participant gains one more lap'),
    format(index), format(gap), additional.cmp(1) === 0 ? '' : format(additional) + ' × ', format(lap), format(distance), lengthUnit)
  steps.push({title:tr('До встречи', 'Distance to the meeting'),body:headStart + more})
  steps.push({title:tr('Время от начала', 'Time from the start'),body:duration(distance,answer) + '.',moment:result.moment})
  return steps
}
