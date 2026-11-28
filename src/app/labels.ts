import type { Environment, Glyph } from '../domain/model'

export const environmentLabels: Record<Environment, string> = {
  road: 'Дорога', rail: 'Железная дорога', river: 'Река', lake: 'Озеро',
  ring: 'Круговая трасса', clock: 'Циферблат', work: 'Мастерская', tank: 'Бассейн',
}

export const glyphLabels: Record<Glyph, string> = {
  cyclist: 'Велосипедист', car: 'Автомобиль', train: 'Поезд', boat: 'Лодка',
  raft: 'Плот', runner: 'Бегун', hourHand: 'Часовая стрелка',
  minuteHand: 'Минутная стрелка', inlet: 'Приток', outlet: 'Сток', worker: 'Исполнитель',
}

export const defaultGlyph: Record<Environment, Glyph> = {
  road: 'cyclist', rail: 'train', river: 'boat', lake: 'boat', ring: 'runner',
  clock: 'minuteHand', tank: 'inlet', work: 'worker',
}

export function newId(prefix: string) {
  return prefix + '-' + crypto.randomUUID()
}
