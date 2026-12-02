import { tr } from '../i18n/messages'
import { displayUnit } from '../domain/units';
import { usesPreviousWorkUnitWording } from '../domain/unitRegistry';
import type { Parameter, Scalar } from '../domain/model';
import { q, type Rational } from '../domain/rational';
import { format, number, type Linear, type Problem, rawParameter, unitName } from './facts';

type Quantity = Pick<Parameter, 'role' | 'label' | 'unit'>;
type Operation = Extract<Scalar, {op: string}>['op'];
type Text = { value: string; precedence: number; numeric?: boolean; symbolic?: boolean };
const precedence = { add: 1, sub: 1, mul: 2, div: 2 };
const signs = { add: ' + ', sub: ' − ', mul: '·', div: '/' };

// A fraction of one job stays a fraction when several performers' shares are added.
export function rateNumber(unit: string, rate: Rational): string {
  const label = displayUnit(unit,'en');
  return ['job/min', 'job/h', 'job/d'].includes(label) ? rate.toString().replace(/^-/, '−') : format(rate);
}

export function timeAtRate(amount: Rational, rate: Rational, unit: string): string {
  const divisor = rateNumber(unit, rate);
  return format(amount) + ' ÷ ' + (divisor.includes('/') ? '(' + divisor + ')' : divisor);
}

export function rateUnitInProse(unit: string, rate: Rational): string {
  const label = unitName(unit, rate);
  if (rate.denominator !== 1n && !usesPreviousWorkUnitWording()) {
    const recognized = displayUnit(unit, 'en');
    if (recognized === 'job/min') return tr('работы в минуту', label);
    if (recognized === 'job/h') return tr('работы в час', label);
    if (recognized === 'job/d') return tr('работы в день', label);
  }
  return label;
}

export function symbolFor(parameter: Quantity): string {
  const name = parameter.label.trim();
  if (/^\p{L}[\d₀-₉]*$/u.test(name)) return name;
  return parameter.role === 'duration' ? 't' : 'x';
}

export function introduce(parameter: Quantity): string {
  const symbol = symbolFor(parameter);
  const unit = parameter.unit && parameter.unit !== '1' ? unitName(parameter.unit) : '';
  if (symbol !== parameter.label.trim())
    return tr('Обозначим величину «{{0}}» через {{1}}{{2}}. ', 'Let {{1}} denote “{{0}}”{{2}}. ', parameter.label, symbol, (unit ? ' (' + unit + ')' : ''));
  return unit ? tr('Единица измерения {{0}} — {{1}}. ', 'Measure {{0}} in {{1}}. ', symbol, unit) : '';
}

function numeral(value: Rational): Text {
  const text = format(value).replace(/^-/, '−');
  return { value: text, precedence: text.includes('/') ? 2 : 3, numeric: true };
}

function join(operation: Operation, left: Text, right: Text, sign = signs[operation]): Text {
  // Put scalar factors before their expressions, also when checking the numeric substitution.
  if (operation === 'mul' && right.numeric && !left.numeric) [left, right] = [right, left];
  const level = precedence[operation];
  const group = (child: Text, rightSide: boolean) => {
    const sameLevel = child.precedence === level && rightSide && (operation === 'sub' || operation === 'div');
    return child.precedence < level || sameLevel || (rightSide && child.value.startsWith('−')) ? '(' + child.value + ')' : child.value;
  };
  return { value: group(left, false) + sign + group(right, true), precedence: level, symbolic: left.symbolic || right.symbolic };
}

function linearText(value: Linear, problem: Problem, target?: string): Text {
  let result: Text | undefined;
  for (const [id, coefficient] of value.terms) {
    const parameter = problem.parameters.find(p => p.id === id)!;
    const name: Text = { value: id === target ? symbolFor(parameter) : parameter.label, precedence: 3, symbolic: true };
    const magnitude = result ? coefficient.abs() : coefficient;
    const term = magnitude.cmp(1) === 0 ? name : join('mul', numeral(magnitude), name);
    result = result ? join(coefficient.cmp(0) < 0 ? 'sub' : 'add', result, term) : term;
  }
  if (!result) return numeral(value.constant);
  if (value.constant.cmp(0) === 0) return result;
  return join(value.constant.cmp(0) < 0 ? 'sub' : 'add', result, numeral(value.constant.abs()));
}

export function signedValue(value: Linear, problem: Problem, target?: string): string {
  return linearText(value, problem, target).value;
}

export function differenceText(left: Linear, right: Linear, problem: Problem): string {
  const first = linearText(left, problem);
  // Keep a participant's compound velocity together when comparing two rates.
  if (first.precedence === 1) first.value = '(' + first.value + ')';
  return join('sub', first, linearText(right, problem)).value;
}

export function rateSumText(rates: Linear[], problem: Problem): string {
  let total: Text | undefined;
  for (const rate of rates) {
    if (!rate.terms.size && rate.constant.cmp(0) === 0) continue;
    if (!total) total = linearText(rate, problem);
    else if (!rate.terms.size && rate.constant.cmp(0) < 0) total = join('sub', total, numeral(rate.constant.abs()));
    else total = join('add', total, linearText(rate, problem));
  }
  return total?.value ?? '0';
}

function elapsedInRateUnit(minutes: Rational, period: Rational) {
  const duration = minutes.div(period);
  const conversion = period.cmp(1) === 0 ? '' : tr('{{0}} мин = {{1}} {{2}}. ', '{{0}} min = {{1}} {{2}}. ', format(minutes), format(duration), unitName(period.cmp(60) === 0 ? 'h' : 'd'));
  return {duration, conversion};
}

/** Show the time conversion before inserting a duration into x₀ + v·Δt. */
export function intervalCalculation(initial: Linear, rate: Linear, minutes: Rational, period: Rational, problem: Problem): string {
  const {duration, conversion} = elapsedInRateUnit(minutes, period);
  const negative = !rate.terms.size && rate.constant.cmp(0) < 0;
  const magnitude = negative ? number(rate.constant.abs()) : rate;
  const factor = linearText(magnitude, problem);
  const distance = duration.cmp(1) === 0 ? factor : join('mul', factor, numeral(duration), ' × ');
  return conversion + join(negative ? 'sub' : 'add', linearText(initial, problem), distance).value;
}

export function travelText(speed: Rational, minutes: Rational, period: Rational): string {
  const {duration, conversion} = elapsedInRateUnit(minutes, period);
  return conversion + tr('Путь за это время равен ', 'The distance travelled in this interval is ') + join('mul', numeral(speed.abs()), numeral(duration), ' × ').value;
}

export function divisionText(dividend: Rational, divisor: Rational): string {
  return join('div', numeral(dividend), numeral(divisor), ' ÷ ').value;
}

export function timeToLevelText(level: Rational, offset: Rational, speed: Rational): string {
  const difference = join('sub', numeral(level), numeral(offset));
  return join('div', difference, numeral(speed), ' ÷ ').value;
}

export function expressionText(term: Scalar, problem: Problem, target?: string, denominators?: Set<string>): string {
  function render(scalar: Scalar): Text {
    if (typeof scalar === 'string') return numeral(q(scalar));
    if ('param' in scalar) return linearText(rawParameter(problem, scalar.param), problem, target);
    const left = render(scalar.left);
    const right = render(scalar.right);
    if (scalar.op === 'div' && right.symbolic) denominators?.add(right.value + ' ≠ 0');
    return join(scalar.op, left, right);
  }
  return render(term).value;
}
