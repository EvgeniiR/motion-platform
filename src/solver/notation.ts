import type { Parameter, Scalar } from '../domain/model';
import { q, type Rational } from '../domain/rational';
import { format, type Linear, type Problem, rawParameter, unitName } from './facts';

type Quantity = Pick<Parameter, 'role' | 'label' | 'unit'>;
type Operation = Extract<Scalar, {op: string}>['op'];
type Text = { value: string; precedence: number; numeric?: boolean; symbolic?: boolean };
const precedence = { add: 1, sub: 1, mul: 2, div: 2 };
const signs = { add: ' + ', sub: ' − ', mul: '·', div: '/' };

export function symbolFor(parameter: Quantity): string {
  const name = parameter.label.trim();
  if (/^\p{L}[\d₀-₉]*$/u.test(name)) return name;
  return parameter.role === 'duration' ? 't' : 'x';
}

export function introduce(parameter: Quantity): string {
  const symbol = symbolFor(parameter);
  const unit = parameter.unit && parameter.unit !== '1' ? unitName(parameter.unit) : '';
  if (symbol !== parameter.label.trim())
    return 'Обозначим величину «' + parameter.label + '» через ' + symbol + (unit ? ' (' + unit + ')' : '') + '. ';
  return unit ? 'Единица измерения ' + symbol + ' — ' + unit + '. ' : '';
}

function numeral(value: Rational): Text {
  const text = format(value).replace(/^-/, '−');
  return { value: text, precedence: text.includes('/') ? 2 : 3, numeric: true };
}

function join(operation: Operation, left: Text, right: Text): Text {
  // Put scalar factors before their expressions, also when checking the numeric substitution.
  if (operation === 'mul' && right.numeric && !left.numeric) [left, right] = [right, left];
  const level = precedence[operation];
  const group = (child: Text, rightSide: boolean) => {
    const sameLevel = child.precedence === level && rightSide && (operation === 'sub' || operation === 'div');
    return child.precedence < level || sameLevel || (rightSide && child.value.startsWith('−')) ? '(' + child.value + ')' : child.value;
  };
  return { value: group(left, false) + signs[operation] + group(right, true), precedence: level, symbolic: left.symbolic || right.symbolic };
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

