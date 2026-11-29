import { isCyclic, type Lesson } from '../domain/model';
import { isMeasuredTrain } from '../domain/train';
import { q } from '../domain/rational';
import { displayUnit } from '../domain/units';
import type { SceneResolution } from '../solver/sceneInference';
import { chartScale } from '../timeline/chart';
import { notebookId, parseCoordinate, type Axis, type GraphPoint, type NotebookGraph, type NotebookStep, type PredictionBounds, type PredictionQuantity } from './model';

export interface PredictionSeed {
  quantity: PredictionQuantity;
  yAxis: Axis;
  duration: string;
  statedValues: string[];
}

export function newPrediction(seed: PredictionSeed): Extract<NotebookStep, {kind:'graph'}> {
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
      xAxis:{label:'Время', unit:'мин'}, yAxis:seed.yAxis, connect:true, points:[],
      prediction: {quantity:seed.quantity, bounds:{xMax:seed.duration, yMin:scale.min.toString(), yMax:scale.max.toString()}},
    },
  };
}

export function predictionHeading(graph: NotebookGraph, lesson: Lesson) {
  const source = graph.prediction?.quantity;
  if (!source) return;
  const {environment, actors, independentStocks} = lesson.scene;
  const actor = 'actorId' in source ? actors.find(entry => entry.id === source.actorId) : undefined;

  function metric() {
    if (source?.kind === 'distance') return 'пути';
    if (source?.kind === 'leftEnd') return 'координаты левого конца поезда';
    if (source?.kind === 'stock' || independentStocks) return environment === 'work' ? 'выполненной работы' : 'объёма';
    if (isMeasuredTrain(environment, actor)) return 'координаты правого конца поезда';
    return isCyclic(environment) ? 'развёрнутой координаты' : 'координаты';
  }

  const label = 'Прогноз ' + metric() + (actor ? ' · ' + actor.name : '');
  const legacyLabel = 'Прогноз · ' + (actor?.name ?? graph.yAxis.label);
  const caption = graph.caption.trim() && graph.caption !== legacyLabel && graph.caption !== label
    ? graph.caption : undefined;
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
      displayUnit(lesson.scene.unit) !== graph.yAxis.unit) return;
  const { simulation } = proof;
  if (simulation.graphBreaks?.size) return;
  const { quantity } = prediction;
  const end = q(lesson.scene.duration);
  const duration = end.cmp(simulation.duration) < 0 ? end : simulation.duration;
  const times = [...simulation.knots.filter(time => time.cmp(duration) < 0), duration];
  const points: GraphPoint[] = [];
  for (const time of times) {
    const frame = simulation.stateAt(time);
    const value = quantity.kind === 'stock' ? frame.stock : frame.actors.find(actor => actor.id === quantity.actorId)?.[quantity.kind];
    if (value === undefined) return;
    points.push({id:time.toString(), x:time.toString(), y:value.toString()});
  }
  return points;
}
