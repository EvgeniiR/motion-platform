import { sceneUnits } from '../domain/units'
import { riverCurrent, type Scalar } from '../domain/model'
import { tr } from '../i18n/messages'
import { format as f, type Problem, reader, type Solution, type Step, unitName } from './facts'
import { modelTable } from './modelTable'

const ref = (s:Scalar) => typeof s==='object' && 'param' in s ? s.param : undefined
const op = (s:Scalar, operation:string) => typeof s==='object' && 'op' in s && s.op===operation ? s : undefined

/** Match each stated speed ratio to the corresponding trial's own current.
 * An actor label alone cannot establish which speeds the ratio compares. */
export function seasonalCurrentProof(problem:Problem,result:Extract<Solution,{status:'solved'}>): Step[] | undefined {
  const {scene,question} = problem
  if (question.kind!=='parameter' || scene.actors.length!==2 || problem.relations?.length!==3) return
  const read = reader(problem), units = sceneUnits(scene)
  const trials = scene.actors.map(actor => {
    const [out,back] = actor.stages
    if (actor.stages.length!==2 || out.graph || back.graph || out.docked || back.docked) return
    const boat = ref(out.rate), current = ref(riverCurrent(scene,actor))
    if (!boat || !current || read(out.rate,units.rate).plus(read(back.rate,units.rate)).exact().cmp(0)) return
    for (const eq of problem.relations!) {
      for (const [down,right] of [[eq.left,eq.right],[eq.right,eq.left]]) {
        const sum = op(down,'add'), product = op(right,'mul')
        if (!sum || !product || ref(sum.left)!==boat || ref(sum.right)!==current) continue
        for (const [up,ratioTerm] of [[product.left,product.right],[product.right,product.left]]) {
          const diff = op(up,'sub')
          if (!diff || ref(diff.left)!==boat || ref(diff.right)!==current) continue
          const ratio = read(ratioTerm,'1').exact()
          if (ratio.cmp(1)<=0) continue
          return {boat,current,name:actor.name,ratio,share:ratio.sub(1).div(ratio.add(1))}
        }
      }
    }
  })
  const [first,second] = trials
  if (!first || !second || first.boat!==second.boat || first.current===second.current) return
  for (const eq of problem.relations) {
    for (const [side,given] of [[eq.left,eq.right],[eq.right,eq.left]]) {
      const diff = op(side,'sub')
      if (!diff) continue
      const a = trials.find(t => t?.current===ref(diff.left)), b = trials.find(t => t?.current===ref(diff.right))
      if (!a || !b || a===b || (question.paramId!==a.current && question.paramId!==b.current)) continue
      // Formula c/v is dimensionless. Display all speeds in the same units as the requested answer.
      const unit = problem.parameters.find(p => p.id===question.paramId)!.unit
      const drop = read(given,unit).exact()
      if (drop.cmp(0)<=0 || a.share.cmp(b.share)<=0) continue
      const v = drop.div(a.share.sub(b.share)), target = question.paramId===a.current?a:b
      if (v.mul(target.share).cmp(result.answerKey)!==0) continue
      const seasons = [{trial:a,c:'c₁'},{trial:b,c:'c₂'}]
      const comparison = modelTable(tr('Два опыта с течением','Two current trials'), [
        tr('По течению, {{0}}','Downstream speed, {{0}}',unitName(unit)),
        tr('Против течения, {{0}}','Upstream speed, {{0}}',unitName(unit)),
        tr('По течению / против течения','Downstream / upstream'),
      ], seasons.map(({trial,c}) => ({label:trial.name,values:['v + '+c,'v − '+c,trial.ratio.toString()]})),tr('Опыт','Trial'))
      const steps: Step[] = [{title:tr('Записываем скорости в двух опытах','Express the speeds in the two trials'),model:comparison,
        body:tr('Обозначим собственную скорость катера через v, а скорость течения в двух опытах через c₁ и c₂. Все скорости измеряем в {{0}}. Один и тот же катер идёт против течения в обоих опытах, поэтому v больше c₁ и c₂.',
          'Let v be the boat’s still-water speed, and c₁ and c₂ the current speeds in the two trials. Express all speeds in {{0}}. The same boat can travel upstream in both trials, so v exceeds both c₁ and c₂.',unitName(unit))}]
      for (const {trial,c} of seasons) {
        const n = trial.ratio.numerator, d = trial.ratio.denominator
        const multiple = (k:bigint, value:string) => (k===1n ? '' : k.toString())+value
        const cross = multiple(d,'(v + '+c+')')+' = '+multiple(n,'(v − '+c+')')
        const collect = multiple(n+d,c)+' = '+multiple(n-d,'v')
        const currentName = problem.parameters.find(p=>p.id===trial.current)?.label ?? trial.name
        const current = trial.share.numerator === 1n ? 'v/' + trial.share.denominator : trial.share.toString() + '·v'
        steps.push({title:currentName,body:tr('Из строки опыта получаем (v + {{0}})/(v − {{0}}) = {{1}}. Убираем знаменатели и раскрываем скобки. Из {{2}} следует {{3}}, то есть {{0}} = {{4}}.',
          'The trial row gives (v + {{0}})/(v − {{0}}) = {{1}}. Clear the denominators and expand. Then {{2}} gives {{3}}, so {{0}} = {{4}}.',
          c,trial.ratio.toString(),cross,collect,current)})
      }
      const share = a.share.sub(b.share)
      steps.push({title:tr('Разность скоростей течения','Difference between the currents'),body:tr('По условию скорость течения уменьшилась на {{0}} {{1}}, то есть c₁ − c₂ = {{0}}. Значит, ({{2}} − {{3}})·v = {{0}}, откуда v = {{0}} ÷ ({{4}}) = {{5}} {{1}}. Тогда {{6}} = {{7}} × {{5}} = {{8}}.',
        'The current speed fell by {{0}} {{1}}, so c₁ − c₂ = {{0}}. Thus ({{2}} − {{3}})·v = {{0}}, giving v = {{0}} ÷ ({{4}}) = {{5}} {{1}}. Then {{6}} = {{7}} × {{5}} = {{8}}.',
        f(drop),unitName(unit),a.share.toString(),b.share.toString(),share.toString(),f(v),target===a?'c₁':'c₂',target.share.toString(),result.answer)})
      return steps
    }
  }
}
