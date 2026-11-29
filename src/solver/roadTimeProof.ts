import { containsParameterValue, type Scalar } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { normalizeScalar, unitConversion } from '../domain/units'
import { tr } from '../i18n/messages'
import { format, reader, type Linear, type Problem, type Solution, type Step, unitName } from './facts'
import { divisionText, signedValue, symbolFor } from './notation'
import { polynomialRoots } from './polynomial'

type Operation = Extract<Scalar,{op:string}>
export const operation = (v:Scalar, op:Operation['op']): v is Operation => typeof v === 'object' && 'op' in v && v.op === op
const reference = (v:Scalar, id:string) => typeof v === 'object' && 'param' in v && v.param === id

const factor = (value:string) => value.includes(' ') ? '('+value+')' : value

function speedProduct(slower:string,faster:string,distance:Rational,gain:Rational,delay:Rational) {
  return tr('Умножаем уравнение на обе скорости. Слева остаётся длина пути, умноженная на разность скоростей. Получаем {{0}}·{{1}} = ({{2}} × {{3}}) ÷ {{4}} = {{5}}. ',
    'Multiply the equation by both speeds. The difference of the two distance terms becomes route length times speed difference. This gives {{0}}·{{1}} = ({{2}} × {{3}}) ÷ {{4}} = {{5}}. ',factor(slower),factor(faster),format(distance),format(gain),format(delay),format(distance.mul(gain).div(delay)))
}

/** For small integral roots Vieta's factorization is shorter than a discriminant calculation. */
export function easyFactors(symbol:string, roots:Rational[]) {
  if (roots.length !== 2 || roots.some(r => r.denominator !== 1n || r.abs().cmp(100) > 0)) return
  const signed = (r:Rational) => format(r).replace(/^-/,'−')
  const [a,b] = roots, sum = a.add(b), product = a.mul(b)
  const term = (r:Rational,variable = '') => r.cmp(0) === 0 ? '' : (r.cmp(0) < 0 ? ' − ' : ' + ')+(r.abs().cmp(1) === 0 && variable ? '' : format(r.abs()))+variable
  const bracket = (r:Rational) => '('+symbol+term(r.mul(-1))+')'
  const polynomial = symbol+'²'+term(sum.mul(-1),symbol)+term(product)
  return tr('Раскрываем скобки и переносим слагаемые влево: {{0}} = 0. Числа {{1}} и {{2}} дают в сумме {{3}}, а в произведении {{4}}. Поэтому {{5}}{{6}} = 0, откуда {{7}} = {{1}} или {{7}} = {{2}}.',
    'Expand and move the terms to the left: {{0}} = 0. The numbers {{1}} and {{2}} have sum {{3}} and product {{4}}. Hence {{5}}{{6}} = 0, giving {{7}} = {{1}} or {{7}} = {{2}}.',polynomial,signed(a),signed(b),signed(sum),signed(product),bracket(a),bracket(b),symbol)
}

/** Work in the unit of the requested speed and in the same time unit on both sides. */
export function roadTimeProof(problem:Problem, result:Solution): Step[] | undefined {
  const {scene, question} = problem
  if (result.status !== 'solved' || scene.environment !== 'road' || question.kind !== 'parameter' || !problem.relations?.length) return
  const target = problem.parameters.find(p => p.id === question.paramId)
  if (!target || !unitConversion(target.unit,scene.unit+'/h') || target.value !== undefined) return
  const time = ['h','min'].find(u => unitConversion(target.unit,scene.unit+'/'+u)?.cmp(1) === 0)
  if (!time) return
  const lengthUnit = unitName(scene.unit), timeUnit = unitName(time), speedUnit = unitName(target.unit)
  const read = reader(problem), x = symbolFor(target), f = format
  const rates = scene.actors.flatMap(a => a.stages.map(s => s.rate))
  const bound = target.domain?.min === undefined ? undefined : {min:q(target.domain.min),strict:!!target.domain.minExclusive}
  // Some legacy lessons express a lower bound by a positive excess instead of a domain on the requested speed.
  let lower = bound
  for (const relation of problem.relations) {
    for (const [v,sum] of [[relation.left,relation.right],[relation.right,relation.left]]) {
      if (!reference(v,target.id) || !operation(sum,'add')) continue
      for (const [base,extra] of [[sum.left,sum.right],[sum.right,sum.left]]) {
        if (typeof extra !== 'object' || !('param' in extra)) continue
        const p = problem.parameters.find(p => p.id === extra.param)
        if (p?.domain?.min === undefined || p.value !== undefined) continue
        const factor = unitConversion(p.unit,target.unit)
        if (!factor) continue
        const value = read(base,target.unit)
        if (value.terms.size) continue
        const min = value.constant.add(q(p.domain.min).mul(factor)), strict = !!p.domain.minExclusive
        if (!lower || lower.min.cmp(min) < 0 || (lower.min.cmp(min) === 0 && strict)) lower = {min,strict}
      }
    }
  }
  for (const relation of problem.relations) {
    const fractional = unitConversion(relation.unit,time+'/'+scene.unit) !== undefined
    if (!fractional && !unitConversion(relation.unit,time)) continue
    const len = fractional ? '1' : scene.unit
    function leg(term: Scalar) {
      if (!operation(term,'div')) return
      const d = read(term.left,len), v = read(term.right,target!.unit)
      if (d.terms.size || d.constant.cmp(0) <= 0 || [...v.terms.keys()].some(id => id !== target!.id) || (v.terms.get(target!.id)?.cmp(0) ?? 0) < 0) return
      const member = rates.some(r => {
        const direction = read(r,target!.unit)
        return [v.minus(direction),v.plus(direction)].some(z => !z.terms.size && z.constant.cmp(0) === 0)
      })
      if (!member) return
      const speed = signedValue(v,problem,target!.id), dText = f(d.constant)
      return {d:d.constant, v, speed, text:dText+' / '+(v.terms.size && v.constant.cmp(0) !== 0 ? '('+speed+')' : speed)}
    }
    type Leg = NonNullable<ReturnType<typeof leg>>
    const legs:Leg[] = []
    let equation:string | undefined, meaning:string | undefined, clearing:string | undefined
    for (const [a,b] of [[relation.left,relation.right],[relation.right,relation.left]]) {
      if (operation(a,'sub') && operation(a.left,'div') && operation(a.right,'div')) {
        const first = leg(a.left), second = leg(a.right), gap = read(b,time)
        if (!first || !second || gap.terms.size || gap.constant.cmp(0) <= 0 || fractional || first.d.cmp(second.d) !== 0) continue
        legs.push(first,second)
        meaning = tr('Путь один и тот же, {{0}} {{1}}. Делим его на каждую скорость. Время более медленной поездки на {{2}} {{3}} больше.',
          'Each traveller covers {{0}} {{1}}. Divide this distance by each speed. The slower traveller takes {{2}} {{3}} longer.',f(first.d),lengthUnit,f(gap.constant),timeUnit)
        equation = first.text+' − '+second.text+' = '+f(gap.constant)
        const gain = second.v.minus(first.v)
        if (!gain.terms.size && gain.constant.cmp(0) > 0) {
          meaning = tr('Скорости равны {{0}} и {{1}} {{2}}. На весь путь {{3}} {{4}} медленному участнику нужно {{5}} {{6}}, а быстрому — {{7}} {{6}}. Разность равна {{8}} {{6}}.',
            'The speeds are {{0}} and {{1}} {{2}}. For the {{3}} {{4}} route, the slower traveller takes {{5}} {{6}} and the faster one {{7}} {{6}}. Their times differ by {{8}} {{6}}.',first.speed,second.speed,speedUnit,f(first.d),lengthUnit,first.text,timeUnit,second.text,f(gap.constant),timeUnit)
          clearing = speedProduct(first.speed,second.speed,first.d,gain.constant,gap.constant)
        }
      } else if (operation(a,'div') && operation(b,'add')) {
        const whole = leg(a)
        if (!whole) continue
        for (const [part,other] of [[b.left,b.right],[b.right,b.left]]) {
          const first = leg(part)
          if (!first) continue
          if (!operation(other,'div')) {
            if (fractional || whole.d.cmp(first.d) !== 0) continue
            const delay = read(other,time).exact()
            if (delay.cmp(0) <= 0) continue
            if (!whole.v.terms.size && first.v.minus(read({param:target.id},target.unit)).terms.size === 0 && first.v.constant.cmp(0) === 0) {
              const scheduled = whole.d.div(whole.v.constant), moving = scheduled.sub(delay)
              if (moving.cmp(0) <= 0 || first.d.div(moving).cmp(result.answerKey) !== 0) continue
              const trips = scene.actors.map(a => a.stages[0]).filter(s => s?.start.kind === 'time')
              const departs = (speed:Linear) => trips.find(s => {
                const difference = read(s.rate,target.unit).minus(speed)
                return difference.terms.size === 0 && difference.constant.cmp(0) === 0
              })?.start
              const plannedStart = departs(whole.v), lateStart = departs(first.v)
              if (plannedStart?.kind !== 'time' || lateStart?.kind !== 'time' ||
                  read(lateStart.minutes,'min').exact().sub(read(plannedStart.minutes,'min').exact()).cmp(delay.mul(unitConversion(time,'min')!)) !== 0) continue
              const delaySource = typeof other === 'object' && 'param' in other && problem.parameters.find(p => p.id === other.param)
              const conversion = delaySource && delaySource.value && unitConversion(delaySource.unit,time)?.cmp(1) !== 0 ?
                f(delaySource.value)+' '+unitName(delaySource.unit)+' = '+f(delay)+' '+timeUnit+'. ' : ''
              return [{title:tr('Время по расписанию','Scheduled travel time'),body:tr('Делим длину пути на скорость по расписанию: {{0}} = {{1}} {{2}}.', 'Divide the route length by the scheduled speed: {{0}} = {{1}} {{2}}.',divisionText(whole.d,whole.v.constant),f(scheduled),timeUnit)},
                {title:tr('Сколько времени осталось на дорогу','Time available for the trip'),body:conversion+tr('Время прибытия не изменилось. Вычитаем задержку из времени по плану: {{0}} − {{1}} = {{2}} {{3}}.', 'The arrival time stayed the same. Subtract the delay from the scheduled travel time: {{0}} − {{1}} = {{2}} {{3}}.',f(scheduled),f(delay),f(moving),timeUnit)},
                {title:tr('Скорость после задержки','Speed after the delay'),body:tr('За это время нужно проехать все {{0}} {{1}}. Скорость равна {{2}} = {{3}} {{4}}.', 'The full {{0}} {{1}} must be covered in that time. The speed is {{2}} = {{3}} {{4}}.',f(first.d),lengthUnit,divisionText(first.d,moving),f(first.d.div(moving)),speedUnit)}]
            }
            legs.push(whole,first)
            meaning = tr('Для каждой поездки делим расстояние {{0}} {{1}} на скорость. Разница между временем в пути при двух скоростях равна {{2}} {{3}}.', 'Divide the {{0}} {{1}} route by each speed. The two driving times differ by {{2}} {{3}}.',f(whole.d),lengthUnit,f(delay),timeUnit)
            const includesStop = scene.actors.some(actor => actor.stages.some((s,i) => {
              if (i === 0 || s.start.kind !== 'afterPrevious') return false
              const previous = read(actor.stages[i-1].rate,target.unit)
              return !previous.terms.size && previous.constant.cmp(0) === 0 && read(s.start.minutes,'min').exact().cmp(delay.mul(unitConversion(time,'min')!)) === 0
            }))
            if (includesStop) meaning = tr('Делим длину дороги {{0}} {{1}} на скорость в каждом направлении. Обе поездки заняли одинаковое время, поэтому выигрыш во времени движения равен длительности остановки во время более быстрой поездки: {{2}} {{3}}.',
              'Divide the {{0}} {{1}} route by each speed. The total journey times are equal, so the moving time saved on the faster trip equals the {{2}} {{3}} stop.',f(whole.d),lengthUnit,f(delay),timeUnit)
            equation = whole.text+' = '+first.text+' + '+f(delay)
            const gain = first.v.minus(whole.v)
            if (!gain.terms.size && gain.constant.cmp(0) > 0) clearing = speedProduct(whole.speed,first.speed,whole.d,gain.constant,delay)
          } else {
            const second = leg(other)
            if (!second || first.d.add(second.d).cmp(whole.d) !== 0) continue
            legs.push(whole,first,second)
            meaning = fractional ? '' :
              tr('Один участник проходит все {{0}} {{1}} с постоянной скоростью. Для другого складываем время двух участков, {{2}} и {{3}} {{1}}. На каждом участке время равно пути, делённому на скорость. Участники прибыли одновременно.',
                'One traveller covers all {{0}} {{1}} at constant speed. For the other, add the travel times for the {{2}} and {{3}} {{1}} legs. Each time equals distance divided by speed. Both journeys take the same time.',f(whole.d),lengthUnit,f(first.d),f(second.d))
            equation = whole.text+' = '+first.text+' + '+second.text
            const fixed = !first.v.terms.size ? first : !second.v.terms.size ? second : undefined
            if (fixed && whole.v.terms.size) {
              const changing = fixed === first ? second : first
              if (changing.v.terms.size) {
                const tFixed = fixed.d.div(fixed.v.constant)
                // Multiplied by both moving-speed denominators, then divided by the known time.
                const u = factor(whole.speed), w = factor(changing.speed)
                clearing = tr('Умножаем обе части на {{0}}·{{1}}. ', 'Multiply both sides by {{0}}·{{1}}. ',u,w)
                  + (tFixed.cmp(1) === 0 ? '' : tFixed.numerator === 1n
                    ? tr('Чтобы избавиться от дробей, умножаем на {{0}}. ', 'To clear the numerical fractions, multiply by {{0}}. ', f(q(1).div(tFixed)))
                    : tr('Делим обе части на {{0}}. ', 'Divide both sides by {{0}}. ', f(tFixed)))
                  + f(whole.d.div(tFixed))+'·'+w+' = '+u+'·'+w+' + '+f(changing.d.div(tFixed))+'·'+u+'. '
              }
            }
            meaning += tr(' Скорость на всём пути у первого — {{0}} {{1}}, скорости на двух участках у второго — {{2}} и {{3}} {{1}}.',
              ' The first traveller maintains {{0}} {{1}}. The two legs for the second traveller use {{2}} and {{3}} {{1}}.',whole.speed,speedUnit,first.speed,second.speed)
            if (fractional) {
              const reference = first.d.cmp(1) === 0 && second.d.cmp(1) === 0
                ? tr('Пусть S — длина одной половины пути.', 'Let S be the length of either half of the route.')
                : whole.d.cmp(1) === 0
                  ? tr('Пусть S — длина всего пути.', 'Let S be the length of the whole route.')
                  : tr('Пусть S — длина всего пути, делённая на {{0}}.', 'Let S be the whole route length divided by {{0}}.',f(whole.d))
              const travelTime = ({d,speed}:Leg) => {
                const coefficient = f(d)
                const distance = d.cmp(1) === 0 ? 'S' :
                  coefficient.includes('/') ? '('+coefficient+')·S' : coefficient+'S'
                return distance+' / '+factor(speed)
              }
              const times = travelTime(whole)+' = '+travelTime(first)+' + '+travelTime(second)
              meaning += ' '+reference+' '+tr('Делим каждый путь на его скорость и приравниваем времена поездок. Получаем {{0}}. Делим обе части на S.',
                'Divide each distance by its speed and equate the journey times. This gives {{0}}. Divide both sides by S.',times)
            }
          }
          break
        }
      }
      if (equation) break
    }
    if (!equation || !meaning) continue
    const velocities = legs.map(l => l.v)
    const left = normalizeScalar(relation.left,problem.parameters,relation.unit), right = normalizeScalar(relation.right,problem.parameters,relation.unit)
    const roots = polynomialRoots(problem,left,right)
    if (!roots || roots.id !== target.id) continue
    const positive = (r:Rational, v:Linear) => v.constant.add(r.mul(v.terms.get(target.id) ?? 0)).cmp(0) > 0
    const valid = (r:Rational) => containsParameterValue(target.domain,r) && velocities.every(v => positive(r,v)) && (!lower || r.cmp(lower.min) > 0 || (r.cmp(lower.min) === 0 && !lower.strict))
    const viable = roots.roots.filter(valid)
    if (viable.length !== 1 || viable[0].cmp(result.answerKey) !== 0) continue
    let range = lower
    for (const v of velocities) {
      const c = v.terms.get(target.id)
      if (!c || c.cmp(0) <= 0) continue
      const min = v.constant.mul(-1).div(c)
      if (!range || range.min.cmp(min) <= 0) range = {min,strict:true}
    }
    if (!range) continue
    const inequality = x+(range.strict ? ' > ' : ' ≥ ')+f(range.min)+' '+speedUnit
    const rejected = roots.roots.filter(r => !valid(r))
    const reason = rejected.map(r => {
      const number = f(r).replace(/^-/, '−')+' '+speedUnit
      if (r.cmp(0) < 0) return tr('Значение {{0}} отрицательно, а искомая скорость положительна.', 'The value {{0}} is negative, whereas the speed being sought is positive.',number)
      if (r.cmp(0) === 0) return tr('При нулевой скорости участник не прошёл бы заданный путь.', 'At zero speed the traveller could not cover the stated distance.')
      const badLeg = legs.find(l => !positive(r,l.v))
      if (badLeg) {
        const impossible = badLeg.v.constant.add(r.mul(badLeg.v.terms.get(target.id) ?? 0))
        return tr('При {{0}} = {{1}} скорость на участке {{2}} равна {{3}} {{4}}. С такой скоростью нельзя пройти его положительную длину.',
          'If {{0}} = {{1}}, the speed {{2}} on one leg would be {{3}} {{4}}. Covering that leg requires a positive speed.',x,number,badLeg.speed,f(impossible),speedUnit)
      }
      if (target.domain?.max !== undefined && r.cmp(target.domain.max) >= 0) {
        const upper = x+(target.domain.maxExclusive ? ' < ' : ' ≤ ')+f(q(target.domain.max))+' '+speedUnit
        return tr('По условию {{0}}. Значение {{1}} этому не удовлетворяет.', 'The stated upper bound is {{0}}, which rules out {{1}}.',upper,number)
      }
      if (target.domain?.integer && r.denominator !== 1n) return tr('По условию скорость выражается целым числом, а {{0}} — дробное значение.', 'The given speed must be a whole number, so the fractional value {{0}} is ruled out.',number)
      return tr('По условию {{0}}. Значение {{1}} {{2}} {{3}} {{4}}, поэтому оно не подходит.',
        'The problem requires {{0}}. The value {{1}} is {{2}} {{3}} {{4}}, so it cannot be the requested speed.',inequality,f(r)+' '+speedUnit,r.cmp(range.min) === 0 ? tr('равно','equal to') : tr('меньше','less than'),f(range.min),speedUnit)
    }).join(' ')
    const label = target.label.trim() || tr('искомая скорость','the requested speed')
    const introduction = symbolFor(target) === label ? '' : tr('Пусть {{0}} — {{1}} ({{2}}). ', 'Let {{0}} denote {{1}}, in {{2}}. ',x,label[0].toLocaleLowerCase()+label.slice(1),speedUnit)
    return [{title:tr('Сравниваем время в пути','Compare travel times'),body:introduction+meaning+' '+equation+'.'},
      // Factoring or using the quadratic formula changes the arithmetic display only.
      {title:tr('Решаем уравнение','Solve the equation'),methodKey:'road-speed-equation:'+legs.length+':'+roots.roots.length,body:(clearing ?? tr('Умножаем на общий знаменатель. ', 'Multiply by the common denominator. '))+(easyFactors(x,roots.roots) ?? roots.explanation)},
      {title:tr('Выбираем скорость','Select the speed'),body:(reason ? reason+' ' : '')+tr('Искомая скорость равна {{0}} {{1}}.', 'The required speed is {{0}} {{1}}.',f(viable[0]),speedUnit),established:{parameterId:target.id,value:viable[0].toString()}}]
  }
}
