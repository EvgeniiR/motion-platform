import { useId, useState, type ReactNode } from 'react'
import type { Actor } from '../domain/model'
import type { Rational } from '../domain/rational'
import { velocityThroughWater, type Frame, type TankFlow } from '../domain/simulation'
import type { StatedReadings } from './statedReadings'
import { exact } from '../timeline/labels'
import { pausedReading } from '../timeline/readings'
import { seriesColor } from './seriesColor'
import './waterInstruments.css'

function signed(value: Rational, precise: boolean) {
  const sign = value.cmp(0)
  const magnitude = (precise ? exact : pausedReading)(value.abs())
  const prefix = sign > 0 ? '+' : sign < 0 ? '−' : ''
  return magnitude.startsWith('≈') ? '≈' + prefix + magnitude.slice(1) : prefix + magnitude
}

function Velocity({label, shortLabel = label, value, precise, stated}: {stated?: string; label: string; shortLabel?: string; value?: Rational; precise: boolean}) {
  const direction = value?.cmp(0)
  return <div className="mp-water-cell">
    <span className="mp-water-cell-label">{label}</span>
    <span className="mp-water-short-label" title={label} aria-hidden="true">{shortLabel}</span>
    <strong>{stated ?? (value ? signed(value, precise) : '—')}</strong>
    {direction ? <span className="mp-water-direction">{direction > 0 ? 'вправо →' : '← влево'}</span> : null}
  </div>
}

interface WaterProps {
  actors: Actor[]; frame: Frame; playing?: boolean; unit: string; rateUnit: string
  givens?: StatedReadings; onSelectActor?: (id: string) => void; children: ReactNode
}
const columns = ['Относительно воды', 'Течение', 'Относительно берега']

export function WaterSpeeds({actors, frame, playing, unit, rateUnit, givens, onSelectActor, children}: WaterProps) {
  const [open, setOpen] = useState(false)
  const [precise, setPrecise] = useState(false)
  const id = useId()
  const current = frame.current!
  const read = precise ? exact : pausedReading
  return <div className="mp-water-instruments" data-open={open || undefined}>
    <div className="mp-water-bar">
      {open ? <span className="mp-water-unit">Скорости, {rateUnit}</span> : children}
      {open && !givens && <label className="mp-water-exact"><input type="checkbox" checked={precise} onChange={e => setPrecise(e.target.checked)}/>Точные значения</label>}
      <button type="button" className="mp-water-toggle" aria-label="Скорости" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 6h15m-4-4 4 4-4 4M18 14H3m4-4-4 4 4 4"/>
        </svg>{open ? 'Свернуть' : 'Скорости'}
      </button>
    </div>
    <div id={id} hidden={!open} role="group" aria-label="Скорости относительно воды и берега">
      {open && <>
        <div className="mp-water-columns" aria-hidden="true"><span>Участник</span>{columns.map(label => <span key={label}>{label}</span>)}</div>
        {actors.map((actor,i) => {
          const state = frame.actors[i]
          const given = givens?.actor(actor.id, frame.time)
          const relative = velocityThroughWater(state, current)
          const phase = state.waterMotion === 'waiting' ? 'До старта' : state.waterMotion === 'moored' ? 'У причала' :
            relative?.cmp(0) === 0 ? (current.cmp(0) === 0 ? 'Стоит' : 'Дрейфует') : undefined
          const heading = <>
            <span className={'mp-scene-marker mp-marker-'+i%3} style={{backgroundColor:seriesColor(actor.color)}}/>
            <b>{actor.name}</b>
            <small>{[phase, !playing && (givens ? given?.position : read(state.position)+' '+unit)].filter(Boolean).join(' · ')}</small>
          </>
          return <div className="mp-water-row" key={actor.id} data-actor-id={actor.id} data-position={state.position.toString()}
            data-rate={state.rate.toString()} data-distance={state.distance.toString()}>
            {onSelectActor ? <button type="button" className="mp-water-actor" aria-label={'Выбрать: '+actor.name} onClick={() => onSelectActor(actor.id)}>{heading}</button>
              : <span className="mp-water-actor">{heading}</span>}
            <Velocity label={columns[0]} shortLabel="Отн. воды" stated={given?.waterRate} value={givens ? undefined : relative} precise={precise}/>
            <Velocity label={columns[1]} stated={givens?.current} value={givens ? undefined : current} precise={precise}/>
            <Velocity label={columns[2]} shortLabel="Отн. берега" stated={given?.shoreRate} value={givens ? undefined : state.rate} precise={precise}/>
          </div>
        })}
      </>}
    </div>
  </div>
}

function FlowReading({rate, unit, oriented}: {rate: Rational; unit: string; oriented?: boolean}) {
  const short = oriented ? signed(rate, false) : pausedReading(rate)
  const full = oriented ? signed(rate, true) : exact(rate)
  if (short === full) return <strong>{short} {unit}</strong>
  return <details className="mp-flow-exact"><summary>{short} {unit}</summary>{full} {unit}</details>
}

export function TankBalance({flow, unit}: {flow: TankFlow; unit: string}) {
  return <div className="mp-tank-balance" role="group" aria-label="Баланс воды">
    <span>Изменение объёма <FlowReading rate={flow.retained} unit={unit} oriented/></span>
    {flow.overflow.cmp(0) > 0 && <span className="mp-tank-spill">Через край <FlowReading rate={flow.overflow} unit={unit}/></span>}
    {flow.dry && <span className="mp-tank-dry">Бак пуст</span>}
  </div>
}
