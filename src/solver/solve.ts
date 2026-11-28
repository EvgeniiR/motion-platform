import type { Lesson } from '../domain/model';
import { q } from '../domain/rational';
import { describeDomainError, DomainError, validateLesson } from '../domain/validation';
import { reduceObservations } from '../observations/equations';
import { answer } from './answers';
import { Contradiction, format, type Problem, project, type Solution, unitName, Unproved } from './facts';
import { premises } from './intervals';

export type { Solution, Step } from './facts';

function prove(problem: Problem): Solution {
  const result = answer(problem, premises(problem));
  if (problem.observationSteps?.length) result.steps = [...problem.observationSteps, ...result.steps];
  return result;
}

// Concrete witnesses must satisfy the same structural and physical constraints as an authored lesson.
function validateInstance(problem: Problem) {
  validateLesson({
    ...problem, id: 'proof', title: 'Proof',
    parameters: problem.parameters.map(p => ({ ...p, value: p.value!.toString(), given: true })),
  });
}

function evaluate(problem: Problem): Solution {
  validateInstance(problem);
  return prove(reduceObservations(problem));
}

function* assignments(problem: Problem): Generator<Problem> {
  const unknown = problem.parameters.filter(p => p.value === undefined && !problem.substitutions?.has(p.id));
  const trials = [1, 2, 4, 8, 16, 32, 64, 128, 0, -1, -2, -16];
  const make = (values: number[]) => {
    const guesses = new Map(unknown.map((p, index) => [p.id, q(values[index])]));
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
    for (let index = 0; index < Math.min(unknown.length, 12); index++) {
      for (const value of [0, -1, 2, 16, 64]) yield make(unknown.map((_, i) => i === index ? value : 1));
    }
  }
}

function diagnose(error: unknown): Solution {
  if (error instanceof Unproved) return { status: 'unsupported', answer: 'Автоматический разбор пока не найден.', steps: [{ title: 'Граница метода', body: error.message }] };
  return { status: 'inconsistent', answer: 'В исходных данных есть противоречие.', steps: [{
    title: 'Проверяем условие', body: error instanceof Contradiction ? error.message : describeDomainError(error),
  }] };
}

interface Witness { result: Solution; conditions: string }
function compare(a: Witness, b: Witness): Solution {
  return { status: 'underdetermined', answer: 'По указанным данным ответ неоднозначен.', steps: [a, b].map((witness, i) => ({
    title: 'Допустимый вариант ' + (i + 1),
    body: witness.conditions + '. При этих значениях получаем: ' + witness.result.answer + '.',
  })) };
}

export function solve(lesson: Lesson): Solution {
  try {
    const problem = project(lesson);
    const unknown = problem.parameters.filter(p => p.value === undefined);
    if (unknown.length === 0) return evaluate(problem);

    let universal: Solution | undefined;
    let limitation: unknown;
    let reduced = problem;
    try {
      reduced = reduceObservations(problem);
      universal = prove(reduced);
    } catch (error) {
      if (error instanceof Contradiction || error instanceof DomainError) return diagnose(error);
      limitation = error;
    }
    // A symbolic result is universal; one admissible instance establishes existence.
    // Two admissible assignments with different results prove non-uniqueness.
    // A failed search proves neither impossibility nor uniqueness.
    const fullyBound = unknown.every(p => reduced.substitutions?.has(p.id));
    let first: Witness | undefined;
    for (const instance of assignments(reduced)) {
      let result: Solution;
      try {
        result = evaluate(instance);
      } catch (error) {
        if (fullyBound || (error instanceof DomainError && ['shape', 'unit', 'duplicate', 'reference'].includes(error.code)))
          return diagnose(error);
        if (error instanceof DomainError || error instanceof Contradiction || error instanceof Unproved
          || error instanceof RangeError || error instanceof TypeError) continue;
        throw error;
      }
      if (universal) return universal;
      if (fullyBound) return { ...result, steps: [...(reduced.observationSteps ?? []), ...result.steps] };
      const conditions = instance.parameters.filter(p => unknown.some(u => u.id === p.id)).map(p =>
        p.label + ' = ' + format(p.value!) + (p.unit ? ' ' + unitName(p.unit) : '')).join(', ');
      const witness = { result, conditions };
      if (!first) first = witness;
      else if (first.result.status !== result.status || (result.status === 'solved' && first.result.answer !== result.answer))
        return compare(first, witness);
    }
    return diagnose(limitation instanceof Unproved ? limitation : new Unproved('Не удалось доказать существование и единственность ответа из указанных данных.'));
  } catch (error) {
    return diagnose(error);
  }
}

