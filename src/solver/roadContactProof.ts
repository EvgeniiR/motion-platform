import type { Actor, Scalar, Stage } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { differentRouteTrials } from '../domain/routeTrials'
import { sceneUnits, unitConversion } from '../domain/units'
import { tr } from '../i18n/messages'
import { format as f, reader, type Problem, type Solution, type Step, unitName } from './facts'
import { divisionText, introduce, symbolFor } from './notation'
import { factoredQuadratic, polynomialRoots } from './polynomial'

type Operation = Extract<Scalar,{op:string}>['op']
const expr = (op:Operation, left:Scalar, right:Scalar):Scalar => ({op,left,right})
const same = (a:Scalar,b:Scalar) => JSON.stringify(a) === JSON.stringify(b)
const starts = (s:Stage, a:Actor) => s.start.kind === 'reaches' && s.start.actorId === a.id ? s.start.markId : undefined
const parameterOf = (p:Problem,id:string) => p.parameters.find(a => a.id === id)!
const cue = (result:Solution, minutes:Rational) => result.steps.find(s => s.moment && q(s.moment.minutes).cmp(minutes) === 0)?.moment
function simultaneous(p:Problem,a:Stage,b:Stage) {
  return p.eventFacts?.some(e => e.kind === 'elapsed' && ((e.fromStageId === a.id && e.toStageId === b.id) || (e.fromStageId === b.id && e.toStageId === a.id)) && reader(p)(e.minutes,'min').exact().cmp(0) === 0)
}
function rootsFor(p:Problem,result: Extract<Solution,{status:'solved'}>, left:Scalar,right:Scalar,allowed:(r:Rational)=>boolean) {
  const roots = polynomialRoots(p,left,right)
  if (!roots) return
  const valid = roots.roots.filter(allowed)
  if (valid.length !== 1 || valid[0].cmp(result.answerKey) !== 0) return
  return {explanation:roots.explanation,factored:factoredQuadratic(roots),answer:valid[0], rejected:roots.roots.filter(r => !allowed(r)).map(f).join(', ')}
}

function returningCourier(p:Problem,result:Extract<Solution,{status:'solved'}>, id:string): Step[] | undefined {
  const {scene} = p, read = reader(p), units = sceneUnits(scene), target = parameterOf(p,id)
  if (unitConversion(target.unit,units.quantity)?.cmp(1) !== 0 || scene.actors.length !== 2 || scene.actors.some(a => a.stages.length !== 3)) return
  const centre = scene.actors.find(a => same(a.stages[0].rate,a.stages[1].rate))
  if (!centre) return
  const back = scene.actors.find(a => a !== centre)!, [depart,turn,backHome] = back.stages, [start,contact,finish] = centre.stages
  if (depart.start.kind !== 'time' || start.start.kind !== 'time' || !simultaneous(p,turn,contact) || !simultaneous(p,backHome,finish)) return
  const markId = starts(turn,back)
  if (!markId || markId !== starts(contact,centre)) return
  const mark = scene.landmarks.find(m => m.id === markId), end = scene.landmarks.find(m => m.id === starts(finish,centre)), home = scene.landmarks.find(m => m.id === starts(backHome,back))
  if (!mark || !same(mark.at,{param:id}) || !end || !home || [back.initial,centre.initial,home.at].some(s => read(s,units.quantity).exact().cmp(0) !== 0)) return
  const rateUnit = units.quantity+'/h', v = read(depart.rate,rateUnit).exact(), span = read(end.at,units.quantity).exact()
  if (v.cmp(0) <= 0 || read(turn.rate,rateUnit).exact().cmp(v.mul(-1)) !== 0 || span.cmp(0) <= 0) return
  const first = read(start.start.minutes,'min').exact(), delay = read(depart.start.minutes,'min').exact().sub(first), hours = delay.div(60)
  if (delay.cmp(0) <= 0) return
  // Equal speeds on the two legs of the through traveller give x² = (D − x)(x + v·delay).
  const x = {param:id}, extra = v.mul(hours), roots = rootsFor(p,result,expr('mul',x,x),expr('mul',expr('sub',span.toString(),x),expr('add',x,extra.toString())),r => r.cmp(0) > 0 && r.cmp(span) < 0)
  if (!roots) return
  const symbol = symbolFor(target), distanceUnit = unitName(units.quantity), t = unitName('h'), vUnit = unitName(rateUnit)
  const outbound = roots.answer.div(v), meet = first.add(delay).add(outbound.mul(60)), arrival = meet.add(outbound.mul(60))
  return [{title:tr('Две поездки до и после встречи','Travel before and after the meeting'),body:tr('Пусть {{0}} — расстояние от старта до встречи ({{6}}). Участник едет до встречи и обратно со скоростью {{1}} {{2}}. Каждый участок занимает {{0}}/{{1}} {{3}}. Этот участник выехал позже на {{4}} мин = {{5}} {{3}}.',
    'Let {{0}} be the distance from the start to the meeting ({{6}}). The returning traveller rides at {{1}} {{2}} in both directions, so each leg takes {{0}}/{{1}} {{3}}. This traveller sets off {{4}} min = {{5}} {{3}} later.',symbol,f(v),vUnit,t,f(delay),f(hours),distanceUnit)},
    {title:tr('Скорость на двух участках одинакова','Use the same speed on both legs'),body:tr('До встречи другой участник проходит {{0}} {{1}} за ({{2}} + {{0}}/{{3}}) {{4}}. После встречи ему остаётся ({{5}} − {{0}}) {{1}}. Оба прибывают одновременно, поэтому на этот путь у него тоже уходит {{0}}/{{3}} {{4}}. Приравниваем скорости: {{0}} / ({{2}} + {{0}}/{{3}}) = ({{5}} − {{0}}) / ({{0}}/{{3}}).',
    'Before the meeting, the other traveller covers {{0}} {{1}} in ({{2}} + {{0}}/{{3}}) {{4}}. The remaining distance is ({{5}} − {{0}}) {{1}}. They both arrive at the same time, so this leg also takes {{0}}/{{3}} {{4}}. Equate the speeds: {{0}} / ({{2}} + {{0}}/{{3}}) = ({{5}} − {{0}}) / ({{0}}/{{3}}).',symbol,distanceUnit,f(hours),f(v),t,f(span))},
    {title:tr('Находим расстояние','Find the meeting distance'),body:tr('После умножения на знаменатели получаем {{0}}² = ({{1}} − {{0}})({{2}} + {{0}}). ', 'Clearing the denominators gives {{0}}² = ({{1}} − {{0}})({{2}} + {{0}}). ',symbol,f(span),f(extra))+
      (roots.factored ? tr('Переносим всё влево и раскладываем на множители: {{0}}. ', 'Move all the terms to the left and factor: {{0}}. ',roots.factored) : roots.explanation+' ')+
      tr('Встреча произошла между началом и концом дороги, поэтому 0 < {{0}} < {{1}}. Подходит {{0}} = {{2}} {{3}}.', 'The meeting lies between the start and the finish, so 0 < {{0}} < {{1}}. This leaves {{0}} = {{2}} {{3}}.',symbol,f(span),f(roots.answer),distanceUnit),moment:cue(result,meet)},
    {title:tr('Проверяем оба участка','Check the two legs'),body:tr('Путь до встречи и путь от встречи обратно занимают по {{0}} = {{1}} {{2}}. До встречи другой участник прошёл {{3}} {{4}} за {{5}} {{2}}, после встречи — {{6}} {{4}} за {{1}} {{2}}. В обоих случаях скорость равна {{7}} {{8}}.',
    'Each leg for the returning traveller takes {{0}} = {{1}} {{2}}. The other traveller covers {{3}} {{4}} in {{5}} {{2}} before meeting, then {{6}} {{4}} in {{1}} {{2}}. Both give the same speed of {{7}} {{8}}.',divisionText(roots.answer,v),f(outbound),t,f(roots.answer),distanceUnit,f(outbound.add(hours)),f(span.sub(roots.answer)),f(roots.answer.div(outbound.add(hours))),vUnit),moment:cue(result,arrival)}]
}

function twoOvertakes(p:Problem,result:Extract<Solution,{status:'solved'}>,id:string): Step[] | undefined {
  const {scene} = p, read = reader(p), units = sceneUnits(scene), target = parameterOf(p,id), rateUnit = units.quantity+'/h'
  if (scene.actors.length !== 3 || unitConversion(target.unit,rateUnit)?.cmp(1) !== 0) return
  const third = scene.actors.find(a => a.stages.length === 3 && same(a.stages[0].rate,{param:id}))
  if (!third || scene.actors.some(a => a.stages.some(s => !same(s.rate,a.stages[0].rate)))) return
  const [go, earlier, later] = third.stages
  const observed = p.eventFacts?.find(e => e.kind === 'elapsed' && e.fromStageId === earlier.id && e.toStageId === later.id)
  if (!observed || observed.kind !== 'elapsed' || go.start.kind !== 'time') return
  const gap = read(observed.minutes,'min').exact(), start = read(go.start.minutes,'min').exact(), origin = read(third.initial,units.quantity).exact()
  function leader(at:Stage) {
    const mark = starts(at,third!)
    if (!mark) return
    const actor = scene.actors.find(a => a !== third && a.stages.length === 2 && starts(a.stages[1],a) === mark && simultaneous(p,a.stages[1],at))
    if (!actor || actor.stages[0].start.kind !== 'time' || read(actor.initial,units.quantity).exact().cmp(origin) !== 0) return
    const lead = start.sub(read(actor.stages[0].start.minutes,'min').exact()), speed = read(actor.stages[0].rate,rateUnit).exact(), distance = speed.mul(lead.div(60))
    if (lead.cmp(0) <= 0 || speed.cmp(0) <= 0) return
    return {lead,speed,distance, actor, quotient:expr('div',distance.toString(),expr('sub',{param:id},speed.toString()))}
  }
  const a = leader(earlier), b = leader(later)
  if (!a || !b || a.actor === b.actor || gap.cmp(0) <= 0) return
  const limit = a.speed.cmp(b.speed) > 0 ? a.speed : b.speed
  const roots = rootsFor(p,result,expr('sub',b.quotient,a.quotient),gap.div(60).toString(),r => r.cmp(limit) > 0)
  if (!roots) return
  const x = symbolFor(target), du = unitName(units.quantity), su = unitName(rateUnit)
  const times = [a,b].map(l => l.distance.div(roots.answer.sub(l.speed)).mul(60))
  const head = (l:typeof a) => tr('«{{0}}»: {{1}} мин = {{2}} ч, отрыв {{3}} × {{2}} = {{4}} {{5}}.', '{{0}}: {{1}} min = {{2}} h, giving a lead of {{3}} × {{2}} = {{4}} {{5}}.',l.actor.name,f(l.lead),f(l.lead.div(60)),f(l.speed),f(l.distance),du)
  return [{title:tr('Отрывы к старту последнего участника','Head starts at the last departure'),body:head(a)+' '+head(b)},
    {title:tr('Время до каждого обгона','Time to each pass'),body:introduce(target)+tr('Чтобы догнать каждого участника, нужно закрыть его отрыв с разностью скоростей. От одного и того же старта до первого обгона проходит {{0}}/({{1}} − {{2}}) ч, до второго — {{3}}/({{1}} − {{4}}) ч. Между обгонами {{5}} мин = {{6}} ч, поэтому {{3}}/({{1}} − {{4}}) − {{0}}/({{1}} − {{2}}) = {{6}}.',
    'To catch each traveller, close their head start at the difference of the two speeds. From the same departure, the first pass takes {{0}}/({{1}} − {{2}}) h and the second takes {{3}}/({{1}} − {{4}}) h. The passes are {{5}} min = {{6}} h apart, so {{3}}/({{1}} − {{4}}) − {{0}}/({{1}} − {{2}}) = {{6}}.',f(a.distance),x,f(a.speed),f(b.distance),f(b.speed),f(gap),f(gap.div(60)))},
    {title:tr('Выбираем скорость, при которой возможны оба обгона','Find a speed that allows both passes'),body:tr('Для обоих обгонов нужно {{0}} > {{1}} {{2}}. Умножаем уравнение на произведение знаменателей. ', 'To pass both travellers, {{0}} > {{1}} {{2}}. Multiply the equation by both denominators. ',x,f(limit),su)+roots.explanation+' '+(roots.rejected ? tr('Корень {{0}} не подходит: {{0}} ≤ {{1}}. ', 'Reject {{0}} because {{0}} ≤ {{1}}. ',roots.rejected,f(limit)) : '')+tr('Искомая скорость равна {{0}} {{1}}.', 'The required speed is {{0}} {{1}}.',f(roots.answer),su)},
    ...[a,b].map((l,i) => ({title:i === 0 ? tr('Первый обгон','First pass') : tr('Второй обгон','Second pass'),body:tr('После последнего старта до обгона прошло {{0}} / ({{1}} − {{2}}) = {{3}} ч = {{4}} мин.','Measured from the last departure, this pass took {{0}} / ({{1}} − {{2}}) = {{3}} h = {{4}} min.',f(l.distance),f(roots.answer),f(l.speed),f(times[i].div(60)),f(times[i]))+(i ? ' '+f(times[1])+' − '+f(times[0])+' = '+f(gap)+' '+unitName('min')+'.' : ''),moment:cue(result,start.add(times[i]))}))]
}

export function roadContactProof(problem:Problem, result:Solution) {
  const {scene,question} = problem
  if (result.status !== 'solved' || question.kind !== 'parameter' || scene.environment !== 'road' || !problem.eventFacts?.length ||
      scene.actors.some(a => a.stages.some(s => s.graph || s.docked) || differentRouteTrials(scene,a.id,scene.actors[0].id))) return
  return returningCourier(problem,result,question.paramId) ?? twoOvertakes(problem,result,question.paramId)
}
