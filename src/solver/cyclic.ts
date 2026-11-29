import { actorProseName } from '../content/actorProseName'
import { tr } from '../i18n/messages'
import type { Question } from '../domain/model';
import { q, Rational } from '../domain/rational';
import { format, label, type Problem, type Solution, type Step, unitName } from './facts';
import { differenceText, divisionText } from './notation';
import { participant, type Premises } from './intervals';

export function continuousMatch(start: Rational, steps: Step[]): Solution {
  steps.push({ title: tr('Совместное движение', 'Moving together'), body: tr('Условие выполняется непрерывно после {{0}} мин. Между началом этого промежутка и любым следующим подходящим моментом есть ещё один.',
    'The condition holds continuously after {{0}} min. For any matching time after the start of this interval, there is an earlier matching time within the interval.',
    format(start)) });
  return { status: 'unreachable', answer: tr('Первого отдельного момента после {{0}} мин не существует.',
    'There is no first matching instant after {{0}} min.',
    format(start)), steps };
}

// Count on (left, right]. A turn exactly at a root belongs to the preceding interval.
// Distinct positive offsets in (0, L] repeat once per relative revolution.
function arcOffsets(phase: Rational, direction: number, residues: Rational[], extent: Rational) {
  return residues.map(residue => {
    const arc = residue.sub(phase).mul(direction).mod(extent);
    return arc.cmp(0) === 0 ? extent : arc;
  }).sort((a, b) => a.cmp(b));
}

function matchingPhases(separation: Rational, circle: Rational) {
  return separation.cmp(0) === 0 || separation.mul(2).cmp(circle) === 0
    ? [separation] : [separation, circle.sub(separation)];
}

function countCrossings(travel: Rational, offsets: Rational[], circle: Rational): bigint {
  return offsets.reduce((n, offset) => travel.cmp(offset) < 0 ? n : n + 1n + travel.sub(offset).div(circle).floor(), 0n);
}

/** Count the occurrences a strict cutoff excludes, using the same interval
 * endpoints and phases as the ordinal solver. A matching stretch is continuous. */
export function excludedCyclicMatches(proof: Premises, question: Extract<Question, {kind:'firstCoincidence'}>,
  cutoff: Rational, separation: Rational): string {
  const residues = matchingPhases(separation, proof.extent);
  let count = 0n;
  for (const interval of proof.intervals) {
    if (interval.start.cmp(cutoff) >= 0) break;
    const first = participant(interval, question.firstId);
    const second = participant(interval, question.secondId);
    const phase = second.position.minus(first.position).exact().mod(proof.extent);
    const speed = second.rate.minus(first.rate).exact();
    if (speed.cmp(0) === 0) {
      if (residues.some(value => value.cmp(phase) === 0)) return 'continuous';
      continue;
    }
    const end = interval.end && interval.end.cmp(cutoff) < 0 ? interval.end : cutoff;
    const travel = speed.abs().mul(end.sub(interval.start)).div(proof.period);
    count += countCrossings(travel, arcOffsets(phase, speed.cmp(0), residues, proof.extent), proof.extent);
  }
  return count.toString();
}

export function cyclicMeeting(problem: Problem, proof: Premises, question: Extract<Question, { kind: 'firstCoincidence' }>,
  after: Rational, separation: Rational, ordinal: number): Solution {
  const clock = problem.scene.environment === 'clock';
  const circle = proof.extent;
  const scale = clock ? q(360).div(circle) : q(1);
  const unit = clock ? '°' : ' ' + unitName(problem.scene.unit);
  const perHour = problem.scene.period === 'hour';
  const rateUnit = unit + '/' + unitName(perHour ? 'h' : 'min');
  const magnitude = (value: Rational) => format(value.mul(scale));
  const measure = (value: Rational) => magnitude(value) + unit;
  const overlap = separation.cmp(0) === 0;
  const opposite = separation.mul(2).cmp(circle) === 0;
  const quarter = separation.mul(4).cmp(circle) === 0;
  const residues = matchingPhases(separation, circle);
  const event = overlap ? (clock ? tr('Совпадение', 'Overlap') : tr('Встреча', 'Meeting'))
    : clock ? (quarter ? tr('Прямой угол', 'Right angle') : opposite ? tr('Развёрнутый угол', 'Straight angle') : tr('Угол {{0}}', 'Angle of {{0}}', measure(separation)))
      : opposite ? tr('Противоположные точки', 'Diametrically opposite points') : tr('Дуга {{0}}', 'Arc of {{0}}', measure(separation));
  const steps: Step[] = [];
  let remaining = BigInt(ordinal);
  for (const interval of proof.intervals) {
    if (interval.end && interval.end.cmp(after) <= 0) continue;
    const first = participant(interval, question.firstId);
    const second = participant(interval, question.secondId);
    const relativeRate = second.rate.minus(first.rate);
    const speed = relativeRate.exact();
    const start = interval.start.cmp(after) > 0 ? interval.start : after;
    const phase = second.position.minus(first.position).plus(
      relativeRate.times(start.sub(interval.start).div(proof.period)),
    ).exact().mod(circle);
    const shorter = phase.mul(2).cmp(circle) > 0 ? circle.sub(phase) : phase;
    const moment = start.cmp(0) === 0 ? tr('В начале отсчёта', 'At the start,') : tr('Через {{0}} мин от начала', 'At {{0}} min from the start,', format(start));
    const hand = (glyph: string) => glyph === 'hourHand' || glyph === 'minuteHand';
    const hands = clock && hand(first.actor.glyph) && hand(second.actor.glyph);
    const pair = hands ? tr('стрелками', 'the hands') : tr('участниками', 'the participants');
    let configuration = clock ? tr('угол между {{0}} равен {{1}}', 'the angle between {{0}} is {{1}}', pair, measure(shorter))
      : tr('расстояние по меньшей дуге между участниками равно {{0}}',
        'the shorter arc between the participants has length {{0}}',
        measure(shorter));
    if (shorter.cmp(0) === 0) configuration = hands ? tr('стрелки совпадают', 'the hands overlap') : tr('участники находятся в одной точке', 'the participants are at the same point');
    if (hands && start.cmp(0) === 0 && !first.position.terms.size && !second.position.terms.size && shorter.cmp(0) !== 0) {
      const firstAngle = measure(first.position.constant.mod(circle));
      const secondAngle = measure(second.position.constant.mod(circle));
      configuration += tr('. Отсчитывая по часовой стрелке от 12, получаем {{0}} ({{1}}) и {{2}} ({{3}})',
        '. Measured clockwise from 12, the positions are {{0}} ({{1}}) and {{2}} ({{3}})',
        firstAngle, actorProseName(first.actor), secondAngle, actorProseName(second.actor));
    }
    const excluded = start.cmp(after) === 0 && shorter.cmp(separation) === 0
      ? tr(' Этот момент не входит в счёт, потому что в вопросе сказано «после».',
        ' This instant is excluded because the question says “after”.') : '';
    const initialCaption = clock ? tr('Угол в начале промежутка', 'Angle at the start of the interval')
      : tr('Расстояние по дуге в начале промежутка', 'Arc distance at the start of the interval');
    steps.push({ title: initialCaption, moment:{minutes:start.toString(), caption:initialCaption}, body: moment + ' ' + configuration + '.' + excluded });
    const firstRate = label(first.rate.times(scale), problem);
    const secondRate = label(second.rate.times(scale), problem);
    const sense = tr('Положительное направление — по часовой стрелке. ', 'Take clockwise as positive. ');
    const verb = hands ? tr('поворачивается', 'turns') : tr('смещается', 'moves');
    steps.push({ title: hands ? tr('Скорость относительного поворота', 'Relative angular velocity') : tr('Относительная скорость', 'Relative velocity'),
      body: sense + tr('{{1}} за {{0}} {{2}} на {{3}}{{4}}. {{5}} за то же время — на {{6}}{{4}}. Разность скоростей равна {{7}} = {{8}}{{9}}.',
        'In one {{0}}, {{1}} {{2}} {{3}}{{4}} and {{5}} {{2}} {{6}}{{4}}. Their relative velocity is {{7}} = {{8}}{{9}}.',
        (perHour ? tr('час', 'hour') : tr('минуту', 'minute')), actorProseName(second.actor), verb, secondRate, unit, actorProseName(first.actor), firstRate, differenceText(second.rate.times(scale), first.rate.times(scale), problem), magnitude(speed), rateUnit) });
    if (hands && !perHour && second.actor.glyph === 'minuteHand' && first.actor.glyph === 'hourHand' &&
        !second.rate.terms.size && !first.rate.terms.size && second.rate.constant.mul(scale).cmp(6) === 0 &&
        first.rate.constant.mul(scale).cmp('1/2') === 0) {
      const step = steps[steps.length - 1];
      step.body = tr('Полный оборот минутной стрелки занимает 60 мин, часовой — 12 × 60 = 720 мин. ',
        'A full turn takes the minute hand 60 min and the hour hand 12 × 60 = 720 min. ') + step.body;
    }
    if (speed.cmp(0) === 0) {
      if (residues.some(residue => residue.cmp(phase) === 0)) return continuousMatch(start, steps);
      steps.push({ title: tr('Постоянное расстояние', 'Constant separation'), body: tr('При равных скоростях расстояние между участниками сохраняется. На этом промежутке нужное положение не возникнет.',
        'With equal velocities, the separation stays constant, so the requested configuration never occurs during this interval.') });
      continue;
    }
    const offsets = arcOffsets(phase, speed.cmp(0), residues, circle);
    const end = interval.end;
    if (end) {
      const travel = end.sub(start).mul(speed.abs()).div(proof.period);
      const count = countCrossings(travel, offsets, circle);
      if (count < remaining) {
        steps.push({ title: tr('До смены движения', 'Before the stage changes'),
          body: tr('До {{0}} мин включительно пройден относительный путь {{1}}. Подходящих моментов на этом промежутке — {{2}}. Продолжаем со следующего этапа.',
            'By {{0}} min, the distance travelled relative to the other participant is {{1}}. The number of matching instants up to and including this time is {{2}}. Continue with the next stage.',
            format(end), measure(travel), count.toString()) });
        remaining -= count;
        continue;
      }
    }
    const perTurn = BigInt(offsets.length);
    const turns = (remaining - 1n) / perTurn;
    const withinTurn = Number((remaining - 1n) % perTurn);
    const lastArc = offsets[withinTurn];
    const distance = circle.mul(new Rational(turns)).add(lastArc);
    const wait = distance.div(speed.abs()).mul(proof.period);
    const time = start.add(wait);
    const equallySpaced = residues.length === 1 || quarter;
    const recurrence = quarter ? circle.div(2) : circle;
    let reasoning: string;
    if (equallySpaced) {
      const movement = clock ? tr('относительный поворот', 'relative rotation') : tr('смещение одного участника относительно другого', 'relative displacement');
      const nextEvent = overlap ? (hands ? tr('следующего совпадения стрелок', 'the next overlap of the hands') : tr('следующей встречи', 'the next meeting'))
        : clock ? (quarter ? tr('следующего прямого угла', 'the next right angle') : tr('следующего развёрнутого угла', 'the next straight angle')) : tr('следующего такого расположения на трассе', 'the next matching configuration on the track');
      reasoning = tr('До {{0}} требуется {{1}} на {{2}}.',
        'To reach {{0}}, the required {{1}} is {{2}}.',
        nextEvent, movement, measure(offsets[0]));
      if (hands && overlap) {
        const explanation = phase.cmp(0) === 0 ? tr(' В начале стрелки уже совпадают. Для следующего совпадения более быстрая стрелка должна обогнать другую на полный оборот.',
          ' The hands already overlap at this instant. To overlap again, the faster hand must gain one full turn on the other.')
          : tr(' Если смотреть со стороны более медленной стрелки, до совмещения нужно пройти по часовой стрелке дугу от положения «{{0}}» до положения «{{1}}».',
            ' Relative to the slower hand, the closing arc runs clockwise from the position of {{0}} to that of {{1}}.',
            actorProseName(speed.cmp(0)>0 ? second.actor : first.actor), actorProseName(speed.cmp(0)>0 ? first.actor : second.actor));
        reasoning += explanation;
      }
      if (hands && quarter && shorter.cmp(separation) === 0)
        reasoning += tr(' При следующем прямом угле одна стрелка окажется с другой стороны от второй.',
          ' At the next right angle one hand will be on the opposite side of the other.');
      if (remaining > 1n) {
        const repeats = remaining - 1n;
        const additional = (repeats === 1n ? '' : repeats + '·') + magnitude(recurrence);
        const repetition = quarter
          ? (hands ? tr(' Следующий прямой угол получится, когда одна стрелка повернётся относительно другой ещё на пол-оборота',
            ' The hands form the next right angle after a further half turn of one hand relative to the other')
            : tr(' Два подходящих положения разделяет пол-оборота относительно другого участника',
              ' The two matching positions are half a turn apart relative to the other participant'))
          : tr(' Такое взаимное положение повторяется через один полный относительный оборот',
            ' The same configuration repeats after a full relative turn');
        reasoning += tr('{{0}} ({{1}}). {{2}}. Получаем {{3}} + {{4}} = {{5}}.',
          '{{0}} ({{1}}). {{2}}. The total is {{3}} + {{4}} = {{5}}.',
          repetition, measure(recurrence), (repeats === 1n ? tr('Прибавляем ещё один такой промежуток', 'Add one more such interval') : tr('Число добавочных промежутков равно {{0}}', 'The number of additional intervals is {{0}}', repeats.toString())), magnitude(offsets[0]), additional, measure(distance));
      }
    } else {
      reasoning = tr('Дуги {{0}} по обе стороны от первого участника соответствуют двум положениям за оборот. Для них смещения по направлению относительного движения равны {{1}}.',
        'An arc of {{0}} on either side of the first participant gives two matching positions per turn. The displacements in the direction of relative motion are {{1}}.',
        measure(separation), offsets.map(measure).join(tr(' и ', ' and ')));
      reasoning += turns === 0n ? tr(' Берём {{0}}.', ' Use {{0}}.', measure(lastArc))
        : tr(' Полные обороты и последний участок вместе дают {{0}}·{{1}} + {{2}} = {{3}}.',
          ' The complete turns and the final arc give {{0}}·{{1}} + {{2}} = {{3}}.',
          turns.toString(), magnitude(circle), magnitude(lastArc), measure(distance));
    }
    const caption = ordinal > 1 ? tr('{{0}} № {{1}}', '{{0}} #{{1}}', event, ordinal) : event;
    steps.push({ title: caption, body: reasoning });
    const duration = tr('{{0}}{{1}} = {{2}} мин.',
      '{{0}}{{1}} = {{2}} min.',
      divisionText(distance.mul(scale), speed.abs().mul(scale)), (perHour ? ' × 60' : ''), format(wait));
    const fromStart = start.cmp(0) === 0 ? '' : tr(' От начала прошло {{0}} + {{1}} = {{2}} мин.',
      ' The time from the start is {{0}} + {{1}} = {{2}} min.',
      format(start), format(wait), format(time));
    const speedMagnitude = speed.cmp(0) < 0 ? tr('Для времени берём модуль относительной скорости {{0}}{{1}}. ',
      'To find the time, use the magnitude of the relative velocity, {{0}}{{1}}. ',
      magnitude(speed.abs()), rateUnit) : '';
    const finalMoment = {minutes:time.toString(), caption};
    steps.push({ title: tr('Время от начала', 'Time from the start'), moment:finalMoment, body: speedMagnitude + duration + fromStart });
    return { status: 'solved', answerKey:time.toString(), answer: tr('{{0}} мин от начала', '{{0}} min from the start', format(time)), steps,
      moment: finalMoment };
  }
  return { status: 'unreachable', answer: tr('Момент № {{0}} при заданном движении не наступит.',
    'Event #{{0}} never occurs with the given motion.',
    ordinal), steps };
}
