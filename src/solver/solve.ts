import { tr } from '../i18n/messages'
import { exerciseDerivation } from './exerciseDerivation';
import { checkShortestRingDistances } from './shortestRingDistances';
import { validateExperimentInteractions } from '../domain/experimentInteractions';
import { shortProof } from './shortProof';
import type { Lesson } from '../domain/model';
import { describeDomainError, DomainError } from '../domain/validation';
import { solveRepeatRoute } from './repeatRoute';
import { solveWorkComparison } from './workComparison';
import { graphSpeedAnswer, localGraphAnswer } from './graphProof';
import { statedMeasurementEnds } from './eventChecks';
import { assignments, checkedInstance } from './instances';
import { answer, finiteStockTargetAnswer, parameterAnswer } from './answers';
import { Contradiction, format, type CaseBinding, type Problem, project, type Solution, type Step, unitName, Unproved } from './facts';
import { scaledRouteAverage } from './scaledRouteAverage';
import { symbolFor } from './notation';
import { q } from '../domain/rational';
import { velocitySceneUnits } from '../domain/velocityScene';
import { velocityGraphAnswer } from './velocityGraphArea';
import { provenCase } from './provenCase';
import { encounterParameterEvidence } from './encounterParameter';
import { commonEvidence } from './evidence';
import { premises } from './intervals';
import { bindCandidate, reduceGivens } from './relations';

export type { Solution, Step } from './facts';

function prove(problem: Problem): Solution {
  const graphArea = velocityGraphAnswer(problem);
  if (graphArea) return graphArea;
  if (problem.question.kind === 'graphSpeed') return graphSpeedAnswer(problem, problem.question);
  if (problem.question.kind === 'parameter') return parameterAnswer(problem, problem.question);
  try {
    return answer(problem, premises(problem));
  } catch (error) {
    if (error instanceof Unproved) {
      const direct = finiteStockTargetAnswer(problem) ?? scaledRouteAverage(problem) ?? localGraphAnswer(problem);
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
    return { status: 'inconsistent', answer: tr('В исходных данных есть противоречие.', 'The givens contradict one another.'), steps: [{
      title: tr('Проверяем условие', 'Check the givens'), body: error instanceof Contradiction ? error.message : describeDomainError(error),
    }] };
  return { status: 'unsupported', answer: tr('Получить ответ автоматически не удалось.', 'The solver could not find a solution.'), steps: [{
    title: tr('Почему расчёт остановился', 'Why the calculation stopped'), body: error instanceof Unproved ? error.message : tr('Не удалось проверить решение точно.', 'The solver could not verify the solution exactly.'),
  }] };
}
interface Witness { result: Solution; conditions: string }
function different(a: Solution, b: Solution): boolean {
  return a.status !== b.status || (a.status === 'solved' && a.answerKey !== b.answerKey);
}
function compare(a: Witness, b: Witness): Solution {
  return { status: 'underdetermined', answer: tr('По указанным данным ответ неоднозначен.', 'The givens allow more than one answer.'), steps: [a, b].map((witness, i) => ({
    title: tr('Пример подстановки {{0}}', 'Example {{0}}', i + 1), body: tr('{{0}}. Получаем {{1}}.', '{{0}}. This gives {{1}}.', witness.conditions, witness.result.answer.replace(/\.$/, '')),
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
  return diagnose(limitation ?? new Unproved(tr('Не удалось установить, какие ответы удовлетворяют всем условиям задачи.', 'The solver could not establish which answers satisfy all the givens.')));
}

function branch(problem: Problem, path: CaseBinding[] = []): Solution {
  try {
    const reduced = reduceGivens(problem);
    const { roots } = reduced;
    if (!roots) return family(reduced.problem, reduced.limitation);
    if (path.length >= 5) throw new Unproved(tr('Нужно перебрать больше сочетаний корней, чем поддерживает этот метод.', 'There are too many combinations of roots for this method.'));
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
        steps.push({ title: tr('Исключаем корень {{0}}', 'Reject the root {{0}}', format(root)),
          body: result.steps.flatMap(step => step.model?.followup ? [step.body, step.model.followup] : [step.body]).join(' ') });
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
        const body = witness.conditions + '.' + (asksRoot ? '' : tr(' Получаем {{0}}.', ' This gives {{0}}.', witness.result.answer.replace(/\.$/, '')));
        steps.push({title:tr('Допустимый вариант {{0}}', 'Possible case {{0}}', i + 1), body, provenCase:detail});
      }
      const answers = viable.map(w => w.result.answer.replace(/\.$/, '')).join(tr(' и ', ' and '));
      return {status:'underdetermined', answer:tr('Ответ неоднозначен. Возможны {{0}}.', 'There is more than one answer. Possible answers are {{0}}.', answers), steps};
    }
    if (uncertain) return { ...uncertain, steps: [...steps, ...uncertain.steps] };
    if (!viable.length) return { status: 'inconsistent', answer: tr('Ни один корень не удовлетворяет исходным данным.', 'None of the roots satisfies the original givens.'), steps };
    // Equal answers can come from different trajectories. Intermediate cue
    // times describe the scene only when the branches share the proved figure.
    const {evidence: firstFigure, moment, ...answer} = viable[0].result;
    const evidence = viable.length === 1 ? firstFigure : commonEvidence(viable.map(w => w.result.evidence));
    const commonMoment = moment && viable.every(w => JSON.stringify(w.result.moment) === JSON.stringify(moment));
    for (const witness of viable) {
      if (viable.length > 1) steps.push({title:tr('Проверяем допустимый корень', 'Check an admissible root'), body:witness.conditions + '.',
        provenCase:provenCase(reduceGivens(witness.problem).problem, witness.path, witness.conditions)});
      const question = problem.question;
      const answerInCheck = viable.length === 1 && question.kind === 'parameter' &&
        witness.result.status === 'solved' && witness.path.some(binding => binding.parameterId === question.paramId && binding.value === witness.result.answerKey) &&
        witness.result.steps[0]?.role !== 'requestedParameter';
      for (const [index, source] of witness.result.steps.entries()) {
        if (answerInCheck && source.role === 'requestedParameter' && !source.moment) continue;
        const step = viable.length === 1 && index === 0 && source.role !== 'requestedParameter'
          ? {...source, body:tr('Подставим {{0}}. {{1}}', 'Substitute {{0}}. {{1}}', witness.conditions, source.body)} : source;
        const {moment:cue, ...text} = viable.length === 1 || !step.model ? step : {
          ...step, model:{...step.model, rows:step.model.rows.map(({moment: unused, ...row}) => row)},
        };
        const shared = viable.length === 1 || !cue ||
          (commonMoment && cue.minutes === moment.minutes && cue.markId === moment.markId && cue.caption === moment.caption) ||
          (evidence && viable.every(w => w.result.steps.some(s => JSON.stringify(s.moment) === JSON.stringify(cue))));
        steps.push(shared && cue ? {...text, moment:cue} : text);
      }
    }
    return {...answer, steps, ...(evidence && {evidence}), ...(commonMoment && {moment})};
  } catch (error) {
    return diagnose(error);
  }
}

export function solve(lesson: Lesson): Solution {
  try {
    validateExperimentInteractions(lesson);
    checkShortestRingDistances(lesson);
    if (lesson.scene.repeatRoute) return solveRepeatRoute(lesson);
    if (lesson.workComparison) return solveWorkComparison(lesson);
    if (velocitySceneUnits(lesson.scene) && !['speedProfile','distance','averageSpeed','parameter','custom'].includes(lesson.question.kind))
      throw new Unproved(tr('Для этой сцены задайте вопрос о графике скорости или авторский вопрос.',
        'Choose a speed graph question or write a custom question for this scene.'));
    const problem = project(lesson);
    if (problem.parameters.every(p => p.value !== undefined)) {
      const result = evaluate(problem);
      const environment = problem.scene.environment;
      return environment === 'road' || environment === 'ring' || environment === 'river' || environment === 'lake'
        ? shortProof(problem, result) : result;
    }
    const result = branch(problem);
    // A local graph answer can be independent of which prior inverse root is
    // admissible. Show its direct derivation after existence has been checked.
    const direct = result.status === 'solved' ? localGraphAnswer(problem) : undefined;
    const worked = direct && direct.answerKey === result.answerKey ? {...result, ...direct} : shortProof(problem, result);
    const explained = exerciseDerivation(lesson, worked);
    const evidence = explained.status === 'solved' && !explained.evidence && encounterParameterEvidence(problem, explained);
    return evidence ? {...explained, evidence} : explained;
  } catch (error) {
    return diagnose(error);
  }
}
