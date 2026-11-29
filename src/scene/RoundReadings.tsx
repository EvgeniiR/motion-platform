import { useId } from 'react'
import { displayQuantityUnit } from '../domain/units'
import { tr } from '../i18n/messages'
import type { Lesson } from '../domain/model'
import type { Frame, Simulation } from '../domain/simulation'
import type { Rational } from '../domain/rational'
import { comparisonReading, pausedReading } from '../timeline/readings'
import { seriesColor } from './seriesColor'

import type { StatedReadings } from './statedReadings'

function exactReading(value: Rational) {
  const display = pausedReading(value)
  return display.startsWith('≈') ? value.toString() : display
}

function Coordinate({value, unit, actor}: {value: Rational; unit: string; actor: string}) {
  const display = comparisonReading(value)
  if (!display.startsWith('≈')) return <strong>{display}</strong>
  const label = displayQuantityUnit(unit, value)
  return <details className="mp-round-exact">
    <summary aria-label={tr('{{0}} · {{1}} {{2}} · Точное значение', '{{0}} · {{1}} {{2}} · Exact value', actor, display, label)}>{display}</summary>
    <span>{tr('Точное значение', 'Exact value')} {exactReading(value)} {label}</span>
  </details>
}

export function RoundReadings({lesson, simulation, frame, givens, relative, playing, unit, rateUnit, onSelectActor}: {
  givens?: StatedReadings; lesson: Lesson; simulation: Simulation; frame: Frame; relative?: boolean; playing?: boolean
  unit: string; rateUnit: string; onSelectActor?: (id: string) => void
}) {
  const origin = useId()
  const clock = lesson.scene.environment === 'clock'
  const laps = !clock && !relative && !playing && !givens
  const coordinate = relative ? tr('Относительная координата', 'Relative position') : clock ? tr('Положение стрелки', 'Hand position') : tr('Координата', 'Position')
  return <div className="mp-round-sheet"><table aria-describedby={clock && !relative ? origin : undefined} aria-label={clock ? tr('Показания стрелок', 'Clock hand readings') : tr('Координаты и скорости участников', 'Participant positions and velocities')}>
    <thead><tr>
      <th scope="col">{clock ? tr('Стрелка', 'Hand') : tr('Участник', 'Participant')}</th>
      {!playing && <th scope="col">{coordinate}<span className="mp-heading-separator">, </span><span className="mp-heading-unit">{unit}</span></th>}
      <th scope="col">{relative ? tr('Относительная скорость со знаком', 'Signed relative velocity') : tr('Скорость со знаком', 'Signed velocity')}<span className="mp-heading-separator">, </span><span className="mp-heading-unit">{rateUnit}</span></th>
      {laps && <th scope="col">{tr('Полные круги', 'Full laps')}</th>}
    </tr></thead>
    <tbody>{lesson.scene.actors.map((actor, i) => {
      const state = frame.actors[i]
      const given = givens?.actor(actor.id,frame.time)
      const name = <><i className={'mp-scene-marker mp-marker-' + i%3} style={{backgroundColor:seriesColor(actor.color)}} aria-hidden="true"/>{actor.name}</>
      return <tr key={actor.id} data-actor-id={actor.id} data-position={state.position.toString()}
        data-distance={state.distance.toString()} data-rate={state.rate.toString()}>
        <th scope="row">{onSelectActor
          ? <button type="button" aria-label={tr('Настройки · {{0}}', 'Settings for {{0}}', actor.name)} onClick={() => onSelectActor(actor.id)}>{name}</button>
          : <span>{name}</span>}</th>
        {!playing && <td>{givens ? given?.position ?? '—' : <Coordinate actor={actor.name} value={state.position.mod(simulation.extent)} unit={unit}/>}</td>}
        <td>{givens ? given?.commandedRate ?? '—' : exactReading(state.rate)}</td>
        {laps && <td>{state.distance.div(simulation.extent).floor().toString()}</td>}
      </tr>
    })}</tbody>
  </table>
    {clock && !relative && <p id={origin} className="mp-clock-origin">{tr('Ноль у отметки 12. Положительное направление — по часовой стрелке.', 'Zero is at 12 o’clock. Clockwise is positive.')}</p>}
  </div>
}
