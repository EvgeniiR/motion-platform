import { actorProseName } from '../content/actorProseName'
import type { Actor, Scalar, Stage } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { differentRouteTrials } from '../domain/routeTrials'
import { sceneUnits, unitConversion } from '../domain/units'
import { tr } from '../i18n/messages'
import { format as f, reader, type Problem, type Solution, type Step, unitName } from './facts'
import { modelTable, travelModel } from './modelTable'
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
  return {explanation:roots.explanation,expandedEquation:roots.expandedEquation,factored:factoredQuadratic(roots),answer:valid[0],
    rejected:roots.roots.filter(r => !allowed(r)).map(r => f(r).replace(/^-/,'−')).join(', ')}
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
  const speed = f(v), divisor = speed.includes('/') ? '('+speed+')' : speed
  const backTime = symbol+'/'+divisor, firstTime = f(hours)+' + '+backTime, afterContact = f(span)+' − '+symbol
  const firstSpeed = symbol+' / ('+firstTime+')', secondSpeed = '('+afterContact+') / ('+backTime+')'
  const model = travelModel([
    {label:tr('{{0}} · до встречи','{{0}} · before meeting',back.name),values:[f(v),symbol,backTime]},
    {label:tr('{{0}} · обратно','{{0}} · returning',back.name),values:[f(v),symbol,backTime]},
    {label:tr('{{0}} · до встречи','{{0}} · before meeting',centre.name),values:[firstSpeed,symbol,firstTime]},
    {label:tr('{{0}} · после встречи','{{0}} · after meeting',centre.name),values:[secondSpeed,afterContact,backTime]},
  ],vUnit,distanceUnit,t,tr('Участник и участок','Traveller and leg'))
  return [{title:tr('Две поездки до и после встречи','Travel before and after the meeting'),model,body:tr('Пусть {{0}} — расстояние от старта до встречи ({{1}}). {{2}} выезжает на {{3}} мин = {{4}} {{5}} раньше. После встречи оба едут до своих пунктов одинаковое время, потому что прибывают одновременно.',
    'Let {{0}} be the distance from the start to the meeting ({{1}}). {{2}} starts {{3}} min = {{4}} {{5}} earlier. From the meeting they travel for the same amount of time because they arrive at their destinations together.',symbol,distanceUnit,centre.name,f(delay),f(hours),t)},
    {title:tr('Скорость на двух участках одинакова','Use the same speed on both legs'),body:tr('На двух участках скорость участника «{{0}}» постоянна. Делим путь на время для каждой из его строк и приравниваем скорости: {{1}} = {{2}}.',
    '{{0}} keeps the same speed on both legs. Divide the distance by the duration in each of those rows and equate the speeds: {{1}} = {{2}}.',centre.name,firstSpeed,secondSpeed)},
    {title:tr('Находим расстояние','Find the meeting distance'),body:tr('После умножения на знаменатели получаем {{0}}² = ({{1}} − {{0}})({{2}} + {{0}}). ', 'Clearing the denominators gives {{0}}² = ({{1}} − {{0}})({{2}} + {{0}}). ',symbol,f(span),f(extra))+
      (roots.factored && roots.expandedEquation
        ? tr('Раскрываем скобки и упрощаем уравнение до вида {{0}}. Раскладываем на множители и получаем {{1}}. ',
          'Expand and simplify the equation to {{0}}. Factoring gives {{1}}. ',roots.expandedEquation,roots.factored)
        : roots.explanation+' ')+
      tr('Встреча произошла между началом и концом дороги, поэтому 0 < {{0}} < {{1}}. Отрицательный корень {{2}} отбрасываем. Подходит {{0}} = {{3}} {{4}}.',
        'The meeting lies between the start and the finish, so 0 < {{0}} < {{1}}. Rule out the negative root {{2}}. This leaves {{0}} = {{3}} {{4}}.',
        symbol,f(span),roots.rejected,f(roots.answer),distanceUnit),moment:cue(result,meet)},
    {title:tr('Проверяем оба участка','Check the two legs'),body:tr('{{0}} тратит на дорогу до встречи и обратно по {{1}} = {{2}} {{3}}. {{4}} до встречи проходит {{5}} {{6}} за {{7}} {{3}}, после встречи — {{8}} {{6}} за {{2}} {{3}}. На обоих участках получаем одну скорость {{9}} {{10}}.',
    '{{0}} takes {{1}} = {{2}} {{3}} on each leg. {{4}} covers {{5}} {{6}} in {{7}} {{3}} before meeting, then {{8}} {{6}} in {{2}} {{3}}. Both give the same speed of {{9}} {{10}}.',
    actorProseName(back,'start'),divisionText(roots.answer,v),f(outbound),t,actorProseName(centre,'start'),f(roots.answer),distanceUnit,f(outbound.add(hours)),f(span.sub(roots.answer)),f(roots.answer.div(outbound.add(hours))),vUnit),moment:cue(result,arrival)}]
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
  function quantities(rider: NonNullable<ReturnType<typeof leader>>) {
    const distance = f(rider.distance), closingSpeed = x+' − '+f(rider.speed)
    return [distance,closingSpeed,distance+'/('+closingSpeed+')'] as const
  }
  const firstPass = quantities(a), secondPass = quantities(b)
  const model = modelTable(tr('Отрывы и время до обгона','Head starts and times to pass'),[
    tr('Отрыв, {{0}}','Head start, {{0}}',du),
    tr('Скорость сближения, {{0}}','Closing speed, {{0}}',su),
    tr('Время до обгона, {{0}}','Time to pass, {{0}}',unitName('h')),
  ],[
    {label:a.actor.name,values:[...firstPass]},
    {label:b.actor.name,values:[...secondPass]},
  ])
  return [{title:tr('Отрывы к старту последнего участника','Head starts at the last departure'),model,body:head(a)+' '+head(b)+' '+introduce(target)+tr('Время до каждого обгона получаем, разделив отрыв на скорость сближения.','Divide each head start by its closing speed to get the time until that pass.')},
    {title:tr('Разность времён до обгонов','Difference between the pass times'),body:tr('Оба времени отсчитываем от последнего старта. Порядок обгонов: {{4}}, затем {{5}}. Между ними {{0}} мин ({{1}} ч). Вычитаем первое время из второго: {{2}} − {{3}} = {{1}}.',
    'Measure both times from the last departure. The passes occur {{0}} min ({{1}} h) apart, first {{4}} and then {{5}}. Subtract the first time from the second: {{2}} − {{3}} = {{1}}.',f(gap),f(gap.div(60)),secondPass[2],firstPass[2],actorProseName(a.actor),actorProseName(b.actor))},
    {title:tr('Выбираем скорость, при которой возможны оба обгона','Find a speed that allows both passes'),body:tr('Для обоих обгонов нужно {{0}} > {{1}} {{2}}. Умножаем уравнение на произведение знаменателей. ', 'To pass both travellers, {{0}} > {{1}} {{2}}. Multiply the equation by both denominators. ',x,f(limit),su)+roots.explanation+' '+(roots.rejected ? tr('Корень {{0}} не подходит: {{0}} ≤ {{1}}. ', 'Reject {{0}} because {{0}} ≤ {{1}}. ',roots.rejected,f(limit)) : '')+tr('Искомая скорость равна {{0}} {{1}}.', 'The required speed is {{0}} {{1}}.',f(roots.answer),su)},
    ...[a,b].map((l,i) => ({title:i === 0 ? tr('Первый обгон','First pass') : tr('Второй обгон','Second pass'),body:tr('После последнего старта до обгона прошло {{0}} / ({{1}} − {{2}}) = {{3}} ч = {{4}} мин.','Measured from the last departure, this pass took {{0}} / ({{1}} − {{2}}) = {{3}} h = {{4}} min.',f(l.distance),f(roots.answer),f(l.speed),f(times[i].div(60)),f(times[i]))+(i ? ' '+f(times[1])+' − '+f(times[0])+' = '+f(gap)+' '+unitName('min')+'.' : ''),moment:cue(result,start.add(times[i]))}))]
}

export function roadContactProof(problem:Problem, result:Solution) {
  const {scene,question} = problem
  if (result.status !== 'solved' || question.kind !== 'parameter' || scene.environment !== 'road' || !problem.eventFacts?.length ||
      scene.actors.some(a => a.stages.some(s => s.graph || s.docked) || differentRouteTrials(scene,a.id,scene.actors[0].id))) return
  return returningCourier(problem,result,question.paramId) ?? twoOvertakes(problem,result,question.paramId)
}
