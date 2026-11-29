import { actorProseName } from '../content/actorProseName'
import { tr } from '../i18n/messages'
import { sameScalar, type Actor, type Scalar } from '../domain/model'
import { displayUnit } from '../domain/units'
import { q } from '../domain/rational'
import { format, reader, unitName, type Problem, type Solution, type Step } from './facts'
import { divisionText } from './notation'

const op = (s:Scalar, kind:'add'|'sub'|'mul'|'div'): s is Extract<Scalar,{op:string}> => typeof s === 'object' && 'op' in s && s.op === kind
const expr = (op:'add'|'sub'|'mul'|'div', left:Scalar, right:Scalar):Scalar => ({op,left,right})
function otherFactor(product:Scalar, factor:Scalar) {
  if (!op(product, 'mul')) return
  if (sameScalar(product.left, factor)) return product.right
  if (sameScalar(product.right, factor)) return product.left
}
function hasEquality(problem:Problem, a:Scalar, b:Scalar) {
  return problem.relations?.some(r => (sameScalar(a,r.left) && sameScalar(b,r.right)) || (sameScalar(a,r.right) && sameScalar(b,r.left)))
}

// Match the stated fractional-lap bound independently of a particular set of
// numbers. A coincidentally short distance is insufficient for this argument.
function statesLeadBelowOneLap(problem:Problem, lead:Scalar) {
  return problem.parameters.some(p => {
    if (p.unit !== '1' || p.domain?.max === undefined) return false
    const upper = q(p.domain.max).cmp(1)
    if (upper > 0 || (upper === 0 && !p.domain.maxExclusive)) return false
    const fraction:Scalar = {param:p.id}
    return hasEquality(problem,expr('mul',fraction,problem.scene.extent),lead) ||
      hasEquality(problem,expr('mul',problem.scene.extent,fraction),lead)
  })
}

type Solved = Extract<Solution,{status:'solved'}>

/** The initial advantage equals both the early starter's distance before the
 * second start and the gain made by the late starter before their first pass. */
function observedPasses(problem:Problem, result:Solved, late:Actor, early:Actor):Step[] | undefined {
  if (late.stages.length !== 1 || early.stages.length !== 1) return
  const {scene} = problem, read = reader(problem)
  const a = early.stages[0], b = late.stages[0]
  if (a.start.kind !== 'time' || read(a.start.minutes,'min').exact().cmp(0) !== 0 || b.start.kind !== 'time' ||
      !op(a.rate,'sub') || !sameScalar(a.rate.left,b.rate) || !op(a.rate.right,'div') || !sameScalar(a.rate.right.left,scene.extent)) return
  const advantage = a.rate.right
  const delay = read(b.start.minutes,'min').exact(), interval = read(advantage.right,'min').exact()
  const lap = read(scene.extent,scene.unit).exact(), rateUnit = unitName(scene.unit + '/min')
  if (delay.cmp(0) <= 0 || interval.cmp(0) <= 0) return
  const gain = lap.div(interval)
  for (const r of problem.relations ?? []) {
    for (const [headStart,catchUp] of [[r.left,r.right],[r.right,r.left]]) {
      const delayTerm = otherFactor(headStart, a.rate), timeTerm = otherFactor(catchUp, advantage)
      if (!delayTerm || !sameScalar(delayTerm,b.start.minutes) || !timeTerm || !statesLeadBelowOneLap(problem,catchUp)) continue
      const first = read(timeTerm,'min').exact(), lead = gain.mul(first)
      if (lead.cmp(0) <= 0 || lead.cmp(lap) >= 0) continue
      const slower = lead.div(delay), faster = slower.add(gain)
      if (faster.toString() !== result.answerKey) continue
      return [{title:tr('Разность скоростей', 'Speed difference'),
        body:tr('При первом обгоне участники поравнялись. До следующего обгона второй прошёл ровно на круг больше первого. Разность их скоростей равна {{0}} = {{1}} {{2}}.',
          'At the first pass the two were side by side. By the next pass the late starter had covered exactly one lap more. Their speed difference was {{0}} = {{1}} {{2}}.',
          divisionText(lap,interval), format(gain), rateUnit),
        moment:{minutes:delay.add(first).toString(),caption:tr('Первый обгон','First overtake')}},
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
}

/** Recognize a common course and two full-race times joined by the stated
 * finish gap. The first full-lap gain must occur while both are still racing. */
function finishGap(problem:Problem, result:Solved, slow:Actor, fast:Actor):Step[] | undefined {
  if (fast.stages.length !== 3 || slow.stages.length !== 2) return
  const read = reader(problem), {scene} = problem
  const [start, pass, finish] = fast.stages, [otherStart, otherFinish] = slow.stages
  if (start.start.kind !== 'time' || otherStart.start.kind !== 'time' || read(start.start.minutes,'min').exact().cmp(0) !== 0 ||
      read(otherStart.start.minutes,'min').exact().cmp(0) !== 0 || pass.start.kind !== 'time' || finish.start.kind !== 'afterPrevious' ||
      !sameScalar(start.rate, pass.rate) || !op(start.rate,'div') || !op(start.rate.right,'add') ||
      !sameScalar(start.rate.right.left,pass.start.minutes) || !sameScalar(start.rate.right.right,finish.start.minutes) ||
      otherFinish.start.kind !== 'distance' || otherFinish.start.actorId !== slow.id || !sameScalar(otherFinish.start.distance,start.rate.left) ||
      read(finish.rate,scene.unit+'/min').exact().cmp(0) !== 0 || read(otherFinish.rate,scene.unit+'/min').exact().cmp(0) !== 0) return
  const observed = problem.eventFacts?.find(f => f.kind === 'elapsed' && f.fromStageId === finish.id && f.toStageId === otherFinish.id)
  if (!observed || observed.kind !== 'elapsed') return
  const slowRate = expr('div', start.rate.left, expr('add',start.rate.right,observed.minutes))
  if (!hasEquality(problem,otherStart.rate,slowRate) ||
      !hasEquality(problem,expr('mul',expr('sub',start.rate, slowRate),pass.start.minutes),scene.extent)) return
  const lapsTerm = otherFactor(start.rate.left, scene.extent)
  if (!lapsTerm) return
  const laps = read(lapsTerm,'1').exact(), lap = read(scene.extent,scene.unit).exact()
  const race = lap.mul(laps), gap = read(observed.minutes,'min').exact(), passTime = read(pass.start.minutes,'min').exact()
  if (laps.denominator !== 1n || laps.cmp(1) <= 0 || gap.cmp(0) <= 0 || passTime.cmp(0) <= 0) return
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
  return [{title:tr('Скорости в кругах за минуту', 'Speeds in laps per minute'),
    body:tr('Пусть T — время от старта до первого финиша в минутах. {{2}} финиширует позже и тратит T + {{0}} мин. Число кругов ({{1}}) делим на время каждого участника. Скорости в кругах за минуту равны {{1}}/T и {{1}}/(T + {{0}}).',
      'Let T be the winner’s time in minutes. {{2}} finishes later and takes T + {{0}} min. Dividing the {{1}} laps by each time gives their speeds in laps per minute, {{1}}/T and {{1}}/(T + {{0}}).',
      format(gap),format(laps),actorProseName(slow, 'start'))},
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
  if (rateUnit === scene.unit+(scene.period === 'hour' ? '/h' : '/min')) return finishGap(problem,result,asked,other)
}
