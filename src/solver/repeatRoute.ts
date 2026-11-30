import { tr } from '../i18n/messages'
import { illustrationIssues } from '../domain/illustration'
import { minutesPerPeriod, type Lesson } from '../domain/model'
import { repeatRouteMotion } from '../domain/repeatRoute'
import { compileScene } from '../domain/simulation'
import { resolveQuantity, sceneUnits } from '../domain/units'
import { divisionText } from './notation'
import { Contradiction, format, Unproved, unitName, type Solution, type Step } from './facts'
import { modelTable } from './modelTable'

export function solveRepeatRoute(lesson: Lesson): Solution {
  if (lesson.parameters.some(p => !p.given)) throw new Unproved(tr('Для повторяющегося маршрута нужны известные скорости, длительности и координаты.',
    'A repeating route requires known speeds, durations and coordinates.'))
  const simulation = compileScene(lesson)
  if (illustrationIssues(lesson,simulation).length) throw new Contradiction(tr('Числа в условии не согласуются с повторяющимися этапами.',
    'The given values are inconsistent with the repeating stages.'))
  const m = repeatRouteMotion(lesson)
  const {question,scene} = lesson
  const unit = unitName(scene.unit)
  const period = minutesPerPeriod(scene.period), returnTime = m.cycleTime.sub(m.forwardTime)
  const timeUnit = unitName(scene.period === 'hour' ? 'h' : 'min')
  const needsPath = question.kind === 'position' || question.kind === 'distance'
  const cycleModel = modelTable(tr('Величины одного полного цикла', 'Quantities in one complete cycle'), [
    tr('Длительность, {{0}}', 'Duration, {{0}}', timeUnit),
    ...(needsPath ? [tr('Путь, {{0}}', 'Distance, {{0}}', unit)] : []),
    tr('Смещение, {{0}}', 'Displacement, {{0}}', unit),
  ], [
    {label:tr('Вперёд', 'Forward'), values:[format(m.forwardTime.div(period)), ...(needsPath ? [format(m.advance)] : []), format(m.advance)]},
    {label:m.retreat.cmp(0) === 0 ? tr('Остановка', 'Stop') : tr('Назад', 'Back'),
      values:[format(returnTime.div(period)), ...(needsPath ? [format(m.retreat)] : []), m.retreat.cmp(0) === 0 ? '0' : '−' + format(m.retreat)]},
    {label:tr('Весь цикл', 'Complete cycle'), values:[format(m.cycleTime.div(period)),
      ...(needsPath ? [format(m.advance) + ' + ' + format(m.retreat) + ' = ' + format(m.advance.add(m.retreat))] : []),
      format(m.advance) + ' − ' + format(m.retreat) + ' = ' + format(m.gain)], total:true},
  ], tr('Этап', 'Leg'))
  if (question.kind === 'position' || question.kind === 'distance') {
    const time = resolveQuantity(question.minutes,lesson.parameters,'min')
    const reading = m.frameAt(time).actors[0][question.kind]
    const answer = format(reading) + ' ' + unitName(scene.unit)
    const moment = {minutes:time.toString(),caption:tr('Показание участника', 'Participant reading')}
    const cycles = time.div(m.cycleTime).floor()
    const stopped = m.finish && time.cmp(m.finish) >= 0
    return {status:'solved',answerKey:reading.toString(),answer,moment,steps:[{title:tr('Учитываем полные циклы и остаток времени', 'Count the complete cycles and use the time left over'),
      body: stopped
        ? tr('После прибытия участник стоит. Показание при остановке сохраняется: {{0}}.',
          'The participant stops on arrival, so the reading stays at {{0}}.',
          answer)
        : tr('Полных циклов — {{0}}, в каждом пройдено {{1}} {{2}}, смещение за цикл — {{3}} {{2}}. Учитываем ход в оставшиеся {{4}} мин и получаем {{5}}.',
          'There are {{0}} complete cycles. Each covers {{1}} {{2}} with a net displacement of {{3}} {{2}}. Including the motion in the remaining {{4}} min gives {{5}}.',
          cycles.toString(), format(m.advance.add(m.retreat)), unit, format(m.gain), format(time.mod(m.cycleTime)), answer),moment,
      model: stopped ? undefined : cycleModel}]}
  }
  if (question.kind !== 'arrival' || question.markId !== m.mark.id || (question.ordinal ?? 1) !== 1 ||
      resolveQuantity(question.afterMinutes, lesson.parameters, 'min').cmp(0) !== 0)
    throw new Unproved(tr('Для этого вопроса автоматический разбор повторяющегося маршрута пока не предусмотрен.',
      'There is no automatic solution for this question on a repeating route yet.'))
  const backRate = resolveQuantity(m.actor.stages[1].rate,lesson.parameters,sceneUnits(scene).rate).abs()
  const steps: Step[] = [{title:tr('Один полный цикл', 'One complete cycle'),
    body:question.answerQuantity === 'cycle'
      ? tr('В полном цикле участник проходит {{0}} {{3}} вперёд и {{1}} {{3}} назад. За полный цикл он продвигается на {{0}} − {{1}} = {{2}} {{3}}.',
        'In a complete cycle the participant advances {{0}} {{3}} and goes back {{1}} {{3}}. The net advance per complete cycle is {{0}} − {{1}} = {{2}} {{3}}.',
        format(m.advance),format(m.retreat),format(m.gain),unit)
      : tr('Вперёд участник движется {{0}} {{1}} и проходит {{2}} × {{0}} = {{3}} {{4}}. Назад за {{5}} {{1}} он проходит {{6}} × {{5}} = {{7}} {{4}}. Смещение за полный цикл равно {{3}} − {{7}} = {{8}} {{4}}.',
      'The forward leg lasts {{0}} {{1}} and covers {{2}} × {{0}} = {{3}} {{4}}. The return leg lasts {{5}} {{1}} and covers {{6}} × {{5}} = {{7}} {{4}}. The net movement per complete cycle is {{3}} − {{7}} = {{8}} {{4}}.',
      format(m.forwardTime.div(period)),timeUnit,format(m.forwardRate),format(m.advance),unit,format(returnTime.div(period)),format(backRate),format(m.retreat),format(m.gain)),
    model:cycleModel}]
  const firstPeak = m.initial.add(m.advance)
  if (m.finish === undefined || !m.completed || !m.remaining || !m.lastStart) {
    steps.push({title:tr('Проверяем ближайшую точку к цели', 'Find the closest point to the target'), body:tr('В первом цикле наибольшая координата равна {{0}} {{1}}, а метка находится на {{2}} {{1}}. При неположительном смещении за цикл следующие максимумы не выше первого.',
      'The greatest coordinate in the first cycle is {{0}} {{1}}. The landmark is at {{2}} {{1}}. Each cycle has zero or negative net displacement, so no later cycle goes any farther forward.',
      format(firstPeak), unit, format(m.target))})
    return {status:'unreachable',answer:tr('Участник не достигнет отметки.', 'The participant never reaches the landmark.'),steps}
  }
  const extra = m.target.sub(firstPeak)
  steps.push({title:tr('Сколько циклов пройдёт до последнего хода', 'Count the full cycles before the final advance'),
    methodKey:m.completed.cmp(0) === 0 ? 'reaches-on-first-advance' : 'compare-cycle-peaks',
    body:m.completed.cmp(0) === 0 ? tr('Уже на первом ходе участник может достичь координаты {{0}} {{1}}. Отметка лежит на этом участке.',
      'The first advance can reach {{0}} {{1}}. The landmark lies on this leg.',
      format(firstPeak), unit)
      : m.completed.cmp(5) <= 0 ? tr('Первый ход вперёд заканчивается на отметке {{0}} {{1}}. Каждый следующий ход может довести на {{2}} {{1}} дальше. Без остановки у метки ходы заканчивались бы на отметках {{3}} {{1}}. Метку {{4}} {{1}} участник впервые достигает на последнем из этих ходов.',
        'The first advance ends at {{0}} {{1}}. Each later advance can reach {{2}} {{1}} farther. Without stopping at the landmark, the advances would end at {{3}} {{1}}. The participant first reaches {{4}} {{1}} on the last of those advances.',
        format(firstPeak),unit,format(m.gain),Array.from({length:Number(m.completed.numerator)+1},(_,i)=>format(firstPeak.add(m.gain.mul(i)))).join(', '),format(m.target))
      : tr('В первый раз участник доходит до отметки {{0}} {{1}}. До цели не хватает {{2}} − {{0}} = {{3}} {{1}}. Каждый следующий ход вперёд позволяет продвинуться ещё на {{4}} {{1}}. Делим {{5}} = {{6}}. Чтобы пройти весь остаток, число дополнительных ходов вперёд должно быть целым и не меньше {{6}}. Получается {{7}}.',
        'The first advance reaches {{0}} {{1}}, which leaves {{2}} − {{0}} = {{3}} {{1}} to the target. Each later advance can reach {{4}} {{1}} farther. Divide {{5}} = {{6}}. The number of additional advances must be a whole number at least {{6}}. This gives {{7}}.',
        format(firstPeak),unit,format(m.target),format(extra),format(m.gain),divisionText(extra,m.gain),format(extra.div(m.gain)),format(m.completed)),
    moment:{minutes:m.lastStart.toString(),caption:tr('Начало заключительного хода', 'Start of the final advance')}})
  const ordinal = m.completed.add(1)
  const moment = {minutes:m.finish.toString(), markId:m.mark.id, caption:tr('Первое прибытие к отметке', 'First arrival at the landmark')}
  steps.push({title:tr('Первое прибытие к отметке', 'First arrival at the landmark'), moment,
    body:question.answerQuantity === 'cycle' ? tr('В каждом цикле один ход вперёд. Значит, участник впервые достигает отметки в цикле номер {{0}}{{1}}.',
      'There is one forward leg in each cycle. The target is first reached in cycle {{0}}{{1}}.',m.completed.cmp(0) === 0 ? '' : '1 + '+format(m.completed)+' = ', format(ordinal))
      : tr('При движении вперёд в {{0}}-й раз остаётся пройти {{1}} {{2}}. Это займёт {{3}} мин. От начала движения пройдёт {{4}} + {{3}} = {{5}} мин.',
      'On advance {{0}}, the participant needs to cover another {{1}} {{2}}. This takes {{3}} min. The total time from the start is {{4}} + {{3}} = {{5}} min.',
      format(ordinal), format(m.remaining), unit, format(m.finish.sub(m.lastStart)), format(m.lastStart), format(m.finish))})
  const answerKey = (question.answerQuantity === 'cycle' ? ordinal : m.finish).toString()
  return {status:'solved', answerKey, answer:question.answerQuantity === 'cycle' ? format(ordinal) : tr('{{0}} мин', '{{0}} min', format(m.finish)), moment, steps}
}
