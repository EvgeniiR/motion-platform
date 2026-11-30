import { actorProseName } from '../content/actorProseName'
import { tr } from '../i18n/messages'
import { minutesPerPeriod, sameScalar, type Actor } from '../domain/model'
import { compactRingFinishSources, lapGainByFinish, stagedRingFinishSources } from '../domain/ringFinishRace'
import { ringOvertakeSources } from '../domain/ringOvertakes'
import { displayUnit, sceneUnits } from '../domain/units'
import { q } from '../domain/rational'
import { format, reader, unitName, type Problem, type Solution, type Step } from './facts'
import { divisionText, symbolFor } from './notation'
import { modelTable, travelModel } from './modelTable'

type Solved = Extract<Solution,{status:'solved'}>

/** The initial advantage equals both the early starter's distance before the
 * second start and the gain made by the late starter before their first pass. */
function observedPasses(problem:Problem, result:Solved, late:Actor, early:Actor):Step[] | undefined {
  const {scene} = problem, read = reader(problem)
  for (const terms of ringOvertakeSources(problem, early, late)) {
      if (read(terms.firstStart,'min').exact().cmp(0) !== 0) continue
      const delay = read(terms.delay,'min').exact(), interval = read(terms.nextPass,'min').exact()
      if (delay.cmp(0) <= 0 || interval.cmp(0) <= 0) continue
      const lap = read(scene.extent,scene.unit).exact(), rateUnit = unitName(scene.unit + '/min')
      const gain = lap.div(interval)
      const first = read(terms.firstPass,'min').exact(), lead = gain.mul(first)
      if (lead.cmp(0) <= 0 || lead.cmp(lap) >= 0) continue
      const slower = lead.div(delay), faster = slower.add(gain)
      if (faster.toString() !== result.answerKey) continue
      const firstOvertake = {minutes:delay.add(first).toString(),caption:tr('Первый обгон','First overtake')}
      const secondOvertake = {minutes:delay.add(first).add(interval).toString(),caption:tr('Следующий обгон','Next overtake')}
      const gainModel = modelTable(tr('Как второй участник сокращает отрыв', 'How the late starter gains on the leader'), [
        tr('Длительность, мин', 'Duration, min'),
        tr('Выигрыш в пути, {{0}}', 'Distance gained, {{0}}', unitName(scene.unit)),
      ], [
        {label:tr('До первого обгона после второго старта', 'Second start to first pass'),
          values:[format(first),format(gain) + ' × ' + format(first) + ' = ' + format(lead)], moment:firstOvertake},
        {label:tr('Между двумя обгонами', 'Between the two passes'),
          values:[format(interval),format(lap)], moment:secondOvertake},
      ])
      return [{title:tr('Разность скоростей', 'Speed difference'),
        body:tr('При первом обгоне участники поравнялись. До следующего обгона второй прошёл ровно на круг больше первого. Разность их скоростей равна {{0}} = {{1}} {{2}}.',
          'At the first pass the two were side by side. By the next pass the late starter had covered exactly one lap more. Their speed difference was {{0}} = {{1}} {{2}}.',
          divisionText(lap,interval), format(gain), rateUnit),
        moment:firstOvertake, model:gainModel},
        {title:tr('Фора к старту второго участника', 'Lead at the second start'),
          body:tr('К старту второго участника первый ещё не прошёл целый круг. Весь его путь за это время и был начальным отрывом. Второй отыграл этот отрыв за {{0}} мин, значит, он равен {{1}} × {{0}} = {{2}} {{3}}.',
            'When the late starter set off, the early starter had yet to complete a lap. The distance already covered was therefore the head start. The late starter made it up in {{0}} min, so it was {{1}} × {{0}} = {{2}} {{3}}.',
            format(first),format(gain),format(lead),unitName(scene.unit)),
          moment:{minutes:delay.toString(),caption:tr('Старт второго участника','Late starter sets off')}},
        {title:tr('Скорости участников', 'The two speeds'),
          body:tr('Первый прошёл это расстояние за {{0}} мин до старта второго. Его скорость равна {{1}} = {{2}} {{3}}. Второй двигался быстрее на {{4}} {{3}}, значит, его скорость равна {{2}} + {{4}} = {{5}} {{3}}.',
            'The early starter covered that distance in {{0}} min, at {{1}} = {{2}} {{3}}. The late starter was {{4}} {{3}} faster, so their speed was {{2}} + {{4}} = {{5}} {{3}}.',
            format(delay), divisionText(lead,delay), format(slower), rateUnit, format(gain), format(faster))}]
  }
}

/** Recognize a common course and two full-race times joined by the stated
 * finish gap. The first full-lap gain must occur while both are still racing. */
function finishGap(problem:Problem, result:Solved, slow:Actor, fast:Actor):Step[] | undefined {
  const read = reader(problem), {scene} = problem
  const course = stagedRingFinishSources(problem,slow,fast)
  if (!course || course.starts.some(time => read(time,'min').exact().cmp(0) !== 0) ||
      course.stopRates.some(rate => read(rate,sceneUnits(scene).rate).exact().cmp(0) !== 0)) return
  const laps = read(course.laps,'1').exact(), lap = read(scene.extent,scene.unit).exact()
  const race = lap.mul(laps), gap = read(course.gap,'min').exact(), passTime = read(course.passTime,'min').exact()
  if (!lapGainByFinish(laps,passTime,gap)) return
  const hour = scene.period === 'hour', period = hour ? q(60) : q(1)
  // The algebra engine has already found the exact root. Verify the same root
  // in finish-time coordinates before showing its positive-square derivation.
  const slowTime = race.div(q(result.answerKey)).mul(period)
  const fastTime = slowTime.sub(gap), half = gap.div(2), product = laps.mul(gap).mul(passTime)
  if (fastTime.cmp(passTime) < 0 || fastTime.mul(slowTime).cmp(product) !== 0) return
  const center = fastTime.add(half), square = product.add(half.mul(half))
  const unit = unitName(scene.unit), rateUnit = unitName(scene.unit + (hour ? '/h' : '/min'))
  const fastCaption = tr('Финиш первого участника','First finisher'), slowCaption = tr('Финиш второго участника','Second finisher')
  const slowDuration = slowTime.div(period)
  const passFactor = format(passTime).includes('/') ? '(' + format(passTime) + ')' : format(passTime)
  const passCheck = fastTime.cmp(passTime) === 0
    ? tr('Обгон на круг произошёл как раз на финише победителя.', 'The winner gained the lap just as they finished.')
    : tr('Обгон на {{0}} мин произошёл до этого финиша.', 'The pass at {{0}} min came before this finish.',format(passTime))
  const converted = hour ? tr(' Это {{0}} ч.', ' This is {{0}} h.',format(slowDuration)) : ''
  const lapCount = format(laps), slowDurationText = 'T + ' + format(gap)
  const finishModel = modelTable(tr('Два финиша на одной дистанции', 'Two finishes over the same distance'), [
    tr('Число кругов', 'Laps'),
    tr('Длительность, мин', 'Duration, min'),
    tr('Скорость, кругов/мин', 'Speed, laps/min'),
  ], [
    {label:fast.name, values:[lapCount,'T',lapCount + '/T']},
    {label:slow.name, values:[lapCount,slowDurationText,lapCount + '/(' + slowDurationText + ')']},
  ])
  return [{title:tr('Скорости в кругах за минуту', 'Speeds in laps per minute'),
    body:tr('Пусть T — время от старта до первого финиша в минутах. {{2}} финиширует позже и тратит T + {{0}} мин. Число кругов ({{1}}) делим на время каждого участника. Скорости в кругах за минуту равны {{1}}/T и {{1}}/(T + {{0}}).',
      'Let T be the winner’s time in minutes. {{2}} finishes later and takes T + {{0}} min. Dividing the {{1}} laps by each time gives their speeds in laps per minute, {{1}}/T and {{1}}/(T + {{0}}).',
      format(gap),lapCount,actorProseName(slow, 'start')), model:finishModel},
    {title:tr('Обгон на круг', 'A one-lap gain'),
      body:tr('Победитель выигрывает один круг за {{0}} мин. Разность скоростей в кругах за минуту равна {{1}}/T − {{1}}/(T + {{2}}) = 1/{{4}}. У дробей слева общий знаменатель T(T + {{2}}), а числитель равен {{1}} × {{2}}. Поэтому T(T + {{2}}) = {{1}} × {{0}} × {{2}} = {{3}}.',
        'The winner gains a full lap in {{0}} min. The speed difference in laps per minute is {{1}}/T − {{1}}/(T + {{2}}) = 1/{{4}}. The fractions on the left have common denominator T(T + {{2}}), and their combined numerator is {{1}} × {{2}}. Hence T(T + {{2}}) = {{1}} × {{0}} × {{2}} = {{3}}.',
        format(passTime),format(laps),format(gap),format(product),passFactor),moment:{minutes:passTime.toString(),caption:tr('Обгон на круг', 'One-lap gain')}},
    {title:tr('Время победителя', 'Winner’s time'),
      body:tr('Дополним левую часть до квадрата. Получим (T + {{0}})² = {{1}} + {{2}} = {{3}}. Время положительно, поэтому T + {{0}} = {{4}} и T = {{4}} − {{0}} = {{5}} мин.',
        'Completing the square gives (T + {{0}})² = {{1}} + {{2}} = {{3}}. Since T is positive, T + {{0}} = {{4}}, giving T = {{4}} − {{0}} = {{5}} min.',
        format(half),format(product),format(half.mul(half)),format(square),format(center),format(fastTime)) + ' ' + passCheck,moment:{minutes:fastTime.toString(),caption:fastCaption}},
    {title:tr('Скорость второго участника', 'Speed of the second finisher'),
      body:tr('{{11}} проходит дистанцию за {{0}} + {{1}} = {{2}} мин.{{3}} Длина дистанции равна {{4}} × {{5}} = {{6}} {{7}}. Скорость равна {{8}} = {{9}} {{10}}.',
        '{{11}} takes {{0}} + {{1}} = {{2}} min.{{3}} The course length is {{4}} × {{5}} = {{6}} {{7}}. Dividing distance by time gives {{8}} = {{9}} {{10}}.',
        format(fastTime),format(gap),format(slowTime),converted,format(laps),format(lap),format(race),unit,divisionText(race,slowDuration),format(q(result.answerKey)),rateUnit,actorProseName(slow, 'start')),
      moment:{minutes:slowTime.toString(),caption:slowCaption}}]
}

function compactFinishGap(problem:Problem, result:Solved, target:Problem['parameters'][number]):Step[] | undefined {
  const setup = result.steps.find(step => step.methodKey === 'race-finish-gap')
  if (!setup) return
  const {scene} = problem
  const race = (problem.relations ?? []).flatMap(relation => [[relation.left,relation.right],[relation.right,relation.left]]
    .flatMap(([left,right]) => compactRingFinishSources(problem,relation,target.id,left,right) ?? []))[0]
  if (!race) return
  const read = reader(problem)
  const lap = read(scene.extent,scene.unit).exact(), laps = read(race.laps,'1').exact()
  const pass = read(race.passTime,'min').exact(), gap = read(race.gap,'min').exact()
  if (!lapGainByFinish(laps,pass,gap)) return
  const period = q(minutesPerPeriod(scene.period)), unit = unitName(scene.unit)
  const rateUnit = unitName(sceneUnits(scene).rate), timeUnit = unitName(scene.period === 'hour' ? 'h' : 'min')
  const passDuration = pass.div(period), gapDuration = gap.div(period)
  const distance = lap.mul(laps), advantage = lap.div(passDuration), speed = q(result.answerKey)
  if (speed.cmp(0) <= 0) return
  const fastTime = distance.div(speed.add(advantage)), slowTime = distance.div(speed)
  if (fastTime.cmp(passDuration) < 0 || slowTime.sub(fastTime).cmp(gapDuration) !== 0) return
  const half = advantage.div(2), numerator = distance.mul(advantage), product = numerator.div(gapDuration)
  const square = product.add(half.mul(half)), squareRoot = speed.add(half)
  if (squareRoot.mul(squareRoot).cmp(square) !== 0) return

  const x = symbolFor(target), difference = format(advantage), length = format(distance)
  const fastRateText = x + ' + ' + difference
  const finishModel = travelModel([
    {label:tr('Второй гонщик', 'Second racer'), values:[x,length,length + '/' + x]},
    {label:tr('Первый гонщик', 'First racer'), values:[fastRateText,length,length + '/(' + fastRateText + ')']},
  ], rateUnit, unit, timeUnit)
  const passInRateUnit = period.cmp(1) === 0 ? '' : ' = ' + format(passDuration) + ' ' + timeUnit
  return [{title:setup.title,methodKey:'race-finish-gap',body:tr(
    'Каждый гонщик проезжает {{0}} × {{1}} = {{2}} {{3}}. К первому обгону ведущий гонщик проходит на {{1}} {{3}} больше за {{4}} мин{{5}}. Разность скоростей равна {{6}} = {{7}} {{8}}.',
    'Each racer travels {{0}} × {{1}} = {{2}} {{3}}. At the first pass the leading racer has covered {{1}} {{3}} more in {{4}} min{{5}}. The difference in speeds is {{6}} = {{7}} {{8}}.',
    format(laps),format(lap),length,unit,format(pass),passInRateUnit,divisionText(lap,passDuration),difference,rateUnit)},
    {title:tr('Разность времён финиша','Difference between finish times'),methodKey:'race-finish-gap:time-equation',body:tr(
      'Пусть {{0}} — скорость второго гонщика в {{1}}, где {{0}} > 0. Скорость первого — {{0}} + {{2}}. Делим дистанцию каждого гонщика на его скорость. Второй тратит на {{3}} {{4}} больше.\n{{5}}/{{0}} − {{5}}/({{0}} + {{2}}) = {{3}}.',
      'Let {{0}} be the second racer’s speed in {{1}}, with {{0}} > 0. The first racer’s speed is {{0}} + {{2}}. Divide each racer’s distance by their speed. The second takes {{3}} {{4}} longer.\n{{5}}/{{0}} − {{5}}/({{0}} + {{2}}) = {{3}}.',
      x,rateUnit,difference,format(gapDuration),timeUnit,length), model:finishModel},
    {title:tr('Скорость второго гонщика','Speed of the second racer'),methodKey:'race-finish-gap:positive-root',body:tr(
      'После приведения дробей к общему знаменателю числитель равен {{9}} × {{1}} = {{10}}. Из уравнения получаем {{0}}({{0}} + {{1}}) = {{11}} = {{2}}. Дополняем до квадрата.\n({{0}} + {{3}})² = {{2}} + {{4}} = {{5}}.\nВыражение {{0}} + {{3}} положительно, поэтому {{0}} = {{6}} − {{3}} = {{7}} {{8}}.',
      'The fractions have a common denominator and their combined numerator is {{9}} × {{1}} = {{10}}. The equation gives {{0}}({{0}} + {{1}}) = {{11}} = {{2}}. Complete the square.\n({{0}} + {{3}})² = {{2}} + {{4}} = {{5}}.\nSince {{0}} + {{3}} is positive, {{0}} = {{6}} − {{3}} = {{7}} {{8}}.',
      x,difference,format(product),format(half),format(half.mul(half)),format(square),format(squareRoot),format(speed),rateUnit,
      length,format(numerator),divisionText(numerator,gapDuration))},
    {title:tr('Проверяем разность времён','Check the difference in times'),
      methodKey:'race-finish-gap:' + (fastTime.cmp(passDuration) === 0 ? 'gain-at-finish' : 'gain-before-finish'),body:tr(
      'При этих скоростях первый финиширует через {{0}} мин после старта, второй — через {{1}} мин. Разность {{1}} − {{0}} = {{2}} мин совпадает с условием.',
      'At these speeds the first racer finishes {{0}} min after the start and the second finishes {{1}} min after the start. The difference {{1}} − {{0}} = {{2}} min agrees with the givens.',
      format(fastTime.mul(period)),format(slowTime.mul(period)),format(gap))}]
}

export function ringRaceProof(problem:Problem, result:Solved):Step[] | undefined {
  const {question, scene} = problem
  if (question.kind !== 'parameter' || scene.actors.length !== 2) return
  const target = problem.parameters.find(p => p.id === question.paramId)
  if (!target || target.value !== undefined) return
  const asked = scene.actors.find(a => a.stages.length && sameScalar(a.stages[0].rate,{param:target.id}))
  const other = scene.actors.find(a => a !== asked)
  if (!asked || !other || !sameScalar(asked.initial,other.initial) || scene.actors.some(a => a.stages.some(s => s.graph))) return
  const rateUnit = displayUnit(target.unit,'en')
  if (rateUnit === scene.unit+'/min') {
    const overtakes = observedPasses(problem,result,asked,other)
    if (overtakes) return overtakes
  }
  if (rateUnit === scene.unit+(scene.period === 'hour' ? '/h' : '/min'))
    return finishGap(problem,result,asked,other) ?? compactFinishGap(problem,result,target)
}
