import { containsParameterValue, type Parameter, type Scalar } from '../domain/model';
import { workerForOrderRate } from '../domain/workRate';
import { normalizeScalar } from '../domain/units';
import { q } from '../domain/rational';
import { impose, reduceObservations } from '../observations/equations';
import { label } from './answers';
import { Contradiction, format, type Linear, number, type Problem, rawParameter, rawReader, reader, type Step, unitName, Unproved } from './facts';
import { graphPathRoots } from './graphPath';
import { eventEquation } from './eventEquations';
import { expressionText, introduce, symbolFor } from './notation';
import { polynomialRoots, type RootSet } from './polynomial';

type Relation = NonNullable<Problem['relations']>[number];

export function checkDomains(problem: Problem) {
  for (const parameter of problem.parameters) {
    if (!parameter.domain) continue;
    const value = rawParameter(problem, parameter.id);
    if (value.terms.size || containsParameterValue(parameter.domain, value.constant)) continue;
    const bound = parameter.domain;
    const limits: string[] = [];
    const symbol = symbolFor(parameter);
    if (bound.min !== undefined) limits.push(symbol + ' ' + (bound.minExclusive ? '> ' : '≥ ') + format(q(bound.min)));
    if (bound.max !== undefined) limits.push(symbol + ' ' + (bound.maxExclusive ? '< ' : '≤ ') + format(q(bound.max)));
    const quantity = parameter.label + ' = ' + format(value.constant) + (parameter.unit ? ' ' + unitName(parameter.unit) : '');
    const why = parameter.role === 'duration' && value.constant.cmp(0) < 0
      ? 'Длительность не может быть отрицательной.' : 'Значение выходит за заданные границы.';
    throw new Contradiction(quantity + '. ' + why + ' Требуется ' + limits.join(', ') + '.');
  }
}

// Re-evaluate both original sides, including every original division, on each candidate.
export function checkRelations(problem: Problem): Step[] {
  checkDomains(problem);
  const read = reader(problem);
  return (problem.relations ?? []).map(relation => {
    const left = read(relation.left, relation.unit).exact();
    const right = read(relation.right, relation.unit).exact();
    if (left.cmp(right) !== 0) throw new Contradiction('В заданном равенстве получаются разные значения: ' + format(left) + ' и ' + format(right) + ' ' + unitName(relation.unit) + '.');
    return { title: 'Проверка в исходном равенстве', body: expressionText(normalizeScalar(relation.left, problem.parameters, relation.unit), problem) + ' = ' + expressionText(normalizeScalar(relation.right, problem.parameters, relation.unit), problem)
      + '. После вычисления получаем ' + format(left) + ' = ' + format(right) + '.' };
  });
}

export function bindCandidate(problem: Problem, id: string, value: ReturnType<typeof q>): Problem {
  const bindings = new Map(problem.substitutions);
  impose(rawParameter(problem, id).minus(number(value)), bindings, 'Значение корня');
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
    const d: Parameter['domain'] = p.domain;
    if (d.min === undefined || d.max === undefined) continue;
    const order = q(d.min).cmp(d.max);
    if (order > 0 || (order === 0 && (d.minExclusive || d.maxExclusive))) {
      const why = p.role === 'duration' ? ' Длительность не может быть отрицательной.' : '';
      throw new Contradiction('Из равенств и границ величины «' + p.label + '» получается пустой промежуток.' + why);
    }
    if (order === 0 && rawParameter(problem, p.id).terms.size) {
      impose(rawParameter(problem, p.id).minus(number(d.min)), bindings, 'Границы величины «' + p.label + '»');
      steps.push({ title: 'Совмещаем границы', body: 'Нижняя и верхняя границы совпадают. ' + p.label + ' = ' + format(q(d.min)) + '.' });
    }
  }
  problem.parameters = parameters;
}

function isOperation(value: Scalar, kind: 'add' | 'mul' | 'div'): value is Extract<Scalar, {op: string}> {
  return typeof value !== 'string' && 'op' in value && value.op === kind;
}

function workEquation(problem: Problem, relation: Relation, target: string) {
  if (problem.scene.environment !== 'work') return;
  const parameter = problem.parameters.find(p => p.id === target)!;
  const method = { title: 'Совместная производительность', body: 'Делим объём работы каждого участника на его время. Складываем производительности, затем умножаем сумму на длительность совместной работы.' };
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
      people.push({ id: actor.id, name: actor.name, duration: expressionText(denominator, problem, target) });
    }
    if (people[0].id === people[1].id) return { method };
    const unit = unitName(parameter.unit);
    const durations: Record<string, string> = { 'ч': 'часов', 'мин': 'минут', 'с': 'секунд', 'сут': 'суток' };
    const withUnit = (text: string) => text + ' ' + (/\p{L}/u.test(text) ? durations[unit] ?? unit : unit);
    const [first, second] = people;
    return { method, meaning: 'При самостоятельной работе ' + first.name + ' выполнит заказ за '
      + withUnit(first.duration) + ', ' + second.name + ' — за ' + withUnit(second.duration) + '. ' };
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
  type Equation = {left: Scalar; right: Scalar; authored?: Relation; method?: Step};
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
        impose(row, bindings, 'Равенство ' + description);
        if (pivot && relation.method) algebra.push(relation.method);
        if (pivot) algebra.push({ title: 'Выражаем неизвестную', body: description + '. Переносим слагаемые и делим на коэффициент неизвестной. '
          + (problem.parameters.find(p => p.id === pivot)?.label ?? pivot) + ' = ' + label(bindings.get(pivot)!, projected) + '.' });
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
        const work = relation.authored && workEquation(projected, relation.authored, roots.id);
        if (relation.method) projected.observationSteps.push(relation.method);
        if (work) projected.observationSteps.push(work.method);
        const denominators = new Set<string>();
        const equation = expressionText(left, projected, roots.id, denominators) + ' = ' + expressionText(right, projected, roots.id, denominators);
        const definition = work?.meaning && symbolFor(param) === param.label.trim() ? '' : introduce(param);
        projected.observationSteps.push({ title: 'Составляем уравнение', body: definition + (work?.meaning ?? '') + equation + '.' });
        const preparation = denominators.size ? 'Знаменатели должны быть отличны от нуля. ' + [...denominators].join(', ')
          + '. Умножаем обе части на общий знаменатель и приводим подобные слагаемые. ' : 'Переносим всё в одну часть и приводим подобные слагаемые. ';
        projected.observationSteps.push({ title: 'Находим возможные корни', body: preparation + roots.explanation });
        return { problem: projected, roots };
      }
    } catch (error) {
      if (!(error instanceof Unproved)) throw error;
      limitation = error;
    }
  }
  try {
    const roots = graphPathRoots(projected);
    if (roots) {
      projected.observationSteps.push({title:'Путь и направление движения', body:roots.explanation});
      return {problem:projected, roots};
    }
  } catch (error) {
    if (!(error instanceof Unproved)) throw error;
    limitation = error;
  }
  return { problem: projected, limitation };
}
