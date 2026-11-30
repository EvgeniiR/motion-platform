import { sceneUnits } from '../domain/units'
import { tr } from '../i18n/messages'
import { format, reader, type Problem, type Solution, type Step } from './facts'
import { modelTable } from './modelTable'

/** The two animation trials represent the extremes of the unit-jump problem. */
export function unitJumpEndpointFacts(problem:Problem) {
  const {scene, question} = problem
  if (question.kind !== 'parameter' || scene.environment !== 'road' ||
      scene.unit !== '1' || scene.actors.length !== 2 || problem.relations?.length !== 1) return
  const [relation] = problem.relations
  const {left,right} = relation
  if (relation.unit !== '1' || typeof left !== 'object' || !('param' in left) || left.param !== question.paramId ||
      typeof right !== 'object' || !('op' in right) || right.op !== 'add' || right.right !== '1' ||
      typeof right.left !== 'object' || !('param' in right.left)) return
  const {param:jumpCountId} = right.left
  const count = problem.parameters.find(p => p.id === jumpCountId && p.unit === '1' && p.domain?.integer)?.value
  if (!count || count.cmp(1) < 0 || count.denominator !== 1n) return
  const read = reader(problem)
  const units = sceneUnits(scene)
  const [leftward,rightward] = scene.actors
  if (!leftward.trialId || !rightward.trialId || leftward.trialId === rightward.trialId) return
  const extremes = [leftward,rightward].every((actor,index) => {
    const [jump,stop] = actor.stages
    if (actor.glyph !== 'marker' || actor.stages.length !== 2 || jump.id !== (index ? 'right-jump' : 'left-jump') ||
        jump.start.kind !== 'time' || stop.start.kind !== 'time' || jump.graph || stop.graph) return false
    const time = read(stop.start.minutes,'min').exact()
    const distance = read(jump.rate,units.rate).exact().mul(time).div(scene.period === 'hour' ? 60 : 1)
    return read(actor.initial,units.quantity).exact().cmp(0) === 0 && read(jump.start.minutes,'min').exact().cmp(0) === 0 &&
      time.cmp(0) > 0 && read(stop.rate,units.rate).exact().cmp(0) === 0 && distance.cmp(index ? count : count.mul(-1)) === 0
  })
  if (extremes) return {jumpCountId, count, answerId:question.paramId}
}

export function unitJumpEndpointProof(problem:Problem, result:Solution): Step[] | undefined {
  if (result.status !== 'solved') return
  const facts = unitJumpEndpointFacts(problem)
  if (!facts || facts.count.add(1).cmp(result.answerKey) !== 0) return

  const n = format(facts.count)
  const directionModel = modelTable(tr('Смещение при прыжках', 'Displacement from the jumps'), [
    tr('Число прыжков', 'Number of jumps'),
    tr('Смещение', 'Displacement'),
  ], [
    {label:tr('Вправо', 'Right'), values:['k', 'k']},
    {label:tr('Влево', 'Left'), values:[n + ' − k', '−(' + n + ' − k)']},
    {label:tr('Итого', 'Total'), values:[n, '2·k − ' + n], total:true},
  ], tr('Направление', 'Direction'))
  return [{
    title:tr('От чего зависит конечная точка', 'What determines the endpoint'),
    body:tr('Обозначим число прыжков вправо через k. Из {{0}} прыжков {{0}} − k сделаны влево. Каждый прыжок вправо прибавляет 1 к координате, а влево — вычитает 1. Получаем конечную координату k − ({{0}} − k) = 2k − {{0}}.',
      'Suppose k of the {{0}} jumps go to the right. The other {{0}} − k go to the left. Each right jump adds 1 to the starting coordinate, and each left jump subtracts 1. The endpoint is k − ({{0}} − k) = 2k − {{0}}.', n),
    model:directionModel,
  },{
    title:tr('Сколько конечных точек возможно', 'Count the possible endpoints'),
    body:tr('Число k может быть любым целым от 0 до {{0}} включительно. При увеличении k на 1 конечная координата увеличивается на 2, поэтому все полученные точки различны. Всего {{0}} + 1 = {{1}}.',
      'Every whole number k from 0 through {{0}} is possible. Increasing k by 1 moves the endpoint two units to the right, so each value of k gives a different point. There are {{0}} + 1 = {{1}} endpoints.', n,result.answer),
  }]
}
