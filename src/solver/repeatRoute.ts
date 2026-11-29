import { tr } from '../i18n/messages'
import { illustrationIssues } from '../domain/illustration'
import type { Lesson } from '../domain/model'
import { repeatRouteMotion } from '../domain/repeatRoute'
import { compileScene } from '../domain/simulation'
import { resolveQuantity } from '../domain/units'
import { Contradiction, format, Unproved, unitName, type Solution, type Step } from './facts'

export function solveRepeatRoute(lesson: Lesson): Solution {
  if (lesson.parameters.some(p => !p.given)) throw new Unproved(tr('Для повторяющегося маршрута нужны известные скорости, длительности и координаты.',
    'A repeating route requires known speeds, durations and coordinates.'))
  const simulation = compileScene(lesson)
  if (illustrationIssues(lesson,simulation).length) throw new Contradiction(tr('Числа в условии не согласуются с повторяющимися этапами.',
    'The given values are inconsistent with the repeating stages.'))
  const m = repeatRouteMotion(lesson)
  const {question,scene} = lesson
  if (question.kind === 'position' || question.kind === 'distance') {
    const time = resolveQuantity(question.minutes,lesson.parameters,'min')
    const reading = m.frameAt(time).actors[0][question.kind]
    const answer = format(reading) + ' ' + unitName(scene.unit)
    const moment = {minutes:time.toString(),caption:tr('Показание участника', 'Participant reading')}
    const cycles = time.div(m.cycleTime).floor()
    return {status:'solved',answerKey:reading.toString(),answer,moment,steps:[{title:tr('Учитываем полные циклы и остаток времени', 'Count the complete cycles and use the time left over'),
      body: m.finish && time.cmp(m.finish) >= 0
        ? tr('После прибытия участник стоит. Показание при остановке сохраняется: {{0}}.',
          'The participant stops on arrival, so the reading stays at {{0}}.',
          answer)
        : tr('Полных циклов — {{0}}, в каждом пройдено {{1}} {{2}}, смещение за цикл — {{3}} {{2}}. Учитываем ход в оставшиеся {{4}} мин и получаем {{5}}.',
          'There are {{0}} complete cycles. Each covers {{1}} {{2}} with a net displacement of {{3}} {{2}}. Including the motion in the remaining {{4}} min gives {{5}}.',
          cycles.toString(), format(m.advance.add(m.retreat)), unitName(scene.unit), format(m.gain), format(time.mod(m.cycleTime)), answer),moment}]}
  }
  if (question.kind !== 'arrival' || question.markId !== m.mark.id || (question.ordinal ?? 1) !== 1 ||
      resolveQuantity(question.afterMinutes, lesson.parameters, 'min').cmp(0) !== 0)
    throw new Unproved(tr('Для этого вопроса автоматический разбор повторяющегося маршрута пока не предусмотрен.',
      'There is no automatic solution for this question on a repeating route yet.'))
  const unit = unitName(scene.unit)
  const steps: Step[] = [{title:tr('Один полный цикл', 'One complete cycle'),
    body:tr('За первый ход участник продвигается на {{0}} {{1}}, затем отступает на {{2}} {{1}}. За {{3}} мин его смещение составляет {{0}} − {{2}} = {{4}} {{1}}.',
      'The participant advances {{0}} {{1}}, then retreats {{2}} {{1}}. The displacement over {{3}} min is {{0}} − {{2}} = {{4}} {{1}}.',
      format(m.advance), unit, format(m.retreat), format(m.cycleTime), format(m.gain))}]
  const firstPeak = m.initial.add(m.advance)
  if (m.finish === undefined || !m.completed || !m.remaining || !m.lastStart) {
    steps.push({title:tr('Проверяем ближайшую точку к цели', 'Find the closest point to the target'), body:tr('В первом цикле наибольшая координата равна {{0}} {{1}}, а метка находится на {{2}} {{1}}. При неположительном смещении за цикл следующие максимумы не выше первого.',
      'The greatest coordinate in the first cycle is {{0}} {{1}}. The landmark is at {{2}} {{1}}. Each cycle has zero or negative net displacement, so no later cycle goes any farther forward.',
      format(firstPeak), unit, format(m.target))})
    return {status:'unreachable',answer:tr('Участник не достигнет отметки.', 'The participant never reaches the landmark.'),steps}
  }
  const extra = m.target.sub(firstPeak)
  steps.push({title:tr('Сколько циклов пройдёт до последнего хода', 'Count the full cycles before the final advance'),
    body:m.completed.cmp(0) === 0 ? tr('Уже на первом ходе участник может достичь координаты {{0}} {{1}}. Отметка лежит на этом участке.',
      'The first advance can reach {{0}} {{1}}. The landmark lies on this leg.',
      format(firstPeak), unit)
      : tr('Наибольшая координата в первом цикле — {{0}} {{1}}. Не хватает {{2}} {{1}}. Ищем наименьшее целое число n, при котором n · {{3}} ≥ {{2}}. Значит, до последнего движения вперёд число полных циклов равно {{4}}.',
        'The greatest coordinate in the first cycle is {{0}} {{1}}, which is {{2}} {{1}} short of the landmark. Find the smallest integer n for which n · {{3}} ≥ {{2}}. There are n = {{4}} complete cycles before the final advance.',
        format(firstPeak), unit, format(extra), format(m.gain), format(m.completed)),
    moment:{minutes:m.lastStart.toString(),caption:tr('Начало заключительного хода', 'Start of the final advance')}})
  const ordinal = m.completed.add(1)
  const moment = {minutes:m.finish.toString(), markId:m.mark.id, caption:tr('Первое прибытие к отметке', 'First arrival at the landmark')}
  steps.push({title:tr('Первое прибытие к отметке', 'First arrival at the landmark'), moment,
    body:tr('При движении вперёд в {{0}}-й раз остаётся пройти {{1}} {{2}}. Это займёт {{3}} мин. От начала движения пройдёт {{4}} + {{3}} = {{5}} мин.',
      'On advance {{0}}, the participant needs to cover another {{1}} {{2}}. This takes {{3}} min. The total time from the start is {{4}} + {{3}} = {{5}} min.',
      format(ordinal), format(m.remaining), unit, format(m.finish.sub(m.lastStart)), format(m.lastStart), format(m.finish))})
  const answerKey = (question.answerQuantity === 'cycle' ? ordinal : m.finish).toString()
  return {status:'solved', answerKey, answer:question.answerQuantity === 'cycle' ? format(ordinal) : tr('{{0}} мин', '{{0}} min', format(m.finish)), moment, steps}
}
