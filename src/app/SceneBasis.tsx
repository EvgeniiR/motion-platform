import { tr } from '../i18n/messages'
import { displayLesson } from '../content/builtinLocale'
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
    title = publicPreview ? tr('Пробная сцена с публичными значениями', 'Trial scene with public values') : tr('Пробная сцена', 'Trial scene')
    description = publicPreview ? tr('Так получатель увидит выбранную вами подстановку.', 'This is how recipients will see the trial values you chose.') :
      tr('Движение и измерения показаны при подстановке значений из настроек.', 'Motion and measurements use trial values from the settings.')
  } else if (proof.kind === 'absolute') {
    title = tr('Сцена рассчитана по условию', 'Scene calculated from the givens')
    description = tr('Данных задачи хватает для показа. Искомые величины в условии по-прежнему обозначены как неизвестные.', 'The givens determine this scene. The problem still shows the quantities to find as unknowns.')
  } else if (proof.kind === 'relative') {
    const reference = displayLesson(lesson).scene.actors.find(actor => actor.id === proof.referenceActorId)!
    title = tr('Движение относительно участника «{{0}}»', 'Motion relative to {{0}}', reference.name)
    description = tr('Этот участник остаётся в нуле. Из условия можно определить, как меняется положение остальных относительно него.', 'This participant stays at zero. The givens determine how the others move relative to this participant.')
  } else if (proof.kind === 'underdetermined' && proof.workTotal) {
    const through = proof.workTotal[proof.workTotal.length - 1].end
    title = through.cmp(lesson.scene.duration) < 0 ? tr('Общий результат определён до {{0}} мин включительно', 'Combined output is known through {{0}} min', exact(through)) : tr('Можно определить, сколько сделано вместе', 'Combined output can be determined')
    description = tr('В графике и таблице доступен общий результат. Для отдельных участников данных недостаточно.', 'The graph and table show combined output. There is insufficient information to determine each participant’s output.')
  } else {
    title = { underdetermined: tr('Данных недостаточно для однозначной сцены', 'The givens do not determine a unique scene'), inconsistent: tr('Противоречие в условии', 'Inconsistent givens'),
      unsupported: tr('Расчёт сцены по условию пока недоступен', 'This scene cannot yet be calculated from the givens') }[proof.kind]
    description = proof.reason
  }
  return <div className="wb-disclosure"><div><strong>{title}</strong>{readingChoice || <p>{description}</p>}</div>
    {!lesson.workComparison && <button type="button" className="wb-secondary" aria-pressed={trial} onClick={toggle}>
      {trial ? tr('Скрыть подстановку', 'Hide trial values') : tr('Показать пробную сцену', 'Show trial scene')}
    </button>}
  </div>
}
