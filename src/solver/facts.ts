import { tr } from '../i18n/messages';
import { appLocale } from '../i18n/locale';
import { graphAnchorReadings } from '../domain/graphSegment';
import { parameterDomain, type Lesson, type Parameter, type Scalar } from '../domain/model';
import { displayQuantityUnit, normalizeScalar } from '../domain/units';
import { q, type Rational } from '../domain/rational';
import type { MethodEvidence, ProofMoment } from './evidence';
import type { ModelTable } from './modelTable';

export type Outcome = 'solved' | 'underdetermined' | 'inconsistent' | 'unsupported' | 'unreachable';
export interface CaseBinding {parameterId:string; value:string}
export interface CaseCheck {
  relationId:string
  equation:string
  soloTimes:{actorId:string; amount:string; duration:string; unit:string}[]
}
export interface ProvenCase {
  bindings:CaseBinding[]
  label:string
  checks:CaseCheck[]
}
export interface Step {
  role?: 'requestedParameter'
  provenCase?: ProvenCase
  title: string
  body: string
  moment?: ProofMoment
  model?: ModelTable
  established?: {parameterId:string; value:string}
  /** Distinguishes mathematical cases when the same step has several prose renderings. */
  methodKey?: string
}
/** Compare answers to the same question using exact rationals in scene units.
 * A compound pursuit answer joins elapsed minutes and position with a comma. */
export type Solution = {
  answer: string; steps: Step[]; equationSteps?: Step[]; equationAlternative?: true; evidence?: MethodEvidence; moment?: ProofMoment
} & ({status:'solved'; answerKey:string} | {status:Exclude<Outcome, 'solved'>; answerKey?:never})

export class Unproved extends Error {}
export class Contradiction extends Error {}

// Only disclosed values cross this boundary. A free symbol never carries a sample value.
export interface Problem {
  parameters: { id: string; label: string; unit: string; value?: Rational; domain?: Parameter['domain']; role?: Parameter['role'] }[];
  scene: Lesson['scene'];
  question: Lesson['question'];
  eventFacts?: Lesson['eventFacts'];
  observations?: Lesson['observations'];
  graphAnchors?: Lesson['observations'];
  relations?: Lesson['relations'];
  /** Variable named in the equation currently being checked against the original bounds. */
  equationVariable?: {id:string; symbol:string};
  substitutions?: ReadonlyMap<string, Linear>;
  observationSteps?: Step[];
}

export function project(lesson: Lesson): Problem {
  const parameters = lesson.parameters.map(p => ({
    id: p.id, label: p.label, unit: p.unit, role: p.role, domain: parameterDomain(p), value: p.given ? q(p.value) : undefined,
  }));
  return { parameters, graphAnchors:graphAnchorReadings(lesson.scene), scene: lesson.scene, question: lesson.question, eventFacts: lesson.eventFacts, observations: lesson.observations ?? [], relations: lesson.relations ?? [] };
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
    if (this.terms.size) throw new Unproved(tr('В выражении остаются неизвестные величины.', 'The expression still contains unknown quantities.'));
    return this.constant;
  }
}

export const number = (x: string | number | Rational) => new Linear(q(x));

export function rawParameter(problem: Problem, id: string): Linear {
  const parameter = problem.parameters.find(p => p.id === id);
  if (!parameter) throw new Contradiction(tr('В условии есть ссылка на удалённую величину.', 'The problem refers to a quantity that was removed.'));
  const substitution = problem.substitutions?.get(id);
  if (substitution) return substitution;
  return parameter.value === undefined ? new Linear(q(0), new Map([[id, q(1)]])) : number(parameter.value);
}

export function rawReader(problem: Problem) {
  return function read(scalar: Scalar): Linear {
    if (typeof scalar === 'string') return number(scalar);
    if ('param' in scalar) return rawParameter(problem, scalar.param);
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
        if (divisor.cmp(0) === 0) throw new Contradiction(tr('В исходном выражении знаменатель равен нулю.', 'The denominator of the original expression is zero.'));
        return left.times(q(1).div(divisor));
      }
    }
  }
}

export function reader(problem: Problem) {
  const read = rawReader(problem);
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
    return (numerator < 0n ? '−' : '') + (raw / scale).toString() + (appLocale() === 'ru' ? ',' : '.') + (raw % scale).toString().padStart(digits, '0');
  }
  return fraction;
}
export const unitName = displayQuantityUnit;

/** A unit abbreviation such as «шт.» already ends the sentence. */
export function sentence(text: string): string {
  return text.endsWith('.') ? text : text + '.';
}

export function label(expression: Linear, problem: Problem) {
  const parts = [...expression.terms].map(([id, coefficient]) => {
    const name = problem.parameters.find(p => p.id === id)?.label || id;
    return coefficient.cmp(1) === 0 ? name : format(coefficient) + ' × ' + name;
  });
  if (expression.constant.cmp(0) !== 0 || parts.length === 0) parts.push(format(expression.constant));
  return parts.join(' + ').replace(/\+ [−-]/gu, '− ');
}
