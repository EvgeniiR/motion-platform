import { parseCoordinate, type GraphPoint, type NotebookGraph } from './model';
import { tr } from '../i18n/messages';

export interface PredictionComparison {
  points?: GraphPoint[];
  unavailable: boolean;
  toggle: () => void;
}

export function ComparePredictionButton({graph, comparison}: {graph:NotebookGraph; comparison:PredictionComparison}) {
  return <button type="button" aria-pressed={!!comparison.points}
    disabled={!comparison.points && !graph.points.some(point => parseCoordinate(point.x) && parseCoordinate(point.y))}
    onClick={comparison.toggle}>{comparison.points ? tr('Скрыть модель', 'Hide model') : tr('Сравнить с моделью', 'Compare with model')}</button>;
}

export function PredictionComparisonStatus({comparison}: {comparison?:PredictionComparison}) {
  return comparison?.unavailable && <p role="status" className="notebook-hint">{tr('По условию нет однозначной модели для этого графика.', 'The givens do not determine a unique model for this graph.')}</p>;
}
