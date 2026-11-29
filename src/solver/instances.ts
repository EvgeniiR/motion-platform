import { tr } from '../i18n/messages'
import type { Lesson, Parameter } from '../domain/model';
import { q, type Rational } from '../domain/rational';
import { validateLesson } from '../domain/validation';
import { reduceObservations } from '../observations/equations';
import { checkEventFacts } from './eventChecks';
import { Contradiction, type Problem, Unproved } from './facts';
import { premises } from './intervals';
import { checkRelations } from './relations';

/** Establish existence by checking a complete, proposed assignment against the
 * original lesson and its physical process. No stored illustration is used. */
export function checkedInstance(problem: Problem) {
  const lesson: Lesson = {
    ...problem, id: 'proof', title: 'Proof',
    parameters: problem.parameters.map(p => ({ ...p, value: p.value!.toString(), given: true })),
  };
  validateLesson(lesson);
  const checks = checkRelations(problem);
  const reduced = reduceObservations(problem);
  const proof = premises(reduced);
  for (const anchor of problem.graphAnchors ?? []) {
    if (proof.starts.get(anchor.id)?.time.cmp(anchor.minutes) !== 0)
      throw new Contradiction(tr('Этап заданного графика не начинается в указанное время.', 'The stage defined by the graph does not start at the stated time.'));
  }
  checks.push(...checkEventFacts(lesson, proof));
  return { checks, reduced, proof };
}

function trialValue(d: Parameter['domain'], trial: number): Rational {
  if (d?.integer && d.min !== undefined && d.max !== undefined) {
    const low = q(d.min);
    const count = q(d.max).sub(low).add(1);
    return low.add(q(trial).mod(count));
  }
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
export function* assignments(problem: Problem): Generator<Problem> {
  const unknown = problem.parameters.filter(p => p.value === undefined && !problem.substitutions?.has(p.id));
  const trials = [1, 2, 4, 8, 16, 32, 64, 128, 0, -1, -2, -16];
  const make = (values: number[]) => {
    const guesses = new Map(unknown.map((p, index) => [p.id, trialValue(p.domain, values[index])]));
    for (const [pivot, expression] of problem.substitutions ?? []) {
      let value = expression.constant;
      for (const [name, coefficient] of expression.terms) {
        const binding = guesses.get(name) ?? problem.parameters.find(p => p.id === name)?.value;
        if (binding === undefined) throw new Unproved(tr('Осталась неразрешённая связь между величинами.', 'A relationship between the quantities remains undetermined.'));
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
