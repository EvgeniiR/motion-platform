import { findUnitScale, splitUnit } from '../domain/unitRegistry'
import { tr } from '../i18n/messages'
import type { ProofMoment } from '../solver/evidence'
import type { ModelTable } from '../solver/modelTable'
import { sceneTimeReading, type SceneTimeUnit } from '../timeline/labels'
import { ProofText } from './ProofText'
import { ScrollableTable } from './ScrollableTable'
import { Icon } from './ui'

export function ModelTableView({model, timeUnit = 'min', onSeekMoment}: {
  model: ModelTable; timeUnit?: SceneTimeUnit; onSeekMoment?: (moment: ProofMoment) => void
}) {
  return <div className={model.columns.length >= 4 ? 'cp-model cp-model-wide' : 'cp-model'}>
    <ScrollableTable label={model.title} className="cp-model-scroll">
      <table>
        <caption>{model.title}</caption>
        <thead><tr>{model.rowHeading ? <th scope="col">{model.rowHeading}</th> : <td/>}
          {model.columns.map((column, index) => {
            const unitStart = column.lastIndexOf(', ') + 2
            const unit = column.slice(unitStart)
            const compoundUnit = unitStart > 1 && unit.includes('/') && splitUnit(unit).every((token, i) => i % 2 || findUnitScale(token))
            return <th key={index} scope="col" style={{textAlign:model.columnAlignment?.[index]}}>{compoundUnit
              ? <>{column.slice(0, unitStart)}<span className="wb-inline-quantity">{unit}</span></> : column}</th>
          })}
        </tr></thead>
        <tbody>{model.rows.map(({label, values, total, moment}, index) => <tr key={index} className={total ? 'cp-model-total' : undefined}>
          <th scope="row">{moment && onSeekMoment ? <button type="button"
            aria-label={tr('{{0}} · на сцене в {{1}}', '{{0}} · show in the scene at {{1}}', label, sceneTimeReading(moment.minutes, timeUnit))}
            onClick={() => onSeekMoment(moment)}><span><ProofText text={label}/></span><Icon name="compass" size={15}/></button> : <ProofText text={label}/>}</th>
          {values.map((value, column) => <td key={column} style={{textAlign:model.columnAlignment?.[column]}}>
            <ProofText text={value}/></td>)}
        </tr>)}</tbody>
      </table>
    </ScrollableTable>
    {model.followup && <p className="cp-model-followup"><ProofText text={model.followup}/></p>}
  </div>
}
