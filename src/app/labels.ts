import { tr } from '../i18n/messages'
import type { Environment, Glyph, LandmarkAppearance, VesselStyle } from '../domain/model'

export const environmentLabels: Record<Environment, string> = {
  get road() { return tr('Дорога', 'Road') },
  get rail() { return tr('Железная дорога', 'Railway') },
  get river() { return tr('Река', 'River') },
  get lake() { return tr('Озеро', 'Lake') },
  get ring() { return tr('Круговая трасса', 'Circular track') },
  get clock() { return tr('Циферблат', 'Clock face') },
  get work() { return tr('Мастерская', 'Workshop') },
  get tank() { return tr('Бассейн', 'Tank') },
}

export const glyphLabels: Record<Glyph, string> = {
  get cyclist() { return tr('Велосипедист', 'Cyclist') },
  get car() { return tr('Автомобиль', 'Car') },
  get train() { return tr('Поезд', 'Train') },
  get boat() { return tr('Лодка', 'Boat') },
  get raft() { return tr('Плот', 'Raft') },
  get runner() { return tr('Бегун', 'Runner') },
  get hourHand() { return tr('Часовая стрелка', 'Hour hand') },
  get minuteHand() { return tr('Минутная стрелка', 'Minute hand') },
  get inlet() { return tr('Подающая труба', 'Inlet pipe') },
  get outlet() { return tr('Сливная труба', 'Drain pipe') },
  get worker() { return tr('Исполнитель', 'Worker') },
  get marker() { return tr('Отметка на маршруте', 'Route marker') },
}

export const vesselLabels: Record<VesselStyle, string> = {
  get barge() { return tr('Баржа', 'Barge') },
  get ship() { return tr('Корабль', 'Ship') },
}

export const landmarkAppearanceLabels: Record<LandmarkAppearance, string> = {
  get pier() { return tr('Причал', 'Pier') },
  get station() { return tr('Станция', 'Station') },
  get sign() { return tr('Знак', 'Sign') },
}

export const defaultGlyph: Record<Environment, Glyph> = {
  road: 'cyclist', rail: 'train', river: 'boat', lake: 'boat', ring: 'runner',
  clock: 'minuteHand', tank: 'inlet', work: 'worker',
}

export function newId(prefix: string) {
  return prefix + '-' + crypto.randomUUID()
}
