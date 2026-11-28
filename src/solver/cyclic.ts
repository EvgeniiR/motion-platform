import type { Question } from '../domain/model';
import { q, Rational } from '../domain/rational';
import { sceneUnits } from '../domain/units';
import { format, label, type Problem, type Solution, type Step, unitName } from './facts';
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

export function cyclicMeeting(problem: Problem, proof: Premises, question: Extract<Question, { kind: 'firstCoincidence' }>,
  after: Rational, separation: Rational, ordinal: number): Solution {
  const unit = unitName(problem.scene.unit);
  const rateUnit = unitName(sceneUnits(problem.scene).rate);
  const circle = proof.extent;
  const residues = [separation];
  if (separation.cmp(0) > 0 && separation.mul(2).cmp(circle) < 0) residues.push(circle.sub(separation));
  const shown = residues.map(format).join(' или ');
  const steps: Step[] = [{ title: 'Условие на круге',
    body: 'Вычтем координату первого участника из координаты второго. Отбросим полные обороты по '
      + format(circle) + ' ' + unit + '. Подходящий остаток — ' + shown + ' ' + unit + '. Считаем моменты строго после ' + format(after) + ' мин.' }];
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
    steps.push({ title: 'Относительное движение с ' + format(start) + ' мин',
      body: 'Разность скоростей (' + label(second.rate, problem) + ') − (' + label(first.rate, problem) + ') = '
        + format(speed) + ' ' + rateUnit + '. Начальный остаток на этом промежутке равен ' + format(phase) + ' ' + unit + '.' });
    if (speed.cmp(0) === 0) {
      if (residues.some(residue => residue.cmp(phase) === 0)) return continuousMatch(start, steps);
      steps.push({ title: 'Постоянное расстояние', body: 'При равных скоростях остаток сохраняется. На этом промежутке подходящих моментов нет.' });
      continue;
    }
    const offsets = arcOffsets(phase, speed.cmp(0), residues, circle);
    const end = interval.end;
    if (end) {
      const travel = end.sub(start).mul(speed.abs()).div(proof.period);
      const count = offsets.reduce((n, offset) => travel.cmp(offset) < 0 ? n : n + 1n + travel.sub(offset).div(circle).floor(), 0n);
      if (count < remaining) {
        steps.push({ title: 'До смены движения',
          body: 'До ' + format(end) + ' мин включительно пройден относительный путь ' + format(travel) + ' ' + unit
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
    steps.push({ title: 'Выбираем момент № ' + ordinal,
      body: 'На каждом полном относительном обороте подходящих моментов — ' + perTurn + '. От момента ' + format(start) + ' мин до них нужно пройти '
        + offsets.map(format).join(' и ') + ' ' + unit + ' в направлении относительного движения. Здесь нужен момент № ' + remaining
        + ', поэтому относительный путь равен ' + turns + '·' + format(circle) + ' + ' + format(lastArc) + ' = ' + format(distance) + ' ' + unit + '.' });
    steps.push({ title: 'Время от начала',
      body: format(distance) + ' ÷ ' + format(speed.abs()) + (proof.period.cmp(1) === 0 ? '' : ' × 60') + ' = '
        + format(wait) + ' мин. Прибавляем к ' + format(start) + ' мин и получаем ' + format(time) + ' мин.' });
    return { status: 'solved', answer: format(time) + ' мин от начала', steps };
  }
  return { status: 'unreachable', answer: 'Момент № ' + ordinal + ' при заданном движении не наступит.', steps };
}

