import type { Lesson } from '../domain/model';
import { q } from '../domain/rational';
import { displayUnit } from '../domain/units';
import type { SceneResolution } from '../solver/sceneInference';
import { chartScale } from '../timeline/chart';
import { notebookId, parseCoordinate, type Axis, type GraphPoint, type NotebookGraph, type NotebookStep, type PredictionQuantity } from './model';

export interface PredictionSeed {
  quantity: PredictionQuantity;
  name: string;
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
      caption:'Прогноз · ' + seed.name,
      xAxis:{label:'Время', unit:'мин'}, yAxis:seed.yAxis, connect:true, points:[],
      prediction: {quantity:seed.quantity, bounds:{xMax:seed.duration, yMin:scale.min.toString(), yMax:scale.max.toString()}},
    },
  };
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
