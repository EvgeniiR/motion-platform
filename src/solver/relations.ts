import { actorProseName } from '../content/actorProseName'
import { travelEquationSetup, type TravelSetup } from './travelEquationSetup'
import { workEquationSetup, type WorkEquationSetup } from './workEquationSetup'
import { riverEquationSetup } from './riverEquationSetup'
import { DomainError } from '../domain/errors'
import { tr } from '../i18n/messages';
import { containsParameterValue, integralBounds, type Parameter, type Scalar } from '../domain/model';
import { workerForOrderRate } from '../domain/workRate';
import { normalizeScalar, unitConversion } from '../domain/units';
import { q } from '../domain/rational';
import { impose, reduceObservations } from '../observations/equations';
import { label } from './answers';
import { Contradiction, format, type Linear, number, type Problem, rawParameter, rawReader, reader, sentence, type Step, unitName, Unproved } from './facts';
import { pathReadingRoots } from './pathReadings';
import { eventEquation, passageDomain, riverUnknown, WATER_ARRIVAL_COMPARISON } from './eventEquations';
import { expressionText, introduce, signedValue, symbolFor } from './notation';
import { polynomialRoots, type RootSet } from './polynomial';

type Relation = NonNullable<Problem['relations']>[number];

function equalitySetup(problem: Problem, relation: Relation | undefined, target: string): (TravelSetup & Pick<WorkEquationSetup, 'equationOperands'>) | undefined {
  if (!relation) return;
  try {
    const premise = relation.label ? {...relation,label:undefined} : relation;
    const context = workEquationSetup(problem,premise,target) ?? riverEquationSetup(problem,premise,target) ?? travelEquationSetup(problem,premise,target);
    return context && relation.label ? {...context,title:relation.label} : context;
  } catch (error) {
    if (!(error instanceof DomainError || error instanceof Unproved || error instanceof Contradiction || error instanceof RangeError)) throw error;
  }
}

function setupStep(context: TravelSetup, definition: string, equation: string): Step {
  const body = (definition + (context.body ? sentence(context.body) : '')).trim();
  const relation = sentence(context.equation ?? equation);
  if (!context.model) return {title:context.title, methodKey:context.methodKey, body:body + ' ' + relation};
  const followup = [context.model.followup, relation].filter(Boolean).join(' ');
  return {title:context.title, methodKey:context.methodKey, body, model:{...context.model, followup}};
}

function intervalText(symbol: string, domain: NonNullable<Parameter['domain']>, suffix = '') {
  const {min, max, minExclusive, maxExclusive} = domain;
  const low = min === undefined ? '' : format(q(min)).replace(/^-/, '−') + suffix;
  const high = max === undefined ? '' : format(q(max)).replace(/^-/, '−') + suffix;
  if (!high) return symbol + (minExclusive ? ' > ' : ' ≥ ') + low;
  if (!low) return symbol + (maxExclusive ? ' < ' : ' ≤ ') + high;
  if (minExclusive === maxExclusive && q(min!).cmp(0) < 0 && q(min!).add(max!).cmp(0) === 0)
    return '|' + symbol + '|' + (maxExclusive ? ' < ' : ' ≤ ') + high;
  return low + (minExclusive ? ' < ' : ' ≤ ') + symbol + (maxExclusive ? ' < ' : ' ≤ ') + high;
}

export function checkDomains(problem: Problem) {
  for (const parameter of problem.parameters) {
    if (!parameter.domain) continue;
    const value = rawParameter(problem, parameter.id);
    if (value.terms.size || containsParameterValue(parameter.domain, value.constant)) continue;
    const bound = parameter.domain;
    const suffix = parameter.unit && parameter.unit !== '1' ? ' ' + unitName(parameter.unit) : '';
    const period = suffix.endsWith('.') ? '' : '.';
    const quantity = parameter.label + ' = ' + format(value.constant) + suffix + period + ' ';
    if (bound.integer && value.constant.denominator !== 1n)
      throw new Contradiction(quantity + tr('По условию значение в этой единице должно быть целым.', 'The problem requires a whole number in this unit.'));
    const why = parameter.role === 'duration' && value.constant.cmp(0) < 0
      ? tr('Длительность не может быть отрицательной. ', 'A duration cannot be negative. ') : '';
    const variable = problem.equationVariable;
    if (variable?.id === parameter.id)
      throw new Contradiction(tr('Корень {{0}} = {{1}} нарушает ограничение. ', 'The root {{0}} = {{1}} is outside the admissible range. ',
        variable.symbol, format(value.constant).replace(/^-/, '−')) + why +
        tr('Требуется ', 'The required range is ') + intervalText(variable.symbol, bound, suffix) + period);
    const limits: string[] = [];
    if (bound.min !== undefined) limits.push((bound.minExclusive ? tr('больше ', 'greater than ') : tr('не меньше ', 'at least ')) + format(q(bound.min)) + suffix);
    if (bound.max !== undefined) limits.push((bound.maxExclusive ? tr('меньше ', 'less than ') : tr('не больше ', 'at most ')) + format(q(bound.max)) + suffix);
    throw new Contradiction(quantity + why + tr('По условию это значение должно быть {{0}}', 'This value must be {{0}}',
      limits.join(tr(' и ', ' and '))) + period);
  }
}

// Re-evaluate both original sides, including every original division, on each candidate.
export function checkRelations(problem: Problem): Step[] {
  checkDomains(problem);
  const read = reader(problem);
  return (problem.relations ?? []).flatMap(relation => {
    const left = read(relation.left, relation.unit).exact();
    const right = read(relation.right, relation.unit).exact();
    if (left.cmp(right) !== 0) throw new Contradiction(tr('В заданном равенстве получаются разные значения: {{0}} и {{1}} {{2}}.',
      'The two sides of the given equation have different values, {{0}} and {{1}} {{2}}.', format(left), format(right), unitName(relation.unit)));
    // The two measured filling times check the candidate physically. A direct definition
    // of one pipe's rate has already been used when substituting that rate.
    if (problem.scene.environment === 'tank' && problem.scene.independentStocks && problem.eventFacts?.some(f => {
      if (f.kind !== 'elapsed') return false;
      const rates = [f.fromStageId,f.toStageId].map(id => problem.scene.actors.find(a => a.stages.at(-1)?.id === id)?.stages[0].rate);
      if (!rates.every(r => r && typeof r === 'object' && 'param' in r)) return false;
      const isRate = (term:Scalar, index:number) => typeof term === 'object' && 'param' in term && (rates[index] as {param:string}).param === term.param;
      return [[relation.left,relation.right],[relation.right,relation.left]].some(([rate,sum]) =>
        typeof sum === 'object' && 'op' in sum && (sum.op === 'add' || sum.op === 'sub') &&
        [0,1].some(i => isRate(rate,i) && (isRate(sum.left,1-i) || (sum.op === 'add' && isRate(sum.right,1-i)))));
    })) return [];
    const measured = typeof relation.left === 'object' && 'op' in relation.left && relation.left.op === 'sub' ? relation.left : undefined;
    const duration = (term:Scalar) => typeof term === 'object' && 'op' in term && term.op === 'div';
    if ((problem.scene.environment === 'work' || problem.scene.environment === 'tank') && measured && duration(measured.left) && duration(measured.right) && ['h','min'].includes(relation.unit)) {
      const before = read(measured.left,relation.unit).exact(), after = read(measured.right,relation.unit).exact();
      const calculation = (term:Scalar) => expressionText(normalizeScalar(term,problem.parameters,relation.unit),problem);
      return {title:tr('Проверяем разность времён','Check the time difference'),body:tr('Проверим разность длительностей. {{0}} − {{2}} = {{1}} − {{3}} = {{4}} {{5}}. Получилась разность из условия.',
        'Use the calculated rates to check the time difference. {{0}} − {{2}} = {{1}} − {{3}} = {{4}} {{5}}, as stated.',calculation(measured.left),format(before),calculation(measured.right),format(after),format(right),unitName(relation.unit))};
    }
    const displayed = problem.scene.environment === 'work' && problem.scene.independentStocks && problem.question.kind === 'parameter'
      ? workEquationSetup(problem, {...relation,label:undefined}, problem.question.paramId)?.equationOperands : undefined;
    const equation = (displayed ?? [relation.left, relation.right].map(term => normalizeScalar(term, problem.parameters, relation.unit)))
      .map(term => expressionText(term, problem)).join(' = ');
    if (displayed) return {title:tr('Проверяем труд обеих бригад', 'Check both teams’ work'), body:equation + '. ' +
      tr('У каждой бригады получается {{0}} {{1}}.', 'Each team contributes {{0}} {{1}}.', format(left), unitName(relation.unit).replaceAll('*', '·'))};
    return { title: tr('Проверка в исходном равенстве', 'Check the original equation'), body: equation
      + tr('. После вычисления получаем ', '. Evaluating both sides gives ') + format(left) + ' = ' + format(right) + '.' };
  });
}

export function bindCandidate(problem: Problem, id: string, value: ReturnType<typeof q>): Problem {
  const bindings = new Map(problem.substitutions);
  impose(rawParameter(problem, id).minus(number(value)), bindings, tr('Значение корня', 'Root value'));
  return { ...problem, substitutions: bindings };
}

// A bound on a pivot c + k·x narrows the feasible interval of x exactly.
// This also detects singleton intervals created only by combining two premises.
function narrowBounds(problem: Problem, bindings: Map<string, Linear>, steps: Step[]) {
  const parameters = problem.parameters.map(p => ({ ...p, domain: { ...p.domain } }));
  const byId = new Map(parameters.map(p => [p.id, p]));
  for (const p of parameters) {
    const binding = bindings.get(p.id);
    if (!binding || binding.terms.size !== 1) continue;
    const [[id, coefficient]] = binding.terms;
    const free = byId.get(id)!;
    for (const boundary of ['min', 'max'] as const) {
      const value = p.domain[boundary];
      if (value === undefined) continue;
      const limit = q(value).sub(binding.constant).div(coefficient);
      const side = coefficient.cmp(0) > 0 ? boundary : boundary === 'min' ? 'max' : 'min';
      const exclusive = side === 'min' ? 'minExclusive' : 'maxExclusive';
      const strict = boundary === 'min' ? p.domain.minExclusive : p.domain.maxExclusive;
      const previous = free.domain[side];
      const order = previous === undefined ? 0 : limit.cmp(previous);
      const stronger = previous === undefined || (side === 'min' ? order > 0 : order < 0);
      if (stronger || (order === 0 && strict)) {
        free.domain[side] = limit.toString();
        free.domain[exclusive] = Boolean(strict);
      }
    }
  }
  for (const p of parameters) {
    const d = integralBounds(p.domain);
    p.domain = d;
    if (d.min === undefined || d.max === undefined) continue;
    const order = q(d.min).cmp(d.max);
    if (order > 0 || (order === 0 && (d.minExclusive || d.maxExclusive))) {
      const why = p.role === 'duration' ? tr(' Длительность не может быть отрицательной.', ' A duration cannot be negative.') : '';
      throw new Contradiction(tr('Из равенств и границ величины «{{0}}» получается пустой промежуток.',
        'No value of “{{0}}” satisfies both the equations and the bounds.', p.label) + why);
    }
    if (order === 0 && rawParameter(problem, p.id).terms.size) {
      impose(rawParameter(problem, p.id).minus(number(d.min)), bindings, tr('Границы величины «{{0}}»', 'Bounds on “{{0}}”', p.label));
      steps.push({ title: tr('Совмещаем границы', 'Combine the bounds'), body: tr('Нижняя и верхняя границы совпадают. {{0}} = {{1}}.',
        'The lower and upper bounds coincide, so {{0}} = {{1}}.', p.label, format(q(d.min))) });
    }
  }
  problem.parameters = parameters;
}

function isOperation(value: Scalar, kind: 'add' | 'sub' | 'mul' | 'div'): value is Extract<Scalar, {op: string}> {
  return typeof value !== 'string' && 'op' in value && value.op === kind;
}

function workEquation(problem: Problem, relation: Relation, target: string) {
  if (problem.scene.environment === 'work' || problem.scene.environment === 'tank') {
    for (const side of [relation.left,relation.right]) {
      if (!isOperation(side,'sub') || !isOperation(side.left,'div') || !isOperation(side.right,'div')) continue;
      const unit = problem.scene.unit;
      try {
        for (const quotient of [side.left,side.right]) {
          normalizeScalar(quotient.left,problem.parameters,unit);
          normalizeScalar(quotient.right,problem.parameters,unit + '/' + relation.unit);
        }
      } catch { continue; }
      const liquid = problem.scene.environment === 'tank';
      return {method:{title:tr('Сравниваем два времени', 'Compare the two durations'),
        body:liquid ? tr('Для каждого наполнения делим объём воды на расход своей трубы. Вычитаем меньшее время из большего и приравниваем разность к указанному в условии промежутку.',
          'For each fill, divide the volume by the flow rate of its pipe. Subtract the shorter time from the longer and set the difference equal to the given extra time.')
          : tr('Чтобы найти длительность работы, делим объём соответствующего заказа на производительность. Вычитаем одно время из другого в том порядке, который задан условием.',
            'Find each duration by dividing that order’s size by the corresponding work rate. Subtract the two durations in the order stated in the problem.')}};
    }
  }
  if (problem.scene.environment !== 'work') return;
  const parameter = problem.parameters.find(p => p.id === target)!;
  const method = { title: tr('Совместная производительность', 'Combined work rate'), body: tr('Делим объём работы каждого участника на его время. Складываем производительности, затем умножаем сумму на длительность совместной работы.', 'For each participant, divide the amount of work by the time taken. Add the two rates, then multiply by the time spent working together.') };
  for (const [side, total] of [[relation.left, relation.right], [relation.right, relation.left]]) {
    if (!isOperation(side, 'mul')) continue;
    const sum = isOperation(side.left, 'add') ? side.left : side.right;
    if (!isOperation(sum, 'add') || !isOperation(sum.left, 'div') || !isOperation(sum.right, 'div')) continue;
    try {
      normalizeScalar(sum, problem.parameters, problem.scene.unit + '/h');
      normalizeScalar(sum === side.left ? side.right : side.left, problem.parameters, 'h');
    } catch { continue; }
    // Describe a solo duration only when the named actor really works at this rate
    // for the same order. A resemblance between two formulas is insufficient.
    if (parameter.role !== 'duration') return { method };
    const people: { id: string; name: string; duration: string }[] = [];
    for (const rate of [sum.left, sum.right]) {
      const actor = workerForOrderRate(problem.scene, total, rate);
      if (!actor) return { method };
      const denominator = normalizeScalar(rate.right, problem.parameters, parameter.unit);
      people.push({ id: actor.id, name: actorProseName(actor), duration: expressionText(denominator, problem, target) });
    }
    if (people[0].id === people[1].id) return { method };
    const unit = unitName(parameter.unit);
    const durations: Record<string, string> = { 'ч': 'часов', 'мин': 'минут', 'с': 'секунд', 'сут': 'суток',
      h: 'hours', min: 'minutes', s: 'seconds', d: 'days' };
    const withUnit = (text: string) => text + ' ' + (/\p{L}/u.test(text) ? durations[unit] ?? unit : unit);
    const [first, second] = people;
    return { method, meaning: tr('При самостоятельной работе {{0}} выполнит заказ за {{1}}, {{2}} — за {{3}}. ',
      'Working alone, {{0}} finishes the job in {{1}} and {{2}} in {{3}}. ',
      first.name, withUnit(first.duration), second.name, withUnit(second.duration)) };
  }
}

interface Reduction {
  problem: Problem;
  roots?: RootSet;
  limitation?: Unproved;
}
export function reduceGivens(problem: Problem): Reduction {
  const bindings = new Map<string, Linear>(problem.substitutions);
  const projected: Problem = { ...problem, substitutions: bindings, observationSteps: undefined };
  const algebra: Step[] = [];
  type Equation = {left: Scalar; right: Scalar; authored?: Relation; method?: Step; towardMark?: Scalar[]};
  const authored: Equation[] = (problem.relations ?? []).map(relation => ({
    left: normalizeScalar(relation.left, problem.parameters, relation.unit),
    right: normalizeScalar(relation.right, problem.parameters, relation.unit),
    authored: relation,
  }));
  let nonlinear: Equation[];
  let limitation: Unproved | undefined;
  let observationSteps: Step[] = [];
  do {
    checkDomains(projected);
    const rank = bindings.size;
    nonlinear = [];
    const read = rawReader(projected);
    const equations = [...authored];
    for (const fact of problem.eventFacts ?? []) {
      try {
        equations.push(eventEquation(projected, fact));
      } catch (error) {
        if (!(error instanceof Unproved)) throw error;
        limitation = error;
      }
    }
    for (const relation of equations) {
      try {
        const left = read(relation.left);
        const right = read(relation.right);
        const row = left.minus(right);
        const pivot = row.terms.keys().next().value;
        const description = label(left, projected) + ' = ' + label(right, projected);
        const direct = pivot && relation.authored && typeof relation.left === 'object' && 'param' in relation.left &&
          relation.left.param === pivot && !right.terms.size ? problem.parameters.find(p => p.id === pivot) : undefined;
        const calculation = direct && expressionText(relation.right, projected);
        const parameter = pivot && problem.parameters.find(p => p.id === pivot);
        const context = pivot ? equalitySetup(projected, relation.authored, pivot) : undefined;
        const oneSymbol = pivot && [...left.terms.keys(), ...right.terms.keys()].every(id => id === pivot);
        if (context && parameter) {
          const target = oneSymbol ? pivot : undefined;
          const equation = expressionText(relation.left,projected,target) + ' = ' + expressionText(relation.right,projected,target);
          algebra.push(setupStep(context, target ? introduce(parameter) : '', equation));
        }
        impose(row, bindings, tr('Равенство ', 'Equation ') + description);
        if (pivot && relation.authored?.label && !context) algebra.push({
          title:relation.authored.label,
          body:expressionText(relation.left,problem) + ' = ' + expressionText(relation.right,problem) + '.',
        });
        if (direct && calculation && relation.authored) {
          const unit = relation.authored.unit === '1' ? '' : unitName(relation.authored.unit, right.constant);
          const result = format(right.constant);
          algebra.push({title:direct.label, body:sentence(direct.label + ' = ' + calculation +
            (calculation === result ? '' : ' = ' + result) + (unit ? ' ' + unit : ''))});
        } else if (pivot && parameter) {
          const binding = bindings.get(pivot)!;
          // Keep distinct unknowns identifiable throughout a multi-equation solution.
          const single = oneSymbol && (Boolean(context) || !problem.parameters.some(p => p.id !== pivot && p.value === undefined && symbolFor(p) === symbolFor(parameter)));
          const variable = single ? symbolFor(parameter) : parameter.label;
          const equality = single ? signedValue(left, projected, pivot) + ' = ' + signedValue(right, projected, pivot) : description;
          const setup = single && variable !== parameter.label ? introduce(parameter) : '';
          const unit = !binding.terms.size && parameter.unit && parameter.unit !== '1' ? ' ' + unitName(parameter.unit, binding.constant) : '';
          const isolated = variable + ' = ' + label(binding, projected) + unit;
          if (equality === isolated && !relation.method) {
            if (!relation.authored?.label && !context) algebra.push({title:tr('Связь величин по условию', 'The given relationship'),body:setup + sentence(isolated)});
            continue;
          }
          if (relation.method) algebra.push({...relation.method, body:setup + relation.method.body});
          algebra.push({title:tr('Выражаем неизвестную', 'Isolate the unknown'),
            body:(relation.method || context ? '' : setup) + equality + tr('. Собираем слагаемые с неизвестной в одной части уравнения. ', '. Collect the terms containing the unknown on one side. ')
              + sentence(isolated),
            ...(context?.equationOperands && !binding.terms.size && {established:{parameterId:pivot,value:binding.constant.toString()}})});
        }
      } catch (error) {
        if (!(error instanceof Unproved)) throw error;
        nonlinear.push(relation);
      }
    }
    try {
      const observed = reduceObservations(projected);
      for (const [id, expression] of observed.substitutions ?? []) bindings.set(id, expression);
      if (observed.observationSteps?.length && !observationSteps.length) observationSteps = observed.observationSteps;
    } catch (error) {
      if (!(error instanceof Unproved)) throw error;
      limitation = error;
    }
    narrowBounds(projected, bindings, algebra);
    if (bindings.size === rank) break;
  } while (true);
  checkDomains(projected);
  projected.observationSteps = [...algebra, ...observationSteps];
  for (const relation of nonlinear) {
    try {
      const {left, right} = relation;
      const roots = polynomialRoots(projected, left, right);
      if (roots) {
        const param = problem.parameters.find(p => p.id === roots.id)!;
        const context = equalitySetup(projected, relation.authored, roots.id);
        const work = !context && relation.authored ? workEquation(projected, relation.authored, roots.id) : undefined;
        if (work) projected.observationSteps.push(work.method);
        const denominators = new Set<string>();
        const equation = expressionText(left, projected, roots.id, denominators) + ' = ' + expressionText(right, projected, roots.id, denominators);
        const water = relation.method && riverUnknown(projected, param.id);
        const definition = water ?? (work?.meaning && symbolFor(param) === param.label.trim() ? '' : introduce(param));
        const meaning = relation.method ? relation.method.body + ' ' : work?.meaning ?? '';
        const setup = context ?? relation.method;
        projected.observationSteps.push(setup ? setupStep(setup, definition, equation)
          : { title: relation.method?.title ?? relation.authored?.label ?? tr('Составляем уравнение', 'Set up the equation'), body: definition + meaning + equation + '.' });
        const hasDenominators = denominators.size > 0;
        const rates = context?.positiveRates ?? relation.towardMark ?? [];
        const domain = passageDomain(projected, param.id, rates);
        const comparesArrivals = relation.method?.methodKey === WATER_ARRIVAL_COMPARISON;
        let feasibility = '';
        if (domain) {
          projected.parameters = projected.parameters.map(p => p.id === param.id ? {...p, domain} : p);
          // A proved positive rate or duration already rules out a zero denominator.
          for (const rate of rates) denominators.delete(expressionText(rate, projected, roots.id) + ' ≠ 0');
          const physicalTerms = [...new Set(rates.filter(rate => passageDomain(projected, param.id, [rate]))
            .map(rate => expressionText(rate,projected,roots.id)+' > 0'))].join(tr(' и ', ' and '));
          const range = intervalText(roots.symbol, domain);
          const environment = problem.scene.environment;
          if (comparesArrivals) {
            feasibility = tr('Скорости обоих судов в сторону пристани положительны. Отсюда {{0}}. ',
              'Both vessels need positive speeds towards the pier. This gives {{0}}. ',range);
          } else if (water || (context && environment==='river')) {
            feasibility = tr('Для каждого перехода нужна положительная скорость относительно берега. {{0}}. ',
              'The vessel needs positive speed towards its destination on each leg. {{0}}. ', physicalTerms);
          } else if (!context && environment === 'tank') {
            feasibility = tr('Для наполнения нужен положительный расход. Отсюда {{0}}. ',
              'Filling requires a positive flow rate. This gives {{0}}. ',range);
          } else if (context) {
            feasibility = unitConversion(param.unit,'h')
              ? tr('Длительности должны быть положительными. {{0}}. ', 'The durations must be positive. {{0}}. ',physicalTerms)
              : environment==='work' || environment==='tank'
                ? tr('Производительности должны быть положительными. {{0}}. ', 'The rates must be positive. {{0}}. ',physicalTerms)
                : tr('Скорости в этих формулах должны быть положительными. {{0}}. ', 'The speeds in these formulas must be positive. {{0}}. ',physicalTerms);
          } else {
            feasibility = tr('Чтобы дойти до каждой отметки, скорость в её сторону должна быть положительной. ',
              'To reach each landmark, the velocity towards it must be positive. ');
          }
          if (!comparesArrivals && (context || environment !== 'tank') && range!==physicalTerms)
            feasibility += tr('С учётом условия {{0}}. ', 'The admissible range is {{0}}. ',range);
        }
        const remaining = denominators.size ? tr('Знаменатели должны быть отличны от нуля. ', 'Each denominator must be nonzero. ') + [...denominators].join(', ') + '. ' : '';
        const preparation = roots.commonDenominator && roots.clearing
          ? tr('Умножаем обе части на {{0}}. Получаем ', 'Multiply both sides by {{0}} to obtain ',roots.commonDenominator) + roots.clearing
            + tr('Затем переносим слагаемые и упрощаем. ', 'Then move the terms to one side and simplify. ')
          : (hasDenominators ? tr('Умножаем обе части на общий знаменатель и приводим подобные слагаемые. ', 'Multiply both sides by the common denominator and collect like terms. ')
            : tr('Переносим всё в одну часть и приводим подобные слагаемые. ', 'Move all terms to one side and collect like terms. ')) + (roots.clearing ?? '');
        let explanation = roots.explanation;
        if (roots.square && roots.roots.length === 2 && !param.domain?.integer) {
          const bounds = domain ?? param.domain;
          const allowed = roots.roots.filter(root => containsParameterValue(bounds, root));
          if (bounds && allowed.length === 1) {
            const value = allowed[0];
            const radicand = format(roots.square);
            const radical = '√' + (radicand.includes('/') ? '(' + radicand + ')' : radicand);
            const restriction = domain ? tr('В этом промежутке', 'In this interval') : tr('При ', 'Given ') + intervalText(roots.symbol, bounds);
            explanation = roots.symbol + '² = ' + radicand + '. ' + restriction + tr(' подходит ', ' the only possible value is ') + roots.symbol
              + ' = ' + (value.cmp(0) < 0 ? '−' : '') + radical + ' = ' + format(value) + '.';
            roots.roots = allowed;
          }
        }
        let title = tr('Находим возможные корни', 'Find the possible roots');
        if (comparesArrivals && domain && roots.roots.length === 2 && !domain.integer &&
            problem.question.kind === 'parameter' && problem.question.paramId === roots.id) {
          const allowed = roots.roots.filter(root => containsParameterValue(domain,root));
          if (allowed.length === 1) {
            title = tr('Решаем уравнение и выбираем корень', 'Solve the equation and choose the root');
            explanation += tr(' Указанному ограничению удовлетворяет только {{0}}.',
              ' Only {{0}} satisfies the stated restriction.',format(allowed[0]).replace(/^-/, '−'));
            roots.roots = allowed;
          }
        }
        projected.observationSteps.push({title, body: feasibility + remaining + preparation + explanation});
        return { problem: projected, roots };
      }
    } catch (error) {
      if (!(error instanceof Unproved)) throw error;
      limitation = error;
    }
  }
  try {
    const roots = pathReadingRoots(projected);
    if (roots) {
      projected.observationSteps.push({title:tr('Путь и направление движения', 'Distance and direction of motion'), body:roots.explanation});
      return {problem:projected, roots};
    }
  } catch (error) {
    if (!(error instanceof Unproved)) throw error;
    limitation = error;
  }
  return { problem: projected, limitation };
}
