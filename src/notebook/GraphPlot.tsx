import { useId, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { tr } from '../i18n/messages';
import { appLocale } from '../i18n/locale';
import { useDisplayLabelScale, usePendingLanguageEdit } from '../display/DisplayPreferences';
import { q, Rational } from '../domain/rational';
import { chartScale, decimalMagnitude } from '../timeline/chart';
import { exact } from '../timeline/labels';
import { classroomIncrement, clampTime, fractionSteps, fromSlider } from '../timeline/transport';
import { notebookId, parseCoordinate, type Axis, type GraphPoint, type NotebookGraph } from './model';

interface Bounds {
  min: Rational;
  max: Rational;
}

function exactScale(values: Rational[], minimum: Rational, maximum: Rational) {
  const min = values.reduce((bound, value) => value.cmp(bound) < 0 ? value : bound, minimum);
  const max = values.reduce((bound, value) => value.cmp(bound) > 0 ? value : bound, maximum);
  const ticks = chartScale([min, max]).ticks.filter(tick => tick.cmp(min) > 0 && tick.cmp(max) < 0);
  return {min, max, ticks:[min, ...ticks, max]};
}

function snap(position: number, domain: Bounds) {
  const interval = {start:domain.min, end:domain.max};
  if (position <= 0) return interval.start.toString();
  if (position >= 1) return interval.end.toString();
  const raw = fromSlider(position * fractionSteps, interval);
  const step = classroomIncrement(interval.end.sub(interval.start));
  const snapped = step.mul(new Rational(raw.div(step).add('1/2').floor()));
  return clampTime(snapped, interval).toString();
}

function scale(value: Rational, domain: Bounds, from: number, to: number): number {
  const fraction = value.sub(domain.min).div(domain.max.sub(domain.min));
  return from + fraction.toNumber() * (to - from);
}

const mantissas = {
  ru: new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }),
  en: new Intl.NumberFormat('en', { maximumFractionDigits: 2 }),
};

function tickLabel(value: Rational): string {
  const text = exact(value);
  if (text.length <= 8) return text;
  const { power, exponent } = decimalMagnitude(value);
  return mantissas[appLocale()].format(value.div(power).toNumber()) + 'e' + exponent;
}

function labelWidth(text: string, fontSize: number) {
  return (text.length * 0.67 + 0.15) * fontSize;
}

function spacedLabels(labels: string[], positions: number[], fontSize: number) {
  const halfWidths = labels.map(label => labelWidth(label, fontSize) / 2);
  const last = labels.length - 1;
  const availableUntil = positions[last] - halfWidths[last];
  const gap = 5;
  const shown = new Set([0, last]);
  let previous = positions[0] + halfWidths[0];
  for (let index = 1; index < last; index += 1) {
    const left = positions[index] - halfWidths[index];
    const right = positions[index] + halfWidths[index];
    if (left >= previous + gap && right + gap <= availableUntil) {
      shown.add(index);
      previous = right;
    }
  }
  return shown;
}

function axisLabel(axis: Axis, fallback: string): string {
  return axis.unit ? `${axis.label || fallback}, ${axis.unit}` : axis.label || fallback;
}

interface Gesture {
  pointer: number;
  start: {x:number; y:number};
  point: GraphPoint;
  existing: boolean;
}

export default function GraphPlot({graph, axes = graph, label, onDraw, onPick, selected, comparison}: {
  graph: NotebookGraph;
  axes?: Pick<NotebookGraph, 'xAxis' | 'yAxis'>;
  label?: string;
  onDraw?: (point:GraphPoint) => void;
  onPick?: (id:string) => void;
  selected?: string;
  comparison?: readonly GraphPoint[];
}) {
  const labelId = useId();
  const labelScale = useDisplayLabelScale();
  const svg = useRef<SVGSVGElement>(null);
  const [measuredWidth, setMeasuredWidth] = useState(400);
  const [gesture, setGesture] = useState<Gesture>();
  usePendingLanguageEdit(gesture !== undefined);
  const activeGesture = useRef<Gesture>(undefined);
  function preview(next?: Gesture) {
    activeGesture.current = next;
    setGesture(next);
  }
  const predicted = graph.prediction;
  const points = gesture
    ? gesture.existing ? graph.points.map(point => point.id === gesture.point.id ? gesture.point : point) : [...graph.points, gesture.point]
    : graph.points;
  const chartPoints = points.map((point) => {
    const x = parseCoordinate(point.x);
    const y = parseCoordinate(point.y);
    return x && y ? { ...point, xExact: x, yExact: y } : undefined;
  });
  const complete = chartPoints.filter((point) => point !== undefined);
  if (predicted) complete.sort((left, right) => left.xExact.cmp(right.xExact));
  const hasPlot = complete.length > 0 || !!predicted;
  const interactive = !!onDraw;

  useLayoutEffect(() => {
    const element = svg.current;
    if (!hasPlot || !element) return;
    const measure = () => setMeasuredWidth(Math.max(220, Math.round(element.getBoundingClientRect().width)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    // Pointer events own drawing. Suppress compatibility touch gestures on this surface
    // so a finished drag cannot consume the next tap on an editor control.
    const cancelCompatibilityGesture = (event: TouchEvent) => {
      if (event.cancelable) event.preventDefault();
    };
    if (interactive) element.addEventListener('touchstart', cancelCompatibilityGesture, {passive:false});
    return () => {
      observer.disconnect();
      if (interactive) element.removeEventListener('touchstart', cancelCompatibilityGesture);
    };
  }, [hasPlot, interactive]);

  if (!hasPlot) {
    return <p className="notebook-hint">{tr('Введите координаты точки. Дробь можно записать как 7/3.', 'Enter the point coordinates. You can enter a fraction such as 7/3.')}</p>;
  }

  const xValues = complete.map(({xExact}) => xExact).concat((comparison ?? []).map(point => q(point.x)));
  const yValues = complete.map(({yExact}) => yExact).concat((comparison ?? []).map(point => q(point.y)));
  const xDomain = predicted ? exactScale(xValues, q(0), q(predicted.bounds.xMax)) : chartScale(xValues);
  const yDomain = predicted ? exactScale(yValues, q(predicted.bounds.yMin), q(predicted.bounds.yMax)) : chartScale(yValues);
  const fontSize = 15 * labelScale;
  const xLabels = xDomain.ticks.map(tickLabel);
  const yLabels = yDomain.ticks.map(tickLabel);
  const firstLabel = labelWidth(xLabels[0], fontSize) / 2;
  const lastLabel = labelWidth(xLabels[xLabels.length - 1], fontSize) / 2;
  const left = Math.max(30, firstLabel + 3, ...yLabels.map(text => labelWidth(text, fontSize) + 10));
  const rightMargin = Math.max(fontSize * 1.3, lastLabel + 3);
  const width = Math.max(measuredWidth, left + Math.max(85, firstLabel + lastLabel + 6) + rightMargin);
  const right = width - rightMargin;
  const top = fontSize * 1.5;
  const plotHeight = Math.max(145, Math.min(predicted ? 360 : 250, measuredWidth * 0.56), yLabels.length * fontSize * 1.2);
  const bottom = top + plotHeight;
  const cx = (x: Rational) => scale(x, xDomain, left, right);
  const cy = (y: Rational) => scale(y, yDomain, bottom, top);
  const xZero = Math.max(left, Math.min(right, cx(q(0))));
  const yZero = Math.max(top, Math.min(bottom, cy(q(0))));
  const xPositions = xDomain.ticks.map(cx);
  const visible = spacedLabels(xLabels, xPositions, fontSize);
  const linePoints = predicted ? complete : chartPoints;
  const path = linePoints.map((point, index) => {
    if (!point) return '';
    const command = index > 0 && linePoints[index - 1] ? 'L' : 'M';
    return `${command}${cx(point.xExact)},${cy(point.yExact)}`;
  }).join(' ');
  const {xAxis, yAxis} = axes;
  const xLabel = axisLabel(xAxis, 'x');
  const yLabel = axisLabel(yAxis, 'y');
  const modelLabel = tr('Модель по условию', 'Model from the givens');
  const readings = (points:readonly GraphPoint[]) => points.map(({x,y}) => `(${x}; ${y})`).join(', ');

  function location(event: PointerEvent<SVGSVGElement>) {
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) return;
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  }
  function coordinates(at: DOMPoint, id: string): GraphPoint {
    return {id, x:snap((at.x - left) / (right - left), xDomain), y:snap((bottom - at.y) / (bottom - top), yDomain)};
  }
  function startDraw(event: PointerEvent<SVGSVGElement>) {
    if (!onDraw || activeGesture.current || !event.isPrimary || event.button !== 0) return;
    const at = location(event);
    if (!at) return;
    const matrix = event.currentTarget.getScreenCTM()!;
    const near = complete.map(point => {
      const center = new DOMPoint(cx(point.xExact), cy(point.yExact)).matrixTransform(matrix);
      return {point, distance:Math.hypot(center.x - event.clientX, center.y - event.clientY)};
    }).sort((a,b) => a.distance - b.distance)[0];
    const picked = near && near.distance <= (event.pointerType === 'touch' ? 24 : 12) ? near.point : undefined;
    if (!picked && (at.x < left || at.x > right || at.y < top || at.y > bottom)) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    preview({pointer:event.pointerId, start:{x:event.clientX,y:event.clientY},
      existing:!!picked, point:picked ? {id:picked.id,x:picked.x,y:picked.y} : coordinates(at,notebookId())});
  }
  function moveDraw(event: PointerEvent<SVGSVGElement>) {
    const current = activeGesture.current;
    if (!current || current.pointer !== event.pointerId) return;
    if (Math.hypot(event.clientX - current.start.x, event.clientY - current.start.y) < 3) return;
    const at = location(event);
    if (at) preview({...current, point:coordinates(at,current.point.id)});
  }
  function finishDraw(event: PointerEvent<SVGSVGElement>, commit: boolean) {
    const current = activeGesture.current;
    if (!current || current.pointer !== event.pointerId) return;
    preview(undefined);
    const previous = graph.points.find(point => point.id === current.point.id);
    if (!commit) return;
    if (!previous || previous.x !== current.point.x || previous.y !== current.point.y) onDraw?.(current.point);
    onPick?.(current.point.id);
  }

  return (
    <figure className="notebook-plot">
      <svg ref={svg} viewBox={`0 0 ${width} ${bottom + fontSize * 1.65}`} role="img" aria-labelledby={labelId}
        className={onDraw ? 'notebook-draw-plot' : undefined} onPointerDown={startDraw} onPointerMove={moveDraw}
        onPointerUp={event => finishDraw(event,true)} onPointerCancel={event => finishDraw(event,false)}
        onLostPointerCapture={event => finishDraw(event,false)}>
        <title id={labelId}>{label ?? (graph.caption || tr('График по точкам', 'Graph of points'))}</title>
        <desc>{`${xLabel}. ${yLabel}. ${readings(complete)}${comparison ? '. ' + modelLabel + ': ' + readings(comparison) : ''}`}</desc>
        <rect className="notebook-plot-paper" x={left} y={top} width={right - left} height={plotHeight} />
        {xDomain.ticks.map((tick, index) => (
          <g key={tick.toString()} data-x-tick={tick.toString()}>
            <line className="notebook-plot-grid" x1={xPositions[index]} x2={xPositions[index]} y1={top} y2={bottom} />
            {visible.has(index) && (
              <text x={xPositions[index]} y={bottom + fontSize * 1.15} textAnchor="middle">{xLabels[index]}</text>
            )}
          </g>
        ))}
        {yDomain.ticks.map((tick, index) => (
          <g key={tick.toString()} data-y-tick={tick.toString()}>
            <line className="notebook-plot-grid" x1={left} x2={right} y1={cy(tick)} y2={cy(tick)} />
            <text x={left - 7} y={cy(tick)} textAnchor="end" dominantBaseline="middle">{yLabels[index]}</text>
          </g>
        ))}
        <line className="notebook-plot-axis" x1={xZero} x2={xZero} y1={top} y2={bottom} />
        <line className="notebook-plot-axis" x1={left} x2={right} y1={yZero} y2={yZero} />
        <text x={right + 7} y={yZero} dominantBaseline="middle">x</text>
        <text x={xZero} y={top - 7} textAnchor="middle">y</text>
        {comparison && <g className="notebook-comparison-line" aria-label={modelLabel}>
          <desc>{comparison.map(({x,y}) => `(${x}; ${y})`).join(', ')}</desc>
          <path d={comparison.map(({x,y},index) => `${index ? 'L' : 'M'}${cx(q(x))},${cy(q(y))}`).join(' ')} />
          {comparison.map(({id,x,y}) => <circle key={id} cx={cx(q(x))} cy={cy(q(y))} r={8 * labelScale}>
            <title>{tr('Модель: ({{0}}; {{1}})', 'Model: ({{0}}, {{1}})', x, y)}</title>
          </circle>)}
        </g>}
        {graph.connect && <path className="notebook-plot-line" d={path} />}
        {complete.map((point) => (
          <circle className="notebook-plot-point" data-point-id={point.id} data-selected={point.id === selected || undefined}
            key={point.id} cx={cx(point.xExact)} cy={cy(point.yExact)} r={(point.id === selected ? 6 : 4) * labelScale}>
            <title>({point.x}; {point.y})</title>
          </circle>
        ))}
      </svg>
      {(xAxis.label || xAxis.unit || yAxis.label || yAxis.unit) && (
        <figcaption>
          {(xAxis.label || xAxis.unit) && <span>x — {xLabel}</span>}
          {(yAxis.label || yAxis.unit) && <span>y — {yLabel}</span>}
          {comparison && <><span className="notebook-prediction-key">━ {tr('Прогноз', 'Prediction')}</span>
            <span className="notebook-model-key">┅ {modelLabel}</span></>}
        </figcaption>
      )}
    </figure>
  );
}
