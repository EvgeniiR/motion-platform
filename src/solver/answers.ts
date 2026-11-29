import {speedProfileAnswer} from './speedProfile'
import { actorProseName } from '../content/actorProseName'
import { tr } from '../i18n/messages'
import { isAccumulation, isCyclic, isLinearRoute, type Question } from '../domain/model';
import { checkMeetingSeparation, meetingOrdinal } from '../domain/meeting';
import { differenceText, divisionText, intervalCalculation, rateNumber, rateSumText, rateUnitInProse, signedValue, timeAtRate } from './notation';
import { measuredFlowSteps } from './measuredFlowSteps';
import { continuousMatch, cyclicMeeting } from './cyclic';
import { minutesToStock, tankStock } from '../domain/stock';
import { sceneUnits } from '../domain/units';
import { q, type Rational } from '../domain/rational';
import { Contradiction, format, label, Linear, number, type Problem, rawParameter, reader, sentence, type Solution, type Step, unitName, Unproved } from './facts';
import { linearSeparationTime, routeAnswer } from './route';
import { trainPassage } from './trainPassage';
import { explainGraphRates, graphSpeedAnswer } from './graphProof';
import { meetingFigure, positionFigure } from './coordinateEvidence';
import { proofRow, separationMoment, type MethodEvidence, type ProofRow } from './evidence';
import { at, netRate, participant, type Interval, type Premises } from './intervals';

export { at } from './intervals';
export { label } from './facts';
function timeFromAmount(amount: Rational, rate: Rational, period: Rational) {
  return divisionText(amount.abs(), rate.abs()) + (period.cmp(1) === 0 ? '' : ' × 60');
}
function checkTime(t: Rational) {
  if (t.cmp(0) < 0) throw new Contradiction(tr('Время отсчитывается от старта и должно быть неотрицательным.', 'Elapsed time is measured from the start and must be nonnegative.'));
}

function position(problem: Problem, proof: Premises, question: Extract<Question, { kind: 'position' }>): Solution {
  const time = reader(problem)(question.minutes, sceneUnits(problem.scene).time).exact();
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
        moment: {minutes:end.toString(), caption:tr('Положение · {{0}}', 'Position · {{0}}', motion.actor.name)},
        title: tr('От {{0}} до {{1}} мин', 'From {{0}} to {{1}} min', format(interval.start), format(end)),
        body: !motion.rate.terms.size && motion.rate.constant.cmp(0) === 0
          ? tr('{{0}} остаётся на отметке {{1}} {{2}}.', '{{0}} stays at {{1}} {{2}}.', actorProseName(motion.actor, 'start'), label(coordinate, problem), unit)
          : tr('{{0}} начинает этот участок на отметке {{1}} {{2}}. ', '{{0}} starts this stage at {{1}} {{2}}. ', actorProseName(motion.actor, 'start'), label(motion.position, problem), unit)
            + intervalCalculation(motion.position, motion.rate, minutes, proof.period, problem) + ' = ' + label(coordinate, problem) + ' ' + unit + '.',
      });
    }
    if (end.cmp(time) === 0) break;
  }
  let answer = coordinate.exact();
  if (isCyclic(problem.scene.environment)) {
    answer = answer.mod(proof.extent);
    const title = tr('Положение на круге', 'Position on the circle');
    steps.push({ title, moment:{minutes:time.toString(), caption:title},
      body: tr('Отбрасываем полные обороты длиной {{0}} {{1}}. Остаток равен {{2}} {{1}}.',
        'Each full turn covers {{0}} {{1}}. Remove the full turns to get a remainder of {{2}} {{1}}.',
        format(proof.extent), unit, format(answer)) });
  }
  const evidence = isLinearRoute(problem.scene.environment) && positionFigure(proof, question.actorId, time, unit, problem.observations ?? [], problem.scene);
  return { status: 'solved', answerKey:answer.toString(), answer: format(answer) + ' ' + unit, steps, ...(evidence && {evidence}) };
}

export function stockAt(problem: Problem, proof: Premises, time: Rational): Linear {
  checkTime(time);
  const { scene } = problem;
  if (!isAccumulation(scene.environment) || scene.independentStocks) throw new Contradiction(tr('На этой сцене нет общего количества для наблюдения.', 'This scene has no shared quantity to measure.'));
  let amount = reader(problem)(scene.initialStock ?? '0', sceneUnits(scene).quantity);
  for (const interval of proof.intervals) {
    const end = interval.end && interval.end.cmp(time) < 0 ? interval.end : time;
    const elapsed = end.sub(interval.start);
    if (elapsed.cmp(0) > 0) {
      amount = amount.plus(netRate(interval).times(elapsed.div(proof.period)));
      if (scene.environment === 'tank') amount = number(tankStock(amount.exact(), proof.extent));
    }
    if (end.cmp(time) === 0) break;
  }
  return amount;
}
/** A finite order can answer from its bounds or initial state alone. */
export function finiteStockTargetAnswer(problem: Problem): Solution | undefined {
  const {scene, question} = problem;
  if (!scene.finiteWork || question.kind !== 'stockTarget') return;
  const read = reader(problem);
  const unit = sceneUnits(scene).quantity;
  const extent = read(scene.extent, unit).exact();
  const target = read(question.target, unit).exact();
  if (target.cmp(0) < 0 || target.cmp(extent) > 0) {
    return {status:'unreachable', answer:tr('Заданное количество выходит за пределы заказа.', 'The target amount is outside the order size.'), steps:[{
      title:tr('Границы заказа', 'Order limits'),
      body:sentence(tr('Выполненное количество лежит между 0 и {{0}} {{1}}', 'The amount completed lies between 0 and {{0}} {{1}}',
        format(extent), unitName(unit, extent))) + ' ' + tr('Цель {{0}} {{1}} за этими пределами.',
        'The target of {{0}} {{1}} lies outside those bounds.', format(target), unitName(unit, target)),
    }]};
  }
  const initial = read(scene.initialStock ?? '0', unit).exact();
  if (initial.cmp(target) !== 0) return;
  const answerUnit = unitName(question.answerUnit ?? 'min');
  const amount = format(initial) + ' ' + unitName(unit, initial);
  const caption = initial.cmp(extent) === 0 ? tr('Заказ готов', 'Order complete')
    : tr('Выполнено {{0}}', 'Work completed: {{0}}', amount);
  return {status:'solved', answerKey:'0', answer:tr('0 {{0}} от начала', '0 {{0}} from the start', answerUnit), steps:[{
    title:tr('Проверяем начальное количество', 'Check the starting amount'),
    body:sentence(tr('К началу уже выполнено {{0}}', 'The amount already completed at the start is {{0}}', amount)) + ' ' +
      tr('Цель достигнута при t = 0.', 'The target is reached at t = 0.'),
    moment:{minutes:'0',caption},
  }]};
}

function stock(problem: Problem, proof: Premises, question: Extract<Question, { kind: 'stockTarget' }>): Solution {
  const { scene } = problem;
  if (!isAccumulation(scene.environment)) throw new Unproved(tr('Вопрос об объёме или работе требует сцены накопления.', 'A question about volume or work requires an accumulation scene.'));
  const direct = finiteStockTargetAnswer(problem);
  if (direct) return direct;
  const read = reader(problem);
  let amount = read(scene.initialStock ?? '0', sceneUnits(scene).quantity).exact();
  const target = read(question.target, sceneUnits(scene).quantity).exact();
  const tank = scene.environment === 'tank';
  const completing = scene.finiteWork && target.cmp(proof.extent) === 0;
  const unit = unitName(scene.unit);
  const rateUnit = sceneUnits(scene).rate;
  const targetCaption = tank
    ? tr('В баке {{0}} {{1}}', 'Water in the tank: {{0}} {{1}}', format(target), unitName(scene.unit, target))
    : completing ? tr('Заказ готов', 'Order complete')
      : tr('Выполнено {{0}} {{1}}', 'Work completed: {{0}} {{1}}', format(target), unitName(scene.unit, target));
  const steps: Step[] = measuredFlowSteps(problem);
  const rows: ProofRow[] = [proofRow(q(0), [amount], 'start')];
  const periodUnit = scene.period === 'hour' ? 'h' : 'min';
  const clockUnit = unitName(periodUnit);
  const clock = (minutes: Rational) => format(minutes.div(proof.period));
  function elapsedAnswer(minutes: Rational): string {
    const answerUnit = question.answerUnit ?? 'min';
    const elapsed = answerUnit === 'h' ? minutes.div(60) : minutes;
    const time = format(elapsed) + ' ' + unitName(answerUnit);
    if (periodUnit !== answerUnit) steps.push({title: tr('Выражаем время в другой единице', 'Convert the elapsed time'),
      body: clock(minutes) + ' ' + clockUnit + ' = ' + time + '.',
      moment:{minutes:minutes.toString(), caption:targetCaption}});
    return tr('{{0}} от начала', '{{0}} from the start', time);
  }
  if (tank && (amount.cmp(0) < 0 || amount.cmp(proof.extent) > 0))
    throw new Contradiction(tr('Начальный объём воды должен быть между нулём и вместимостью бака.', 'The initial volume of water must lie between zero and the capacity of the tank.'));
  if (tank && (target.cmp(0) < 0 || target.cmp(proof.extent) > 0))
    return { status: 'unreachable', answer: tr('Бак не может содержать {{0}} {{1}}.', 'The tank cannot hold {{0}} {{1}}.', format(target), unitName(scene.unit, target)), steps: [
      { title: tr('Границы объёма', 'Volume limits'), body: tr('Объём воды в баке лежит между 0 и {{0}} {{1}}.', 'The tank can hold between 0 and {{0}} {{1}} of water.', format(proof.extent), unitName(scene.unit, proof.extent)) },
    ] };
  let previous:Interval | undefined;
  for (const interval of proof.intervals) {
    const remaining = target.sub(amount);
    if (remaining.cmp(0) === 0) {
      steps.push({ title: tr('Проверяем количество', 'Check the amount'), moment:{minutes:interval.start.toString(), caption:targetCaption}, body: tr('В момент {{0}} мин уже имеется {{1}} {{2}}.', 'At {{0}} min the amount is already {{1}} {{2}}.', format(interval.start), format(amount), unitName(scene.unit, amount)) });
      return { status: 'solved', answerKey:interval.start.toString(), answer: elapsedAnswer(interval.start), steps };
    }
    const active = [...interval.actors.values()].filter(m => m.rate.terms.size || m.rate.constant.cmp(0) !== 0);
    const contributions = active.map(motion => motion.rate);
    const rate = netRate(interval).exact();
    const duration = interval.end?.sub(interval.start);
    const wait = minutesToStock(amount, target, rate, proof.period);
    const sum = contributions.length > 0 && contributions.every(c => !c.terms.size && c.constant.cmp(0) > 0)
      ? contributions.map(c => rateNumber(rateUnit,c.constant)).join(' + ') : rateSumText(contributions, problem);
    const rateValue = rateNumber(rateUnit,rate);
    const calculation = (sum.replace(/−/g,'-') === rateValue.replace(/−/g,'-') ? '' : sum + ' = ') + rateValue + ' ' + rateUnitInProse(rateUnit, rate) + '.';
    const entering = active.filter(m => {
      const earlier = previous?.actors.get(m.actor.id)?.rate;
      return earlier && !earlier.terms.size && !earlier.constant.cmp(0) && !m.rate.terms.size;
    });
    const previousRow = rows.at(-1)!;
    if (previousRow.reason === 'stage' && previous) {
      const changes:string[] = [];
      for (const m of interval.actors.values()) {
        const old = previous.actors.get(m.actor.id)?.rate;
        if (!old || old.terms.size || m.rate.terms.size || !old.constant.cmp(m.rate.constant)) continue;
        const sign = m.rate.constant.cmp(0);
        const message = !tank ? (!sign ? tr('Окончание работы','Work ends') : !old.constant.cmp(0) ? tr('Начало работы','Work begins') : tr('Изменение производительности','Work rate changes'))
          : sign > 0 ? tr('Подача воды','Inflow') : sign < 0 ? tr('Слив воды','Outflow')
            : old.constant.cmp(0)>0 ? tr('Подача прекращена','Inflow stops') : tr('Слив прекращён','Outflow stops');
        changes.push(message+' · '+m.actor.name);
      }
      if (changes.length) previousRow.caption = changes.join(' / ');
    }
    const joins = !tank && entering.length < active.length ? entering.map(m =>
      tr('{{0}} присоединяется к работе с производительностью {{1}} {{2}}.', '{{0}} joins in at {{1}} {{2}}.',
        actorProseName(m.actor,'start'),rateNumber(rateUnit,m.rate.constant),rateUnitInProse(rateUnit,m.rate.constant))).join(' ') : '';
    previous = interval;
    steps.push({
      title: tank ? tr('Как меняется объём воды с {{0}} {{1}}', 'Net flow from {{0}} {{1}}', clock(interval.start), clockUnit)
        : tr('Производительность с {{0}} {{1}}', 'Work rate from {{0}} {{1}}', clock(interval.start), clockUnit),
      moment:{minutes:interval.start.toString(), caption:tank ? tr('Приток и слив', 'Inflow and outflow') : tr('Общая производительность', 'Combined work rate')},
      body: tank ? (active.some(m => m.rate.terms.size || m.rate.constant.cmp(0) < 0) ?
        tr('Приток учитываем со знаком плюс, отток — со знаком минус. Изменение за единицу времени равно {{0}}', 'Count inflow as positive and outflow as negative. The net flow is {{0}}', calculation)
        : tr('Суммарный приток воды равен {{0}}', 'The total inflow is {{0}}', calculation))
        : active.length === 1 ? tr('{{0}} · производительность {{1}}', '{{0}} works at {{1}}',active[0].actor.name,calculation)
          : (joins ? joins+' ' : '') + tr('Складываем производительности работающих участников. Получаем {{0}}', 'Add the rates of the contributors working in this stage. Their combined rate is {{0}}',calculation),
    });
    if (wait && wait.cmp(0) >= 0 && (!duration || wait.cmp(duration) <= 0)) {
      const result = interval.start.add(wait);
      const change = remaining.cmp(0) > 0
        ? (tank ? tr('Должно прибавиться {{0}}', 'The volume must increase by {{0}}', differenceText(number(target), number(amount), problem))
          : tr('Осталось выполнить {{0}}', 'Work remaining: {{0}}', differenceText(number(target), number(amount), problem)))
        : tr('Количество должно уменьшиться на {{0}}', 'Required decrease: {{0}}', differenceText(number(amount), number(target), problem));
      steps.push({ title: tank ? tr('Время до заданного объёма', 'Time to reach the given volume') : tr('Время на оставшуюся работу', 'Time to finish the remaining work'),
        moment:{minutes:result.toString(), caption:targetCaption},
        body: (amount.cmp(0) === 0 ? '' : sentence(change + ' = ' + format(remaining.abs()) + ' ' + unitName(scene.unit, remaining.abs())) + ' ')
          + tr('Делим {{0}} {{1}} на {{2}} {{3}}. Получаем {{4}} = {{5}} {{6}}.',
            'Divide {{0}} {{1}} by {{2}} {{3}}. This takes {{4}} = {{5}} {{6}}.',
            format(remaining.abs()), unitName(scene.unit, remaining.abs()), rateNumber(rateUnit,rate.abs()), rateUnitInProse(rateUnit,rate.abs()),
            timeAtRate(remaining.abs(), rate.abs(),rateUnit), clock(wait), clockUnit)
          + (interval.start.cmp(0) === 0 ? '' : tr(' От начала прошло {{0}} + {{1}} = {{2}} {{3}}.',
            ' The elapsed time from the start is {{0}} + {{1}} = {{2}} {{3}}.', clock(interval.start), clock(wait), clock(result), clockUnit)),
      });
      const evidence: MethodEvidence = {
        kind: 'stock', water:tank, rateUnit, unit, timeUnit:periodUnit, answerUnit:question.answerUnit ?? 'min', target: target.toString(), segmentStart: interval.start.toString(),
        rows: [...rows, {...proofRow(result, [target], 'answer'), ...(completing && {caption:targetCaption})}],
        series: [{name: tank ? tr('Объём воды', 'Water volume') : tr('Выполненная работа', 'Work completed'), intercept: amount.toString(), perMinute: rate.div(proof.period).toString()}],
      };
      return { status: 'solved', answerKey:result.toString(), answer: elapsedAnswer(result), steps, evidence };
    }
    if (duration !== undefined) {
      const unconstrained = amount.add(rate.mul(duration).div(proof.period));
      const end = tank ? tankStock(unconstrained, proof.extent) : unconstrained;
      const bounds = end.cmp(unconstrained) !== 0 ? (end.cmp(0) === 0 ? tr(' К этому времени бак уже пуст.', ' The tank is already empty by this time.')
        : tr(' Бак вмещает только {{0}} {{1}}. Лишняя вода переливается через край.', ' The tank holds only {{0}} {{1}}. Any extra water overflows.', format(end), unitName(scene.unit, end))) : '';
      const added = rate.abs().mul(duration).div(proof.period);
      const contribution = format(rate.abs()) + ' × ' + clock(duration);
      const initial = amount.cmp(0) === 0 && rate.cmp(0) >= 0 ? '' : format(amount) + (rate.cmp(0) >= 0 ? ' + ' : ' − ');
      const quantity = end.cmp(unconstrained) !== 0
        ? tr('В начале этапа в ёмкости {{5}} {{4}}. При таком расходе за {{0}} {{1}} через трубы {{2}} {{3}} {{4}}.',
          'The container starts this stage with {{5}} {{4}}. At this rate the pipes would {{2}} {{3}} {{4}} in {{0}} {{1}}.', clock(duration), clockUnit,
          rate.cmp(0) >= 0 ? tr('поступит', 'supply') : tr('могло бы уйти', 'remove'), format(added), unitName(scene.unit, added), format(amount)) + bounds
        : tr('Умножаем темп на длительность этапа. ', 'Multiply the rate by the duration of the stage. ') +
          sentence(initial + contribution + ' = ' + format(end) + ' ' + unitName(scene.unit, end));
      const contact = end.cmp(unconstrained) !== 0 && amount.cmp(end) !== 0
        ? interval.start.add(end.sub(amount).div(rate).mul(proof.period)) : undefined;
      const plateau = contact ? tr(' Уровень {{0}} {{1}} достигнут через {{2}} = {{3}} {{4}} от начала этапа. До {{5}} {{4}} от начала отсчёта уровень остаётся таким же.',
        ' The water reaches {{0}} {{1}} after {{2}} = {{3}} {{4}} of this stage. It stays at that level until {{5}} {{4}} from the start.',
        format(end),unitName(scene.unit,end),divisionText(end.sub(amount).abs(),rate.abs()),clock(contact.sub(interval.start)),clockUnit,clock(interval.end!)) : '';
      steps.push({ title: tank ? tr('Объём воды через {{0}} {{1}}', 'Volume of water at {{0}} {{1}}', clock(interval.end!), clockUnit)
        : tr('Сколько выполнено за {{0}} {{1}}', 'Work completed by {{0}} {{1}}', clock(interval.end!), clockUnit), moment:{minutes:interval.end!.toString(), caption:tr('Конец этапа', 'End of the stage')}, body: quantity + plateau });
      if (contact) {
        rows.push(proofRow(contact, [end], 'bound'));
      }
      rows.push(proofRow(interval.end!, [end], 'stage'));
      amount = end;
    }
  }
  steps.push({ title: tr('Проверяем последний этап', 'Check the final stage'), body: tr('При неизменном последнем темпе количество больше не достигнет {{0}} {{1}}.', 'At the final rate the amount will never reach {{0}} {{1}}.', format(target), unitName(scene.unit, target)) });
  return { status: 'unreachable', answer: tr('Заданное количество не будет достигнуто.', 'The target amount will never be reached.'), steps };
}

/** Relative speed has a magnitude even when a common unknown drift cancels. */
function relativeSpeedCalculation(left: Linear, right: Linear, rate: Rational, problem: Problem) {
  const speed = format(rate.abs());
  if (left.terms.size || right.terms.size) {
    const difference = rate.cmp(0) < 0 ? differenceText(left, right, problem) : differenceText(right, left, problem);
    return difference + ' = ' + speed;
  }
  const a = left.constant, b = right.constant;
  if (a.cmp(0) === 0 || b.cmp(0) === 0) return speed;
  const [faster, slower] = a.abs().cmp(b.abs()) >= 0 ? [a.abs(), b.abs()] : [b.abs(), a.abs()];
  return format(faster) + (a.cmp(0) === b.cmp(0) ? ' − ' : ' + ') + format(slower) + ' = ' + speed;
}

function meeting(problem: Problem, proof: Premises, question: Extract<Question, { kind: 'catch' | 'firstCoincidence' }>): Solution {
  const cyclic = isCyclic(problem.scene.environment);
  const road = problem.scene.environment === 'road';
  if ((cyclic && question.kind === 'catch') || isAccumulation(problem.scene.environment))
    throw new Unproved(tr('Для этой сцены требуется другая модель встречи.', 'This scene requires a different model for meetings.'));
  if (question.firstId === question.secondId) throw new Contradiction(tr('Для сравнения нужны два разных участника.', 'Choose two different participants to compare.'));
  const steps: Step[] = [];
  let after: Rational;
  if (question.kind === 'catch') {
    const start = proof.starts.get(question.afterStageId);
    if (!start) {
      if (!problem.scene.actors.some(actor => actor.stages.some(stage => stage.id === question.afterStageId)))
        throw new Contradiction(tr('Указанный в вопросе этап отсутствует.', 'The stage named in the question is missing.'));
      return { status: 'unreachable', answer: tr('Указанный этап не начнётся.', 'The specified stage will never start.'), steps: [{
        title: tr('Условие начала погони', 'When the pursuit starts'), body: tr('При заданных скоростях событие, от которого нужно отсчитывать погоню, не наступит.', 'At the given velocities, the event that starts the pursuit never occurs.'),
      }] };
    }
    after = start.time;
    if (start.reason) steps.push(start.reason);
  } else {
    after = reader(problem)(question.afterMinutes, sceneUnits(problem.scene).time).exact();
  }
  checkTime(after);
  const ordinal = question.kind === 'firstCoincidence' ? meetingOrdinal(question.ordinal) : 1;
  if (question.kind === 'firstCoincidence') {
    const separation = reader(problem)(question.separation ?? '0', sceneUnits(problem.scene).quantity).exact();
    checkMeetingSeparation(problem.scene.environment, separation, proof.extent);
    if (cyclic) return cyclicMeeting(problem, proof, question, after, separation, ordinal);
    if (separation.cmp(0) > 0) return linearSeparationTime(problem, proof, question, separation);
  }
  const earlierMeetings: Rational[] = [];
  const unit = unitName(problem.scene.unit);
  const rateUnit = unitName(sceneUnits(problem.scene).rate);
  for (const interval of proof.intervals) {
    if (interval.end && interval.end.cmp(after) <= 0) continue;
    const left = participant(interval, question.firstId);
    const right = participant(interval, question.secondId);
    const start = after.cmp(interval.start) > 0 ? after : interval.start;
    const elapsed = start.sub(interval.start);
    const gap = at(left, elapsed, proof).minus(at(right, elapsed, proof)).exact();
    const rate = right.rate.minus(left.rate).exact();
    if (gap.cmp(0) === 0 && rate.cmp(0) === 0) return continuousMatch(start, steps);
    const wait = rate.cmp(0) === 0 ? undefined : gap.div(rate).mul(proof.period);
    const time = wait === undefined ? undefined : start.add(wait);
    const instant = start.cmp(0) === 0 ? tr('В начале', 'At the start')
      : tr('Через {{0}} мин', 'At {{0}} min', format(start));
    const closing = gap.cmp(0) * rate.cmp(0) > 0;
    const title = rate.cmp(0) === 0 ? tr('Расстояние не меняется', 'Constant separation')
      : closing ? tr('Скорость сближения', 'Closing speed') : tr('Скорость удаления', 'Speed of separation');
    const distance = gap.cmp(0) === 0 ? tr('{{0}} участники находятся в одной точке.', '{{0}}, the participants are at the same point.', instant)
      : tr('{{0}} между участниками {{1}} {{2}}.', '{{0}}, the participants are {{1}} {{2}} apart.', instant, format(gap.abs()), unit);
    const speed = relativeSpeedCalculation(left.rate, right.rate, rate, problem) + ' ' + rateUnit;
    const change = rate.cmp(0) === 0 ? tr('Разность их координат постоянна.', 'They have the same velocity.')
      : closing ? tr('Они сближаются со скоростью {{0}}.', 'They approach each other at {{0}}.', speed)
        : tr('Они удаляются друг от друга со скоростью {{0}}.', 'They move apart at {{0}}.', speed);
    steps.push({ title,
      moment:separationMoment(start, tr('Расстояние в начале этапа', 'Separation at the start of the stage'), question, gap),
      body: distance + ' ' + change,
    });
    if (!time || !wait || wait.cmp(0) <= 0 || (interval.end && time.cmp(interval.end) > 0)) {
      let explanation: string;
      if (rate.cmp(0) === 0) explanation = tr('Скорости равны, поэтому исходное расстояние между участниками сохраняется.', 'Their velocities are equal, so the separation stays the same.');
      else if (wait && wait.cmp(0) < 0) explanation = tr('При этих направлениях расстояние между участниками увеличивается.', 'They are moving apart, so the separation increases.');
      else if (wait?.cmp(0) === 0) explanation = tr('В начале промежутка участники совпадают, а далее расходятся. Проверяем только последующие моменты.', 'They start this interval at the same point and then move apart. The question asks about later meetings.');
      else explanation = tr('Этап закончится раньше, чем участники успеют встретиться с этими скоростями.', 'This stage ends before the participants can meet at these velocities.');
      if (road && interval.end && rate.cmp(0) !== 0) {
        const boundary = interval.end, duration = boundary.sub(start), inPeriod = duration.div(proof.period);
        const endGap = gap.sub(rate.mul(inPeriod)).abs();
        const nextStage = [left,right].map(m => m.actor.stages[m.next]).find(s => s && proof.starts.get(s.id)?.time.cmp(boundary) === 0);
        const reason = nextStage && proof.starts.get(nextStage.id)?.reason;
        if (reason) explanation += ' ' + reason.body;
        const conversion = proof.period.cmp(1) === 0 ? format(duration) + ' ' + unitName('min')
          : format(duration) + ' ' + unitName('min') + ' = ' + format(inPeriod) + ' ' + unitName('h');
        const change = format(rate.abs()) + ' × ' + format(inPeriod);
        const calculation = gap.cmp(0) === 0 ? change : format(gap.abs()) + (endGap.cmp(gap.abs()) > 0 ? ' + ' : ' − ') + change;
        explanation += tr(' За этот промежуток ({{0}}) расстояние между участниками станет {{1}} = {{2}} {{3}}.',
          ' Over this interval ({{0}}), their separation becomes {{1}} = {{2}} {{3}}.', conversion, calculation, format(endGap), unit);
      }
      steps.push({ title: interval.end ? tr('Успеют ли участники встретиться', 'Can they meet during this stage?') : tr('Проверяем возможность встречи', 'Can they meet?'), body: explanation });
      continue;
    }
    const moment = {minutes:time.toString(), caption:tr('Встреча', 'Meeting')};
    if (earlierMeetings.length + 1 < ordinal) {
      earlierMeetings.push(time);
      steps.push({ title: tr('Встреча № {{0}}', 'Meeting {{0}}', earlierMeetings.length), moment, body: tr('Участники встретятся через {{0}} мин от начала. Ищем следующие встречи.', 'They meet {{0}} min after the start. Continue looking for the next meeting.', format(time)) });
      continue;
    }
    const calculation = timeFromAmount(gap, rate, proof.period) + ' = ' + format(wait) + ' ' + unitName('min') + '.';
    steps.push({ title: tr('Время встречи', 'Meeting time'), moment, body: tr('До встречи пройдёт {{0}}', 'Time until they meet: {{0}}', calculation) + (start.cmp(0) === 0 ? '' : tr(' От начала отсчёта {{0}} + {{1}} = {{2}} мин.', ' From the start this is {{0}} + {{1}} = {{2}} min.', format(start), format(wait), format(time))) });
    let answer = tr('{{0}} мин от начала', '{{0}} min from the start', format(time));
    const evidence = meetingFigure(proof, question, interval, after, time, earlierMeetings, unit, problem);
    if (question.kind === 'catch') {
      const location = at(left, time.sub(interval.start), proof).exact();
      steps.push({ title: tr('Место встречи', 'Meeting point'), moment, body: tr('{{0}} начинает этот участок на отметке {{1}} {{2}}. ', '{{0}} starts this stage at {{1}} {{2}}. ', actorProseName(left.actor, 'start'), label(left.position, problem), unit) + intervalCalculation(left.position, left.rate, time.sub(interval.start), proof.period, problem) + ' = ' + format(location) + ' ' + unit + '.' });
      const coordinate = format(location) + ' ' + unit;
      answer = question.answerQuantity === 'position' ? coordinate : tr('{{0}}, на отметке {{1}}', '{{0}}, at {{1}}', answer, coordinate);
      const answerKey = question.answerQuantity === 'position' ? location.toString() : [time, location].join(',');
      return { status: 'solved', answerKey, answer, steps, moment, ...(evidence && {evidence}) };
    }
    return { status: 'solved', answerKey:time.toString(), answer, steps, moment, ...(evidence && {evidence}) };
  }
  return { status: 'unreachable', answer: ordinal === 1 ? tr('После указанного момента участники не встретятся.', 'The participants will never meet after the specified time.') : tr('Встреча № {{0}} не наступит.', 'Meeting {{0}} will never occur.', ordinal), steps };
}

export function parameterAnswer(problem: Problem, question: Extract<Question, { kind: 'parameter' }>): Solution {
  const parameter = problem.parameters.find(p => p.id === question.paramId);
  if (!parameter) throw new Contradiction(tr('Искомая величина отсутствует в условии.', 'The requested quantity is missing from the problem.'));
  const value = rawParameter(problem, parameter.id).exact();
  const result = format(value) + (parameter.unit && parameter.unit !== '1' ? ' ' + unitName(parameter.unit, value) : '');
  const alreadyDerived = problem.observationSteps?.some(step =>
    step.established?.parameterId === parameter.id && step.established.value === value.toString());
  return { status: 'solved', answerKey:value.toString(), answer: result, steps: alreadyDerived ? [] : [{ role: 'requestedParameter', title: tr('Искомая величина', 'Requested quantity'), body: sentence(parameter.label + ' = ' + result) }] };
}

export function answer(problem: Problem, proof: Premises): Solution {
  return explainGraphRates(problem, intervalAnswer(problem, proof));
}

function intervalAnswer(problem: Problem, proof: Premises): Solution {
  const { question } = problem;
  switch (question.kind) {
    case 'averageSpeed':
    case 'arrival':
    case 'distance':
    case 'separation': return routeAnswer(problem, proof, question);
    case 'trainPassage': return trainPassage(problem, proof, question);
    case 'parameter': return parameterAnswer(problem, question);
    case 'custom': return { status: 'unsupported', answer: tr('Запишите решение этого вопроса в тетради.', 'Write your own solution for this question.'), steps: [{
      title: tr('Авторский вопрос', 'Custom question'), body: tr('Автоматическое решение доступно для типовых вопросов в настройках задачи.', 'Automatic solutions are available for the standard questions in the problem settings.'),
    }] };
    case 'speedProfile': return speedProfileAnswer(problem,question.actorId);
    case 'graphSpeed': return graphSpeedAnswer(problem, question);
    case 'position': return position(problem, proof, question);
    case 'stockTarget': return stock(problem, proof, question);
    case 'catch':
    case 'firstCoincidence': return meeting(problem, proof, question);
  }
}
