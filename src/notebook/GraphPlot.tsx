import { useId } from 'react';
import { q, type Rational } from '../domain/rational';
import { parseCoordinate, type Axis, type NotebookGraph } from './model';

interface Bounds {
  min: Rational;
  max: Rational;
}

function bounds(values: readonly Rational[]): Bounds {
  let min = q(0);
  let max = q(0);
  for (const value of values) {
    if (value.cmp(min) < 0) min = value;
    if (value.cmp(max) > 0) max = value;
  }
  if (min.cmp(max) === 0) max = q(1);
  return { min, max };
}

function scale(value: Rational, domain: Bounds, from: number, to: number): number {
  const fraction = value.sub(domain.min).div(domain.max.sub(domain.min));
  return from + fraction.toNumber() * (to - from);
}

function ticks(domain: Bounds): Rational[] {
  return [domain.min, q(0), domain.max].filter((tick, index, all) => (
    all.findIndex((candidate) => candidate.cmp(tick) === 0) === index
  ));
}

const shortNumber = new Intl.NumberFormat('ru', { notation: 'scientific', maximumFractionDigits: 2 });

function tickLabel(value: Rational): string {
  const exact = value.toString();
  if (exact.length <= 10) return exact;
  const approx = value.toNumber();
  return Number.isFinite(approx) ? shortNumber.format(approx) : exact.slice(0, 8) + '…';
}

function axisLabel(axis: Axis, fallback: string): string {
  return axis.unit ? `${axis.label || fallback}, ${axis.unit}` : axis.label || fallback;
}

const plot = { left: 63, right: 361, top: 20, bottom: 145 };

export default function GraphPlot({ graph }: { graph: NotebookGraph }) {
  const labelId = useId();
  const chartPoints = graph.points.map((point) => {
    const x = parseCoordinate(point.x);
    const y = parseCoordinate(point.y);
    return x && y ? { ...point, xExact: x, yExact: y } : undefined;
  });
  const complete = chartPoints.filter((point) => point !== undefined);
  if (!complete.length) {
    return <p className="notebook-hint">Введите координаты точки. Дробь можно записать как 7/3.</p>;
  }

  const xDomain = bounds(complete.map(({ xExact }) => xExact));
  const yDomain = bounds(complete.map(({ yExact }) => yExact));
  const cx = (x: Rational) => scale(x, xDomain, plot.left, plot.right);
  const cy = (y: Rational) => scale(y, yDomain, plot.bottom, plot.top);
  const path = chartPoints.map((point, index) => {
    if (!point) return '';
    const command = index > 0 && chartPoints[index - 1] ? 'L' : 'M';
    return `${command}${cx(point.xExact)},${cy(point.yExact)}`;
  }).join(' ');
  const xLabel = axisLabel(graph.xAxis, 'x');
  const yLabel = axisLabel(graph.yAxis, 'y');

  return (
    <figure className="notebook-plot">
      <svg viewBox="0 0 400 180" role="img" aria-labelledby={labelId}>
        <title id={labelId}>{graph.caption || 'График по точкам'}</title>
        <desc>{`${xLabel}. ${yLabel}. ${complete.map(({ x, y }) => `(${x}; ${y})`).join(', ')}`}</desc>
        <rect className="notebook-plot-paper" x={plot.left} y={plot.top} width={plot.right - plot.left} height={plot.bottom - plot.top} />
        {ticks(xDomain).map((tick) => (
          <g key={tick.toString()}>
            <line className="notebook-plot-grid" x1={cx(tick)} x2={cx(tick)} y1={plot.top} y2={plot.bottom} />
            <text x={cx(tick)} y={plot.bottom + 17} textAnchor="middle">{tickLabel(tick)}</text>
          </g>
        ))}
        {ticks(yDomain).map((tick) => (
          <g key={tick.toString()}>
            <line className="notebook-plot-grid" x1={plot.left} x2={plot.right} y1={cy(tick)} y2={cy(tick)} />
            <text x={plot.left - 7} y={cy(tick)} textAnchor="end" dominantBaseline="middle">{tickLabel(tick)}</text>
          </g>
        ))}
        <line className="notebook-plot-axis" x1={cx(q(0))} x2={cx(q(0))} y1={plot.top} y2={plot.bottom} />
        <line className="notebook-plot-axis" x1={plot.left} x2={plot.right} y1={cy(q(0))} y2={cy(q(0))} />
        <text x={plot.right + 11} y={cy(q(0))} dominantBaseline="middle">x</text>
        <text x={cx(q(0))} y={plot.top - 7} textAnchor="middle">y</text>
        {graph.connect && <path className="notebook-plot-line" d={path} />}
        {complete.map((point) => (
          <circle className="notebook-plot-point" key={point.id} cx={cx(point.xExact)} cy={cy(point.yExact)} r={4}>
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
