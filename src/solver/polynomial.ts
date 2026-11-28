import type { Scalar } from '../domain/model';
import { q, Rational } from '../domain/rational';
import { symbolFor } from './notation';
import { Contradiction, format, type Linear, type Problem, rawParameter, Unproved } from './facts';

// Coefficients are stored in ascending order, with no trailing zeros.
type Poly = Rational[];
const zero = q(0);
const one = q(1);
function trim(coefficients: Poly): Poly {
  while (coefficients.length && coefficients[coefficients.length - 1].cmp(0) === 0) coefficients.pop();
  return coefficients;
}
function combine(a: Poly, b: Poly, sign: number): Poly {
  return trim(Array.from({ length: Math.max(a.length, b.length) }, (_, i) =>
    (a[i] ?? zero).add((b[i] ?? zero).mul(sign))));
}
function multiply(a: Poly, b: Poly): Poly {
  if (!a.length || !b.length) return [];
  if (a.length + b.length > 34) throw new Unproved('Степень промежуточного многочлена выходит за пределы метода.');
  const product = Array<Rational>(a.length + b.length - 1).fill(zero);
  for (let i = 0; i < a.length; i++)
    for (let j = 0; j < b.length; j++) product[i + j] = product[i + j].add(a[i].mul(b[j]));
  return trim(product);
}
function divide(a: Poly, b: Poly) {
  let remainder = a;
  const quotient = Array<Rational>(Math.max(0, a.length - b.length + 1)).fill(zero);
  while (remainder.length >= b.length) {
    const offset = remainder.length - b.length;
    const coefficient = remainder[remainder.length - 1].div(b[b.length - 1]);
    quotient[offset] = coefficient;
    const next = remainder.slice();
    for (let j = 0; j < b.length; j++) next[j + offset] = next[j + offset].sub(coefficient.mul(b[j]));
    remainder = trim(next);
  }
  return { quotient: trim(quotient), remainder };
}

interface Fraction { top: Poly; bottom: Poly }
const whole = (values: Poly): Fraction => ({ top: trim(values), bottom: [one] });
function reduce(top: Poly, bottom: Poly): Fraction {
  if (!bottom.length) throw new Contradiction('В исходном равенстве знаменатель тождественно равен нулю.');
  let a = top;
  let b = bottom;
  while (b.length) {
    const remainder = divide(a, b).remainder;
    a = b;
    b = remainder;
  }
  return { top: divide(top, a).quotient, bottom: divide(bottom, a).quotient };
}
function operate(a: Fraction, op: 'add' | 'sub' | 'mul' | 'div', b: Fraction): Fraction {
  if (op === 'div') return reduce(multiply(a.top, b.bottom), multiply(a.bottom, b.top));
  if (op === 'mul') return reduce(multiply(a.top, b.top), multiply(a.bottom, b.bottom));
  return reduce(combine(multiply(a.top, b.bottom), multiply(b.top, a.bottom), op === 'add' ? 1 : -1), multiply(a.bottom, b.bottom));
}

function integerRoot(n: bigint): bigint {
  if (n < 2n) return n;
  let estimate = 1n << BigInt(Math.ceil(n.toString(2).length / 2));
  for (;;) {
    const next = (estimate + n / estimate) / 2n;
    if (next >= estimate) return estimate;
    estimate = next;
  }
}
function radical(value: Rational): Rational {
  const a = integerRoot(value.numerator);
  const b = integerRoot(value.denominator);
  if (a * a !== value.numerator || b * b !== value.denominator)
    throw new Unproved('Дискриминант имеет иррациональный квадратный корень. Этот метод проверяет только точные рациональные корни.');
  return new Rational(a, b);
}
function polynomialText(p: Poly, symbol: string): string {
  const terms: string[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const c = p[i];
    if (c.cmp(0) === 0) continue;
    const sign = c.cmp(0) < 0 ? (terms.length ? ' − ' : '−') : terms.length ? ' + ' : '';
    const magnitude = c.abs().cmp(1) === 0 && i > 0 ? '' : format(c.abs());
    terms.push(sign + magnitude + (i === 2 ? symbol + '²' : i === 1 ? symbol : ''));
  }
  return terms.join('') || '0';
}

export interface RootSet { id: string; symbol: string; roots: Rational[]; explanation: string }
export function polynomialRoots(problem: Problem, left: Scalar, right: Scalar): RootSet | undefined {
  let variable: string | undefined;
  function fromLinear(expression: Linear): Fraction {
    if (expression.terms.size === 0) return whole([expression.constant]);
    if (expression.terms.size > 1) throw new Unproved('После подстановок в нелинейном уравнении осталось несколько неизвестных.');
    const [[id, coefficient]] = expression.terms;
    if (variable && variable !== id) throw new Unproved('Этот метод приводит уравнение к одной неизвестной.');
    variable = id;
    return whole([expression.constant, coefficient]);
  }
  function parse(term: Scalar): Fraction {
    if (typeof term === 'string') return whole([q(term)]);
    if ('param' in term) return fromLinear(rawParameter(problem, term.param));
    return operate(parse(term.left), term.op, parse(term.right));
  }
  const difference = operate(parse(left), 'sub', parse(right));
  const p = difference.top;
  if (!p.length) return; // Identity at all points where both original sides exist.
  if (p.length === 1) throw new Contradiction('После упрощения получается ' + format(p[0]) + ' = 0.');
  if (p.length > 3 || !variable) throw new Unproved('После упрощения степень уравнения выше второй.');
  // Make the leading coefficient positive and reduce the equation to a monic polynomial.
  const normalized = p.map(value => value.div(p[p.length - 1]));
  const symbol = symbolFor(problem.parameters.find(p => p.id === variable)!);
  const text = polynomialText(normalized, symbol) + ' = 0.';
  if (p.length === 2) return { id: variable, symbol, roots: [normalized[0].mul(-1)], explanation: text };
  const [c, b] = normalized;
  const d = b.mul(b).sub(c.mul(4));
  const factor = (n: Rational, squared = false) => {
    const value = format(n).replace(/^-/, '−');
    return n.cmp(0) < 0 || (squared && value.includes('/')) ? '(' + value + ')' : value;
  };
  const discriminant = text + ' Дискриминант D = ' + factor(b, true) + '² − 4·' + factor(c) + ' = ' + format(d) + '.';
  if (d.cmp(0) < 0) throw new Contradiction(discriminant + ' Действительных корней нет.');
  const sqrt = radical(d);
  const x1 = b.mul(-1).add(sqrt).div(2);
  const x2 = b.mul(-1).sub(sqrt).div(2);
  const roots = x1.cmp(x2) === 0 ? [x1] : [x1, x2];
  return { id: variable, symbol, roots, explanation: discriminant + ' По формуле корней ' + symbol + ' = (' + format(b.mul(-1)) + ' ± ' + format(sqrt) + ')/2. Получаем ' + roots.map(format).join(' и ') + '.' };
}

