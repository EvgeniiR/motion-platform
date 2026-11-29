import { useDisplayLabelScale } from '../display/DisplayPreferences'
import { displayQuantityUnit, displayUnit } from '../domain/units'
import { tr } from '../i18n/messages'
import { q } from '../domain/rational'
import { chartScale } from '../timeline/chart'
import { compact, exact } from '../timeline/labels'
import { proofGraphLabels } from './proofGraphLabels'
import type { ProofRow } from '../solver/evidence'

const colors = ['var(--teal)','var(--terra)']
const n = (value:string) => exact(q(value))

export function EvidencePlot({rows,series,unit,target,description,averageSpeed,slopeFrom,intervalFrom,readPosition,givenSpan,timeUnit=displayUnit('min')}: {
  givenSpan?:{from:string; distance:string; subject:string}
  rows:ProofRow[]; series:{name:string}[]; unit:string; target?:string; description:string; averageSpeed?:boolean; timeUnit?:string; readPosition?:boolean; intervalFrom?:string; slopeFrom?:{minutes:string; value:string; seriesIndex:0|1}
}) {
  const labelScale = useDisplayLabelScale()
  const last = rows[rows.length - 1]
  const first = rows[0]
  const origin = averageSpeed ? q(first.minutes) : q(0)
  const span = q(last.minutes).sub(origin)
  const values = rows.flatMap(row => row.values.map(value => q(value)))
  if (target !== undefined) values.push(q(target))
  const scale = chartScale(values)
  const left = Math.min(102, Math.max(40, ...scale.ticks.map(t => compact(t).length * 7 * labelScale + 10)))
  const spanLabel = givenSpan ? n(givenSpan.distance)+' '+unit : ''
  // A long exact number stays in the legend. Reserve a separate column so the dimension cannot cover either trajectory.
  const spanText = spanLabel.length*7*labelScale > 105 ? 's' : spanLabel
  const spanWidth = givenSpan ? (spanText.length*7+12)*labelScale : 0
  const right = 360 - 27 * labelScale - spanWidth, top = 12 * labelScale, bottom = 170 - (intervalFrom ? 36 : 24) * labelScale
  const x = (t: string) => left + (span.cmp(0) === 0 ? 0 : q(t).sub(origin).div(span).toNumber()) * (right - left)
  const y = (value: string) => bottom - q(value).sub(scale.min).div(scale.max.sub(scale.min)).toNumber() * (bottom - top)
  const labels = proofGraphLabels(rows,x,y,{left,right,top,bottom},unit,labelScale)
  return <svg viewBox="0 0 360 170" role="img" aria-label={tr('Графическое решение', 'Solution graph')}>
      <desc>{description}</desc>
      {scale.ticks.map((tick,index) => <g className="ms-grid" key={tick.toString()}>
        <line className={tick.cmp(0) === 0 ? 'ms-zero' : undefined} x1={left} x2={right} y1={y(tick.toString())} y2={y(tick.toString())} />
        {(labelScale < 1.4 || scale.ticks.length <= 6 || index % 2 === 0 || index === scale.ticks.length-1) && <text x={left-6} y={y(tick.toString())} textAnchor="end" dominantBaseline="middle">{compact(tick)}</text>}
      </g>)}
      {rows.map(row => <g className="ms-grid" key={row.minutes} data-axis-knot={row.minutes}>
        <line className={row.reason === 'start' ? 'ms-zero' : undefined} x1={x(row.minutes)} x2={x(row.minutes)} y1={top} y2={bottom} />
        {labels.times.has(row.minutes) && <text x={x(row.minutes)} y={bottom+(intervalFrom ? 28 : 16)*labelScale} textAnchor="middle">{n(row.minutes)}</text>}

      </g>)}
      {target !== undefined && <line x1={left} x2={right} y1={y(target!)} y2={y(target!)} className="ms-target"/>}
      {series.map((line,i) => <polyline key={i} fill="none" stroke={colors[i]} strokeWidth={2.8} strokeLinejoin="round"
        strokeDasharray={i ? '7 3' : undefined} aria-label={line.name}
        points={rows.map(row => x(row.minutes) + ',' + y(row.values[i])).join(' ')} />)}
      {slopeFrom && <path className="ms-target" fill="none"
        aria-label={tr('Изменение времени и координаты', 'Change in time and position')}
        d={`M${x(slopeFrom.minutes)} ${y(slopeFrom.value)}H${x(last.minutes)}V${y(last.values[slopeFrom.seriesIndex])}`}/>}
      {givenSpan && <g className="ms-given-span" aria-label={tr('Заданный путь до встречи · {{0}} {{1}}', 'Given distance to the meeting · {{0}} {{1}}',n(givenSpan.distance),unit)}>
        <line className="ms-span-guide" x1={left} x2={right+8} y1={y(givenSpan.from)} y2={y(givenSpan.from)}/>
        <path d={`M${right+3} ${y(givenSpan.from)}h9m-4 0V${y(last.values[0])}m-5 0h9`}/>
        <text x={right+17} y={(y(givenSpan.from)+y(last.values[0]))/2} dominantBaseline="middle">{spanText}</text>
      </g>}
      {intervalFrom && <g className="ms-interval" aria-label={tr('Время от отправления до встречи', 'Time from departure to the meeting')}>
        <path fill="none" stroke="var(--notice-ink)" strokeWidth={1.8}
          d={`M${x(intervalFrom)} ${bottom+5}v6H${x(last.minutes)}v-6`}/>
      </g>}
      {averageSpeed && <line className="ms-target" aria-label={tr('Средняя скорость за промежуток', 'Average speed over the interval')}
        x1={x(first.minutes)} x2={x(last.minutes)} y1={y(first.values[0])} y2={y(last.values[0])}/>}
      {readPosition && <line x1={left} x2={right} y1={y(last.values[0])} y2={y(last.values[0])} stroke="var(--chart-axis)" strokeDasharray="2 3"/>}
      <line x1={right} x2={right} y1={y(last.values[0])} y2={bottom} stroke="var(--chart-axis)" strokeDasharray="2 3"/>
      {rows.map(row => <g key={row.minutes} data-knot-time={row.minutes}>
        {Array.from(new Set(row.values)).map(value => <circle key={value} cx={x(row.minutes)} cy={y(value)}
          r={row.reason === 'answer' ? 4.8 : 3.4} fill="var(--surface)" stroke="var(--ink)" strokeWidth="1.8">
          <title>{tr('{{0}} {{1}} · {{2}} {{3}}', '{{0}} {{1}} · {{2}} {{3}}', n(row.minutes), timeUnit, n(value), displayQuantityUnit(unit,q(value)))}</title>
        </circle>)}
      </g>)}
      {labels.values.map(label => <text key={label.minutes+'/'+label.value} x={label.x} y={label.y} className="ms-value-label">{label.label}</text>)}
    </svg>
}
