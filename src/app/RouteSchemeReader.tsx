import { useId, type CSSProperties } from 'react'
import { q } from '../domain/rational'
import { tr } from '../i18n/messages'
import type { ProofMoment } from '../solver/evidence'
import type { RouteScheme, SchemePanel } from '../solver/routeScheme'
import { exact } from '../timeline/labels'
import { Icon } from './ui'
import { proofPositionLabel } from './proofPositionLabel'
import './routeSchemeReader.css'

// Keep the same spatial reference across phases. Give an unusually short
// interval room for an arrowhead, while preserving all shared endpoints.
function routeLayout(panels: SchemePanel[]) {
  const coordinates = panels.flatMap(panel => [
    ...panel.marks.map(mark => mark.at),
    ...[...panel.arrows, ...panel.spans].flatMap(segment => [segment.from, segment.to]),
  ])
  const points = [...new Set(coordinates)].sort((a, b) => q(a).cmp(b))
  const first = points[0], last = points.at(-1)!
  const interval = points.length - 1
  if (interval < 1) return { x: () => 50, schematic: false }
  const width = q(last).sub(first)
  const fractions = points.map(point => q(point).sub(first).div(width).toNumber())
  const uniform = 1 / interval
  const minGap = Math.min(.075, uniform / 2)
  let spread = 0
  for (let i = 1; i < fractions.length; i++) {
    const gap = fractions[i] - fractions[i - 1]
    if (gap < minGap) spread = Math.max(spread, (minGap - gap) / (uniform - gap))
  }
  const offsets = new Map(points.map((point, i) => [point, 100 * (fractions[i] * (1 - spread) + i * uniform * spread)]))
  return { x: (point: string) => offsets.get(point)!, schematic: spread > 0 }
}

function captionAt(percent: number): CSSProperties {
  return {'--rs-at': percent + 'cqi'} as CSSProperties
}

// Keep short measurements and unknowns together on the board and in large print.
function diagramText(text: string) {
  const tokens = text.split(/([xv] = \?|(?:[−-]?\d+(?:[.,/]\d+)*|\?) (?:\p{L}+\/\p{L}+|[кдсм]?м|[kcdm]?m|мин|ч|min|h)(?!\p{L})[.,!?]?)/u)
  return tokens.map((part,i) => i % 2 ? <span className="rs-quantity" key={i}>{part}</span> : part)
}

interface StageMark {at:string; label?:string; coordinate?:string}

const captionLength = (mark: StageMark) => Math.max(mark.label?.length ?? 0, mark.coordinate?.length ?? 0, 1)

function StageMarks({marks, coordinates, x}: Pick<SchemePanel,'marks'|'coordinates'> & {x:(at:string) => number}) {
  const byPosition = new Map<string,StageMark>(coordinates?.map(at => [at,{at,coordinate:exact(q(at))}]))
  for (const mark of marks) byPosition.set(mark.at, {...byPosition.get(mark.at), ...mark})
  const ordered = [...byPosition.values()].sort((a,b) => q(a.at).cmp(b.at))
  // A short physical interval can leave less room than a point's name.
  // Stagger those names and extend their ticks down to the appropriate row.
  const rows: (typeof ordered)[] = []
  for (const point of ordered) {
    const row = rows.find(lane => {
      const previous = lane.at(-1)!
      const long = Math.max(captionLength(previous),captionLength(point))
      return x(point.at) - x(previous.at) >= Math.min(35, Math.max(6, long * 2.3))
    })
    if (row) row.push(point)
    else rows.push([point])
  }
  return <div className="rs-mark-rows">{rows.map((row,i) =>
    <MarkRow key={i} ordered={row} later={rows.slice(i+1).flat()} x={x}/>)}</div>
}

function MarkRow({ordered, later, x}: {ordered:StageMark[]; later:StageMark[]; x: (at:string) => number}) {
  const positions = ordered.map(mark => x(mark.at))
  // Short point names can lend the space between adjacent ticks to a longer
  // name. End labels need the full word on the inside of the route.
  const lengths = ordered.map((mark, i) => captionLength(mark) *
    (i === 0 || i === ordered.length - 1 ? 1 : .5))
  const boundaries = [0, ...positions.slice(1).map((at, i) => {
    const share = Math.max(.15, Math.min(.85, lengths[i] / (lengths[i] + lengths[i+1])))
    return positions[i] + (at - positions[i]) * share
  }), 100]
  return <div className="rs-marks">
    {later.map(({at}) => <i className="rs-mark-guide" style={{left:x(at)+'%'}} aria-hidden="true" key={at}/>)}
    {ordered.map(({at,label,coordinate}, i) => {
      const position = positions[i]
      // A label near the edge of its cell grows inward into the available space.
      const width = boundaries[i+1] - boundaries[i]
      const offset = position - boundaries[i]
      const anchor = offset / width
      return <div key={at} className="rs-mark" style={{width: width + '%', ...captionAt(100 * anchor)}}>
        <svg aria-hidden="true" focusable="false"><line x1={100 * anchor + '%'} x2={100 * anchor + '%'} y1="0" y2="9"/></svg>
        {coordinate !== undefined && <span className="rs-caption rs-coordinate">{coordinate}</span>}
        {label && <span className="rs-caption">{diagramText(label)}</span>}
      </div>
    })}
  </div>
}

function Direction({arrow, x, second}: {arrow: SchemePanel['arrows'][number]; x: (at: string) => number; second: boolean}) {
  const marker = useId()
  const from = x(arrow.from), to = x(arrow.to)
  const direction = to === from ? tr('На месте', 'Stationary') : to < from ? tr('Влево', 'Leftward') : tr('Вправо', 'Rightward')
  const midpoint = (from + to) / 2
  return <div className={'rs-arrow' + (second ? ' rs-second' : '')} role="img" aria-label={arrow.label + ' · ' + direction}
    style={captionAt(midpoint)}>
    <span className="rs-caption">{diagramText(arrow.label)}</span>
    <svg aria-hidden="true" focusable="false">
      <defs><marker id={marker} viewBox="0 0 12 12" refX="11" refY="6" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto">
        <path d="M1 1 L11 6 L1 11" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round"/>
      </marker></defs>
      {from === to ? <rect x={from + '%'} y="5" width="8" height="8" transform="translate(-4)" fill="currentColor"/> :
        <><line x1={from + '%'} x2={to + '%'} y1="9" y2="9" strokeWidth="3" strokeDasharray={second ? '7 3' : undefined} markerEnd={'url(#' + marker + ')'}/>
          <circle cx={from + '%'} cy="9" r="3.2" fill="currentColor"/></>}
    </svg>
  </div>
}

function RoutePartition({panel,x}: {panel:SchemePanel; x:(at:string)=>number}) {
  const [whole,...parts] = panel.spans
  const ordered = parts.sort((a,b)=>Math.min(x(a.from),x(a.to))-Math.min(x(b.from),x(b.to)))
  const widths = ordered.map(part => Math.abs(x(part.to)-x(part.from)))
  return <div className="rs-partition" data-direct={widths.every(width=>width >= 24)}
    style={{'--rs-parts':widths.map(width=>width+'fr').join(' ')} as CSSProperties}>
    <strong>{diagramText(whole.label)}</strong>
    <div className="rs-partition-bar" aria-hidden="true">{ordered.map(part =>
      <i key={part.from} data-second={part.from === panel.arrows[1].from} style={{flexGrow:Math.abs(x(part.to)-x(part.from))}}/>)}</div>
    <div className="rs-part-labels">{ordered.map(part => <div className="rs-part-key" data-second={part.from === panel.arrows[1].from} key={part.from}>
      <i aria-hidden="true"/>{diagramText(part.label)}</div>)}</div>
  </div>
}

function DiagramPanel({panel, x, secondActor, onSeekMoment}: {
  panel: SchemePanel; x: (at: string) => number; secondActor?: string; onSeekMoment?: (moment: ProofMoment) => void
}) {
  const title = useId()
  const endpoints = [...panel.marks.map(mark => mark.at), ...panel.arrows.flatMap(arrow => [arrow.from,arrow.to]),
    ...panel.spans.flatMap(span => [span.from,span.to])].map(x)
  const replayLabel = tr('К началу этапа на сцене · {{0}} мин', 'Show scene at stage start · {{0}} min', exact(q(panel.moment.minutes)))
  return <figure className={'rs-panel' + (panel.stop ? ' rs-stop' : '')} aria-labelledby={title}>
    <figcaption><span id={title}>{diagramText(panel.title)}</span>
      {onSeekMoment && <button type="button" className="rs-cue" aria-label={replayLabel} title={replayLabel} onClick={() => onSeekMoment(panel.moment)}>
        <Icon name="landscape" size={18}/>{tr('На сцене','Scene')}
      </button>}
    </figcaption>
    {panel.stop ? <div className="rs-stop-place">
      <strong>{panel.stop}</strong>
      <span>{panel.marks.map(mark=>mark.label).join(' · ') || panel.arrows[0].label}</span>
    </div> : <div className="rs-drawing">
      <div className="rs-tracks">
        {[...new Set(endpoints)].map(at=><i key={at} aria-hidden="true" className="rs-projection" style={{left:at+'%'}}/>)}
        {panel.arrows.map((arrow,i) => <Direction key={i} arrow={arrow} x={x} second={arrow.actorId === secondActor}/>)}
        <svg className="rs-baseline" aria-hidden="true" focusable="false">
          <line x1={Math.min(...endpoints) + '%'} x2={Math.max(...endpoints) + '%'} y1="12" y2="12"/>
          {Array.from(new Set(endpoints)).map(at => <line key={at} x1={at + '%'} x2={at + '%'} y1="7" y2="17"/>)}
        </svg>
      </div>
      {(panel.marks.length > 0 || Boolean(panel.coordinates?.length)) && <StageMarks marks={panel.marks} coordinates={panel.coordinates} x={x}/>}
      {panel.partition ? <RoutePartition panel={panel} x={x}/> : panel.spans.map((span,i) => {
        const from = x(span.from) + '%', to = x(span.to) + '%'
        const middle = (x(span.from) + x(span.to)) / 2
        return <div className="rs-span" data-carried={span.carried || undefined} key={i} style={captionAt(middle)}>
          <svg aria-hidden="true" focusable="false">
            {span.carried && <rect x={Math.min(x(span.from),x(span.to))+'%'} width={Math.abs(x(span.to)-x(span.from))+'%'} y="3" height="7" fill="currentColor" opacity=".23"/>}
            <line x1={from} x2={from} y1="2" y2="10"/><line x1={from} x2={to} y1="10" y2="10"/>
            <line x1={to} x2={to} y1="10" y2="2"/><line x1={middle+'%'} x2={middle+'%'} y1="10" y2="15"/>
          </svg>
          <strong className="rs-caption">{diagramText(span.label)}</strong>
        </div>
      })}
    </div>}
    {panel.readings.length > 0 && <dl className="rs-readings">{panel.readings.map(({label,value},i)=>
      <div key={i}><dt>{label}</dt><dd>{diagramText(value)}</dd></div>)}</dl>}
  </figure>
}

export function RouteSchemeReader({scheme, onSeekMoment}: {scheme: RouteScheme; onSeekMoment?: (moment: ProofMoment) => void}) {
  const layout = routeLayout(scheme.panels)
  const actorIds = [...new Set(scheme.panels.flatMap(panel => panel.arrows.map(arrow => arrow.actorId)))]
  return <section className="rs-reader" aria-label={tr('Решение по схеме', 'Diagram solution')}>
    <header><h3 className="rs-question">{diagramText(scheme.question || scheme.title)}</h3></header>
    {scheme.coordinateAxis && <p className="rs-axis-name">{proofPositionLabel(scheme.coordinateAxis)}</p>}
    {layout.schematic && <p className="rs-scale">{tr('Длины показаны не в масштабе.', 'Lengths are not drawn to scale.')}</p>}
    <div className="rs-panels">{scheme.panels.map((panel,i) => <DiagramPanel key={i} panel={panel}
      x={layout.x} secondActor={actorIds[1]} onSeekMoment={onSeekMoment}/>)}</div>
    {scheme.conclusion && <p className="rs-conclusion"><span>{scheme.conclusion.label}</span><strong>{diagramText(scheme.conclusion.value)}</strong></p>}
  </section>
}
