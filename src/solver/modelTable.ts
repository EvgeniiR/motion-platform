import { tr } from '../i18n/messages'
import type { ProofMoment } from './evidence'

export interface ModelTable {
  title: string
  rowHeading?: string
  columns: string[]
  columnAlignment?: ('start' | 'center' | 'end')[]
  rows: {label: string; values: string[]; total?: boolean; moment?: ProofMoment}[]
  /** Promote verified row events to the timeline when one step groups their cues. */
  timelineCues?: true
  followup?: string
}

export function modelTable(title: string, columns: string[], rows: ModelTable['rows'], rowHeading?: string): ModelTable | undefined {
  if (rows.length < 2) return undefined
  return {title, columns, rows, rowHeading}
}

export function travelModel(rows: ModelTable['rows'], speedUnit: string, lengthUnit: string, timeUnit: string, rowHeading?: string) {
  return modelTable(tr('Величины движения', 'Motion quantities'), [
    tr('Скорость, {{0}}', 'Speed, {{0}}', speedUnit),
    tr('Путь, {{0}}', 'Distance, {{0}}', lengthUnit),
    tr('Время, {{0}}', 'Time, {{0}}', timeUnit),
  ], rows, rowHeading)
}

export function workModel(rows: ModelTable['rows'], rateUnit: string, timeUnit: string, amountUnit: string, rowHeading?: string) {
  return modelTable(tr('Величины работы', 'Work quantities'), [
    tr('Производительность, {{0}}', 'Rate, {{0}}', rateUnit),
    tr('Время, {{0}}', 'Time, {{0}}', timeUnit),
    tr('Объём, {{0}}', 'Amount, {{0}}', amountUnit),
  ], rows, rowHeading)
}

export function flowModel(rows: ModelTable['rows'], rateUnit: string, timeUnit: string, volumeUnit: string, rowHeading?: string) {
  return modelTable(tr('Величины потока', 'Flow quantities'), [
    tr('Расход, {{0}}', 'Flow rate, {{0}}', rateUnit),
    tr('Время, {{0}}', 'Time, {{0}}', timeUnit),
    tr('Объём, {{0}}', 'Volume, {{0}}', volumeUnit),
  ], rows, rowHeading)
}
