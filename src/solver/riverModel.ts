import { tr } from '../i18n/messages'
import { unitName } from './facts'
import { modelTable } from './modelTable'

export function riverLegLabel(downstream: boolean) {
  return downstream ? tr('По течению','Downstream') : tr('Против течения','Upstream')
}

export function riverModel(rateUnit: string, distanceUnit: string, timeUnit: string, rows: Parameters<typeof modelTable>[2], followup?: string) {
  const table = modelTable(tr('Величины по этапам рейса','Quantities for each leg'), [
    tr('Скорость относительно берега, {{0}}','Speed relative to shore, {{0}}',unitName(rateUnit)),
    tr('Путь, {{0}}','Distance, {{0}}',unitName(distanceUnit)),
    tr('Длительность, {{0}}','Duration, {{0}}',unitName(timeUnit)),
  ], rows)
  return table && {...table,rowHeading:tr('Этап рейса','Leg of the voyage'),followup}
}
