import { normalizeScalar, unitConversion } from '../domain/units'
import { tr } from '../i18n/messages'
import { format, rawParameter, reader, unitName, type Problem, type Solution, type Step } from './facts'
import { workModel } from './modelTable'
import { divisionText, expressionText } from './notation'
import { factoredQuadratic } from './polynomial'
import { bindCandidate, reduceGivens } from './relations'
import { workEquationSetup } from './workEquationSetup'

/** Use the same role and duration comparison as the full equation solver. */
export function separateOrderRatesProof(problem: Problem, result: Extract<Solution,{status:'solved'}>) {
  const {scene, question, relations = []} = problem
  if (scene.environment !== 'work' || question.kind !== 'parameter' || relations.length < 1 || relations.length > 2 ||
      relations.some(relation => relation.label) || problem.eventFacts?.length || problem.observations?.length ||
      result.steps.some(step => step.provenCase || step.moment)) return
  const target = problem.parameters.find(parameter => parameter.id === question.paramId)
  if (!target || target.value !== undefined) return
  const matching = relations.map(relation => ({relation, orders:workEquationSetup(problem,relation)?.separateOrders}))
    .find(candidate => candidate.orders)
  if (!matching?.orders) return
  const {relation, orders:{longer, shorter, longerLabel, shorterLabel, gap, timeUnit, rateUnit}} = matching
  const reduction = reduceGivens(problem)
  const {roots} = reduction
  if (!roots || roots.roots.length !== 2 || !roots.expandedEquation) return
  const factorization = factoredQuadratic(roots)
  if (!factorization) return
  const base = problem.parameters.find(parameter => parameter.id === roots.id)
  if (!base || unitConversion(base.unit, rateUnit)?.cmp(1) !== 0 || unitConversion(target.unit, rateUnit)?.cmp(1) !== 0) return

  const read = reader(reduction.problem)
  const longRate = read(longer.right,rateUnit), shortRate = read(shorter.right,rateUnit)
  if ([longRate,shortRate].some(rate => rate.terms.size !== 1 || rate.terms.get(roots.id)?.cmp(1) !== 0) ||
      (longRate.constant.cmp(0) !== 0 && shortRate.constant.cmp(0) !== 0)) return
  const shift = shortRate.constant.sub(longRate.constant)
  if (shift.cmp(0) <= 0) return
  const bound = longRate.constant.mul(-1)
  const [root, other] = [...roots.roots].sort((a,b) => b.cmp(a))
  if (root.cmp(bound) <= 0 || other.cmp(bound) > 0) return
  const candidate = bindCandidate(reduction.problem,roots.id,root)
  const requested = rawParameter(candidate,target.id).exact()
  const expectedRequested = read({param:target.id},rateUnit)
  if (requested.cmp(result.answerKey) !== 0 || expectedRequested.terms.size !== 1 ||
      expectedRequested.terms.get(roots.id)?.cmp(1) !== 0 ||
      ![longRate,shortRate].some(rate => rate.constant.cmp(expectedRequested.constant) === 0)) return
  const longSize = read(longer.left,scene.unit).exact(), shortSize = read(shorter.left,scene.unit).exact()
  const slower = root.add(longRate.constant), faster = root.add(shortRate.constant)
  const longTime = longSize.div(slower), shortTime = shortSize.div(faster)
  const difference = read(gap,timeUnit).exact()
  if (longTime.sub(shortTime).cmp(difference) !== 0) return

  const show = (side:typeof relation.left, unit = relation.unit) => expressionText(normalizeScalar(side, problem.parameters, unit),reduction.problem,roots.id)
  const slowerVariable = longRate.constant.cmp(0) === 0
  const symbol = roots.symbol, unit = unitName(rateUnit), clock = unitName(timeUnit)
  const longerOrder = tr('более долгого заказа','the longer order')
  const shorterOrder = tr('более короткого заказа','the shorter order')
  const baseOrder = slowerVariable ? longerOrder : shorterOrder
  const otherOrder = slowerVariable ? shorterOrder : longerOrder
  const otherRate = show(slowerVariable ? shorter.right : longer.right,rateUnit)
  const returned = result.steps.find(step => step.role === 'requestedParameter')
  const steps: Step[] = [
    {title:tr('Связываем производительности','Relate the two production rates'),
      methodKey:'separate-orders:rates:' + (slowerVariable ? 'slower' : 'faster'),
      model:workModel([
        {label:longerLabel,values:[show(longer.right,rateUnit),show(longer,timeUnit),format(longSize)]},
        {label:shorterLabel,values:[show(shorter.right,rateUnit),show(shorter,timeUnit),format(shortSize)]},
      ],unit,clock,unitName(scene.unit),tr('Исполнитель','Contributor')),
      body:tr('Пусть {{0}} — производительность при выполнении {{1}} ({{2}}). Для {{3}} она равна ({{4}}) {{2}}.',
        'Let {{0}} be the production rate for {{1}} ({{2}}). The rate for {{3}} is ({{4}}) {{2}}.',
        symbol,baseOrder,unit,otherOrder,otherRate)},
    {title:tr('Сравниваем время двух заказов','Compare the order durations'), methodKey:'separate-orders:time-difference',
      body:tr('Время находим делением объёма на производительность. Вычитаем время более короткого заказа ({{3}}) из времени более долгого ({{2}}). По условию разность равна {{0}} {{1}}.',
        'Divide each order size by its rate to get its duration. Subtract the shorter duration ({{3}}) from the longer one ({{2}}) to get the stated difference of {{0}} {{1}}.',
        format(difference),clock,longerLabel,shorterLabel) +
        '\n' + show(relation.left) + ' = ' + show(relation.right) + '.'},
    {title:tr('Выбираем допустимую производительность','Choose the feasible rate'), methodKey:'separate-orders:feasible-rate',
      body:tr('Обе производительности положительны, поэтому {{0}} > {{1}}. Умножаем уравнение на произведение производительностей и упрощаем: {{5}}.\nРаскладываем на множители: {{6}}.\nИз корней {{2}} и {{3}} подходит только {{2}} {{4}}.',
        'Both rates must be positive, so {{0}} > {{1}}. Multiply both sides by the product of the rates and simplify to get {{5}}.\nFactoring gives {{6}}.\nOf the roots {{2}} and {{3}}, only {{2}} {{4}} fits.',
        symbol,format(bound),format(root),format(other).replace(/^-/, '−'),unit,roots.expandedEquation,factorization),
      ...(target.id === roots.id && returned?.established && {established:returned.established})},
    {title:tr('Проверяем разность времён','Check the time difference'), methodKey:'separate-orders:time-check',
      body:tr('Более долгий заказ занимает {{0}} = {{1}} {{4}}, более короткий — {{2}} = {{3}} {{4}}. Разница {{1}} − {{3}} = {{5}} {{4}} совпадает с условием.',
        'The longer order takes {{0}} = {{1}} {{4}}, and the shorter order takes {{2}} = {{3}} {{4}}. The difference, {{1}} − {{3}} = {{5}} {{4}}, agrees with the problem.',
        divisionText(longSize,slower),format(longTime),divisionText(shortSize,faster),format(shortTime),clock,format(difference))},
  ]
  if (target.id !== roots.id) {
    steps.push({title:tr('Искомая производительность','The requested rate'), methodKey:'separate-orders:requested-rate',
      role:'requestedParameter', ...(returned?.established && {established:returned.established}),
      body:tr('По условию разница производительностей составляет {{0}} {{1}}. Искомая производительность равна {{2}} {{3}} {{0}} = {{4}} {{1}}.',
        'The rates differ by {{0}} {{1}}. The requested rate is {{2}} {{3}} {{0}} = {{4}} {{1}}.',
        format(shift),unit,format(root),slowerVariable ? '+' : '−',format(requested))})
  }
  const equationSteps: Step[] = [{title:tr('Решаем уравнение','Solve the equation'),
    body:tr('Умножаем обе части на произведение производительностей. ', 'Multiply both sides by the product of the two rates. ') +
      (roots.clearing ?? '') + roots.explanation}]
  return {steps,equationSteps}
}
