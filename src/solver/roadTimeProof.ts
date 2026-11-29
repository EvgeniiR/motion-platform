import type { Scalar } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { normalizeScalar, unitConversion } from '../domain/units'
import { tr } from '../i18n/messages'
import { format, reader, type Linear, type Problem, type Solution, type Step, unitName } from './facts'
import { divisionText, introduce, signedValue, symbolFor } from './notation'
import { polynomialRoots } from './polynomial'

type Operation = Extract<Scalar,{op:string}>
export const operation = (v:Scalar, op:Operation['op']): v is Operation => typeof v === 'object' && 'op' in v && v.op === op
const reference = (v:Scalar, id:string) => typeof v === 'object' && 'param' in v && v.param === id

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
      return {d:d.constant, v, text:dText+' / '+(v.terms.size && v.constant.cmp(0) !== 0 ? '('+speed+')' : speed)}
    }
    type Leg = NonNullable<ReturnType<typeof leg>>
    const legs:Leg[] = []
    let equation:string | undefined, meaning:string | undefined
    for (const [a,b] of [[relation.left,relation.right],[relation.right,relation.left]]) {
      if (operation(a,'sub') && operation(a.left,'div') && operation(a.right,'div')) {
        const first = leg(a.left), second = leg(a.right), gap = read(b,time)
        if (!first || !second || gap.terms.size || gap.constant.cmp(0) <= 0 || fractional || first.d.cmp(second.d) !== 0) continue
        legs.push(first,second)
        meaning = tr('Путь один и тот же, {{0}} {{1}}. Делим его на каждую скорость. Время более медленной поездки на {{2}} {{3}} больше.',
          'Each traveller covers {{0}} {{1}}. Divide this distance by each speed. The slower traveller takes {{2}} {{3}} longer.',f(first.d),lengthUnit,f(gap.constant),timeUnit)
        equation = first.text+' − '+second.text+' = '+f(gap.constant)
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
          } else {
            const second = leg(other)
            if (!second || first.d.add(second.d).cmp(whole.d) !== 0) continue
            legs.push(whole,first,second)
            meaning = fractional ? tr('Обозначим длину дороги через S. Чтобы найти время, умножаем S на долю пути и делим на скорость каждого участка. Время поездок одинаково. После деления обеих частей на S получаем уравнение.', 'Let S be the route length. For each leg, multiply S by its share of the route and divide by its speed. The journeys take the same time. Divide both sides by S.') :
              tr('Один участник проходит все {{0}} {{1}} с постоянной скоростью. Для другого складываем время двух участков, {{2}} и {{3}} {{1}}. На каждом участке время равно пути, делённому на скорость. Участники прибыли одновременно.',
                'One traveller covers all {{0}} {{1}} at constant speed. For the other, add the travel times for the {{2}} and {{3}} {{1}} legs. Each time equals distance divided by speed. Both journeys take the same time.',f(whole.d),lengthUnit,f(first.d),f(second.d))
            equation = whole.text+' = '+first.text+' + '+second.text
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
    const valid = (r:Rational) => velocities.every(v => positive(r,v)) && (!lower || r.cmp(lower.min) > 0 || (r.cmp(lower.min) === 0 && !lower.strict))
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
    const restriction = range ? ' '+x+(range.strict ? ' > ' : ' ≥ ')+f(range.min)+' '+speedUnit+'.' : ''
    const rejected = roots.roots.filter(r => !valid(r))
    const last = rejected.length ? tr('Корень {{0}} не удовлетворяет ограничению на скорость. Остаётся {{1}} {{2}}.', 'The root {{0}} falls outside the speed range. The remaining speed is {{1}} {{2}}.',rejected.map(f).join(', '),f(viable[0]),speedUnit) : tr('Искомая скорость равна {{0}} {{1}}.', 'The required speed is {{0}} {{1}}.',f(viable[0]),speedUnit)
    return [{title:tr('Сравниваем время в пути','Compare travel times'),body:introduce(target)+meaning+' '+equation+'.'},
      {title:tr('Решаем уравнение','Solve the equation'),body:tr('Скорости на всех участках положительны. С учётом условия задачи получаем', 'Every leg has positive speed. The givens require')+restriction+' '+tr('Умножаем на общий знаменатель и приводим подобные слагаемые. ', 'Multiply by the common denominator and collect like terms. ')+roots.explanation},
      {title:tr('Выбираем скорость','Select the speed'),body:last,established:{parameterId:target.id,value:viable[0].toString()}}]
  }
}
