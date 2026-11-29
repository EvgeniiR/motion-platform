import { type Scalar } from '../domain/model'
import { displayUnit, sceneUnits, unitConversion } from '../domain/units'
import { tr } from '../i18n/messages'
import { format, reader, unitName, type Problem, type Solution, type Step } from './facts'

function parameter(s:Scalar) {
  return typeof s==='object' && 'param' in s ? s.param : undefined
}
function addends(s:Scalar): Scalar[] {
  return typeof s==='object' && 'op' in s && s.op==='add' ? [...addends(s.left), ...addends(s.right)] : [s]
}

/** Follow the stated distance → relative rate → requested speed equalities
 * and identify the two lengths and two clearances before naming them. */
export function relativeVessels(problem:Problem,result:Extract<Solution,{status:'solved'}>):Step[] | undefined {
  const {scene,question} = problem
  if (question.kind!=='parameter' || scene.actors.length!==2 || !scene.actors.every(a=>a.glyph==='boat' && a.length!==undefined)) return
  const read = reader(problem), units = sceneUnits(scene)
  const sides = (problem.relations??[]).flatMap(eq=>[[eq.left,eq.right],[eq.right,eq.left]])
  const conversion = sides.find(([left,right])=>parameter(left)===question.paramId && parameter(right))
  if (!conversion) return
  const calculation = sides.find(([left,right])=>parameter(left)===parameter(conversion[1]) && typeof right==='object' && 'op' in right && right.op==='div')?.[1]
  if (!calculation || typeof calculation==='string' || !('op' in calculation) || !parameter(calculation.left)) return
  const lengthSum = sides.find(([left,right])=>parameter(left)===parameter(calculation.left) && addends(right).length===4)?.[1]
  if (!lengthSum) return
  const terms = addends(lengthSum)
  const elapsed = read(calculation.right,'min').exact()
  if (elapsed.cmp(0)<=0) return
  const positions = scene.actors.map(actor=>({actor,front:read(actor.initial,units.quantity).exact(),length:read(actor.length!,units.quantity).exact()}))
  positions.sort((a,b)=>a.front.cmp(b.front))
  const [fast,lead] = positions
  const ownRate = (actor:typeof fast.actor) => {
    if (!actor.stages.length || actor.stages[0].start.kind!=='time' || read(actor.stages[0].start.minutes,'min').exact().cmp(0)!==0) return
    const rate = read(actor.stages[0].rate,units.rate)
    if (actor.stages.some(stage=>stage.graph || stage.docked || read(stage.rate,units.rate).minus(rate).exact().cmp(0)!==0)) return
    return rate
  }
  const faster = ownRate(fast.actor), slower = ownRate(lead.actor)
  if (!faster || !slower || faster.minus(slower).minus(read({param:question.paramId},units.rate)).exact().cmp(0)!==0) return
  // Bow and stern here refer to the forward and rear ends along the positive
  // axis. A free common speed needs a disclosed lower bound in that direction.
  let lower = slower.constant
  for (const [id, coefficient] of slower.terms) {
    const domain = problem.parameters.find(p=>p.id===id)?.domain
    const bound = coefficient.cmp(0)>0 ? domain?.min : domain?.max
    if (bound===undefined) return
    lower = lower.add(coefficient.mul(bound))
  }
  if (lower.cmp(0)<0) return
  const before = lead.front.sub(lead.length).sub(fast.front)
  const remaining = [...terms]
  for (const length of [fast.actor.length!,lead.actor.length!]) {
    const i = remaining.findIndex(term=>JSON.stringify(term)===JSON.stringify(length))
    if (i<0) return
    remaining.splice(i,1)
  }
  const i = remaining.findIndex(term=>read(term,units.quantity).exact().cmp(before)===0)
  if (i<0 || before.cmp(0)<0) return
  const after = read(remaining[1-i],units.quantity).exact()
  const gain = before.add(lead.length).add(fast.length).add(after)
  const declared = problem.parameters.find(p=>p.id===question.paramId)!
  const conversionFactor = unitConversion(units.quantity+'/min',declared.unit)
  const rate = gain.div(elapsed)
  if (!conversionFactor || after.cmp(0)<0 || rate.mul(conversionFactor).cmp(result.answerKey)!==0) return
  const unit = unitName(units.quantity)
  const toKmh = displayUnit(units.quantity,'en')==='m' && displayUnit(declared.unit,'en')==='km/h'
  const converted = toKmh
    ? tr(' За час выигрыш в метрах в 60 раз больше. Делим метры на 1000, чтобы получить километры. {{0}} × 60 ÷ 1000 = {{1}}.',
      ' In an hour the distance gained in metres is 60 times as great. Divide by 1000 to convert metres to kilometres. {{0}} × 60 ÷ 1000 = {{1}}.',format(rate),result.answer)
    : conversionFactor.cmp(1)===0 ? '' : tr(' В единицах ответа {{0}} × {{1}} = {{2}}.',
      ' In the requested units, {{0}} × {{1}} = {{2}}.',format(rate),format(conversionFactor),result.answer)
  const title = tr('Обгон относительно другого судна','Passing in the other vessel’s frame')
  return [
    {title,body:tr('Рассмотрим движение относительно судна «{{0}}». Сначала нос судна «{{1}}» проходит начальный промежуток {{2}} {{3}}, затем — всю длину судна «{{0}}» ({{4}} {{3}}). Чтобы и корма прошла вперёд на {{5}} {{3}}, нужно прибавить собственную длину {{6}} {{3}} и конечный промежуток {{5}} {{3}}. Получаем {{2}} + {{4}} + {{6}} + {{5}} = {{7}} {{3}}.',
      'View the pass from {{0}}. The bow of {{1}} first closes the {{2}} {{3}} gap and then passes the full {{4}} {{3}} length of {{0}}. For the stern of {{1}} to finish {{5}} {{3}} clear, add its own length of {{6}} {{3}} and the final gap of {{5}} {{3}}. The total gain is {{2}} + {{4}} + {{6}} + {{5}} = {{7}} {{3}}.',
      lead.actor.name,fast.actor.name,format(before),unit,format(lead.length),format(after),format(fast.length),format(gain))},
    {title:tr('Конец измерения','End of the measurement'),moment:result.steps.find(s=>s.moment?.minutes===elapsed.toString())?.moment,
      body:tr('Делим выигрыш в пути на время обгона. {{0}}/{{1}} = {{2}} {{3}}/мин.',
        'Divide the distance gained by the passing time. {{0}}/{{1}} = {{2}} {{3}}/min.',format(gain),format(elapsed),format(rate),unit)
        +converted},
  ]
}
