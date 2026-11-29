import { sceneUnits } from '../domain/units'
import { riverCurrent, type Scalar } from '../domain/model'
import { tr } from '../i18n/messages'
import { format as f, type Problem, reader, type Solution, type Step, unitName } from './facts'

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
      const steps = [a,b].map((trial,i) => {
        const c = i===0?'c₁':'c₂'
        const n = trial.ratio.numerator, d = trial.ratio.denominator
        const multiple = (k:bigint, value:string) => (k===1n ? '' : k.toString())+value
        const cross = multiple(d,'(v + '+c+')')+' = '+multiple(n,'(v − '+c+')')
        const collect = multiple(n+d,c)+' = '+multiple(n-d,'v')
        const currentName = problem.parameters.find(p=>p.id===trial.current)?.label ?? trial.name
        const intro = i===0
          ? tr('Обозначим собственную скорость катера в обоих случаях через v, а скорость течения в первом случае через {{0}}. ',
            'Let v be the boat’s still-water speed in both cases and {{0}} the current speed in the first. ',c)
          : tr('Для второго значения скорости течения используем {{0}}. ', 'Use {{0}} for the second current speed. ',c)
        return {title:currentName,body:intro+tr('Отношение скоростей по течению и против течения равно (v + {{0}})/(v − {{0}}) = {{1}}. Умножим на знаменатели: {{2}}. Раскроем скобки и соберём слагаемые: {{3}}, поэтому {{0}} = {{4}}·v.',
          'The ratio of downstream to upstream speed is (v + {{0}})/(v − {{0}}) = {{1}}. Clearing denominators gives {{2}}. Expanding and collecting terms gives {{3}}, so {{0}} = {{4}}·v.',
          c,trial.ratio.toString(),cross,collect,trial.share.toString())}
      })
      const share = a.share.sub(b.share)
      steps.push({title:tr('Разность скоростей течения','Difference between the currents'),body:tr('По условию скорость течения уменьшилась на {{0}} {{1}}, то есть c₁ − c₂ = {{0}}. Значит, ({{2}} − {{3}})·v = {{0}}, откуда v = {{0}} ÷ ({{4}}) = {{5}} {{1}}. Тогда {{6}} = {{7}} × {{5}} = {{8}}.',
        'The current speed fell by {{0}} {{1}}, so c₁ − c₂ = {{0}}. Thus ({{2}} − {{3}})·v = {{0}}, giving v = {{0}} ÷ ({{4}}) = {{5}} {{1}}. Then {{6}} = {{7}} × {{5}} = {{8}}.',
        f(drop),unitName(unit),a.share.toString(),b.share.toString(),share.toString(),f(v),target===a?'c₁':'c₂',target.share.toString(),result.answer)})
      return steps
    }
  }
}
