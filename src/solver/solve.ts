import type { Lesson, Parameter } from '../domain/model';
import { q, type Rational } from '../domain/rational';
import { describeDomainError, DomainError, validateLesson } from '../domain/validation';
import { reduceObservations } from '../observations/equations';
import { answer, parameterAnswer } from './answers';
import { Contradiction, format, type Problem, project, type Solution, type Step, unitName, Unproved } from './facts';
import { premises } from './intervals';
import { bindCandidate, checkRelations, reduceGivens } from './relations';

export type { Solution, Step } from './facts';

function prove(problem: Problem): Solution {
  if (problem.question.kind === 'parameter') return parameterAnswer(problem, problem.question);
  return answer(problem, premises(problem));
}

function evaluate(problem: Problem): Solution {
  validateLesson({
    ...problem, id: 'proof', title: 'Proof',
    parameters: problem.parameters.map(p => ({ ...p, value: p.value!.toString(), given: true })),
  });
  const checks = checkRelations(problem);
  const reduced = reduceObservations(problem);
  // Check physical consistency even for an algebra-only question.
  const result = answer(reduced, premises(reduced));
  return { ...result, steps: [...(reduced.observationSteps ?? []), ...checks, ...result.steps] };
}

function trialValue(d: Parameter['domain'], trial: number): Rational {
  const minimum = d?.min === undefined ? undefined : q(d.min);
  const maximum = d?.max === undefined ? undefined : q(d.max);
  if (minimum && maximum) {
    if (trial === 0 && !d?.minExclusive) return minimum;
    if (trial === -1 && !d?.maxExclusive) return maximum;
    const divisor = q(Math.abs(trial) + 2);
    return minimum.add(maximum.sub(minimum).div(divisor));
  }
  const offset = q(Math.abs(trial) + 1);
  if (minimum) return trial === 0 && !d?.minExclusive ? minimum : minimum.add(offset);
  if (maximum) return trial === 0 && !d?.maxExclusive ? maximum : maximum.sub(offset);
  return q(trial);
}
function* assignments(problem: Problem): Generator<Problem> {
  const unknown = problem.parameters.filter(p => p.value === undefined && !problem.substitutions?.has(p.id));
  const trials = [1, 2, 4, 8, 16, 32, 64, 128, 0, -1, -2, -16];
  const make = (values: number[]) => {
    const guesses = new Map(unknown.map((p, index) => [p.id, trialValue(p.domain, values[index])]));
    for (const [pivot, expression] of problem.substitutions ?? []) {
      let value = expression.constant;
      for (const [name, coefficient] of expression.terms) {
        const binding = guesses.get(name) ?? problem.parameters.find(p => p.id === name)?.value;
        if (binding === undefined) throw new Unproved('Осталась неразрешённая связь между величинами.');
        value = value.add(coefficient.mul(binding));
      }
      guesses.set(pivot, value);
    }
    return {
      ...problem, substitutions: undefined, observationSteps: undefined,
      parameters: problem.parameters.map(p => ({ ...p, value: p.value ?? guesses.get(p.id) })),
    };
  };
  if (!unknown.length) {
    yield make([]);
    return;
  }
  for (const value of trials) yield make(unknown.map(() => value));
  if (unknown.length > 1) {
    for (let index = 0; index < Math.min(unknown.length, 12); index++)
      for (const value of [0, -1, 2, 16, 64]) yield make(unknown.map((_, i) => i === index ? value : 1));
  }
}

function diagnose(error: unknown): Solution {
  if (error instanceof Contradiction || error instanceof DomainError || error instanceof RangeError || error instanceof TypeError)
    return { status: 'inconsistent', answer: 'В исходных данных есть противоречие.', steps: [{
      title: 'Проверяем условие', body: error instanceof Contradiction ? error.message : describeDomainError(error),
    }] };
  return { status: 'unsupported', answer: 'Автоматический разбор пока не найден.', steps: [{
    title: 'Граница метода', body: error instanceof Unproved ? error.message : 'Не удалось проверить решение точно.',
  }] };
}
interface Witness { result: Solution; conditions: string }
function different(a: Solution, b: Solution): boolean {
  return a.status !== b.status || (a.status === 'solved' && a.answer !== b.answer);
}
function compare(a: Witness, b: Witness): Solution {
  return { status: 'underdetermined', answer: 'По указанным данным ответ неоднозначен.', steps: [a, b].map((witness, i) => ({
    title: 'Допустимый вариант ' + (i + 1), body: witness.conditions + '. Получаем ' + witness.result.answer.replace(/\.$/, '') + '.',
  })) };
}

function family(problem: Problem, limitation?: Unproved): Solution {
  const derivation = problem.observationSteps ?? [];
  const unknown = problem.parameters.filter(p => p.value === undefined);
  const fullyBound = unknown.every(p => problem.substitutions?.has(p.id));
  let universal: Solution | undefined;
  try {
    universal = prove(problem);
  } catch (error) {
    if (!(error instanceof Unproved)) throw error;
    limitation ??= error;
  }
  let first: Witness | undefined;
  for (const instance of assignments(problem)) {
    let result: Solution;
    try {
      result = evaluate(instance);
    } catch (error) {
      if (fullyBound || (error instanceof DomainError && ['shape', 'unit', 'duplicate', 'reference'].includes(error.code))) throw error;
      if (error instanceof DomainError || error instanceof Contradiction || error instanceof Unproved
        || error instanceof RangeError || error instanceof TypeError) continue;
      throw error;
    }
    // The universal derivation holds on a superset. An admissible witness proves existence.
    if (fullyBound) {
      const checks = checkRelations(instance);
      const proof = universal ?? result;
      return { ...proof, steps: [...derivation, ...checks, ...proof.steps] };
    }
    if (universal) return { ...universal, steps: [...derivation, ...universal.steps] };
    const conditions = instance.parameters.filter(p => unknown.some(u => u.id === p.id)).map(p =>
      p.label + ' = ' + format(p.value!) + (p.unit ? ' ' + unitName(p.unit) : '')).join(', ');
    const witness = { result, conditions };
    if (!first) first = witness;
    else if (different(first.result, result)) return compare(first, witness);
  }
  return diagnose(limitation ?? new Unproved('Не удалось доказать существование и единственность ответа из указанных данных.'));
}

function branch(problem: Problem, depth = 0): Solution {
  try {
    const reduced = reduceGivens(problem);
    const { roots } = reduced;
    if (!roots) return family(reduced.problem, reduced.limitation);
    if (depth >= 5) throw new Unproved('Нужно перебрать больше сочетаний корней, чем поддерживает этот метод.');
    const steps = [...(reduced.problem.observationSteps ?? [])];
    const viable: Witness[] = [];
    let uncertain: Solution | undefined;
    for (const root of roots.roots) {
      const result = branch(bindCandidate(reduced.problem, roots.id, root), depth + 1);
      const assignment = roots.symbol + ' = ' + format(root);
      if (result.status === 'inconsistent') {
        steps.push({ title: 'Исключаем корень ' + format(root), body: result.steps.map(step => step.body).join(' ') });
      } else if (result.status === 'unsupported') {
        uncertain = result;
      } else if (result.status === 'underdetermined') {
        return { ...result, steps: [...steps, ...result.steps] };
      } else {
        viable.push({ result, conditions: assignment });
      }
    }
    if (viable.length > 1 && different(viable[0].result, viable[1].result)) {
      const result = compare(viable[0], viable[1]);
      return { ...result, steps: [...steps, ...result.steps] };
    }
    if (uncertain) return { ...uncertain, steps: [...steps, ...uncertain.steps] };
    if (!viable.length) return { status: 'inconsistent', answer: 'Ни один корень не удовлетворяет исходным данным.', steps };
    for (const witness of viable) {
      steps.push({ title: 'Проверяем допустимый корень', body: witness.conditions + '.' });
      steps.push(...witness.result.steps);
    }
    const first = viable[0].result;
    // Distinct admissible roots can give the same elapsed time but different
    // entry instants or endpoint coordinates. Only common evidence is seekable.
    if (first.evidence?.kind === 'trainPassage' &&
        viable.some(w => JSON.stringify(w.result.evidence) !== JSON.stringify(first.evidence))) {
      return {status: first.status, answer: first.answer, steps};
    }
    return { ...first, steps };
  } catch (error) {
    return diagnose(error);
  }
}

export function solve(lesson: Lesson): Solution {
  try {
    const problem = project(lesson);
    if (problem.parameters.every(p => p.value !== undefined)) return evaluate(problem);
    return branch(problem);
  } catch (error) {
    return diagnose(error);
  }
}
