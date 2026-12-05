import type { Scene } from '../domain/model'
import { velocitySceneUnits } from '../domain/velocityScene'
import { tr } from '../i18n/messages'

export function extentName(scene: Scene) {
  switch (scene.environment) {
    case 'ring': return tr('Длина полного круга', 'Lap length')
    case 'clock': return tr('Полный оборот', 'Full turn')
    case 'work': return tr('Объём заказа', 'Job size')
    case 'tank': return tr('Вместимость бассейна', 'Tank capacity')
    default: return tr('Длина маршрута', 'Route length')
  }
}

export function initialStockName(scene: Scene) {
  return scene.environment === 'tank' ? tr('Воды в начале', 'Initial water volume') : tr('Выполнено в начале', 'Work already completed')
}

export function rateName(scene: Scene) {
  if (velocitySceneUnits(scene)) return tr('ускорение', 'acceleration')
  switch (scene.environment) {
    case 'river':
    case 'lake': return tr('скорость относительно воды', 'speed through water')
    case 'ring': return tr('скорость на трассе', 'track speed')
    case 'clock': return tr('скорость вращения', 'rotation rate')
    case 'work': return tr('производительность', 'work rate')
    case 'tank': return tr('расход', 'flow rate')
    default: return tr('скорость', 'speed')
  }
}
