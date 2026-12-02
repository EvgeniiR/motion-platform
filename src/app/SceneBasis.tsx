import { tr } from '../i18n/messages'
import { displayLesson } from '../content/builtinLocale'
import type { ReactNode } from 'react'
import { sceneTimeReading, sceneTimeUnit } from '../timeline/labels'
import type { Lesson } from '../domain/model'
import { pairedTrialCaption } from '../solver/pairedContributions'
import type { SceneResolution } from '../solver/sceneInference'
import { appLocale } from '../i18n/locale'
import { parameterUses } from './authoringNavigation'

export function SceneBasis({lesson, proof, trial, toggle, readingChoice, publicPreview = false, answerDetermined = false}: {
  readingChoice?: ReactNode; lesson: Lesson; proof: SceneResolution; trial: boolean; toggle: () => void; publicPreview?: boolean; answerDetermined?: boolean
}) {
  const paired = pairedTrialCaption(lesson)
  const hidden = lesson.parameters.some(parameter => !parameter.given)
  if (!hidden && proof.kind === 'absolute') return readingChoice ?? null
  let title: string
  let description: string
  if (trial) {
    title = publicPreview ? tr('Пробная сцена для просмотра по ссылке', 'Trial scene for viewers of the link') : tr('Пробная сцена', 'Trial scene')
    description = publicPreview ? tr('Так получатель увидит выбранную вами подстановку.', 'This is how recipients will see the trial values you chose.') :
      tr('Для показа взяты пробные значения из настроек.', 'The scene uses trial values from the settings.')
  } else if (proof.kind === 'absolute') {
    title = paired ?? tr('Сцена рассчитана по условию', 'Scene calculated from the givens')
    description = tr('Данных задачи хватает для расчёта сцены. Искомые величины остаются неизвестными в условии.', 'The givens determine the scene. The quantities to find still appear as unknowns in the problem.')
  } else if (proof.kind === 'relative') {
    const reference = displayLesson(lesson).scene.actors.find(actor => actor.id === proof.referenceActorId)!
    title = tr('Движение относительно участника «{{0}}»', 'Motion relative to {{0}}', reference.name)
    description = tr('Положение этого участника принято за ноль.', 'This participant’s position is zero in this frame.')
  } else if (proof.kind === 'underdetermined' && proof.workTotal) {
    const through = proof.workTotal[proof.workTotal.length - 1].end
    title = through.cmp(lesson.scene.duration) < 0 ? tr('Общий результат определён до {{0}} включительно', 'Combined output is known through {{0}}', sceneTimeReading(through, sceneTimeUnit(lesson))) : tr('Можно определить, сколько сделано вместе', 'Combined output can be determined')
    description = tr('В графике и таблице доступен общий результат. Для отдельных участников данных недостаточно.', 'The graph and table show combined output. There is insufficient information to determine each participant’s output.')
  } else if (proof.kind === 'underdetermined' && (answerDetermined || proof.determinedAnswer)) {
    title = tr('Условие определяет ответ задачи', 'The givens determine the answer')
    const varying = proof.determinedAnswer?.varyingParameters ?? proof.varyingParameters ?? []
    const displayed = displayLesson(lesson)
    const labels = displayed.parameters.filter(parameter => varying.includes(parameter.id) &&
      parameterUses(displayed, parameter.id).some(use => use.section !== 'Вопрос' && use.section !== 'Равенства'))
      .map(parameter => tr('«{{0}}»','“{{0}}”',parameter.label))
    description = labels.length
      ? tr('Пробные сцены могут отличаться значениями для {{0}}.', 'Trial scenes can use different values for {{0}}.', new Intl.ListFormat(appLocale()).format(labels))
      : tr('Для показа сцены нужны дополнительные данные.', 'Showing the scene needs additional data.')
  } else {
    title = { underdetermined: tr('Условие допускает несколько вариантов сцены', 'The givens allow more than one possible scene'), inconsistent: tr('Противоречие в условии', 'Inconsistent givens'),
      unsupported: tr('Сцену пока не удалось рассчитать по условию', 'The scene couldn’t be calculated from the problem') }[proof.kind]
    description = proof.reason
  }
  return <div className="wb-disclosure"><div><strong>{title}</strong>{readingChoice || <p>{description}</p>}</div>
    {!lesson.workComparison && <button type="button" className="wb-secondary" aria-pressed={trial} onClick={toggle}>
      {trial ? tr('Скрыть пробную сцену', 'Hide trial scene') : tr('Показать пробную сцену', 'Show trial scene')}
    </button>}
  </div>
}
