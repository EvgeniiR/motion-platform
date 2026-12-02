import {speedProfileAnswer} from './speedProfile'
import {velocityGraphAnswer} from './velocityGraphArea'
import { actorProseName } from '../content/actorProseName'
import { tr } from '../i18n/messages'
import { isAccumulation, isCyclic, isLinearRoute, periodTimeUnit, type Question } from '../domain/model';
import { checkMeetingSeparation, meetingOrdinal } from '../domain/meeting';
import { differenceText, divisionText, intervalCalculation, rateNumber, rateSumText, rateUnitInProse, signedValue, timeAtRate } from './notation';
import { measuredFlowSteps } from './measuredFlowSteps';
import { continuousMatch, cyclicMeeting } from './cyclic';
import { formatWorkTime, stockAnswerUnit } from '../domain/workRate';
import { minutesToStock, tankStock } from '../domain/stock';
import { displayUnit, sceneUnits, unitConversion } from '../domain/units';
import { q, type Rational } from '../domain/rational';
import { Contradiction, format, label, Linear, number, type Problem, rawParameter, reader, sentence, type Solution, type Step, unitName, Unproved } from './facts';
import { linearSeparationTime, routeAnswer } from './route';
import { trainPassage } from './trainPassage';
import { explainGraphRates, graphSpeedAnswer } from './graphProof';
import { meetingFigure, positionFigure } from './coordinateEvidence';
import { proofRow, separationMoment, type MethodEvidence, type ProofMoment, type ProofRow } from './evidence';
import { at, netRate, participant, type Interval, type Motion, type Premises } from './intervals';
import { modelTable, type ModelTable } from './modelTable';

export { at } from './intervals';
export { label } from './facts';
function timeFromAmount(amount: Rational, rate: Rational, period: Rational) {
  return divisionText(amount.abs(), rate.abs()) + (period.cmp(1) === 0 ? '' : ' × ' + format(period));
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
  const evidence = isLinearRoute(problem.scene.environment) && positionFigure(proof, question.actorId, time, unit, problem.observations ?? [], problem.scene, problem.parameters);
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
  const zeroTime = formatWorkTime(q(0), stockAnswerUnit(problem), '0');
  const amount = format(initial) + ' ' + unitName(unit, initial);
  const caption = initial.cmp(extent) === 0 ? tr('Заказ готов', 'Order complete')
    : tr('Выполнено {{0}}', 'Work completed: {{0}}', amount);
  return {status:'solved', answerKey:'0', answer:tr('{{0}} от начала', '{{0}} from the start', zeroTime), steps:[{
    title:tr('Проверяем начальное количество', 'Check the starting amount'),
    body:sentence(tr('К началу уже выполнено {{0}}', 'The amount already completed at the start is {{0}}', amount)) + ' ' +
      tr('Цель достигнута при t = 0.', 'The target is reached at t = 0.'),
    moment:{minutes:'0',caption},
  }]};
}

/** Keep inlet and outlet totals separate even when their net change is zero. */
function tankFlows(interval: Interval) {
  let inflow = q(0), outflow = q(0);
  for (const {rate} of interval.actors.values()) {
    if (rate.terms.size) return;
    if (rate.constant.cmp(0) > 0) inflow = inflow.add(rate.constant);
    else outflow = outflow.sub(rate.constant);
  }
  return {inflow, outflow};
}

function tankFlowChange(before: Rational | undefined, after: Rational | undefined) {
  if (!before || !after || before.cmp(after) === 0) return;
  if (after.cmp(0) === 0) return 'stops';
  return before.cmp(0) === 0 ? 'starts' : 'changes';
}

function tankFlowText(interval: Interval, previous: Interval | undefined, rate: Rational, calculation: string, rateUnit: string, at: string) {
  const flows = tankFlows(interval);
  const earlier = previous && tankFlows(previous);
  const inflow = flows?.inflow, outflow = flows?.outflow;
  const hasInflow = inflow && inflow.cmp(0) > 0;
  const hasOutflow = outflow && outflow.cmp(0) > 0;
  const motion = rate.cmp(0);
  const inflowChange = tankFlowChange(earlier?.inflow, inflow);
  const outflowChange = tankFlowChange(earlier?.outflow, outflow);
  const inflowEvents = {
    starts: tr('Начинается подача воды', 'Water starts flowing in'),
    stops: tr('Подача воды прекращается', 'The inflow stops'),
    changes: tr('Меняется расход подачи', 'The inflow rate changes'),
  };
  const outflowEvents = {
    starts: tr('Начинается слив воды', 'Water starts draining'),
    stops: tr('Слив прекращается', 'The drain stops'),
    changes: tr('Меняется расход слива', 'The drainage rate changes'),
  };
  const changes = [inflowChange && inflowEvents[inflowChange], outflowChange && outflowEvents[outflowChange]]
    .filter((event): event is string => !!event);
  const initialTitle = hasInflow && hasOutflow ? tr('Приток и слив в начале', 'Initial inlet and drainage rates')
    : hasInflow ? tr('Подача воды в начале', 'Initial inlet rate')
      : hasOutflow ? tr('Слив воды в начале', 'Initial drainage rate') : tr('Расход воды в начале', 'Initial water flow');
  const title = !previous ? initialTitle : changes.length === 1 ? changes[0]
    : changes.length === 2 ? tr('Меняются подача и слив', 'The inlet and drainage rates change')
      : tr('Расход воды с {{0}}', 'Water flow from {{0}}', at);
  const events = changes.length === 2 ? changes.map(sentence).join(' ') + ' ' : '';
  let body: string;
  if (!flows) {
    body = tr('С учётом притока и слива изменение объёма за единицу времени равно {{0}}', 'The net change after inflow and outflow is {{0}}', calculation);
  } else if (hasInflow && hasOutflow) {
    const unit = unitName(rateUnit);
    const net = format(rate).replace(/^-/, '−');
    const difference = format(inflow) + ' − ' + format(outflow) + ' = ' + net + '\u00a0' + unit;
    const effect = motion > 0 ? tr('Пока бак не полон, объём растёт со скоростью {{0}}.', 'Until the tank is full, the volume rises at {{0}}.', difference)
      : motion < 0 ? tr('Пока в баке есть вода, скорость изменения объёма равна {{0}}.', 'While there is water in the tank, its volume changes at {{0}}.', difference)
        : tr('Расходы уравновешивают друг друга, их разность равна {{0}}.', 'The two flows balance, with a difference of {{0}}.', difference);
    body = tr('Расход подачи — {{0}} {{2}}, расход слива — {{1}} {{2}}.',
      'The inlet rate is {{0}} {{2}} and the drainage rate is {{1}} {{2}}.', format(inflow), format(outflow), unit) + ' ' + effect;
  } else if (hasInflow) {
    body = tr('Вода поступает с расходом {{0}}', 'Water flows in at {{0}}', calculation);
  } else if (hasOutflow) {
    body = tr('Расход слива равен {{0}}.', 'The drainage rate is {{0}}.',
      format(outflow) + ' ' + unitName(rateUnit));
  } else {
    body = tr('Расход подачи и слива равен нулю.', 'Both the inlet and drainage rates are zero.');
  }
  const flow = !flows ? 'net' : hasInflow && hasOutflow ? 'mixed' : hasInflow ? 'in' : hasOutflow ? 'out' : 'still';
  return {title, body:events + body + (motion === 0 ? ' ' + tr('Объём воды остаётся прежним.', 'The water volume stays the same.') : ''),
    methodKey:['tank-flow', flow, motion, inflowChange ?? '', outflowChange ?? ''].join(':')};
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
  const measurements = measuredFlowSteps(problem);
  // When all inlets start together with measured, constant rates, one table
  // shows each rate calculation and their sum without separate steps.
  const combineMeasurements = tank && target.cmp(amount) > 0 && target.cmp(proof.extent) <= 0 &&
    measurements.length > 1 && measurements.length === scene.actors.length;
  const targetCaption = tank
    ? tr('Объём воды: {{0}} {{1}}', 'Water volume: {{0}} {{1}}', format(target), unitName(scene.unit, target))
    : completing ? tr('Заказ готов', 'Order complete')
      : tr('Выполнено {{0}} {{1}}', 'Work completed: {{0}} {{1}}', format(target), unitName(scene.unit, target));
  const steps: Step[] = combineMeasurements ? [] : measurements.map(({step}) => step);
  const rows: ProofRow[] = [proofRow(q(0), [amount], 'start')];
  const stageRows: ModelTable['rows'] = [];
  const periodUnit = periodTimeUnit(scene.period);
  const answerUnit = stockAnswerUnit(problem);
  const clockUnit = unitName(periodUnit);
  const clock = (minutes: Rational) => format(minutes.div(proof.period));
  const water = (value: Rational) => format(value) + ' ' + unitName(scene.unit, value);
  function recordStage(start: Rational, rate: Rational, initial: Rational, final: Rational, end: Rational, moment: ProofMoment, finishing = false) {
    const elapsed = end.sub(start);
    const duration = clock(elapsed);
    const change = final.sub(initial);
    const rateValue = rateNumber(rateUnit, rate).replace(/^-/, '−');
    const delta = format(change).replace(/^-/, '−');
    stageRows.push({ label:clock(start) + '–' + clock(end), moment, values:[
      rateValue,
      finishing ? timeAtRate(change.abs(), rate.abs(), rateUnit) + ' = ' + duration : duration,
      finishing || rate.cmp(0) === 0 ? delta : rateValue + ' × ' + duration + ' = ' + delta,
      format(final),
    ]});
  }
  function stagesModel() {
    const quantity = displayUnit(scene.unit);
    return modelTable(tank ? tr('Объём воды по этапам', 'Water volume by stage') : tr('Работа по этапам', 'Work by stage'), [
      tr('Темп изменения, {{0}}', 'Rate of change, {{0}}', displayUnit(rateUnit)),
      tr('Длительность, {{0}}', 'Duration, {{0}}', clockUnit),
      tr('Изменение, {{0}}', 'Change, {{0}}', quantity),
      tr('К концу этапа, {{0}}', 'Amount at end, {{0}}', quantity),
    ], stageRows, tr('Интервал, {{0}}', 'Interval, {{0}}', clockUnit));
  }
  function contributorModel(active: readonly Motion[], combined: string, sum: string) {
    if (active.length < 2 || active.some(item => item.rate.terms.size)) return;
    const title = combineMeasurements ? tr('Расчёт расходов', 'Flow-rate calculations') : tank
      ? tr('Приток и слив', 'Inflow and outflow') : tr('Вклад участников', 'Contributors');
    return modelTable(title, [
      combineMeasurements ? tr('Расход, {{0}}', 'Flow rate, {{0}}', displayUnit(rateUnit))
      : tank ? tr('Расход со знаком, {{0}}', 'Signed flow rate, {{0}}', displayUnit(rateUnit))
        : tr('Производительность, {{0}}', 'Rate, {{0}}', displayUnit(rateUnit)),
    ], [
      ...active.map(({actor, rate}) => ({label:actor.name, values:[
        (combineMeasurements ? measurements.find(row => row.actorId === actor.id)?.calculation : undefined)
          ?? rateNumber(rateUnit,rate.constant).replace(/^-/, '−'),
      ]})),
      {label:tank ? tr('Итоговый расход', 'Net flow') : tr('Вместе', 'Together'), total:true,
        values:[sum + ' = ' + combined.replace(/^-/, '−')]},
    ], tank ? tr('Источник', 'Source') : tr('Участник', 'Contributor'));
  }
  function elapsedAnswer(minutes: Rational): string {
    const elapsed = minutes.mul(unitConversion('min', answerUnit)!);
    const time = formatWorkTime(elapsed, answerUnit, format(elapsed));
    if (periodUnit !== answerUnit) steps.push({title: tr('Выражаем время в другой единице', 'Convert the elapsed time'),
      body: clock(minutes) + ' ' + clockUnit + ' = ' + time + '.',
      moment:{minutes:minutes.toString(), caption:targetCaption}});
    return tr('{{0}} от начала', '{{0}} from the start', time);
  }
  if (tank && (amount.cmp(0) < 0 || amount.cmp(proof.extent) > 0))
    throw new Contradiction(tr('Начальный объём воды должен быть между нулём и вместимостью бака.', 'The initial volume of water must lie between zero and the capacity of the tank.'));
  if (tank && (target.cmp(0) < 0 || target.cmp(proof.extent) > 0))
    return { status: 'unreachable', answer: tr('Бак не может содержать {{0}} {{1}}.', 'The tank cannot hold {{0}} {{1}}.', format(target), unitName(scene.unit, target)), steps: [
      { title: tr('Границы объёма', 'Volume limits'), methodKey:'tank-target:outside-capacity',
        body: tr('В баке может быть от 0 до {{0}} воды.', 'The tank can hold between 0 and {{0}} of water.', water(proof.extent)) },
    ] };
  let previous:Interval | undefined;
  for (const interval of proof.intervals) {
    const remaining = target.sub(amount);
    if (remaining.cmp(0) === 0) {
      steps.push({ title: tank ? tr('Проверяем объём воды', 'Check the water volume') : tr('Проверяем количество', 'Check the amount'),
        moment:{minutes:interval.start.toString(), caption:targetCaption},
        ...(tank ? {methodKey:'tank-target:already-reached',
          body:tr('В баке уже {{0}}. Это требуемый объём.', 'The tank already holds the target volume of {{0}}.', water(amount))}
          : {body:tr('В момент {{0}} {{1}} уже имеется {{2}} {{3}}.', 'At {{0}} {{1}} the amount is already {{2}} {{3}}.', clock(interval.start), clockUnit, format(amount), unitName(scene.unit, amount))}) });
      return { status: 'solved', answerKey:interval.start.toString(), answer: elapsedAnswer(interval.start), steps };
    }
    const active = [...interval.actors.values()].filter(m => m.rate.terms.size || m.rate.constant.cmp(0) !== 0);
    const contributions = active.map(motion => motion.rate);
    const rate = netRate(interval).exact();
    const duration = interval.end?.sub(interval.start);
    const wait = minutesToStock(amount, target, rate, proof.period);
    const firstSoloStage = !tank && !previous && amount.cmp(0) === 0 && active.length === 1 && rate.cmp(0) > 0 &&
      duration !== undefined && (!wait || wait.cmp(duration) > 0);
    const simultaneousWork = !tank && amount.cmp(0) === 0 && interval.start.cmp(0) === 0 &&
      active.length > 1 && active.length === scene.actors.length &&
      contributions.every(contribution => !contribution.terms.size && contribution.constant.cmp(0) > 0) &&
      wait !== undefined && (!duration || wait.cmp(duration) <= 0);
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
    const contributors = interval.start.cmp(0) === 0 && wait && (!duration || wait.cmp(duration) <= 0)
      ? contributorModel(active, rateValue, sum) : undefined;
    const tankFlow = tank ? tankFlowText(interval, previous, rate, calculation, rateUnit, clock(interval.start) + ' ' + clockUnit) : undefined;
    if (!firstSoloStage) steps.push(tankFlow ? {
      ...tankFlow,
      ...(combineMeasurements && contributors ? {
        title:tr('Находим общий расход', 'Find the combined flow rate'),
        body:tr('Делим измеренный объём ({{0}}) на время ({{1}}). Источники работают одновременно, поэтому складываем их расходы.',
          'Divide each measured volume ({{0}}) by its duration ({{1}}). The sources run at the same time, so add their flow rates.', unit, clockUnit),
      } : {}),
      moment:{minutes:interval.start.toString(),
        caption:combineMeasurements ? tr('Начало подачи воды', 'Inflow begins') : tr('Приток и слив', 'Inflow and outflow')},
      model:contributors,
    } : {
      title: simultaneousWork ? tr('Складываем производительности','Add the individual rates')
        : tr('Производительность с {{0}} {{1}}', 'Work rate from {{0}} {{1}}', clock(interval.start), clockUnit),
      ...(simultaneousWork && {methodKey:'simultaneous-work:combined-rate'}),
      moment:{minutes:interval.start.toString(), caption:tr('Общая производительность', 'Combined work rate')},
      model:contributors,
      body: simultaneousWork ? tr('Все работают одновременно. Общая выработка равна {{0}}','Everyone works at the same time. Their combined rate is {{0}}',calculation)
        : active.length === 1 ? tr('{{0}} · производительность {{1}}', '{{0}} works at {{1}}',active[0].actor.name,calculation)
          : (joins ? joins+' ' : '') + tr('Складываем производительности работающих участников. Получаем {{0}}', 'Add the rates of the contributors working in this stage. Their combined rate is {{0}}',calculation),
    });
    previous = interval;
    if (wait && wait.cmp(0) >= 0 && (!duration || wait.cmp(duration) <= 0)) {
      const result = interval.start.add(wait);
      const rising = remaining.cmp(0) > 0;
      const difference = rising ? differenceText(number(target), number(amount), problem) : differenceText(number(amount), number(target), problem);
      const change = difference + ' = ' + water(remaining.abs());
      const calculation = timeAtRate(remaining.abs(), rate.abs(), rateUnit) + ' = ' + clock(wait) + ' ' + clockUnit;
      const total = interval.start.cmp(0) === 0 ? '' : tr(' От начала прошло {{0}} + {{1}} = {{2}} {{3}}.',
        ' The elapsed time from the start is {{0}} + {{1}} = {{2}} {{3}}.', clock(interval.start), clock(wait), clock(result), clockUnit);
      const full = target.cmp(proof.extent) === 0;
      const empty = target.cmp(0) === 0;
      const moment = {minutes:result.toString(), caption:targetCaption};
      recordStage(interval.start, rate, amount, target, result, moment, true);
      const model = stagesModel();
      if (tank) {
        const need = full ? tr('Нужно набрать {{0}} воды.', 'The volume still needed is {{0}}.',
          amount.cmp(0) === 0 ? water(target) : change)
          : empty ? tr('В баке осталось {{0}} воды.', 'The tank has {{0}} of water left.', water(amount))
            : tr('Чтобы в баке было {{0}}, объём должен {{1}} на {{2}}.', 'To reach {{0}}, the volume must {{1}} by {{2}}.',
              water(target), rising ? tr('увеличиться', 'increase') : tr('уменьшиться', 'decrease'), amount.cmp(0) === 0 ? water(target) : change);
        steps.push({
          title: empty ? tr('Когда бак опустеет', 'When the tank empties') : tr('Время до заданного объёма', 'Time to reach the given volume'),
          methodKey:['tank-target', full ? 'full' : empty ? 'empty' : 'level', rising ? 'rising' : 'falling',
            duration ? wait.cmp(duration) === 0 ? 'boundary' : 'before-boundary' : 'final-flow'].join(':'),
          moment,
          model,
          body: need + ' ' + tr('При таком расходе на это уйдёт {{0}}.', 'At this rate it takes {{0}}.', calculation) + total,
        });
      } else {
        const needed = rising ? tr('Осталось выполнить {{0}}', 'Work remaining: {{0}}', change)
          : tr('Количество должно уменьшиться на {{0}}', 'Required decrease: {{0}}', change);
        steps.push({ title: simultaneousWork ? tr('Находим время совместной работы','Find the time working together')
          : tr('Время на оставшуюся работу', 'Time to finish the remaining work'), moment, model,
          ...(simultaneousWork && {methodKey:'simultaneous-work:time'}),
          body: (amount.cmp(0) === 0 ? '' : sentence(needed) + ' ')
            + tr('Делим {{0}} {{1}} на {{2}} {{3}}. Получаем {{4}} = {{5}} {{6}}.',
            'Divide {{0}} {{1}} by {{2}} {{3}}. This takes {{4}} = {{5}} {{6}}.',
            format(remaining.abs()), unitName(scene.unit, remaining.abs()), rateNumber(rateUnit,rate.abs()), rateUnitInProse(rateUnit,rate.abs()),
            timeAtRate(remaining.abs(), rate.abs(),rateUnit), clock(wait), clockUnit) + total,
        });
      }
      const evidence: MethodEvidence = {
        kind: 'stock', water:tank, rateUnit, unit, timeUnit:periodUnit, answerUnit, target: target.toString(), segmentStart: interval.start.toString(),
        rows: [...rows, {...proofRow(result, [target], 'answer'), ...(completing && {caption:targetCaption})}],
        series: [{name: tank ? tr('Объём воды', 'Water volume') : tr('Выполненная работа', 'Work completed'), intercept: amount.toString(), perMinute: rate.div(proof.period).toString()}],
      };
      return { status: 'solved', answerKey:result.toString(), answer: elapsedAnswer(result), steps, evidence };
    }
    if (duration !== undefined) {
      const unconstrained = amount.add(rate.mul(duration).div(proof.period));
      const end = tank ? tankStock(unconstrained, proof.extent) : unconstrained;
      const clamped = end.cmp(unconstrained) !== 0;
      const empty = end.cmp(0) === 0;
      const contact = clamped && amount.cmp(end) !== 0
        ? interval.start.add(end.sub(amount).div(rate).mul(proof.period)) : undefined;
      const contribution = format(rate.abs()) + ' × ' + clock(duration);
      const initial = amount.cmp(0) === 0 && rate.cmp(0) >= 0 ? '' : format(amount) + (rate.cmp(0) >= 0 ? ' + ' : ' − ');
      const calculation = initial + contribution + ' = ' + water(end);
      const moment = {minutes:interval.end!.toString(), caption:tr('Конец этапа', 'End of the stage')};
      if (clamped) {
        if (contact) recordStage(interval.start, rate, amount, end, contact, {minutes:contact.toString(),
          caption:empty ? tr('Бак опустел', 'Tank empty') : tr('Бак наполнился', 'Tank full')});
        recordStage(contact ?? interval.start, q(0), end, end, interval.end!, moment);
      } else {
        recordStage(interval.start, rate, amount, end, interval.end!, moment);
      }
      if (tank) {
        let body: string;
        if (clamped) {
          const remainder = contact
            ? tr('С {{0}} до {{1}} {{2}}', 'From {{0}} to {{1}} {{2}}', clock(contact), clock(interval.end!), clockUnit)
            : tr('До конца этого промежутка', 'For the rest of this interval');
          const plateau = empty ? tr('{{0}} бак остаётся пустым.', '{{0}} the tank stays empty.', remainder)
            : tr('{{0}} в баке {{1}}, и лишняя вода переливается через край.',
              '{{0}} the tank holds {{1}} and excess water overflows.', remainder, water(end));
          if (contact) {
            const change = end.sub(amount).abs();
            const volume = empty || amount.cmp(0) === 0 ? water(change)
              : differenceText(number(end), number(amount), problem) + ' = ' + water(change);
            const start = empty ? tr('В баке {{0}} воды.', 'The tank holds {{0}} of water.', volume)
              : tr('До полного бака не хватает {{0}}.', 'The tank needs {{0}} more to fill.', volume);
            const time = divisionText(change, rate.abs()) + ' = ' + clock(contact.sub(interval.start)) + ' ' + clockUnit;
            body = start + ' ' + (empty ? tr('Бак опустеет через {{0}} от начала этого промежутка.', 'The tank empties after {{0}} in this interval.', time)
              : tr('Бак наполнится через {{0}} от начала этого промежутка.', 'The tank fills after {{0}} in this interval.', time)) + ' ' + plateau;
          } else {
            body = (empty ? tr('Бак уже пуст.', 'The tank is already empty.') : tr('Бак уже полон.', 'The tank is already full.')) + ' ' + plateau;
          }
        } else if (rate.cmp(0) === 0) {
          body = tr('Объём воды остаётся прежним. В баке по-прежнему {{0}}.', 'The volume stays the same. The tank still holds {{0}}.', water(end));
        } else {
          body = tr('За {{0}} {{1}} при таком расходе объём воды {{2}}. К концу этого промежутка в баке {{3}}.',
            'At this rate, the volume {{2}} over {{0}} {{1}}. At the end of this interval the tank holds {{3}}.',
            clock(duration), clockUnit, rate.cmp(0) > 0 ? tr('увеличится', 'rises') : tr('уменьшится', 'falls'), calculation);
        }
        steps.push({title:tr('Объём воды через {{0}} {{1}}', 'Volume of water at {{0}} {{1}}', clock(interval.end!), clockUnit),
          moment, body, methodKey:['tank-volume', clamped ? empty ? 'empty' : 'full' : rate.cmp(0), contact ? 'bound-reached' : ''].join(':')});
      } else if (firstSoloStage) {
        steps.push({
          title:tr('Работа за первые {{0}} {{1}}', 'Work in the first {{0}} {{1}}', clock(duration), clockUnit),
          moment,
          body:sentence(tr('{{0}} работает с производительностью {{1}} {{2}}. За это время выполнено {{3}}',
            '{{0}} works at {{1}} {{2}}. The amount completed in this time is {{3}}',
            actorProseName(active[0].actor, 'start'), rateValue, rateUnitInProse(rateUnit, rate), calculation)),
        });
      } else {
        steps.push({title:tr('Сколько выполнено за {{0}} {{1}}', 'Work completed by {{0}} {{1}}', clock(interval.end!), clockUnit),
          moment, body:tr('Умножаем темп на длительность этапа. ', 'Multiply the rate by the duration of the stage. ') + sentence(calculation)});
      }
      if (contact) {
        rows.push(proofRow(contact, [end], 'bound'));
      }
      rows.push(proofRow(interval.end!, [end], 'stage'));
      amount = end;
    }
  }
  steps.push(tank ? {title:tr('Достигнет ли вода нужного объёма', 'Can the water reach the target volume'),
    methodKey:'tank-target:unreachable',
    body:tr('При этом расходе объём воды уже не достигнет {{0}}.', 'With this flow, the water volume will never reach {{0}}.', water(target))}
    : {title:tr('Проверяем последний этап', 'Check the final stage'), body:tr('При неизменном последнем темпе количество больше не достигнет {{0}} {{1}}.', 'At the final rate the amount will never reach {{0}} {{1}}.', format(target), unitName(scene.unit, target))});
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
    const pursuit = road && question.kind === 'catch';
    const firstStage = left.actor.stages[0];
    const secondDeparture = pursuit && firstStage && proof.starts.get(firstStage.id)?.time.cmp(0) === 0 &&
      after.cmp(0) > 0 && start.cmp(after) === 0 && question.afterStageId === right.actor.stages[0]?.id;
    const title = rate.cmp(0) === 0 ? tr('Расстояние не меняется', 'Constant separation')
      : closing ? tr('Скорость сближения', 'Closing speed') : tr('Скорость удаления', 'Speed of separation');
    const separationTime = secondDeparture ? tr('Ко второму старту', 'When the second traveller sets off') : instant;
    const distance = gap.cmp(0) === 0 ? tr('{{0}} участники находятся в одной точке.', '{{0}}, the participants are at the same point.', separationTime)
      : tr('{{0}} между участниками {{1}} {{2}}.', '{{0}}, the participants are {{1}} {{2}} apart.', separationTime, format(gap.abs()), unit);
    const speed = relativeSpeedCalculation(left.rate, right.rate, rate, problem) + ' ' + rateUnit;
    const directions = !left.rate.terms.size && !right.rate.terms.size
      ? left.rate.constant.cmp(0) * right.rate.constant.cmp(0) : undefined;
    const sameDirection = pursuit && closing && directions === 1;
    const headStart = secondDeparture && sameDirection
      ? tr('Ко второму старту отрыв — {{0}} {{1}}.', 'At the second start, the gap is {{0}} {{1}}.', format(gap.abs()), unit)
      : distance;
    const change = rate.cmp(0) === 0 ? tr('Разность их координат постоянна.', 'They have the same velocity.')
      : sameDirection ? tr('Едут в одну сторону, поэтому вычитаем скорости: {{0}}.',
        'They travel in the same direction, so subtract their speeds: {{0}}.', speed)
      : closing ? tr('Они сближаются со скоростью {{0}}.', 'They approach each other at {{0}}.', speed)
        : tr('Они удаляются друг от друга со скоростью {{0}}.', 'They move apart at {{0}}.', speed);
    steps.push({ title,
      moment:separationMoment(start, tr('Расстояние в начале этапа', 'Separation at the start of the stage'), question, gap),
      body: headStart + ' ' + change,
      ...(pursuit && {methodKey: ['pursuit-gap', gap.cmp(0) === 0, rate.cmp(0) === 0, closing, directions].join(':')}),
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
    const meetingTime = secondDeparture && sameDirection
      ? tr('От второго старта до встречи: {{0}}',
        'From the second departure to the meeting: {{0}}', calculation)
      : tr('До встречи пройдёт {{0}}', 'Time until they meet: {{0}}', calculation);
    const fromStart = start.cmp(0) === 0 ? '' : tr(
      secondDeparture ? ' От первого старта — {{0}} + {{1}} = {{2}} мин.' : ' От начала отсчёта {{0}} + {{1}} = {{2}} мин.',
      secondDeparture ? ' From the first departure this is {{0}} + {{1}} = {{2}} min.' : ' From the start this is {{0}} + {{1}} = {{2}} min.',
      format(start), format(wait), format(time));
    steps.push({ title: tr('Время встречи', 'Meeting time'), moment, body: meetingTime + fromStart });
    let answer = tr('{{0}} мин от начала', '{{0}} min from the start', format(time));
    const evidence = meetingFigure(proof, question, interval, after, time, earlierMeetings, unit, problem);
    if (question.kind === 'catch') {
      const travelTime = time.sub(interval.start);
      const location = at(left, travelTime, proof).exact();
      const origin = label(left.position, problem);
      const traveller = actorProseName(left.actor, 'start');
      const startPosition = tr('{{0}} начинает этот участок на отметке {{1}} {{2}}.',
        '{{0}} starts this stage at {{1}} {{2}}.', traveller, origin, unit);
      let positionBody = startPosition + ' ' + intervalCalculation(left.position, left.rate, travelTime, proof.period, problem)
        + ' = ' + format(location) + ' ' + unit + '.';
      if (sameDirection) {
        const velocity = left.rate.constant;
        const timeInPeriod = travelTime.div(proof.period);
        const path = velocity.abs().mul(timeInPeriod);
        positionBody = tr('{{2}} за {{0}} {{1}} проходит {{3}} × {{0}} = {{4}} {{5}}. ',
          '{{2}} covers {{3}} × {{0}} = {{4}} {{5}} in {{0}} {{1}}. ',
          format(timeInPeriod), unitName(proof.period.cmp(60) === 0 ? 'h' : 'min'), traveller, format(velocity.abs()), format(path), unit) +
          tr('Координата встречи {{0}} {{1}} {{2}} = {{3}} {{4}}.', 'The meeting point is at {{0}} {{1}} {{2}} = {{3}} {{4}}.',
            origin, velocity.cmp(0) < 0 ? '−' : '+', format(path), format(location), unit);
      }
      steps.push({ title: tr('Место встречи', 'Meeting point'), moment, body: positionBody });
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
  return velocityGraphAnswer(problem, proof) ?? explainGraphRates(problem, intervalAnswer(problem, proof));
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
