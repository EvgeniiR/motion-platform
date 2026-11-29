import { validateExperimentInteractions } from '../domain/experimentInteractions';
import { shortProof } from './shortProof';
import type { Lesson } from '../domain/model';
import { describeDomainError, DomainError } from '../domain/validation';
import { solveRepeatRoute } from './repeatRoute';
import { solveWorkComparison } from './workComparison';
import { graphSpeedAnswer, localGraphAnswer } from './graphProof';
import { statedMeasurementEnds } from './eventChecks';
import { assignments, checkedInstance } from './instances';
import { answer, parameterAnswer } from './answers';
import { Contradiction, format, type CaseBinding, type Problem, project, type Solution, type Step, unitName, Unproved } from './facts';
import { scaledRouteAverage } from './scaledRouteAverage';
import { symbolFor } from './notation';
import { q } from '../domain/rational';
import { provenCase } from './provenCase';
import { premises } from './intervals';
import { bindCandidate, reduceGivens } from './relations';

export type { Solution, Step } from './facts';

function prove(problem: Problem): Solution {
  if (problem.question.kind === 'graphSpeed') return graphSpeedAnswer(problem, problem.question);
  if (problem.question.kind === 'parameter') return parameterAnswer(problem, problem.question);
  try {
    return answer(problem, premises(problem));
  } catch (error) {
    if (error instanceof Unproved) {
      const direct = scaledRouteAverage(problem) ?? localGraphAnswer(problem);
      if (direct) return direct;
    }
    throw error;
  }
}

function evaluate(problem: Problem, instance = checkedInstance(problem)): Solution {
  const { checks, reduced, proof } = instance;
  const result = answer(reduced, proof);
  return { ...result, steps: [...(reduced.observationSteps ?? []), ...checks, ...result.steps] };
}

function diagnose(error: unknown): Solution {
  if (error instanceof Contradiction || error instanceof DomainError || error instanceof RangeError || error instanceof TypeError)
    return { status: 'inconsistent', answer: 'В исходных данных есть противоречие.', steps: [{
      title: 'Проверяем условие', body: error instanceof Contradiction ? error.message : describeDomainError(error),
    }] };
  return { status: 'unsupported', answer: 'Автоматический разбор пока не найден.', steps: [{
    title: 'Граница метода', body: error instanceof Unproved ? error.message : 'Не удалось проверить решение точно.',
  }] };
}
interface Witness { result: Solution; conditions: string }
function different(a: Solution, b: Solution): boolean {
  return a.status !== b.status || (a.status === 'solved' && a.answer !== b.answer);
}
function compare(a: Witness, b: Witness): Solution {
  return { status: 'underdetermined', answer: 'По указанным данным ответ неоднозначен.', steps: [a, b].map((witness, i) => ({
    title: 'Пример подстановки ' + (i + 1), body: witness.conditions + '. Получаем ' + witness.result.answer.replace(/\.$/, '') + '.',
  })) };
}

function family(problem: Problem, limitation?: Unproved): Solution {
  const derivation = problem.observationSteps ?? [];
  const unknown = problem.parameters.filter(p => p.value === undefined);
  const fullyBound = unknown.every(p => problem.substitutions?.has(p.id));
  let universal: Solution | undefined;
  try {
    universal = prove(problem);
  } catch (error) {
    if (!(error instanceof Unproved)) throw error;
    limitation ??= error;
  }
  let first: Witness | undefined;
  for (const instance of assignments(problem)) {
    let result: Solution;
    let verified: ReturnType<typeof checkedInstance>;
    try {
      verified = checkedInstance(instance);
      result = evaluate(instance, verified);
    } catch (error) {
      if (fullyBound || (error instanceof DomainError && ['shape', 'unit', 'duplicate', 'reference'].includes(error.code))) throw error;
      if (error instanceof DomainError || error instanceof Contradiction || error instanceof Unproved
        || error instanceof RangeError || error instanceof TypeError) continue;
      throw error;
    }
    // The universal derivation holds on a superset. An admissible witness proves existence.
    if (fullyBound) {
      if (!universal) return { ...result, steps: [...derivation, ...result.steps] };
      return { ...universal, steps: [...derivation, ...verified.checks, ...universal.steps] };
    }
    if (universal) return { ...universal, steps: [...derivation, ...statedMeasurementEnds(problem), ...universal.steps] };
    const conditions = instance.parameters.filter(p => unknown.some(u => u.id === p.id)).map(p =>
      p.label + ' = ' + format(p.value!) + (p.unit ? ' ' + unitName(p.unit) : '')).join(', ');
    const witness = { result, conditions };
    if (!first) first = witness;
    else if (different(first.result, result)) return compare(first, witness);
  }
  return diagnose(limitation ?? new Unproved('Не удалось доказать существование и единственность ответа из указанных данных.'));
}

function branch(problem: Problem, path: CaseBinding[] = []): Solution {
  try {
    const reduced = reduceGivens(problem);
    const { roots } = reduced;
    if (!roots) return family(reduced.problem, reduced.limitation);
    if (path.length >= 5) throw new Unproved('Нужно перебрать больше сочетаний корней, чем поддерживает этот метод.');
    const steps = [...(reduced.problem.observationSteps ?? [])];
    const viable: (Witness & {problem: Problem; path: CaseBinding[]})[] = [];
    let uncertain: Solution | undefined;
    for (const root of roots.roots) {
      const candidate = bindCandidate(reduced.problem, roots.id, root);
      const bindings = [...path, {parameterId:roots.id, value:root.toString()}];
      const result = branch({...candidate, equationVariable:{id:roots.id, symbol:roots.symbol}}, bindings);
      const assignment = bindings.map(({parameterId, value}) => {
        const parameter = problem.parameters.find(p => p.id === parameterId)!;
        const symbol = bindings.length === 1 ? roots.symbol : parameter.label || symbolFor(parameter);
        const unit = parameter.unit && parameter.unit !== '1' ? ' ' + unitName(parameter.unit) : '';
        return symbol + ' = ' + format(q(value)) + unit;
      }).join(', ');
      if (result.status === 'inconsistent') {
        steps.push({ title: 'Исключаем корень ' + format(root), body: result.steps.map(step => step.body).join(' ') });
      } else if (result.status === 'unsupported') {
        uncertain = result;
      } else if (result.status === 'underdetermined') {
        return { ...result, steps: [...steps, ...result.steps] };
      } else {
        viable.push({ result, conditions: assignment, problem:candidate, path:bindings });
      }
    }
    if (viable.length > 1 && different(viable[0].result, viable[1].result)) {
      for (const [i, witness] of viable.entries()) {
        const detail = provenCase(reduceGivens(witness.problem).problem, witness.path, witness.conditions);
        const asksRoot = problem.question.kind === 'parameter' && problem.question.paramId === roots.id;
        const body = witness.conditions + '.' + (asksRoot ? '' : ' Получаем ' + witness.result.answer.replace(/\.$/, '') + '.');
        steps.push({title:'Допустимый вариант ' + (i + 1), body, provenCase:detail});
      }
      const answers = viable.map(w => w.result.answer.replace(/\.$/, '')).join(' и ');
      return {status:'underdetermined', answer:'Ответ неоднозначен. Возможны ' + answers + '.', steps};
    }
    if (uncertain) return { ...uncertain, steps: [...steps, ...uncertain.steps] };
    if (!viable.length) return { status: 'inconsistent', answer: 'Ни один корень не удовлетворяет исходным данным.', steps };
    // Equal answers can come from different trajectories. Intermediate cue
    // times describe the scene only when the branches share the proved figure.
    const {evidence, moment, ...answer} = viable[0].result;
    const commonFigure = evidence && viable.every(w => JSON.stringify(w.result.evidence) === JSON.stringify(evidence));
    const commonMoment = moment && viable.every(w => JSON.stringify(w.result.moment) === JSON.stringify(moment));
    for (const witness of viable) {
      if (viable.length > 1) steps.push({title:'Проверяем допустимый корень', body:witness.conditions + '.',
        provenCase:provenCase(reduceGivens(witness.problem).problem, witness.path, witness.conditions)});
      for (const [index, source] of witness.result.steps.entries()) {
        const step = viable.length === 1 && index === 0 && source.title !== 'Искомая величина'
          ? {...source, body:'Подставим ' + witness.conditions + '. ' + source.body} : source;
        const {moment:cue, ...text} = step;
        const shared = viable.length === 1 || !cue ||
          (commonMoment && cue.minutes === moment.minutes && cue.markId === moment.markId && cue.caption === moment.caption) ||
          (commonFigure && viable.every(w => w.result.steps.some(s => JSON.stringify(s.moment) === JSON.stringify(cue))));
        steps.push(shared ? step : text);
      }
    }
    return {...answer, steps, ...(commonFigure && {evidence}), ...(commonMoment && {moment})};
  } catch (error) {
    return diagnose(error);
  }
}

export function solve(lesson: Lesson): Solution {
  try {
    validateExperimentInteractions(lesson);
    if (lesson.scene.repeatRoute) return solveRepeatRoute(lesson);
    if (lesson.workComparison) return solveWorkComparison(lesson);
    const problem = project(lesson);
    if (problem.parameters.every(p => p.value !== undefined)) return evaluate(problem);
    const result = branch(problem);
    // A local graph answer can be independent of which prior inverse root is
    // admissible. Show its direct derivation after existence has been checked.
    const direct = result.status === 'solved' ? localGraphAnswer(problem) : undefined;
    return direct && direct.answer === result.answer ? {...result, ...direct} : shortProof(problem, result);
  } catch (error) {
    return diagnose(error);
  }
}
