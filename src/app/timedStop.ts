import { tr } from '../i18n/messages'
import { isAccumulation, type Environment, type Stage } from '../domain/model'
import { newId } from './labels'

/** Insert ordinary editable stages. The resume rate retains any authored parameter or expression. */
export function timedStopStages(previous: Stage, environment: Environment): [Stage, Stage] {
  const water = environment === 'river' || environment === 'lake'
  return [
    {id:newId('stage'), start:{kind:'afterPrevious', minutes:'10'}, rate:'0', ...(water && {docked:true})},
    {id:newId('stage'), start:{kind:'afterPrevious', minutes:'5'}, rate:structuredClone(previous.rate),
      ...(previous.docked && {docked:true})},
  ]
}

export function elapsedLabel(previous: Stage | undefined, environment: Environment): string {
  if (previous?.docked) return tr('Длительность стоянки, мин', 'Time at the dock, min')
  if (previous?.rate === '0' && environment !== 'river') {
    return isAccumulation(environment)
      ? tr('Длительность перерыва, мин', 'Length of the break, min')
      : tr('Длительность остановки, мин', 'Length of the stop, min')
  }
  return tr('Длительность предыдущего этапа, мин', 'Duration of the previous stage, min')
}
