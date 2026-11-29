import { parseCoordinate, type GraphPoint, type NotebookGraph } from './model';

export interface PredictionComparison {
  points?: GraphPoint[];
  unavailable: boolean;
  toggle: () => void;
}

export function ComparePredictionButton({graph, comparison}: {graph:NotebookGraph; comparison:PredictionComparison}) {
  return <button type="button" aria-pressed={!!comparison.points}
    disabled={!comparison.points && !graph.points.some(point => parseCoordinate(point.x) && parseCoordinate(point.y))}
    onClick={comparison.toggle}>{comparison.points ? 'Скрыть модель' : 'Сравнить с моделью'}</button>;
}

export function PredictionComparisonStatus({comparison}: {comparison?:PredictionComparison}) {
  return comparison?.unavailable && <p role="status" className="notebook-hint">По условию нет однозначной модели для этого графика.</p>;
}
