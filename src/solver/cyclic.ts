import type { Question } from '../domain/model';
import { q, Rational } from '../domain/rational';
import { format, label, type Problem, type Solution, type Step, unitName } from './facts';
import { differenceText, divisionText } from './notation';
import { participant, type Premises } from './intervals';

export function continuousMatch(start: Rational, steps: Step[]): Solution {
  steps.push({ title: 'Совместное движение', body: 'Условие выполняется непрерывно после ' + format(start)
    + ' мин. Между началом этого промежутка и любым следующим подходящим моментом есть ещё один.' });
  return { status: 'unreachable', answer: 'Первого отдельного момента после ' + format(start) + ' мин не существует.', steps };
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
  const rateUnit = unit + (perHour ? '/ч' : '/мин');
  const magnitude = (value: Rational) => format(value.mul(scale));
  const measure = (value: Rational) => magnitude(value) + unit;
  const overlap = separation.cmp(0) === 0;
  const opposite = separation.mul(2).cmp(circle) === 0;
  const quarter = separation.mul(4).cmp(circle) === 0;
  const residues = matchingPhases(separation, circle);
  const event = overlap ? (clock ? 'Совпадение' : 'Встреча')
    : clock ? (quarter ? 'Прямой угол' : opposite ? 'Развёрнутый угол' : 'Угол ' + measure(separation))
      : opposite ? 'Противоположные точки' : 'Дуга ' + measure(separation);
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
    const moment = start.cmp(0) === 0 ? 'В начале отсчёта' : 'Через ' + format(start) + ' мин от начала';
    const hand = (glyph: string) => glyph === 'hourHand' || glyph === 'minuteHand';
    const hands = clock && hand(first.actor.glyph) && hand(second.actor.glyph);
    const pair = hands ? 'стрелками' : 'участниками';
    let configuration = clock ? 'угол между ' + pair + ' равен ' + measure(shorter)
      : 'расстояние по меньшей дуге между участниками равно ' + measure(shorter);
    if (shorter.cmp(0) === 0) configuration = hands ? 'стрелки совпадают' : 'участники находятся в одной точке';
    const excluded = start.cmp(after) === 0 && shorter.cmp(separation) === 0
      ? ' Этот момент не входит в счёт, потому что в вопросе сказано «после».' : '';
    steps.push({ title: 'Начальное положение на этапе', moment:{minutes:start.toString(), caption:'Начальное положение на этапе'}, body: moment + ' ' + configuration + '.' + excluded });
    const firstRate = label(first.rate.times(scale), problem);
    const secondRate = label(second.rate.times(scale), problem);
    const verb = hands ? 'поворачивается' : 'смещается';
    steps.push({ title: hands ? 'Скорость относительного поворота' : 'Относительная скорость',
      body: 'За ' + (perHour ? 'час' : 'минуту') + ' «' + second.actor.name + '» ' + verb + ' на ' + secondRate + unit
        + ', а «' + first.actor.name + '» — на ' + firstRate + unit + '. Разность скоростей равна '
        + differenceText(second.rate.times(scale), first.rate.times(scale), problem) + ' = ' + magnitude(speed) + rateUnit + '.' });
    if (speed.cmp(0) === 0) {
      if (residues.some(residue => residue.cmp(phase) === 0)) return continuousMatch(start, steps);
      steps.push({ title: 'Постоянное расстояние', body: 'При равных скоростях расстояние между участниками сохраняется. На этом промежутке нужное положение не возникнет.' });
      continue;
    }
    const offsets = arcOffsets(phase, speed.cmp(0), residues, circle);
    const end = interval.end;
    if (end) {
      const travel = end.sub(start).mul(speed.abs()).div(proof.period);
      const count = countCrossings(travel, offsets, circle);
      if (count < remaining) {
        steps.push({ title: 'До смены движения',
          body: 'До ' + format(end) + ' мин включительно пройден относительный путь ' + measure(travel)
            + '. Подходящих моментов на этом промежутке — ' + count + '. Продолжаем со следующего этапа.' });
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
      const movement = clock ? 'относительный поворот' : 'смещение одного участника относительно другого';
      const nextEvent = overlap ? (hands ? 'следующего совпадения стрелок' : 'следующей встречи')
        : clock ? (quarter ? 'следующего прямого угла' : 'следующего развёрнутого угла') : 'следующего такого расположения на трассе';
      reasoning = 'До ' + nextEvent + ' требуется ' + movement + ' на ' + measure(offsets[0]) + '.';
      if (remaining > 1n) {
        const repeats = remaining - 1n;
        const additional = (repeats === 1n ? '' : repeats + '·') + magnitude(recurrence);
        const repetition = quarter
          ? ' Два таких положения лежат на противоположных концах диаметра, поэтому между ними пол-оборота'
          : ' Для повторения того же положения нужно пройти ещё полный относительный оборот';
        reasoning += repetition + ' (' + measure(recurrence) + '). ' + (repeats === 1n ? 'Прибавляем ещё один такой промежуток' : 'Число дополнительных промежутков — ' + repeats)
          + '. Получаем ' + magnitude(offsets[0]) + ' + ' + additional + ' = ' + measure(distance) + '.';
      }
    } else {
      reasoning = 'Дуги ' + measure(separation) + ' по обе стороны от первого участника соответствуют двум положениям за оборот. '
        + 'Для них смещения по направлению относительного движения равны ' + offsets.map(measure).join(' и ') + '.';
      reasoning += turns === 0n ? ' Берём ' + measure(lastArc) + '.'
        : ' Полные обороты и последний участок вместе дают ' + turns + '·' + magnitude(circle) + ' + ' + magnitude(lastArc) + ' = ' + measure(distance) + '.';
    }
    steps.push({ title: event + (ordinal > 1 ? ' № ' + ordinal : ''), body: reasoning });
    const duration = divisionText(distance.mul(scale), speed.abs().mul(scale)) + (perHour ? ' × 60' : '') + ' = ' + format(wait) + ' мин.';
    const fromStart = start.cmp(0) === 0 ? '' : ' От начала прошло ' + format(start) + ' + ' + format(wait) + ' = ' + format(time) + ' мин.';
    const speedMagnitude = speed.cmp(0) < 0 ? 'Для времени берём модуль относительной скорости ' + magnitude(speed.abs()) + rateUnit + '. ' : '';
    const finalMoment = {minutes:time.toString(), caption:event + (ordinal > 1 ? ' № ' + ordinal : '')};
    steps.push({ title: 'Время от начала', moment:finalMoment, body: speedMagnitude + duration + fromStart });
    return { status: 'solved', answer: format(time) + ' мин от начала', steps,
      moment: finalMoment };
  }
  return { status: 'unreachable', answer: 'Момент № ' + ordinal + ' при заданном движении не наступит.', steps };
}
