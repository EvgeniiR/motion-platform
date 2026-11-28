import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useDisplayLabelScale } from '../display/DisplayPreferences';
import { q, type Rational } from '../domain/rational';
import { chartScale, decimalMagnitude } from '../timeline/chart';
import { exact } from '../timeline/labels';
import { parseCoordinate, type Axis, type NotebookGraph } from './model';

interface Bounds {
  min: Rational;
  max: Rational;
}

function scale(value: Rational, domain: Bounds, from: number, to: number): number {
  const fraction = value.sub(domain.min).div(domain.max.sub(domain.min));
  return from + fraction.toNumber() * (to - from);
}

const mantissa = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });

function tickLabel(value: Rational): string {
  const text = exact(value);
  if (text.length <= 8) return text;
  const { power, exponent } = decimalMagnitude(value);
  return mantissa.format(value.div(power).toNumber()) + 'e' + exponent;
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

export default function GraphPlot({ graph }: { graph: NotebookGraph }) {
  const labelId = useId();
  const labelScale = useDisplayLabelScale();
  const svg = useRef<SVGSVGElement>(null);
  const [measuredWidth, setMeasuredWidth] = useState(400);
  const chartPoints = graph.points.map((point) => {
    const x = parseCoordinate(point.x);
    const y = parseCoordinate(point.y);
    return x && y ? { ...point, xExact: x, yExact: y } : undefined;
  });
  const complete = chartPoints.filter((point) => point !== undefined);
  const hasPoints = complete.length > 0;

  useLayoutEffect(() => {
    const element = svg.current;
    if (!hasPoints || !element) return;
    const measure = () => setMeasuredWidth(Math.max(220, Math.round(element.getBoundingClientRect().width)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasPoints]);

  if (!hasPoints) {
    return <p className="notebook-hint">Введите координаты точки. Дробь можно записать как 7/3.</p>;
  }

  const xDomain = chartScale(complete.map(({ xExact }) => xExact));
  const yDomain = chartScale(complete.map(({ yExact }) => yExact));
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
  const plotHeight = Math.max(145, Math.min(250, measuredWidth * 0.56), yLabels.length * fontSize * 1.2);
  const bottom = top + plotHeight;
  const cx = (x: Rational) => scale(x, xDomain, left, right);
  const cy = (y: Rational) => scale(y, yDomain, bottom, top);
  const xZero = cx(q(0));
  const yZero = cy(q(0));
  const xPositions = xDomain.ticks.map(cx);
  const visible = spacedLabels(xLabels, xPositions, fontSize);
  const path = chartPoints.map((point, index) => {
    if (!point) return '';
    const command = index > 0 && chartPoints[index - 1] ? 'L' : 'M';
    return `${command}${cx(point.xExact)},${cy(point.yExact)}`;
  }).join(' ');
  const xLabel = axisLabel(graph.xAxis, 'x');
  const yLabel = axisLabel(graph.yAxis, 'y');

  return (
    <figure className="notebook-plot">
      <svg ref={svg} viewBox={`0 0 ${width} ${bottom + fontSize * 1.65}`} role="img" aria-labelledby={labelId}>
        <title id={labelId}>{graph.caption || 'График по точкам'}</title>
        <desc>{`${xLabel}. ${yLabel}. ${complete.map(({ x, y }) => `(${x}; ${y})`).join(', ')}`}</desc>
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
        {graph.connect && <path className="notebook-plot-line" d={path} />}
        {complete.map((point) => (
          <circle className="notebook-plot-point" key={point.id} cx={cx(point.xExact)} cy={cy(point.yExact)} r={4 * labelScale}>
            <title>({point.x}; {point.y})</title>
          </circle>
        ))}
      </svg>
      {(graph.xAxis.label || graph.xAxis.unit || graph.yAxis.label || graph.yAxis.unit) && (
        <figcaption>
          {(graph.xAxis.label || graph.xAxis.unit) && <span>x — {xLabel}</span>}
          {(graph.yAxis.label || graph.yAxis.unit) && <span>y — {yLabel}</span>}
        </figcaption>
      )}
    </figure>
  );
}
