import type { Lesson } from '../domain/model';
import { q } from '../domain/rational';
import { describeDomainError, DomainError, validateLesson } from '../domain/validation';
import { answer } from './answers';
import { Contradiction, format, type Problem, project, type Solution, unitName, Unproved } from './facts';
import { premises } from './intervals';

export type { Solution, Step } from './facts';

function prove(problem: Problem): Solution {
  return answer(problem, premises(problem));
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
  return prove(problem);
}

function* assignments(problem: Problem): Generator<Problem> {
  const unknown = problem.parameters.filter(p => p.value === undefined);
  const trials = [1, 2, 4, 8, 16, 32, 64, 128, 0, -1, -2, -16];
  const make = (values: number[]) => {
    const guesses = new Map(unknown.map((p, index) => [p.id, q(values[index])]));
    return { ...problem, parameters: problem.parameters.map(p => ({ ...p, value: p.value ?? guesses.get(p.id) })) };
  };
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
    try {
      universal = prove(problem);
    } catch (error) {
      if (error instanceof Contradiction) return diagnose(error);
      limitation = error;
    }
    // A symbolic result is universal; one admissible instance establishes existence.
    // Two admissible assignments with different results prove non-uniqueness.
    // A failed search proves neither impossibility nor uniqueness.
    let first: Witness | undefined;
    for (const instance of assignments(problem)) {
      let result: Solution;
      try {
        result = evaluate(instance);
      } catch (error) {
        if (error instanceof DomainError || error instanceof Contradiction || error instanceof Unproved
          || error instanceof RangeError || error instanceof TypeError) continue;
        throw error;
      }
      if (universal) return universal;
      const conditions = instance.parameters.filter(p => unknown.some(u => u.id === p.id)).map(p =>
        p.label + ' = ' + format(p.value!) + (p.unit ? ' ' + unitName(p.unit) : '')).join(', ');
      const witness = { result, conditions };
      if (!first) first = witness;
      else if (first.result.status !== result.status || first.result.answer !== result.answer) return compare(first, witness);
    }
    return diagnose(limitation instanceof Unproved ? limitation : new Unproved('Не удалось доказать существование и единственность ответа из указанных данных.'));
  } catch (error) {
    return diagnose(error);
  }
}

