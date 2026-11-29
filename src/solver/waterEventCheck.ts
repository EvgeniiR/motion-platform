import { actorProseName } from '../content/actorProseName'
import { minutesPerPeriod, riverCurrent, type Actor, type EventFact, type Lesson } from '../domain/model'
import type { Rational } from '../domain/rational'
import { displayUnit, resolveQuantity, sceneUnits } from '../domain/units'
import { tr } from '../i18n/messages'
import { format as f, type Step, unitName } from './facts'
import type { Premises } from './intervals'

/** Check the candidate in the units and at the named arrivals of the problem.
 * Every time below is from the verified event trace, including the raft's own release. */
export function waterEventCheck(lesson: Lesson, fact: EventFact, traveller: Actor, proof: Premises,
  actual: Rational, arrival: Rational): Pick<Step,'title'|'body'> | undefined {
  const {scene,parameters} = lesson
  if (scene.environment !== 'river' && scene.environment !== 'lake') return
  const units = sceneUnits(scene)
  const period = minutesPerPeriod(scene.period)
  const timeUnit = unitName(period === 60 ? 'h' : 'min')
  if (fact.kind === 'distanceAtStage') {
    const actor = scene.actors.find(a => a.id === fact.actorId)
    const stage = actor?.stages[0]
    if (!actor || actor.stages.length !== 1 || !stage || stage.graph || stage.docked) return
    const release = proof.starts.get(stage.id)?.time
    if (!release || release.cmp(arrival) > 0) return
    const own = resolveQuantity(stage.rate,parameters,units.rate)
    const current = resolveQuantity(riverCurrent(scene,actor),parameters,units.rate)
    const shore = own.add(current).abs()
    const moving = arrival.sub(release).div(period)
    if (moving.mul(shore).cmp(actual) !== 0) return
    const drift = actor.glyph === 'raft' && own.cmp(0) === 0
    const elapsed = release.cmp(0) === 0 ? f(moving) : f(arrival.div(period))+' − '+f(release.div(period))+' = '+f(moving)
    const at = traveller.stages.find(s => s.id === fact.stageId)?.start
    if (at?.kind !== 'reaches' || at.actorId !== traveller.id) return
    const mark = scene.landmarks.find(m => m.id === at.markId)
    if (!mark) return
    return {title:drift ? tr('Проверяем путь по течению','Check the distance drifted') : tr('Проверяем пройденный путь','Check the distance travelled'),
      body:tr('{{0}} достигает пункта «{{1}}». {{2}} к этому моменту находится в пути {{3}} {{4}} и проходит {{5}} × {{6}} = {{7}} {{8}}, как в условии.',
        '{{0}} reaches {{1}}. {{2}} has then been travelling for {{3}} {{4}} and covers {{5}} × {{6}} = {{7}} {{8}}, as stated.',
        actorProseName(traveller,'start'),mark.label,actorProseName(actor,'start'),elapsed,timeUnit,f(shore),f(moving),f(actual),unitName(units.quantity))}
  }
  const first = scene.actors.find(a=>a.stages.some(s=>s.id===fact.fromStageId))
  const i = first?.stages.findIndex(s=>s.id===fact.fromStageId) ?? -1
  const j = traveller.stages.findIndex(s=>s.id===fact.toStageId)
  const from = proof.starts.get(fact.fromStageId)?.time
  if (!first || !from || i<0 || j<0) return
  const start = first.stages[i].start, end = traveller.stages[j].start
  if (first.id!==traveller.id && start.kind==='reaches' && start.actorId===first.id && end.kind==='reaches' &&
      end.actorId===traveller.id && end.markId===start.markId) {
    const departureA=proof.starts.get(first.stages[0].id)?.time, departureB=proof.starts.get(traveller.stages[0].id)?.time
    if (actual.cmp(0)>0 && departureA && departureB && departureA.cmp(departureB)===0) {
      const a=f(from.sub(departureA).div(period)), b=f(arrival.sub(departureB).div(period))
      return {title:tr('Сравниваем длительность рейсов','Compare the journey times'),
        body:tr('{{0}} проходит маршрут за {{1}} {{4}}. {{2}} тратит {{3}} {{4}}. Разница равна {{3}} − {{1}} = {{5}} {{4}}.',
          '{{0}} takes {{1}} {{4}} to cover the route. {{2}} takes {{3}} {{4}}. The difference is {{3}} − {{1}} = {{5}} {{4}}.',
          actorProseName(first,'start'),a,actorProseName(traveller,'start'),b,timeUnit,f(actual.div(period)))}
    }
    const a = f(from.div(period)), b = f(arrival.div(period))
    const title = tr('Сравниваем время прибытия','Compare the arrival times')
    return actual.cmp(0)===0
      ? {title,body:tr('Оба судна прибыли через {{0}} {{1}} от начала отсчёта.',
        'Both vessels arrive {{0}} {{1}} after time zero.',a,timeUnit)}
      : {title,body:tr('«{{0}}» прибывает через {{1}} {{4}} от начала отсчёта, «{{2}}» — через {{3}} {{4}}. Разность равна {{3}} − {{1}} = {{5}} {{4}}.',
        '{{0}} arrives {{1}} {{4}} after time zero and {{2}} arrives at {{3}} {{4}}. The difference is {{3}} − {{1}} = {{5}} {{4}}.',
        first.name,a,traveller.name,b,timeUnit,f(actual.div(period)))}
  }
  if (first.id!==traveller.id || j<=i) return
  // A comparison with the following return leg is meaningful only if the
  // named expression gives its actual duration and ends back at departure.
  const given = fact.minutes, following = first.stages[j+1]
  if (j===1 && i===0 && given && typeof given==='object' && 'op' in given && given.op==='add' &&
      typeof given.left==='object' && 'op' in given.left && given.left.op==='div' && end.kind==='reaches' &&
      end.actorId===first.id && following?.start.kind==='reaches' && following.start.actorId===first.id) {
    const homeId=following.start.markId, home = scene.landmarks.find(m=>m.id===homeId)
    const back = proof.starts.get(following.id)?.time.sub(arrival)
    const travel = resolveQuantity(given.left,parameters,'min'), difference = resolveQuantity(given.right,parameters,'min')
    if (back && home && resolveQuantity(home.at,parameters,units.quantity).cmp(resolveQuantity(first.initial,parameters,units.quantity))===0 &&
        back.cmp(travel)===0 && actual.sub(back).cmp(difference)===0) {
      const far=scene.landmarks.find(m=>m.id===end.markId)
      const current=resolveQuantity(riverCurrent(scene,first),parameters,units.rate)
      const downstreamReturn=far && current.mul(resolveQuantity(home.at,parameters,units.quantity).sub(resolveQuantity(far.at,parameters,units.quantity))).cmp(0)>0
      const times=downstreamReturn
        ? tr('Против течения судно шло {{0}} {{2}}, по течению — {{1}} {{2}}. ',
          'The vessel took {{0}} {{2}} upstream and {{1}} {{2}} downstream. ',f(actual.div(period)),f(back.div(period)),timeUnit)
        : tr('Время в пути составило {{0}} {{2}} в одну сторону и {{1}} {{2}} в другую. ',
          'The journey took {{0}} {{2}} in one direction and {{1}} {{2}} in the other. ',f(actual.div(period)),f(back.div(period)),timeUnit)
      return {title:tr('Проверяем разницу во времени','Check the difference in travel times'),
        body:times+tr('Разница {{0}} − {{1}} = {{3}} {{2}} совпадает с условием.',
          'The difference of {{0}} − {{1}} = {{3}} {{2}} matches the problem.',
          f(actual.div(period)),f(back.div(period)),timeUnit,f(difference.div(period)))}
    }
  }
  if (j-i<2) return
  const measuredUnit = typeof given==='object' && 'param' in given ? parameters.find(p=>p.id===given.param)?.unit : undefined
  const minutes = (measuredUnit && displayUnit(measuredUnit,'en')==='min') || (!measuredUnit && typeof given==='string')
  const scale = minutes ? 1 : period
  const unit = unitName(scale===60?'h':'min')
  const durations: Rational[] = []
  let previous = from
  for (const stage of first.stages.slice(i+1,j+1)) {
    const next = proof.starts.get(stage.id)?.time
    if (!next || next.cmp(previous)<0) return
    if (next.cmp(previous)>0) durations.push(next.sub(previous).div(scale))
    previous = next
  }
  if (durations.length<2) return
  const total = durations.map(f).join(' + ')+' = '+f(actual.div(scale))+' '+unit
  // When the return duration equals the outward sailing time, check both against the stated route.
  const outbound = first.stages[0], released = proof.starts.get(outbound.id)?.time
  if (scene.environment==='lake' && i===1 && released && !outbound.docked && !outbound.graph &&
      start.kind==='reaches' && start.actorId===first.id && end.kind==='reaches' && end.actorId===first.id &&
      typeof given==='object' && 'op' in given && given.op==='div') {
    const far = scene.landmarks.find(m=>m.id===start.markId), home = scene.landmarks.find(m=>m.id===end.markId)
    const position = resolveQuantity(first.initial,parameters,units.quantity)
    const speed = resolveQuantity(outbound.rate,parameters,units.rate).abs()
    if (far && home && resolveQuantity(home.at,parameters,units.quantity).cmp(position)===0 && speed.cmp(0)>0) {
      const distance = resolveQuantity(far.at,parameters,units.quantity).sub(position).abs()
      const outwardTime = distance.div(speed)
      if (outwardTime.mul(period).cmp(actual)===0 && from.sub(released).cmp(actual)===0) {
        return {title:tr('Сравниваем время двух рейсов','Compare the two journey times'),
          body:tr('Туда судно шло {{0}} ÷ {{1}} = {{2}} {{3}}. На обратный путь со стоянкой ушло столько же: {{4}}.',
            'The outward trip took {{0}} ÷ {{1}} = {{2}} {{3}}. The return trip including the stop took the same time, {{4}}.',
            f(distance),f(speed),f(outwardTime),timeUnit,total)}
      }
    }
  }
  return {title:tr('Проверяем время рейса','Check the journey time'),
    body:tr('Сложим длительности участков в порядке движения, включая стоянки. Получается {{0}}.',
      'Add the durations in order, including any stops. The total is {{0}}.',total)}
}
