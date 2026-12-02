import { isCyclic, type Lesson } from '../domain/model';
import { tr } from '../i18n/messages';
import { displayLesson } from '../content/builtinLocale';
import { appLocale } from '../i18n/locale';
import { isMeasuredTrain } from '../domain/train';
import { q } from '../domain/rational';
import { velocitySceneUnits } from '../domain/velocityScene';
import { displayUnit } from '../domain/units';
import type { SceneResolution } from '../solver/sceneInference';
import { meetingPlanEnds } from '../solver/meetingPlans';
import { timeInUnit } from '../timeline/labels';
import { chartScale } from '../timeline/chart';
import { notebookId, parseCoordinate, type Axis, type GraphPoint, type NotebookGraph, type NotebookStep, type PredictionBounds, type PredictionQuantity } from './model';

export interface PredictionSeed {
  quantity: PredictionQuantity;
  yAxis: Axis;
  duration: string;
  statedValues: string[];
}

export function newPrediction(seed: PredictionSeed, timeUnit: 'd' | 'min' = 'min'): Extract<NotebookStep, {kind:'graph'}> {
  const values = seed.statedValues.flatMap(text => {
    const value = parseCoordinate(text);
    return value ? [value] : [];
  });
  const visibleSpan = values.some(value => value.cmp(0) !== 0);
  const scale = chartScale(visibleSpan ? values : [q(10)]);
  return {
    kind:'graph' as const, id:notebookId(), text:'',
    graph: {
      caption:'',
      xAxis:{label:'Время', unit:displayUnit(timeUnit, 'ru')}, yAxis:seed.yAxis, connect:true, points:[],
      prediction: {
        quantity:seed.quantity, ...(timeUnit === 'd' && {timeUnit}),
        bounds:{xMax:timeInUnit(q(seed.duration), timeUnit).toString(), yMin:scale.min.toString(), yMax:scale.max.toString()},
      },
    },
  };
}

function predictionMetric(source: PredictionQuantity, {scene}: Lesson): [ru: string, en: string] {
  const actor = 'actorId' in source ? scene.actors.find(entry => entry.id === source.actorId) : undefined;
  if (source.kind === 'position' && velocitySceneUnits(scene)) return ['скорости', 'Velocity'];
  if (source.kind === 'distance') return ['пути', 'Distance traveled'];
  if (source.kind === 'leftEnd') return ['координаты левого конца поезда', 'Position of the left end of the train'];
  if (source.kind === 'stock' || scene.independentStocks) return scene.environment === 'work'
    ? ['выполненной работы', 'Work completed'] : ['объёма', 'Water volume'];
  if (isMeasuredTrain(scene.environment, actor)) return ['координаты правого конца поезда', 'Position of the right end of the train'];
  return isCyclic(scene.environment) ? ['развёрнутой координаты', 'Unwrapped position'] : ['координаты', 'Position'];
}

export function predictionAxes(graph: NotebookGraph, lesson: Lesson) {
  if (!graph.prediction || appLocale() === 'ru') {
    // Russian editions before the language picker already stored the chart's Russian axis label.
    return graph;
  }
  const [, label] = predictionMetric(graph.prediction.quantity, lesson);
  return {
    xAxis: {label:'Time', unit:displayUnit(graph.xAxis.unit, 'en')},
    yAxis: {label, unit:displayUnit(graph.yAxis.unit, 'en')},
  };
}

export function predictionHeading(graph: NotebookGraph, lesson: Lesson) {
  const source = graph.prediction?.quantity;
  if (!source) return;
  const shown = displayLesson(lesson);
  const actorId = 'actorId' in source ? source.actorId : undefined;
  const actor = shown.scene.actors.find(entry => entry.id === actorId);
  const [ru, en] = predictionMetric(source, lesson);
  const label = tr('Прогноз {{0}}', 'Prediction: {{1}}', ru, en) + (actor ? ' · ' + actor.name : '');
  const originalName = lesson.scene.actors.find(entry => entry.id === actorId)?.name;
  const historicalLabels = [
    'Прогноз · ' + (originalName ?? graph.yAxis.label),
    'Прогноз ' + ru + (originalName ? ' · ' + originalName : ''),
  ];
  const caption = graph.caption.trim() && !historicalLabels.includes(graph.caption) ? graph.caption : undefined;
  return {label, caption};
}

export function expandPredictionY(bounds: PredictionBounds, points: readonly GraphPoint[]): PredictionBounds {
  let low = q(bounds.yMin), high = q(bounds.yMax);
  for (const point of points) {
    const value = parseCoordinate(point.y);
    if (!value || !parseCoordinate(point.x)) continue;
    if (value.cmp(low) < 0) low = value;
    if (value.cmp(high) > 0) high = value;
  }
  const span = high.sub(low);
  if (low.cmp(0) < 0) low = low.sub(span.div(2));
  return {...bounds,yMin:low.toString(),yMax:high.add(span).toString()};
}

export function comparePrediction(graph: NotebookGraph, lesson: Lesson, proof: SceneResolution): GraphPoint[] | undefined {
  const prediction = graph.prediction;
  if (!prediction || proof.kind !== 'absolute' || lesson.workComparison || lesson.scene.repeatRoute ||
      displayUnit(lesson.scene.unit, 'ru') !== displayUnit(graph.yAxis.unit, 'ru')) return;
  const { simulation } = proof;
  if (simulation.graphBreaks?.size) return;
  const { quantity } = prediction;
  if (quantity.kind === 'distance' && velocitySceneUnits(lesson.scene)) return;
  const end = q(lesson.scene.duration);
  const plannedEnd = quantity.kind === 'stock' ? undefined : meetingPlanEnds(lesson, simulation).get(quantity.actorId)?.time;
  const duration = [simulation.duration, end, ...(plannedEnd ? [plannedEnd] : [])]
    .reduce((earliest, time) => earliest.cmp(time) <= 0 ? earliest : time);
  const times = [...simulation.knots.filter(time => time.cmp(duration) < 0), duration];
  const points: GraphPoint[] = [];
  for (const time of times) {
    const frame = simulation.stateAt(time);
    const value = quantity.kind === 'stock' ? frame.stock : frame.actors.find(actor => actor.id === quantity.actorId)?.[quantity.kind];
    if (value === undefined) return;
    points.push({id:time.toString(), x:timeInUnit(time, prediction.timeUnit ?? 'min').toString(), y:value.toString()});
  }
  return points;
}
