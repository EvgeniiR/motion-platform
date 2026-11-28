import type { Environment } from '../domain/model'
import { environmentLabels } from './labels'

const subjects: [Environment, string, string][] = [
  ['road', 'Движение по прямой', 'M3 18l6-14m12 14L15 4M12 5v3m0 4v3m0 3v3'],
  ['river', 'Течение и собственная скорость', 'M2 16q3 3 6 0t6 0t6 0M4 11l3 3h9l4-4H5m4 0V6h5l3 4'],
  ['ring', 'Встречи и обгоны', 'M8 5h8a7 7 0 0 1 0 14H8A7 7 0 0 1 8 5zm0 4h8a3 3 0 0 1 0 6H8a3 3 0 0 1 0-6z'],
  ['tank', 'Наполнение и слив', 'M3 7v13h17V7M4 14q3-2 6 0t6 0t4 0M6 3h7v5m-2 0h4'],
  ['work', 'Совместная работа', 'M3 9h18v11H3zM8 9V5h8v4M3 13l8 2h2l8-2'],
  ['rail', 'Поезд, мост и платформа', 'M5 15V6q0-3 3-3h8q3 0 3 3v9q0 2-2 2H7q-2 0-2-2zm1-6h12m-9 8-4 5m10-5 4 5M7 20h10m-9-7h2m4 0h2'],
  ['lake', 'Движение в стоячей воде', 'M2 18q3 3 6 0t6 0t6 0M4 13h16l-4 3H8zM11 12V3l6 7h-6'],
  ['clock', 'Стрелки и углы', 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM12 5v7l5 3'],
]

export function EnvironmentPicker({choose, compare}: {choose: (env: Environment) => void; compare: (env: 'tank'|'work') => void}) {
  return <><div className="aw-subjects" role="group" aria-label="Окружение">{subjects.map(([env, description, path]) =>
    <button key={env} type="button" onClick={() => choose(env)}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path}/></svg>
      <span><strong>{environmentLabels[env]}</strong><small>{description}</small></span>
    </button>)}</div>
    <section className="wc-picker" aria-label="По отдельности и вместе"><h4>По отдельности и вместе</h4>
      <div className="wb-actions">
        <button type="button" className="wb-secondary" onClick={() => compare('tank')}>Две трубы</button>
        <button type="button" className="wb-secondary" onClick={() => compare('work')}>Два мастера</button>
      </div>
    </section></>
}
