import type { ReactNode } from 'react'
import { exact } from '../timeline/labels'
import type { Lesson } from '../domain/model'
import type { SceneResolution } from '../solver/sceneInference'

export function SceneBasis({lesson, proof, trial, toggle, readingChoice, publicPreview = false}: {
  readingChoice?: ReactNode; lesson: Lesson; proof: SceneResolution; trial: boolean; toggle: () => void; publicPreview?: boolean
}) {
  const hidden = lesson.parameters.some(parameter => !parameter.given)
  if (!hidden && proof.kind === 'absolute') return readingChoice ?? null
  let title: string
  let description: string
  if (trial) {
    title = publicPreview ? 'Пробная сцена с публичными значениями' : 'Пробная сцена'
    description = publicPreview ? 'Так получатель увидит выбранную вами подстановку.' :
      'Движение и измерения показаны при подстановке значений из настроек.'
  } else if (proof.kind === 'absolute') {
    title = 'Сцена рассчитана по условию'
    description = 'Данных задачи хватает для показа. Искомые величины в условии по-прежнему обозначены как неизвестные.'
  } else if (proof.kind === 'relative') {
    const reference = lesson.scene.actors.find(actor => actor.id === proof.referenceActorId)!
    title = 'Движение относительно участника «' + reference.name + '»'
    description = 'Этот участник остаётся в нуле. Из условия можно определить, как меняется положение остальных относительно него.'
  } else if (proof.kind === 'underdetermined' && proof.workTotal) {
    const through = proof.workTotal[proof.workTotal.length - 1].end
    title = through.cmp(lesson.scene.duration) < 0 ? 'Общий результат определён до ' + exact(through) + ' мин включительно' : 'Можно определить, сколько сделано вместе'
    description = 'В графике и таблице доступен общий результат. Для отдельных участников данных недостаточно.'
  } else {
    title = { underdetermined: 'Данных недостаточно для однозначной сцены', inconsistent: 'Противоречие в условии',
      unsupported: 'Расчёт сцены по условию пока недоступен' }[proof.kind]
    description = proof.reason
  }
  return <div className="wb-disclosure"><div><strong>{title}</strong>{readingChoice || <p>{description}</p>}</div>
    {!lesson.workComparison && <button type="button" className="wb-secondary" aria-pressed={trial} onClick={toggle}>
      {trial ? 'Скрыть подстановку' : 'Показать пробную сцену'}
    </button>}
  </div>
}
