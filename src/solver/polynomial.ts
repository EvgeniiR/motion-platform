import { tr } from '../i18n/messages';
import type { Scalar } from '../domain/model';
import { q, Rational } from '../domain/rational';
import { expressionText, symbolFor } from './notation';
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
  if (a.length + b.length > 34) throw new Unproved(tr('Степень промежуточного многочлена выходит за пределы метода.', 'An intermediate polynomial has a higher degree than this method supports.'));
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
  if (!bottom.length) throw new Contradiction(tr('В исходном равенстве знаменатель тождественно равен нулю.', 'A denominator in the original equation is zero for every value of the unknown.'));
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
export function rationalSquareRoot(value: Rational, integerEquation?: string): Rational {
  const a = integerRoot(value.numerator);
  const b = integerRoot(value.denominator);
  if (a * a !== value.numerator || b * b !== value.denominator) {
    const reason = tr('Квадратный корень из {{0}} иррациональный.', 'The square root of {{0}} is irrational.', format(value));
    if (integerEquation)
      throw new Contradiction(integerEquation + ' ' + reason + tr(' Оба корня уравнения иррациональны, а по условию требуется целое значение.', ' Both roots are irrational, but the problem requires an integer.'));
    throw new Unproved(reason + tr(' Этот метод проверяет только точные рациональные корни.', ' This method checks only exact rational roots.'));
  }
  return new Rational(a, b);
}
function polynomialText(p: Poly, symbol: string, ascending = false): string {
  const terms: string[] = [];
  const powers = p.map((_, i) => i);
  for (const i of ascending ? powers : powers.reverse()) {
    const c = p[i];
    if (c.cmp(0) === 0) continue;
    const sign = c.cmp(0) < 0 ? (terms.length ? ' − ' : '−') : terms.length ? ' + ' : '';
    const coefficient = format(c.abs());
    const magnitude = i === 0 ? coefficient : c.abs().cmp(1) === 0 ? ''
      : coefficient.includes('/') ? '(' + coefficient + ')·' : coefficient;
    terms.push(sign + magnitude + (i === 2 ? symbol + '²' : i === 1 ? symbol : ''));
  }
  return terms.join('') || '0';
}

type Quotient = Extract<Scalar, {op: string}> & {op:'div'};
const isQuotient = (s: Scalar): s is Quotient => typeof s === 'object' && 'op' in s && s.op === 'div';
const productOf = (left: Scalar, right: Scalar): Scalar => ({op:'mul',left,right});

// Keep both linear denominator factors visible before expanding the products.
function clearTwoFractions(left: Scalar, right: Scalar, parse: (s: Scalar) => Fraction,
  problem: Problem, variable: string, symbol: string): Pick<RootSet,'clearing'|'commonDenominator'> {
  function coefficients(s: Scalar) {
    const {top, bottom} = parse(s);
    return bottom.length === 1 ? top.map(c => c.div(bottom[0])) : [];
  }
  for (const [sum, total] of [[left, right], [right, left]]) {
    if (typeof sum === 'string' || !('op' in sum) || (sum.op !== 'add' && sum.op !== 'sub')) continue;
    const a = sum.left, b = sum.right;
    if (!isQuotient(a) || !isQuotient(b)) continue;
    const n = coefficients(a.left), m = coefficients(b.left), t = coefficients(total);
    const l = coefficients(a.right), r = coefficients(b.right);
    if (n.length !== 1 || m.length !== 1 || t.length !== 1 || l.length !== 2 || r.length !== 2) continue;
    const cross: Scalar = {op:sum.op, left:productOf(a.left,b.right), right:productOf(b.left,a.right)};
    const product = multiply(l, r);
    const expandedLeft = combine(multiply(n, r), multiply(m, l), sum.op === 'add' ? 1 : -1);
    return {clearing:expressionText(cross, problem, variable) + ' = ' + format(t[0]) + '·(' + polynomialText(product, symbol, true)
      + tr('). После раскрытия скобок ', '). Expanding the brackets gives ') + polynomialText(expandedLeft, symbol, true) + ' = '
      + polynomialText(multiply(t, product), symbol, true) + '. '};
  }

  // T₁ + A/L₁ = T₂ + B/L₂, with a departure offset on either side.
  function shiftedFraction(term: Scalar) {
    if (isQuotient(term)) return {fraction:term,offset:zero};
    if (typeof term !== 'object' || !('op' in term) || term.op !== 'add') return;
    for (const [fraction, offset] of [[term.left,term.right],[term.right,term.left]]) {
      if (!isQuotient(fraction)) continue;
      const [time, ...higher] = coefficients(offset);
      if (time && !higher.length && time.cmp(0) > 0) return {fraction,offset:time};
    }
  }
  const a = shiftedFraction(left), b = shiftedFraction(right);
  if (!a || !b || coefficients(a.fraction.left).length !== 1 || coefficients(b.fraction.left).length !== 1 ||
      coefficients(a.fraction.right).length !== 2 || coefficients(b.fraction.right).length !== 2) return {};
  const denominator = productOf(a.fraction.right,b.fraction.right);
  function clear({fraction,offset}: {fraction:Quotient; offset:Rational}, other: Quotient) {
    const scaled = productOf(fraction.left,other.right);
    if (offset.cmp(0) === 0) return scaled;
    return {op:'add',left:offset.cmp(1) === 0 ? denominator : productOf(offset.toString(),denominator),right:scaled} satisfies Scalar;
  }
  const show = (s: Scalar) => expressionText(s,problem,variable);
  return {commonDenominator:show(denominator),clearing:show(clear(a,b.fraction)) + ' = ' + show(clear(b,a.fraction)) + '. '};
}

export interface RootSet { id: string; symbol: string; roots: Rational[]; explanation: string; square?: Rational; clearing?: string; commonDenominator?: string; expandedEquation?: string }

/** Primitive integer factors for the quadratic with these two exact roots. */
export function factoredQuadratic({roots,symbol}: RootSet): string | undefined {
  if (roots.length !== 2) return
  const factors = roots.map(root => {
    const coefficient = root.denominator === 1n ? '' : String(root.denominator)
    if (!root.numerator) return '(' + coefficient + symbol + ')'
    const sign = root.numerator > 0n ? ' − ' : ' + '
    return '(' + coefficient + symbol + sign + String(root.abs().numerator) + ')'
  })
  return factors.join('') + ' = 0'
}

export function polynomialRoots(problem: Problem, left: Scalar, right: Scalar): RootSet | undefined {
  let variable: string | undefined;
  function fromLinear(expression: Linear): Fraction {
    if (expression.terms.size === 0) return whole([expression.constant]);
    if (expression.terms.size > 1) throw new Unproved(tr('После подстановок в нелинейном уравнении осталось несколько неизвестных.', 'After substitution, the nonlinear equation still contains more than one unknown.'));
    const [[id, coefficient]] = expression.terms;
    if (variable && variable !== id) throw new Unproved(tr('Этот метод приводит уравнение к одной неизвестной.', 'This method requires an equation in one unknown.'));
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
  if (p.length === 1) throw new Contradiction(tr('После упрощения получается {{0}} = 0.', 'Simplifying gives {{0}} = 0.', format(p[0])));
  if (p.length > 3 || !variable) throw new Unproved(tr('После упрощения степень уравнения выше второй.', 'The simplified equation has degree greater than two.'));
  // Make the leading coefficient positive and reduce the equation to a monic polynomial.
  const normalized = p.map(value => value.div(p[p.length - 1]));
  const parameter = problem.parameters.find(p => p.id === variable)!;
  const symbol = symbolFor(parameter);
  const text = polynomialText(normalized, symbol) + ' = 0.';
  if (p.length === 2) return { id: variable, symbol, roots: [normalized[0].mul(-1)], explanation: text };
  if (normalized[1].cmp(0) === 0) {
    const square = normalized[0].mul(-1);
    const equation = symbol + '² = ' + format(square) + '.';
    if (square.cmp(0) < 0) throw new Contradiction(equation + tr(' Квадрат действительного числа неотрицателен. Действительных корней нет.', ' The square of a real number is nonnegative, so there are no real roots.'));
    const root = rationalSquareRoot(square, parameter.domain?.integer ? equation : undefined);
    const roots = root.cmp(0) === 0 ? [root] : [root, root.mul(-1)];
    const explanation = equation + ' ' + symbol + (roots.length === 1 ? ' = 0.' : ' = ±√(' + format(square) + ') = ±' + format(root) + '.');
    return {id:variable, symbol, roots, explanation, square, ...clearTwoFractions(left, right, parse, problem, variable, symbol)};
  }
  // Multiplying the monic equation by the LCM of the denominators gives
  // primitive whole-number coefficients for the classroom calculation.
  const common = normalized.reduce((multiple, value) =>
    multiple * new Rational(multiple, value.denominator).denominator, 1n);
  const coefficients = normalized.map(value => value.mul(new Rational(common)));
  const [c, b, a] = coefficients;
  const expandedEquation = polynomialText(coefficients, symbol) + ' = 0';
  const integerEquation = expandedEquation + '.';
  const d = b.mul(b).sub(a.mul(c).mul(4));
  const factor = (n: Rational, squared = false) => {
    const value = format(n).replace(/^-/, '−');
    return n.cmp(0) < 0 || (squared && value.includes('/')) ? '(' + value + ')' : value;
  };
  const discriminant = integerEquation + tr(' Дискриминант D = ', ' The discriminant is D = ') + factor(b, true) + '² − 4·' + (a.cmp(1) === 0 ? '' : factor(a) + '·') + factor(c) + ' = ' + format(d) + '.';
  if (d.cmp(0) < 0) throw new Contradiction(discriminant + tr(' Действительных корней нет.', ' There are no real roots.'));
  // On [0,∞), x² + bx + c is strictly positive when b >= 0 and c > 0.
  // Decide this contradiction even if its two formal roots need a radical.
  if (parameter.domain?.min !== undefined && q(parameter.domain.min).cmp(0) >= 0 && b.cmp(0) >= 0 && c.cmp(0) > 0)
    throw new Contradiction(integerEquation + tr(' Величина «{{0}}» неотрицательна. При таком значении левая часть строго положительна, поэтому допустимых корней нет.',
      ' The quantity “{{0}}” is nonnegative. Throughout this range the left-hand side is positive, so no root satisfies the conditions.', parameter.label));
  const sqrt = rationalSquareRoot(d, parameter.domain?.integer ? discriminant : undefined);
  const divisor = a.mul(2);
  const x1 = b.mul(-1).add(sqrt).div(divisor);
  const x2 = b.mul(-1).sub(sqrt).div(divisor);
  const roots = x1.cmp(x2) === 0 ? [x1] : [x1, x2];
  const values = roots.map(value => format(value).replace(/^-/, '−')).join(tr(' и ', ' and '));
  return { id: variable, symbol, roots, expandedEquation, ...clearTwoFractions(left,right,parse,problem,variable,symbol), explanation: discriminant + tr(' По формуле корней {{0}} = ({{1}} ± {{2}})/{{4}}. Получаем {{3}}.',
    ' The quadratic formula gives {{0}} = ({{1}} ± {{2}})/{{4}}, so the possible values are {{3}}.', symbol, format(b.mul(-1)).replace(/^-/, '−'), format(sqrt), values, format(divisor)) };
}
