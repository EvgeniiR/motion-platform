import { eventFactReading } from '../domain/eventFacts';
import { compileScene } from '../domain/simulation';
import type { Lesson, Parameter } from '../domain/model';
import { q, type Rational } from '../domain/rational';
import { validateLesson } from '../domain/validation';
import { reduceObservations } from '../observations/equations';
import { Contradiction, format, type Problem, type Step, unitName, Unproved } from './facts';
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
  if (lesson.eventFacts?.length) {
    const simulation = compileScene(lesson);
    for (const fact of lesson.eventFacts) {
      const {actual, expected, unit} = eventFactReading(lesson, simulation, fact);
      if (!actual) throw new Contradiction('Указанное в условии событие не наступает при этих значениях.');
      if (actual.cmp(expected) !== 0) throw new Contradiction('При указанном событии получается '
        + format(actual) + ' ' + unitName(unit) + ', а в условии дано ' + format(expected) + ' ' + unitName(unit) + '.');
      let body: string;
      if (fact.kind === 'elapsed') {
        const from = simulation.observedFrames!.get(fact.fromStageId)!;
        const to = simulation.observedFrames!.get(fact.toStageId)!;
        body = 'По движению участников два события наступают на ' + format(from.time) + '-й и ' + format(to.time)
          + '-й минутах. Разность ' + format(to.time) + ' − ' + format(from.time) + ' = ' + format(actual) + ' мин.';
      } else {
        const at = simulation.observedFrames!.get(fact.stageId)!;
        const name = lesson.scene.actors.find(a => a.id === fact.actorId)!.name;
        body = 'По движению участников событие наступает на ' + format(at.time) + '-й минуте. К этому моменту «'
          + name + '» проходит ' + format(actual) + ' ' + unitName(unit) + '.';
      }
      checks.push({title:'Проверяем измерение по этапам', body} satisfies Step);
    }
  }
  const reduced = reduceObservations(problem);
  return { checks, reduced, proof: premises(reduced) };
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
export function* assignments(problem: Problem): Generator<Problem> {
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
