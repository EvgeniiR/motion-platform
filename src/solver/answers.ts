import { isAccumulation, isCyclic, type Question } from '../domain/model';
import { q, type Rational } from '../domain/rational';
import { Contradiction, format, Linear, number, type Problem, reader, type Solution, type Step, unitName, Unproved } from './facts';
import { type Interval, type Motion, type Premises } from './intervals';

function participant(interval: Interval, id: string): Motion {
  const motion = interval.actors.get(id);
  if (!motion) throw new Contradiction('В вопросе указан отсутствующий участник.');
  return motion;
}

function at(motion: Motion, elapsed: Rational, proof: Premises) {
  return motion.position.plus(motion.rate.times(elapsed.div(proof.period)));
}
function label(expression: Linear, problem: Problem) {
  const parts = [...expression.terms].map(([id, coefficient]) => {
    const name = problem.parameters.find(p => p.id === id)?.label || id;
    return coefficient.cmp(1) === 0 ? name : format(coefficient) + ' × ' + name;
  });
  if (expression.constant.cmp(0) !== 0 || parts.length === 0) parts.push(format(expression.constant));
  return parts.join(' + ').replace(/\+ -/g, '− ');
}
function timeFromAmount(amount: Rational, rate: Rational, period: Rational) {
  return format(amount.abs()) + ' ÷ ' + format(rate.abs()) + (period.cmp(1) === 0 ? '' : ' × 60');
}
function durationFactor(minutes: Rational, proof: Premises) {
  return proof.period.cmp(1) === 0 ? format(minutes) : '(' + format(minutes) + ' ÷ 60)';
}
function checkTime(t: Rational) {
  if (t.cmp(0) < 0) throw new Contradiction('Время отсчитывается от старта и должно быть неотрицательным.');
}

function position(problem: Problem, proof: Premises, question: Extract<Question, { kind: 'position' }>): Solution {
  const time = reader(problem)(question.minutes).exact();
  checkTime(time);
  const unit = unitName(problem.scene.unit);
  const steps: Step[] = [];
  let coordinate = number(0);
  for (const interval of proof.intervals) {
    const motion = participant(interval, question.actorId);
    const end = interval.end && interval.end.cmp(time) < 0 ? interval.end : time;
    const minutes = end.sub(interval.start);
    coordinate = at(motion, minutes, proof);
    if (minutes.cmp(0) > 0 || steps.length === 0) {
      steps.push({
        title: 'От ' + format(interval.start) + ' до ' + format(end) + ' мин',
        body: motion.actor.name + '. Начальная координата ' + label(motion.position, problem) + ' ' + unit
          + '. Прибавляем перемещение за этот промежуток: (' + label(motion.rate, problem) + ') × '
          + durationFactor(minutes, proof) + ' = ' + label(coordinate.minus(motion.position), problem) + ' ' + unit
          + '. Получаем ' + label(coordinate, problem) + ' ' + unit + '.',
      });
    }
    if (end.cmp(time) === 0) break;
  }
  let answer = coordinate.exact();
  if (isCyclic(problem.scene.environment)) {
    answer = answer.mod(proof.extent);
    steps.push({ title: 'Положение на круге', body: 'Отбрасываем полные обороты длиной ' + format(proof.extent) + ' ' + unit + '. Остаток равен ' + format(answer) + ' ' + unit + '.' });
  }
  return { status: 'solved', answer: format(answer) + ' ' + unit, steps };
}

function stock(problem: Problem, proof: Premises, question: Extract<Question, { kind: 'stockTarget' }>): Solution {
  const { scene } = problem;
  if (!isAccumulation(scene.environment)) throw new Unproved('Вопрос об объёме или работе требует сцены накопления.');
  const read = reader(problem);
  let amount = read(scene.initialStock ?? '0').exact();
  const target = read(question.target).exact();
  const tank = scene.environment === 'tank';
  const unit = unitName(scene.unit);
  const rateUnit = unit + (scene.period === 'hour' ? '/ч' : '/мин');
  const steps: Step[] = [];
  if (tank && (amount.cmp(0) < 0 || amount.cmp(proof.extent) > 0))
    throw new Contradiction('Начальный объём воды должен быть между нулём и вместимостью бака.');
  if (tank && (target.cmp(0) < 0 || target.cmp(proof.extent) > 0))
    return { status: 'unreachable', answer: 'Бак не может содержать ' + format(target) + ' ' + unit + '.', steps: [
      { title: 'Границы объёма', body: 'Объём воды в баке лежит между 0 и ' + format(proof.extent) + ' ' + unit + '.' },
    ] };
  for (const interval of proof.intervals) {
    const remaining = target.sub(amount);
    if (remaining.cmp(0) === 0) {
      steps.push({ title: 'Проверяем количество', body: 'В момент ' + format(interval.start) + ' мин уже имеется ' + format(amount) + ' ' + unit + '.' });
      return { status: 'solved', answer: format(interval.start) + ' мин от начала', steps };
    }
    const contributions = [...interval.actors.values()].map(motion => motion.rate);
    const rate = contributions.reduce((sum, r) => sum.plus(r), number(0)).exact();
    const duration = interval.end?.sub(interval.start);
    const wait = rate.cmp(0) !== 0 ? remaining.div(rate).mul(proof.period) : undefined;
    const sum = contributions.map(r => '(' + label(r, problem) + ')').join(' + ') || '0';
    steps.push({ title: 'Общий темп с ' + format(interval.start) + ' мин', body: 'Складываем вклады участников с учётом направления. ' + sum + ' = ' + format(rate) + ' ' + rateUnit + '.' });
    if (wait && wait.cmp(0) >= 0 && (!duration || wait.cmp(duration) <= 0)) {
      const result = interval.start.add(wait);
      steps.push({ title: 'Время до цели', body: 'Количество должно измениться на ' + format(remaining.abs()) + ' ' + unit + '. Потребуется ' + timeFromAmount(remaining, rate, proof.period) + ' = ' + format(wait) + ' мин. От начала прошло ' + format(interval.start) + ' + ' + format(wait) + ' = ' + format(result) + ' мин.' });
      return { status: 'solved', answer: format(result) + ' мин от начала', steps };
    }
    if (duration !== undefined) {
      const unconstrained = amount.add(rate.mul(duration).div(proof.period));
      const end = tank && unconstrained.cmp(0) < 0 ? q(0) : tank && unconstrained.cmp(proof.extent) > 0 ? proof.extent : unconstrained;
      const bounds = end.cmp(unconstrained) !== 0 ? ' Учитываем границу бака. Остаётся ' + format(end) + ' ' + unit + '.' : '';
      steps.push({ title: 'К концу этапа', body: format(amount) + ' + (' + format(rate) + ') × ' + durationFactor(duration, proof) + ' = ' + format(unconstrained) + ' ' + unit + '.' + bounds });
      amount = end;
    }
  }
  steps.push({ title: 'Проверяем последний этап', body: 'При неизменном последнем темпе количество больше не достигнет ' + format(target) + ' ' + unit + '.' });
  return { status: 'unreachable', answer: 'Заданное количество не будет достигнуто.', steps };
}

function meeting(problem: Problem, proof: Premises, question: Extract<Question, { kind: 'catch' | 'firstCoincidence' }>): Solution {
  const cyclic = question.kind === 'firstCoincidence';
  if (cyclic !== isCyclic(problem.scene.environment) || isAccumulation(problem.scene.environment))
    throw new Unproved('Для этой сцены требуется другая модель встречи.');
  if (question.firstId === question.secondId) throw new Contradiction('Для сравнения нужны два разных участника.');
  const steps: Step[] = [];
  let after: Rational;
  if (question.kind === 'catch') {
    const start = proof.starts.get(question.afterStageId);
    if (!start) throw new Contradiction('Указанный в вопросе этап отсутствует.');
    after = start.time;
    if (start.reason) steps.push(start.reason);
  } else {
    after = reader(problem)(question.afterMinutes).exact();
  }
  checkTime(after);
  const unit = unitName(problem.scene.unit);
  const rateUnit = unit + (problem.scene.period === 'hour' ? '/ч' : '/мин');
  for (const interval of proof.intervals) {
    if (interval.end && interval.end.cmp(after) <= 0) continue;
    const left = participant(interval, question.firstId);
    const right = participant(interval, question.secondId);
    const start = after.cmp(interval.start) > 0 ? after : interval.start;
    const elapsed = start.sub(interval.start);
    let gap = at(left, elapsed, proof).minus(at(right, elapsed, proof)).exact();
    const rate = right.rate.minus(left.rate).exact();
    if (cyclic) {
      gap = gap.mod(proof.extent);
      if (rate.cmp(0) < 0 && gap.cmp(0) > 0) gap = gap.sub(proof.extent);
    }
    const strict = start.cmp(after) === 0;
    const coincide = gap.cmp(0) === 0;
    if (strict && coincide && rate.cmp(0) === 0) {
      steps.push({ title: 'Совместное движение', body: 'В начале промежутка участники совпадают, а их скорости равны. К любому следующему моменту совпадения можно подобрать ещё более ранний.' });
      return { status: 'unreachable', answer: 'Первого отдельного момента после ' + format(start) + ' мин не существует.', steps };
    }
    if (strict && coincide && cyclic && rate.cmp(0) !== 0) gap = proof.extent.mul(rate.cmp(0));
    const wait = coincide && !strict ? q(0) : rate.cmp(0) === 0 ? undefined : gap.div(rate).mul(proof.period);
    const time = wait === undefined ? undefined : start.add(wait);
    steps.push({ title: 'Относительная скорость', body: 'Вычитаем скорости. (' + label(right.rate, problem) + ') − (' + label(left.rate, problem) + ') = ' + format(rate) + ' ' + rateUnit + '. На ' + format(start) + '-й минуте ' + (cyclic ? 'для ближайшего совпадения нужно компенсировать ' : 'расстояние между участниками равно ') + format(gap.abs()) + ' ' + unit + '.' });
    if (!time || !wait || time.cmp(after) <= 0 || wait.cmp(0) < 0 || (interval.end && time.cmp(interval.end) > 0)) {
      if (interval.end) steps.push({ title: 'Граница этапа', body: 'До смены движения на ' + format(interval.end) + '-й минуте подходящей встречи нет.' });
      continue;
    }
    const calculation = wait.cmp(0) === 0 ? 'Участники уже совпали на границе этапов.' : timeFromAmount(gap, rate, proof.period) + ' = ' + format(wait) + ' мин.';
    steps.push({ title: cyclic ? 'Первое совпадение' : 'Время встречи', body: calculation + ' От начала ' + format(start) + ' + ' + format(wait) + ' = ' + format(time) + ' мин.' });
    let answer = format(time) + ' мин от начала';
    if (!cyclic) {
      const location = at(left, time.sub(interval.start), proof).exact();
      steps.push({ title: 'Место встречи', body: 'К координате участника «' + left.actor.name + '» прибавляем его перемещение. ' + label(left.position, problem) + ' + (' + label(left.rate, problem) + ') × ' + durationFactor(time.sub(interval.start), proof) + ' = ' + format(location) + ' ' + unit + '.' });
      answer += ', на отметке ' + format(location) + ' ' + unit;
    }
    return { status: 'solved', answer, steps };
  }
  return { status: 'unreachable', answer: 'После указанного момента участники не встретятся.', steps };
}

export function answer(problem: Problem, proof: Premises): Solution {
  const { question } = problem;
  switch (question.kind) {
    case 'position': return position(problem, proof, question);
    case 'stockTarget': return stock(problem, proof, question);
    case 'catch':
    case 'firstCoincidence': return meeting(problem, proof, question);
  }
}

