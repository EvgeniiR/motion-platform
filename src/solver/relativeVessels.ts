import { sameScalar, type Scalar } from '../domain/model'
import { displayUnit, sceneUnits, unitConversion } from '../domain/units'
import { tr } from '../i18n/messages'
import { format, reader, unitName, type Problem, type Solution, type Step } from './facts'
import { modelTable } from './modelTable'

function parameter(s:Scalar) {
  return typeof s==='object' && 'param' in s ? s.param : undefined
}
function addends(s:Scalar): Scalar[] {
  return typeof s==='object' && 'op' in s && s.op==='add' ? [...addends(s.left), ...addends(s.right)] : [s]
}

function removeTerm(terms:Scalar[], source:Scalar) {
  const i = terms.findIndex(term => sameScalar(term,source))
  return i < 0 ? undefined : terms.splice(i,1)[0]
}

/** Match a direct timed pass, or the same measurement expressed through a
 * gain and a relative rate in named units. The source fields remain editable. */
export function measuredVesselPassage(problem:Problem) {
  const {scene,question} = problem
  if (question.kind!=='parameter' || scene.environment!=='lake' || scene.current!==undefined ||
      scene.actors.length!==2 || !scene.actors.every(a=>a.glyph==='boat' && a.length!==undefined &&
        a.trialId===undefined && a.current===undefined) ||
      !problem.parameters.some(p=>p.id===question.paramId && p.value===undefined)) return
  const read = reader(problem), units = sceneUnits(scene)
  const sides = (problem.relations??[]).flatMap(relation => [
    {relation,left:relation.left,right:relation.right},{relation,left:relation.right,right:relation.left},
  ])
  const requested = sides.find(side => parameter(side.left)===question.paramId)
  if (!requested || !unitConversion(requested.relation.unit,units.rate)) return
  const intermediate = parameter(requested.right)
  const calculated = intermediate ? sides.find(side => parameter(side.left)===intermediate &&
    typeof side.right==='object' && 'op' in side.right && side.right.op==='div') : requested
  const division = calculated?.right
  if (!calculated || !division || typeof division!=='object' || !('op' in division) || division.op!=='div' ||
      !unitConversion(calculated.relation.unit,units.rate)) return
  const gainId = parameter(division.left)
  const sum = gainId ? sides.find(side => parameter(side.left)===gainId && addends(side.right).length===4) : undefined
  if (gainId && (!sum || !unitConversion(sum.relation.unit,units.quantity))) return
  const terms = addends(sum?.right ?? division.left)
  if (terms.length!==4) return
  const elapsed = read(division.right,'min').exact()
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
  let lower = slower.constant, strictLower = false
  for (const [id, coefficient] of slower.terms) {
    const domain = problem.parameters.find(p=>p.id===id)?.domain
    const positive = coefficient.cmp(0)>0
    const bound = positive ? domain?.min : domain?.max
    if (bound===undefined) return
    lower = lower.add(coefficient.mul(bound))
    strictLower ||= Boolean(positive ? domain?.minExclusive : domain?.maxExclusive)
  }
  if (lower.cmp(0)<0 || lead.length.cmp(0)<=0 || fast.length.cmp(0)<=0) return
  const strictlyMoving = lower.cmp(0)>0 || strictLower
  const before = lead.front.sub(lead.length).sub(fast.front)
  if (!removeTerm(terms,fast.actor.length!) || !removeTerm(terms,lead.actor.length!) || before.cmp(0)<0) return
  const leadStart = addends(lead.actor.initial)
  if (!removeTerm(leadStart,fast.actor.initial) || !removeTerm(leadStart,lead.actor.length!) || leadStart.length!==1) return
  const [opening] = leadStart
  if (!removeTerm(terms,opening) || read(opening,units.quantity).exact().cmp(before)!==0) return
  const [closing] = terms
  const after = read(closing,units.quantity).exact()
  if (after.cmp(0)<0) return
  const relations = new Set([requested.relation.id,calculated.relation.id,...(sum ? [sum.relation.id] : [])])
  const intermediateIds = [intermediate,gainId].filter((id):id is string => id !== undefined)
  if (intermediateIds.some(id => !problem.parameters.some(p => p.id===id && p.value===undefined))) return
  const leaderRateId = parameter(lead.actor.stages[0].rate)
  return {fast,lead,before,after,elapsed,opening,closing,time:division.right,relations,strictlyMoving,
    intermediateIds,leaderRateId,target:question.paramId}
}

export function relativeVessels(problem:Problem,result:Extract<Solution,{status:'solved'}>):Step[] | undefined {
  const passage = measuredVesselPassage(problem)
  if (!passage) return
  const {fast,lead,before,after,elapsed,target} = passage
  const units = sceneUnits(problem.scene)
  const gain = before.add(lead.length).add(fast.length).add(after)
  const declared = problem.parameters.find(p=>p.id===target)!
  const conversionFactor = unitConversion(units.quantity+'/min',declared.unit)
  const rate = gain.div(elapsed)
  if (!conversionFactor || rate.mul(conversionFactor).cmp(result.answerKey)!==0) return
  const unit = unitName(units.quantity)
  const toKmh = displayUnit(units.quantity,'en')==='m' && displayUnit(declared.unit,'en')==='km/h'
  const converted = toKmh
    ? tr(' За час выигрыш в метрах в 60 раз больше. Делим метры на 1000, чтобы получить километры. {{0}} × 60 ÷ 1000 = {{1}}.',
      ' In an hour the distance gained in metres is 60 times as great. Divide by 1000 to convert metres to kilometres. {{0}} × 60 ÷ 1000 = {{1}}.',format(rate),result.answer)
    : conversionFactor.cmp(1)===0 ? '' : tr(' В единицах ответа {{0}} × {{1}} = {{2}}.',
      ' In the requested units, {{0}} × {{1}} = {{2}}.',format(rate),format(conversionFactor),result.answer)
  const title = tr('Обгон относительно другого судна','Passing in the other vessel’s frame')
  const model = modelTable(tr('Из чего складывается путь обгона','Parts of the passing distance'), [
    tr('Расстояние, {{0}}','Distance, {{0}}',unit),
  ], [
    {label:tr('Промежуток до обгона','Gap before the pass'), values:[format(before)]},
    {label:tr('Длина судна «{{0}}»','Length of {{0}}',lead.actor.name), values:[format(lead.length)]},
    {label:tr('Длина судна «{{0}}»','Length of {{0}}',fast.actor.name), values:[format(fast.length)]},
    {label:tr('Промежуток после обгона','Gap after the pass'), values:[format(after)]},
    {label:tr('Всего','Total'), values:[[before,lead.length,fast.length,after].map(format).join(' + ')+' = '+format(gain)], total:true},
  ],tr('Часть пути','Component'))
  return [
    {title,model,body:tr('Смотрим на обгон с судна «{{0}}». Нос судна «{{1}}» закрывает начальный промежуток и проходит вдоль всего судна «{{0}}». Чтобы корма «{{1}}» вышла вперёд с заданным просветом, прибавляем длину «{{1}}» и конечный промежуток.',
      'View the pass from {{0}}. The bow of {{1}} closes the initial gap and passes the full length of {{0}}. Add the length of {{1}} and the final gap so its stern clears the other bow by the stated distance.',
      lead.actor.name,fast.actor.name)},
    {title:tr('Конец измерения','End of the measurement'),moment:result.steps.find(s=>s.moment?.minutes===elapsed.toString())?.moment,
      body:tr('Делим перемещение судна «{{4}}» относительно судна «{{5}}» на время между замерами. {{0}}/{{1}} = {{2}} {{3}}/мин.',
        'Divide the distance travelled by {{4}} relative to {{5}} by the time between readings. {{0}}/{{1}} = {{2}} {{3}}/min.',
        format(gain),format(elapsed),format(rate),unit,fast.actor.name,lead.actor.name)
        +converted},
  ]
}
