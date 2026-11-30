import type { Scalar } from '../domain/model'
import { q } from '../domain/rational'
import { unitConversion } from '../domain/units'
import { tr } from '../i18n/messages'
import { format as f, reader, type Problem, type Solution, type Step, unitName } from './facts'
import { modelTable, travelModel } from './modelTable'
import { divisionText, introduce, symbolFor } from './notation'
import { polynomialRoots } from './polynomial'
import { easyFactors, operation } from './roadTimeProof'

const same = (a:Scalar,b:Scalar) => JSON.stringify(a) === JSON.stringify(b)
const targetOf = (p:Problem,id:string) => p.parameters.find(v => v.id === id)!
const reference = (s:Scalar):string|undefined => typeof s === 'object' && 'param' in s ? s.param : undefined
const sumOf = (s:Scalar,a:Scalar,b:Scalar) => operation(s,'add') && ((same(s.left,a) && same(s.right,b)) || (same(s.right,a) && same(s.left,b)))
const times = (a:Scalar,b:Scalar):Scalar => ({op:'mul',left:a,right:b})
const productOf = (s:Scalar,a:Scalar,b:Scalar) => same(s,times(a,b)) || same(s,times(b,a))
function alternatives(p:Problem) {
  return (p.relations ?? []).flatMap(eq => [[eq.left,eq.right],[eq.right,eq.left]] as const)
}

/** Two consecutive speeds with a stated difference, two times with a stated sum, and the full path. */
function twoSpeeds(p:Problem,result:Extract<Solution,{status:'solved'}>,id:string): Step[] | undefined {
  const {scene} = p, target = targetOf(p,id), read = reader(p)
  if (scene.actors.length !== 1 || unitConversion(target.unit,scene.unit+'/h')?.cmp(1) !== 0) return
  const [actor] = scene.actors, [s1,s2,s3] = actor.stages
  if (actor.stages.length !== 3 || s1.start.kind !== 'time' || s2.start.kind !== 'reaches' || s2.start.actorId !== actor.id || s3.start.kind !== 'reaches' || s3.start.actorId !== actor.id) return
  if (reference(s2.rate) !== id || !reference(s1.rate)) return
  const equations = alternatives(p)
  const gapEq = equations.find(([sum,fast]) => same(fast,s2.rate) && operation(sum,'add') && (same(sum.left,s1.rate) || same(sum.right,s1.rate)))
  if (!gapEq || !operation(gapEq[0],'add')) return
  const speedGap = read(same(gapEq[0].left,s1.rate) ? gapEq[0].right : gapEq[0].left,target.unit).exact()
  if (speedGap.cmp(0) <= 0) return
  for (const [sum,length] of equations) {
    if (!operation(sum,'add') || !operation(sum.left,'mul') || !operation(sum.right,'mul')) continue
    const terms = [sum.left,sum.right]
    const durations = [s1,s2].map(s => {const product = terms.find(t => same(t.left,s.rate) || same(t.right,s.rate));return product && (same(product.left,s.rate) ? product.right : product.left)})
    const [slower,faster] = durations
    if (!slower || !faster || !terms.some(t => productOf(t,slower,s1.rate)) || !terms.some(t => productOf(t,faster,s2.rate))) continue
    const totals = equations.find(([a]) => sumOf(a,slower,faster))
    if (!totals) continue
    const total = read(totals[1],'h').exact(), fastTime = read(faster,'h').exact(), slowTime = total.sub(fastTime), distance = read(length,scene.unit).exact()
    if (fastTime.cmp(0) <= 0 || slowTime.cmp(0) <= 0 || distance.cmp(0) <= 0) continue
    const extra = slowTime.mul(speedGap), full = distance.add(extra), answer = full.div(total)
    if (answer.cmp(result.answerKey) !== 0) continue
    const du = unitName(scene.unit), su = unitName(target.unit)
    const durationId = reference(slower)
    const durationLabel = durationId ? targetOf(p, durationId).label : tr('Время на первом участке','Time on the first leg')
    const v = symbolFor(target), firstSpeed = v+' − '+f(speedGap)
    const model = travelModel([
      {label:tr('Первый участок','First leg'),values:[firstSpeed,f(slowTime)+' × ('+firstSpeed+')',f(slowTime)]},
      {label:tr('Второй участок','Second leg'),values:[v,f(fastTime)+' × '+v,f(fastTime)]},
      {label:tr('Весь путь','Whole trip'),values:['—',f(distance),f(total)],total:true},
    ],su,du,unitName('h'))
    return [{title:durationLabel,model,body:tr('Из общего времени вычитаем время второго участка: {{0}} − {{1}} = {{2}} ч. Обозначим большую скорость через {{3}} ({{4}}).', 'Subtract the second leg’s duration from the total: {{0}} − {{1}} = {{2}} h. Let {{3}} be the higher speed ({{4}}).',f(total),f(fastTime),f(slowTime),v,su)},
      {title:tr('Если бы на всём пути скорость была выше','Use the faster speed for the entire trip'),body:tr('На первом участке скорость была на {{0}} {{1}} ниже. При скорости второго участка за те же {{2}} ч удалось бы пройти на {{0}} × {{2}} = {{3}} {{4}} больше.', 'The speed on the first leg was {{0}} {{1}} lower. At the second leg’s speed, the same {{2}} h would have covered an extra {{0}} × {{2}} = {{3}} {{4}}.',f(speedGap),su,f(slowTime),f(extra),du)},
      {title:target.label,body:tr('При этой скорости за {{0}} ч пройденный путь составил бы {{1}} + {{2}} = {{3}} {{4}}. Делим путь на время: {{5}} = {{6}} {{7}}.', 'At that speed, the distance in {{0}} h would be {{1}} + {{2}} = {{3}} {{4}}. Divide by the time: {{5}} = {{6}} {{7}}.',f(total),f(distance),f(extra),f(full),du,divisionText(full,total),f(answer),su)}]
  }
}

function fractionsAtMeeting(p:Problem,result:Extract<Solution,{status:'solved'}>,id:string): Step[] | undefined {
  const target = targetOf(p,id), read = reader(p), equations = alternatives(p)
  if (!unitConversion(target.unit,'h') || p.scene.actors.length !== 2) return
  const x:Scalar = {param:id}, name = symbolFor(target), tu = unitName(target.unit)
  for (const [sum,one] of equations) {
    if (!operation(sum,'add') || !operation(sum.left,'div') || !operation(sum.right,'div') || !same(sum.left.left,sum.right.left) || typeof one !== 'string' || q(one).cmp(1) !== 0) continue
    const a = sum.left.right, b = sum.right.right, other = same(a,x) ? b : same(b,x) ? a : undefined
    if (!other || !reference(other)) continue
    const difference = equations.find(([plus,total]) => same(total,x) && operation(plus,'add') && (same(plus.left,other) || same(plus.right,other)))
    if (!difference || !operation(difference[0],'add')) continue
    const offset = read(same(difference[0].left,other) ? difference[0].right : difference[0].left,target.unit).exact(), elapsed = read(sum.left.left,target.unit).exact()
    if (offset.cmp(0) <= 0 || elapsed.cmp(0) <= 0) continue
    const roots = polynomialRoots(p,{op:'add',left:{op:'div',left:elapsed.toString(),right:{op:'sub',left:x,right:offset.toString()}},right:{op:'div',left:elapsed.toString(),right:x}},'1')
    if (!roots) continue
    const viable = roots.roots.filter(r => r.cmp(offset) > 0)
    if (viable.length !== 1 || viable[0].cmp(result.answerKey) !== 0) continue
    const source = targetOf(p,reference(sum.left.left) ?? '')
    const conversion = source?.value && unitConversion(source.unit,target.unit)?.cmp(1) !== 0 ? f(source.value)+' '+unitName(source.unit)+' = '+f(elapsed)+' '+tu+'. ' : ''
    const rejected = roots.roots.find(r => r.cmp(offset) <= 0)
    const reason = rejected ? tr('При {{0}} = {{1}} второй участник затратил бы {{1}} − {{2}} = {{3}} {{4}}, хотя для поездки нужно положительное время. ',
      'If {{0}} = {{1}}, the shorter journey would take {{1}} − {{2}} = {{3}} {{4}}, but covering the route takes positive time. ',name,f(rejected),f(offset),f(rejected.sub(offset)).replace(/^-/,'−'),tu) : ''
    const shorter = name+' − '+f(offset)
    const model = modelTable(tr('Время и доли пути','Times and fractions of the route'),[
      tr('Время на весь путь, {{0}}','Time for the full route, {{0}}',tu),
      tr('Время до встречи, {{0}}','Time until meeting, {{0}}',tu),
      tr('Доля пути до встречи','Fraction covered before meeting'),
    ],[
      {label:tr('Прибывший раньше','Earlier arrival'),values:[shorter,f(elapsed),f(elapsed)+'/('+shorter+')']},
      {label:tr('Прибывший позже','Later arrival'),values:[name,f(elapsed),f(elapsed)+'/'+name]},
    ])
    return [{title:tr('Время на весь путь','Time to cover the full route'),model,body:introduce(target)+tr('У другого участника дорога занимает на {{0}} {{1}} меньше, то есть ({{2}} − {{0}}) {{1}}. Это время положительно, поэтому {{2}} > {{0}}. При постоянной скорости доля пути равна доле затраченного времени.', 'The other traveller takes {{0}} {{1}} less, or ({{2}} − {{0}}) {{1}} for the whole route. This time must be positive, so {{2}} > {{0}}. At constant speed, the fraction of the route covered equals the fraction of the full travel time used.',f(offset),tu,name)+(conversion ? ' '+conversion.trim() : '')},
      {title:tr('Какие доли пути пройдены до встречи','Fractions of the route covered before meeting'),body:tr('До встречи участники вместе прошли всю дорогу. Складываем доли пути из двух строк: {{0}}/({{1}} − {{2}}) + {{0}}/{{1}} = 1.', 'By the meeting the two travellers covered the whole route between them. Add the fractions from the two rows: {{0}}/({{1}} − {{2}}) + {{0}}/{{1}} = 1.',f(elapsed),name,f(offset))},
      {title:tr('Находим время в пути','Find the journey time'),methodKey:'road-time-from-route-shares:'+roots.roots.length,body:tr('Умножаем обе части на {{0}}({{0}} − {{1}}). ', 'Multiply both sides by {{0}}({{0}} − {{1}}). ',name,f(offset))+(easyFactors(name,roots.roots) ?? roots.explanation)+' '+reason+tr('Искомое время равно {{0}} {{1}}.', 'The requested travel time is {{0}} {{1}}.',f(viable[0]),tu)}]
  }
}

function transfer(p:Problem,result:Extract<Solution,{status:'solved'}>,id:string): Step[] | undefined {
  const {scene} = p, read = reader(p), target = targetOf(p,id), su = target.unit, du = scene.unit
  if (scene.actors.length !== 2 || unitConversion(su,du+'/h')?.cmp(1) !== 0) return
  const plain = scene.actors.find(a => a.stages.length === 2), paused = scene.actors.find(a => a.stages.length === 4)
  if (!plain || !paused) return
  const [a,b] = plain.stages, [go,stop,resume,end] = paused.stages
  if (b.start.kind !== 'reaches' || b.start.actorId !== plain.id || end.start.kind !== 'reaches' || end.start.actorId !== paused.id || end.start.markId !== b.start.markId || stop.start.kind !== 'reaches' || stop.start.actorId !== paused.id || resume.start.kind !== 'afterPrevious' || a.start.kind !== 'time' || go.start.kind !== 'time') return
  if (read(a.start.minutes,'min').exact().cmp(read(go.start.minutes,'min').exact()) !== 0 || !same(go.rate,resume.rate) || read(stop.rate,su).exact().cmp(0) !== 0) return
  if (!p.eventFacts?.some(e => e.kind === 'elapsed' && ((e.fromStageId === b.id && e.toStageId === end.id) || (e.fromStageId === end.id && e.toStageId === b.id)) && read(e.minutes,'min').exact().cmp(0) === 0)) return
  const finishMark = b.start.markId, stopMark = stop.start.markId
  const pos = (m:string) => read(scene.landmarks.find(mark => mark.id === m)!.at,du).exact()
  const finish = pos(finishMark), middle = pos(stopMark), origin = read(paused.initial,du).exact()
  if (origin.sub(middle).cmp(0) * middle.sub(finish).cmp(0) <= 0) return
  const targetRate = read(go.rate,su)
  if (targetRate.constant.cmp(0) !== 0 || targetRate.terms.size !== 1 || targetRate.terms.get(id)?.abs().cmp(1) !== 0) return
  const v = read(a.rate,su).exact().abs(), d1 = finish.sub(read(plain.initial,du).exact()).abs(), d2 = finish.sub(origin).abs()
  const pause = read(resume.start.minutes,'min').exact(), total = d1.div(v), moving = total.sub(pause.div(60))
  if (moving.cmp(0) <= 0 || d2.div(moving).cmp(result.answerKey) !== 0) return
  const model = travelModel([
    {label:plain.name,values:[f(v),f(d1),divisionText(d1,v)+' = '+f(total)]},
    {label:tr('{{0}} · остановка','{{0}} · stop',paused.name),values:['0','0',f(pause.div(60))]},
    {label:tr('{{0}} · в движении','{{0}} · moving',paused.name),values:['?',f(d2),f(total)+' − '+f(pause.div(60))+' = '+f(moving)]},
  ],unitName(su),unitName(du),unitName('h'))
  return [{title:tr('Общее время поездки','Common journey time'),body:tr('Оба выехали и прибыли одновременно. Поездка без остановки заняла {{0}} = {{1}} ч.', 'Both leave and arrive together. The traveller without a stop took {{0}} = {{1}} h.',divisionText(d1,v),f(total))},
    {title:tr('Время в движении','Time spent moving'),model,body:tr('Остановка длилась {{0}} мин = {{1}} ч. На движение осталось {{2}} − {{1}} = {{3}} ч.', 'The stop lasted {{0}} min = {{1}} h. The time spent moving was {{2}} − {{1}} = {{3}} h.',f(pause),f(pause.div(60)),f(total),f(moving))},
    {title:tr('Скорость во время движения','Speed while moving'),body:tr('За это время пройдено {{0}} {{1}} с постоянной скоростью. Делим путь на время движения: {{2}} = {{3}} {{4}}.', 'The traveller covered {{0}} {{1}} in that time at constant speed. Divide by the moving time: {{2}} = {{3}} {{4}}.',f(d2),unitName(du),divisionText(d2,moving),f(d2.div(moving)),unitName(su)),moment:result.steps.find(s => s.moment?.markId === finishMark)?.moment}]
}

export function nativeRoadProof(problem:Problem,result:Solution) {
  const {scene,question} = problem
  if (result.status !== 'solved' || question.kind !== 'parameter' || scene.environment !== 'road' || scene.actors.some(a => a.stages.some(s => s.graph || s.docked))) return
  return twoSpeeds(problem,result,question.paramId) ?? fractionsAtMeeting(problem,result,question.paramId) ?? transfer(problem,result,question.paramId)
}
