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
  return <details className="mp-round-exact">
    <summary aria-label={actor + ' · ' + display + ' ' + unit + ' · Точное значение'}>{display}</summary>
    <span>Точно {exactReading(value)} {unit}</span>
  </details>
}

export function RoundReadings({lesson, simulation, frame, givens, relative, playing, unit, rateUnit, onSelectActor}: {
  givens?: StatedReadings; lesson: Lesson; simulation: Simulation; frame: Frame; relative?: boolean; playing?: boolean
  unit: string; rateUnit: string; onSelectActor?: (id: string) => void
}) {
  const clock = lesson.scene.environment === 'clock'
  const laps = !clock && !relative && !playing && !givens
  const coordinate = relative ? 'Относительная координата' : clock ? 'Положение стрелки' : 'Координата'
  return <div className="mp-round-sheet"><table lang="ru" aria-label={clock ? 'Показания стрелок' : 'Показания участников'}>
    <thead><tr>
      <th scope="col">{clock ? 'Стрелка' : 'Участник'}</th>
      {!playing && <th scope="col">{coordinate}<span className="mp-heading-separator">, </span><span className="mp-heading-unit">{unit}</span></th>}
      <th scope="col">{relative ? 'Относительная скорость' : 'Скорость'}<span className="mp-heading-separator">, </span><span className="mp-heading-unit">{rateUnit}</span></th>
      {laps && <th scope="col">Полных кругов</th>}
    </tr></thead>
    <tbody>{lesson.scene.actors.map((actor, i) => {
      const state = frame.actors[i]
      const given = givens?.actor(actor.id,frame.time)
      const name = <><i className={'mp-scene-marker mp-marker-' + i%3} style={{backgroundColor:seriesColor(actor.color)}} aria-hidden="true"/>{actor.name}</>
      return <tr key={actor.id} data-actor-id={actor.id} data-position={state.position.toString()}
        data-distance={state.distance.toString()} data-rate={state.rate.toString()}>
        <th scope="row">{onSelectActor
          ? <button type="button" aria-label={'Выбрать: ' + actor.name} onClick={() => onSelectActor(actor.id)}>{name}</button>
          : <span>{name}</span>}</th>
        {!playing && <td>{givens ? given?.position ?? '—' : <Coordinate actor={actor.name} value={state.position.mod(simulation.extent)} unit={unit}/>}</td>}
        <td>{givens ? given?.commandedRate ?? '—' : exactReading(state.rate)}</td>
        {laps && <td>{state.distance.div(simulation.extent).floor().toString()}</td>}
      </tr>
    })}</tbody>
  </table></div>
}
