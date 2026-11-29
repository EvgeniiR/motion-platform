import { illustrationIssues } from '../domain/illustration'
import type { Lesson } from '../domain/model'
import { repeatRouteMotion } from '../domain/repeatRoute'
import { compileScene } from '../domain/simulation'
import { resolveQuantity } from '../domain/units'
import { Contradiction, format, Unproved, unitName, type Solution, type Step } from './facts'

export function solveRepeatRoute(lesson: Lesson): Solution {
  if (lesson.parameters.some(p => !p.given)) throw new Unproved('Для повторяющегося маршрута нужны известные скорости, длительности и координаты.')
  const simulation = compileScene(lesson)
  if (illustrationIssues(lesson,simulation).length) throw new Contradiction('Числа в условии не согласуются с повторяющимися этапами.')
  const m = repeatRouteMotion(lesson)
  const {question,scene} = lesson
  if (question.kind === 'position' || question.kind === 'distance') {
    const time = resolveQuantity(question.minutes,lesson.parameters,'min')
    const reading = m.frameAt(time).actors[0][question.kind]
    const answer = format(reading) + ' ' + unitName(scene.unit)
    const moment = {minutes:time.toString(),caption:'Показание участника'}
    const cycles = time.div(m.cycleTime).floor()
    return {status:'solved',answer,moment,steps:[{title:'Учитываем полные циклы и остаток времени',
      body: m.finish && time.cmp(m.finish) >= 0
        ? 'После прибытия участник стоит. Показание при остановке сохраняется: ' + answer + '.'
        : 'Полных циклов — ' + cycles + ', в каждом пройдено ' + format(m.advance.add(m.retreat)) + ' ' + unitName(scene.unit) + ', смещение за цикл — ' + format(m.gain) + ' ' + unitName(scene.unit) + '. Учитываем ход в оставшиеся ' + format(time.mod(m.cycleTime)) + ' мин и получаем ' + answer + '.',moment}]}
  }
  if (question.kind !== 'arrival' || question.markId !== m.mark.id || (question.ordinal ?? 1) !== 1 ||
      resolveQuantity(question.afterMinutes, lesson.parameters, 'min').cmp(0) !== 0)
    throw new Unproved('Для этого вопроса автоматический разбор повторяющегося маршрута пока не предусмотрен.')
  const unit = unitName(scene.unit)
  const steps: Step[] = [{title:'Один полный цикл',
    body:'За первый ход участник продвигается на ' + format(m.advance) + ' ' + unit + ', затем отступает на ' + format(m.retreat) + ' ' + unit +
    '. За ' + format(m.cycleTime) + ' мин его смещение составляет ' + format(m.advance) + ' − ' + format(m.retreat) + ' = ' + format(m.gain) + ' ' + unit + '.'}]
  const firstPeak = m.initial.add(m.advance)
  if (m.finish === undefined || !m.completed || !m.remaining || !m.lastStart) {
    steps.push({title:'Проверяем ближайшую точку к цели', body:'В первом цикле наибольшая координата равна ' +
      format(firstPeak) + ' ' + unit + ', а метка находится на ' + format(m.target) + ' ' + unit + '. При неположительном смещении за цикл следующие максимумы не выше первого.'})
    return {status:'unreachable',answer:'Участник не достигнет отметки.',steps}
  }
  const extra = m.target.sub(firstPeak)
  steps.push({title:'Сколько циклов пройдёт до последнего хода',
    body:m.completed.cmp(0) === 0 ? 'Уже на первом ходе участник может достичь координаты ' + format(firstPeak) + ' ' + unit + '. Отметка лежит на этом участке.'
      : 'Наибольшая координата в первом цикле — ' + format(firstPeak) + ' ' + unit + '. Не хватает ' + format(extra) + ' ' + unit +
      '. Ищем наименьшее целое число n, при котором n · ' + format(m.gain) + ' ≥ ' + format(extra) + '. Получаем n = ' + format(m.completed) + ' полных циклов перед последним ходом.',
    moment:{minutes:m.lastStart.toString(),caption:'Начало заключительного хода'}})
  const ordinal = m.completed.add(1)
  const moment = {minutes:m.finish.toString(), markId:m.mark.id, caption:'Первое касание метки'}
  steps.push({title:'Останавливаемся при первом касании', moment,
    body:'На ходе № ' + format(ordinal) + ' остаётся пройти ' + format(m.remaining) + ' ' + unit +
      '. Это займёт ' + format(m.finish.sub(m.lastStart)) + ' мин. От начала движения пройдёт ' + format(m.lastStart) + ' + ' +
      format(m.finish.sub(m.lastStart)) + ' = ' + format(m.finish) + ' мин.'})
  return {status:'solved', answer:question.answerQuantity === 'cycle' ? format(ordinal) : format(m.finish) + ' мин', moment, steps}
}
