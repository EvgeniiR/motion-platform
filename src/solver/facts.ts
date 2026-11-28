import type { MethodEvidence } from './evidence';
import type { Lesson, Scalar } from '../domain/model';
import { displayUnit, normalizeScalar } from '../domain/units';
import { q, type Rational } from '../domain/rational';

export type Outcome = 'solved' | 'underdetermined' | 'inconsistent' | 'unsupported' | 'unreachable';
export interface Step { title: string; body: string }
export interface Solution { status: Outcome; answer: string; steps: Step[]; evidence?: MethodEvidence }

export class Unproved extends Error {}
export class Contradiction extends Error {}

// Only disclosed values cross this boundary. A free symbol never carries a sample value.
export interface Problem {
  parameters: { id: string; label: string; unit: string; value?: Rational }[];
  scene: Lesson['scene'];
  question: Lesson['question'];
  observations?: Lesson['observations'];
  substitutions?: ReadonlyMap<string, Linear>;
  observationSteps?: Step[];
}

export function project(lesson: Lesson): Problem {
  const parameters = lesson.parameters.map(p => ({
    id: p.id, label: p.label, unit: p.unit, value: p.given ? q(p.value) : undefined,
  }));
  return { parameters, scene: lesson.scene, question: lesson.question, observations: lesson.observations ?? [] };
}

export class Linear {
  constructor(readonly constant: Rational, readonly terms = new Map<string, Rational>()) {}

  plus(other: Linear): Linear {
    const terms = new Map(this.terms);
    for (const [name, coefficient] of other.terms) {
      const sum = (terms.get(name) ?? q(0)).add(coefficient);
      if (sum.cmp(0) === 0) terms.delete(name);
      else terms.set(name, sum);
    }
    return new Linear(this.constant.add(other.constant), terms);
  }

  times(factor: Rational): Linear {
    if (factor.cmp(0) === 0) return number(0);
    const terms = new Map([...this.terms].map(([id, coefficient]) => [id, coefficient.mul(factor)] as const));
    return new Linear(this.constant.mul(factor), terms);
  }

  minus(other: Linear): Linear { return this.plus(other.times(q(-1))); }

  exact(): Rational {
    if (this.terms.size) throw new Unproved('В выражении остаются неизвестные величины.');
    return this.constant;
  }
}

export const number = (x: string | number | Rational) => new Linear(q(x));

export function reader(problem: Problem) {
  const bindings = new Map(problem.parameters.map(p => [p.id, p.value]));
  if (bindings.size !== problem.parameters.length) throw new Contradiction('Двум величинам присвоен одинаковый идентификатор.');
  function read(scalar: Scalar): Linear {
    if (typeof scalar === 'string') return number(scalar);
    if ('param' in scalar) {
      if (!bindings.has(scalar.param)) throw new Contradiction('В условии есть ссылка на удалённую величину.');
      const substitution = problem.substitutions?.get(scalar.param);
      if (substitution) return substitution;
      const value = bindings.get(scalar.param);
      return value === undefined ? new Linear(q(0), new Map([[scalar.param, q(1)]])) : number(value);
    }
    const left = read(scalar.left);
    const right = read(scalar.right);
    switch (scalar.op) {
      case 'add': return left.plus(right);
      case 'sub': return left.minus(right);
      case 'mul':
        if (!left.terms.size) return right.times(left.constant);
        return left.times(right.exact());
      case 'div': {
        const divisor = right.exact();
        if (divisor.cmp(0) === 0) throw new Contradiction('В исходном выражении знаменатель равен нулю.');
        return left.times(q(1).div(divisor));
      }
    }
  }
  return (value: Scalar, expectedUnit: string) => read(normalizeScalar(value, problem.parameters, expectedUnit));
}

export function format(x: Rational): string {
  const fraction = x.toString();
  const [top, bottom] = fraction.split('/');
  if (!bottom) return fraction;
  const numerator = BigInt(top);
  const denominator = BigInt(bottom);
  for (let digits = 1; digits <= 3; digits++) {
    const scale = 10n ** BigInt(digits);
    if (scale % denominator !== 0n) continue;
    const raw = (numerator < 0n ? -numerator : numerator) * scale / denominator;
    return (numerator < 0n ? '−' : '') + (raw / scale).toString() + ',' + (raw % scale).toString().padStart(digits, '0');
  }
  return fraction;
}
export const unitName = displayUnit;
