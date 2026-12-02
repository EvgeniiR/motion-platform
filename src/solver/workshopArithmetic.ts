import { tr } from '../i18n/messages'
import { minutesPerPeriod, periodTimeUnit, type Scalar } from '../domain/model'
import { q } from '../domain/rational'
import { unitConversion } from '../domain/units'
import { format, reader, type Problem, type Solution, type Step, unitName } from './facts'
import { formatWorkTime, stockAnswerUnit, workerForOrderRate } from '../domain/workRate'
import { modelTable, workModel } from './modelTable'
import { polynomialRoots } from './polynomial'
import { divisionText } from './notation'

type Relation = NonNullable<Problem['relations']>[number]
type Pattern = string | [Extract<Scalar,{op:string}>['op'], Pattern, Pattern]
type Bindings = Map<string,Scalar>

// A repeated letter must represent the same authored expression in every equality.
// In particular, equal private trial values cannot make two different quantities match.
function match(pattern:Pattern, value:Scalar, bindings:Bindings): boolean {
  if (typeof pattern === 'string') {
    const bound = bindings.get(pattern)
    if (bound !== undefined) return JSON.stringify(bound) === JSON.stringify(value)
    bindings.set(pattern,value)
    return true
  }
  return typeof value === 'object' && 'op' in value && pattern[0] === value.op &&
    match(pattern[1],value.left,bindings) && match(pattern[2],value.right,bindings)
}

function equality(relations:Relation[], left:Pattern, right:Pattern, bound:Bindings): Bindings | undefined {
  for (const r of relations) for (const [a,b] of [[r.left,r.right],[r.right,r.left]]) {
    const found = new Map(bound)
    if (match(left,a,found) && match(right,b,found)) return found
  }
}

function stagedOrder(problem:Problem, bound:Bindings, timings:Pattern[], rates:Pattern[]) {
  return problem.scene.actors.find(actor => {
    if (actor.stages.length !== rates.length || actor.initial !== '0') return false
    const found = new Map(bound)
    found.set('zero','0')
    return actor.stages.every((stage,i) => stage.start.kind === 'time' && !stage.graph && !stage.docked &&
      match(timings[i],stage.start.minutes,found) && match(rates[i],stage.rate,found))
  })
}

/** One order covered by two measured shares during a common working time. */
function jointOrder(problem:Problem, answer:string) {
  const {scene,question,relations=[]} = problem
  if (question.kind !== 'parameter' || scene.independentStocks || scene.period !== 'hour' || scene.actors.length !== 2 ||
    scene.actors.some(a => a.stages.length !== 1 || a.stages[0].graph || a.stages[0].docked || a.stages[0].start.kind !== 'time' || a.stages[0].start.minutes !== '0') ||
    relations.length !== 1 || relations[0].label || problem.eventFacts?.length || problem.observations?.length) return
  const parameter = problem.parameters.find(p => p.id === question.paramId)!
  if (parameter.unit !== 'h' || parameter.label !== 't') return
  const base:Scalar = {param:question.paramId}
  const bound = new Map<string,Scalar>([['whole',scene.extent],['shorter',base]])
  const sum:Pattern = ['add',['div','whole','shorter'],['div','whole',['add','shorter','extra']]]
  const eq = equality(relations,['mul',sum,'joint'],'whole',bound)
  if (!eq) return
  const first = workerForOrderRate(scene,scene.extent,{op:'div',left:scene.extent,right:base})
  const second = workerForOrderRate(scene,scene.extent,{op:'div',left:scene.extent,right:{op:'add',left:base,right:eq.get('extra')!}})
  if (!first || !second || first === second) return
  const read = reader(problem)
  const joint = read(eq.get('joint')!,'h').exact(), gap = read(eq.get('extra')!,'h').exact()
  if (read(scene.initialStock ?? '0',scene.unit).exact().cmp(0) || read(scene.extent,'job').exact().cmp(1) || joint.cmp(0)<=0 || gap.cmp(0)<=0) return
  const term = (denominator:Scalar):Scalar => ({op:'div',left:joint.toString(),right:denominator})
  const longer:Scalar = {op:'add',left:base,right:gap.toString()}
  const roots = polynomialRoots(problem,{op:'add',left:term(base),right:term(longer)},'1')
  const good = q(answer), bad = roots?.roots.find(r => r.cmp(0)<0)
  if (!roots || !bad || !roots.roots.some(r => r.cmp(good) === 0) || good.cmp(0)<=0) return
  const J=format(joint), D=format(gap), T=format(good)
  const jointNumerator = J.includes('/') ? '(' + J + ')' : J
  const firstShare = jointNumerator + '/t', secondShare = jointNumerator + '/(t + ' + D + ')'
  const shared = workModel([
    {label:first.name,values:['1/t',J,firstShare]},
    {label:second.name,values:['1/(t + ' + D + ')',J,secondShare]},
    {label:tr('Вместе','Together'),values:['1/t + 1/(t + ' + D + ')',J,'1'],total:true},
  ],unitName('job/h'),unitName('h'),unitName('job'),tr('Исполнитель','Contributor'))
  const steps: Step[] = [
    {title:tr('Доли заказа за час','Shares of the order completed in one hour'), methodKey:'joint-order:individual-shares',
      body:tr('Примем весь заказ за 1. Пусть {{0}} выполнит его самостоятельно за t часов. Тогда {{1}} выполнит заказ за t + {{2}} часов. За час они выполняют соответственно 1/t и 1/(t + {{2}}) заказа.',
        'Count the whole order as one job. Suppose {{0}} can finish it alone in t hours. Then {{1}} needs t + {{2}} hours. In one hour they complete fractions 1/t and 1/(t + {{2}}) of the order, respectively.',first.name,second.name,D)},
    {title:tr('Весь заказ выполнен вдвоём','Together they complete the whole order'), methodKey:'joint-order:shared-equation',
      model:shared && {...shared,followup:firstShare + ' + ' + secondShare + ' = 1.'},
      body:tr('Умножаем долю каждого за час на {{0}} ч совместной работы. Сумма вкладов равна целому заказу.',
        'Multiply each hourly share by the {{0}} h worked together. Their contributions add up to the whole order.',J)},
    {title:tr('Время самостоятельной работы','Time to finish alone'), methodKey:'joint-order:feasible-time',
      body:tr('Умножаем на t(t + {{0}}) и решаем квадратное уравнение. Его корни {{1}} и {{2}}. Время положительно, поэтому {{1}} ч не подходит. {{3}} выполнит заказ самостоятельно за {{2}} ч. За {{4}} ч вдвоём выполнят {{5}} + {{6}} = 1 заказ.',
        'Multiply by t(t + {{0}}) and solve the quadratic. Its roots are {{1}} and {{2}}. Time is positive, so reject {{1}} h. {{3}} takes {{2}} h to complete the order alone. Over {{4}} h together the shares add up to {{5}} + {{6}} = 1.',
        D,format(bad).replace(/^-/,'−'),T,first.name,J,joint.div(good).toString(),joint.div(good.add(gap)).toString())},
  ]
  const equationSteps = [{title:tr('Решаем уравнение','Solve the equation'),
    body:tr('Умножим обе части на t(t + {{0}}). Получим {{1}}·(t + {{0}}) + {{1}}t = t(t + {{0}}).',
      'Multiply by t(t + {{0}}) to get {{1}}·(t + {{0}}) + {{1}}t = t(t + {{0}}).',D,J) + '\n' + roots.explanation}]
  return {steps,equationSteps}
}

export function teamTransferSources(problem:Problem) {
  const {question,scene,relations = []} = problem
  if (scene.environment !== 'work' || question.kind !== 'parameter' || !scene.independentStocks || !unitConversion(scene.unit,'чел.·h')) return
  const parameter = problem.parameters.find(p => p.id === question.paramId)
  if (!parameter) return
  const bound = new Map<string,Scalar>([['total',{param:question.paramId}]])
  const elapsed = equality(relations,'total',['add','before','after'],bound)
  if (!elapsed) return
  const work = equality(relations, ['add',['mul','first','before'],['mul',['add','first','moved'],'after']],
    ['add',['mul','second','before'],['mul','remain','after']],elapsed)
  if (!work || !equality(relations,'remain',['sub','second','moved'],work)) return
  const timings = ['zero','before','total']
  if (scene.actors.length !== 2 || !stagedOrder(problem,work,timings,['first',['add','first','moved'],'zero']) ||
    !stagedOrder(problem,work,timings,['second','remain','zero'])) return
  return {parameter, first:work.get('first')!, second:work.get('second')!, moved:work.get('moved')!, before:work.get('before')!}
}

function teamTransfer(problem:Problem, answer:string): Step[] | undefined {
  const sources = teamTransferSources(problem)
  if (!sources) return
  const {parameter} = sources
  const read = reader(problem)
  const first = read(sources.first,'чел.').exact(), second = read(sources.second,'чел.').exact(), moved = read(sources.moved,'чел.').exact()
  const before = read(sources.before,'h').exact()
  const startGap = second.sub(first).mul(before)
  const firstAfter = first.add(moved), secondAfter = second.sub(moved)
  const rateGap = firstAfter.sub(secondAfter)
  if ([first,second,moved,before,rateGap,startGap,secondAfter].some(value => value.cmp(0) <= 0)) return
  const after = startGap.div(rateGap), total = before.add(after)
  const hours = unitConversion(parameter.unit,'h')
  if (!hours || total.cmp(q(answer).mul(hours)) !== 0) return
  const people = unitName('чел.')
  const sum = (count: typeof first, change: string, result: typeof first) =>
    format(count) + ' ' + change + ' ' + format(moved) + ' = ' + format(result)
  return [
    {title:tr('Опережение второй бригады', 'The second team’s lead'),
      model:modelTable(tr('Состав бригад','Team sizes'),[
        tr('Первая бригада, {{0}}','First team, {{0}}',people),
        tr('Вторая бригада, {{0}}','Second team, {{0}}',people),
      ],[
        {label:tr('До перехода','Before the transfer'),values:[format(first),format(second)]},
        {label:tr('После перехода','After the transfer'),values:[sum(first,'+',firstAfter),sum(second,'−',secondAfter)]},
      ],tr('Этап','Phase')),
      body:tr('Все работают одинаково быстро, поэтому сравним труд в человеко-часах. До перехода во второй бригаде на {{0}} − {{1}} = {{2}} чел. больше. За {{3}} ч она опередила первую на {{2}} × {{3}} = {{4}} чел.·ч.',
        'Everyone works at the same rate, so compare the work in person-hours. The second team starts with {{0}} − {{1}} = {{2}} more people. After {{3}} h its lead is {{2}} × {{3}} = {{4}} person-hours.',
        format(second),format(first),format(second.sub(first)),format(before),format(startGap))},
    {title:tr('Как первая бригада наверстала отставание', 'How the first team caught up'),
      body:tr('Сравним численность бригад после перехода. В первой на {{0}} − {{1}} = {{2}} чел. больше. За каждый час отставание сокращается на {{2}} чел.·ч.',
        'Compare the sizes after the transfer. The first team has {{0}} − {{1}} = {{2}} more people. Each hour it makes up {{2}} person-hours.',
        format(firstAfter),format(secondAfter),format(rateGap))},
    {title:tr('Время от начала работы', 'Time from the start'),
      body:tr('Одинаковые заказы закончены одновременно, поэтому к концу отставание исчезло. После перехода прошло {{0}} = {{1}} ч. Всего {{2}} + {{1}} = {{3}} ч.',
        'The teams finish equal orders together, so the lead is zero at the end. After the transfer they work for {{0}} = {{1}} h. The total time is {{2}} + {{1}} = {{3}} h.',divisionText(startGap,rateGap),format(after),format(before),format(total)) + (hours.cmp(1) === 0 ? '' : ' ' + format(total) + ' ' + unitName('h') + ' = ' + format(q(answer)) + ' ' + unitName(parameter.unit) + '.'),
      moment:{minutes:total.mul(60).toString(),caption:tr('Оба заказа выполнены', 'Both orders are complete')}}
  ]
}

export function swappedWorkSources(problem:Problem) {
  const {question,scene,relations = []} = problem
  if (scene.environment !== 'work' || question.kind !== 'parameter' || !scene.independentStocks || scene.unit !== '%') return
  const parameter = problem.parameters.find(p => p.id === question.paramId)
  if (!parameter) return
  const bound = new Map<string,Scalar>([['asked',{param:question.paramId}]])
  const quantities = equality(relations,['add','asked','other'],'total',bound)
  if (!quantities) return
  const ratio = equality(relations,'asked',['mul',['mul','k','timeRatio'],'other'],quantities)
  if (!ratio) return
  const equalShares = equality(relations,['mul','half','timeRatio'],['mul','k','half'],ratio)
  if (!equalShares) return
  const earlier:Pattern = ['mul','later','timeRatio']
  const timings:Pattern[] = ['zero',earlier,['add',earlier,'later']]
  const items = stagedOrder(problem,equalShares,timings,
    [['div',['div','asked','total'],earlier],['div',['div','other','total'],'later'],'zero'])
  const halves = stagedOrder(problem,equalShares,timings,[['div','half',earlier],['div','half','later'],'zero'])
  if (scene.actors.length !== 2 || !items || !halves || items === halves) return
  return {parameter, half:equalShares.get('half')!, factor:equalShares.get('k')!, total:equalShares.get('total')!}
}

function swappedWork(problem:Problem, answer:string): Step[] | undefined {
  const sources = swappedWorkSources(problem)
  if (!sources) return
  const {parameter} = sources
  const read = reader(problem)
  if (read(sources.half,'1').exact().cmp('1/2') !== 0) return
  const k = read(sources.factor,'1').exact()
  if (k.cmp(0) <= 0) return
  const total = read(sources.total,parameter.unit).exact()
  const factor = k.mul(k), parts = factor.add(1), other = total.div(parts)
  if (other.mul(factor).cmp(answer) !== 0) return
  const multiplier = format(k), outputRatio = format(factor)
  const comparison = modelTable(tr('Величины относительно второго этапа','Quantities relative to the second phase'),[
    tr('Относительная производительность','Relative rate'),
    tr('Относительная длительность','Relative duration'),
    tr('Относительный объём','Relative output'),
  ],[
    {label:tr('Первый этап','First phase'),values:[multiplier,multiplier,multiplier + ' × ' + multiplier + ' = ' + outputRatio]},
    {label:tr('Второй этап','Second phase'),values:['1','1','1']},
  ],tr('Этап','Phase'))
  return [
    {title:tr('Сравним время двух этапов', 'Compare the two phase durations'),
      body:tr('На одном заказе за каждый этап выполнили ровно половину работы. Отношение производительности второго этапа к первому — {{0}} : 1. При одинаковом объёме работы время обратно пропорционально производительности, поэтому длительности первого и второго этапов относятся как {{0}} : 1.',
        'For one order, exactly half the work was completed in each phase. The second phase’s work rate was {{0}} times the first phase’s rate. For equal amounts of work, time is inversely proportional to the work rate, so the first and second phase durations are in the ratio {{0}} to 1.', format(k))},
    {title:tr('Сравним число готовых изделий', 'Compare the numbers of items completed'),
      model:comparison && {...comparison,followup:tr('Объёмы первого и второго этапов относятся как {{0}} : 1.',
        'The outputs in the first and second phases are in the ratio {{0}} to 1.',outputRatio)},
      body:tr('Для заказа, в котором считают изделия, отношение производительности первого этапа ко второму — {{0}} : 1. У обоих заказов одни и те же этапы, поэтому отношение их длительностей тоже {{0}} : 1. Чтобы сравнить выработку, перемножаем эти отношения.',
        'For the order where we count items, the first phase’s rate was {{0}} times the second phase’s rate. Both orders share the same phase durations, so the ratio of the durations is also {{0}} to 1. Multiply these ratios to compare the output.',multiplier)},
    {title:parameter.label,body:tr('Всего {{0}} + 1 = {{1}} частей. На одну часть приходится {{2}} = {{3}} {{4}} Искомое количество составляет {{3}} × {{0}} = {{5}} {{6}}',
      'There are {{0}} + 1 = {{1}} parts in all. Each part contains {{2}} = {{3}} {{4}} The requested share is {{3}} × {{0}} = {{5}} {{6}}',
      format(factor),format(parts),divisionText(total,parts),format(other),unitName(parameter.unit,other).replace(/\.?$/,'.'),format(q(answer)),unitName(parameter.unit,q(answer)).replace(/\.?$/,'.'))}
  ]
}

function equalContributions(problem:Problem, result:Solution): Step[] | undefined {
  const {question,scene,relations = []} = problem
  if (question.kind !== 'stockTarget' || scene.independentStocks || scene.actors.length !== 1 || result.status !== 'solved') return
  const actor = scene.actors[0]
  const bound = new Map<string,Scalar>([['solo',actor.stages[0].rate]])
  const comparison = equality(relations,['mul','solo','a'],['mul','other','b'],bound)
  if (!comparison) return
  const joint = equality(relations,['add',['mul','solo','joint'],['mul','other','joint']],'batch',comparison)
  if (!joint || !stagedOrder(problem,joint,['zero',['div','batch','solo']],['solo','zero'])) return
  const timeUnit = periodTimeUnit(scene.period)
  const read = reader(problem)
  const a = read(joint.get('a')!,timeUnit).exact(), b = read(joint.get('b')!,timeUnit).exact()
  const batch = read(joint.get('batch')!,scene.unit).exact(), together = read(joint.get('joint')!,timeUnit).exact()
  const target = read(question.target,scene.unit).exact(), initial = read(scene.initialStock ?? '0',scene.unit).exact()
  if (initial.cmp(0) !== 0 || [a,b,batch,together,target].some(x => x.cmp(0) <= 0)) return
  const rate = batch.div(together), solo = rate.mul(b).div(a.add(b)), elapsed = target.div(solo)
  if (elapsed.mul(minutesPerPeriod(scene.period)).cmp(result.answerKey) !== 0) return
  const period = unitName(timeUnit), rateUnit = unitName(scene.unit+'/'+timeUnit,solo)
  const answerUnit = stockAnswerUnit(problem)
  const requested = q(result.answerKey).mul(unitConversion('min',answerUnit)!)
  const conversion = timeUnit === answerUnit ? '' : ' ' + format(elapsed) + ' ' + period + ' = ' + formatWorkTime(requested,answerUnit,format(requested)) + '.'
  const named = actor.name === tr('Анна одна','Anna alone') && joint.get('other') && problem.parameters.some(p => p.label === tr('Производительность Веры','Vera’s work rate') && JSON.stringify({param:p.id}) === JSON.stringify(joint.get('other')))
  return [
    {title:tr('Как делится общая выработка', 'How to split the combined rate'),
      model:modelTable(tr('Одинаковый вклад при разном времени','Equal contributions in different times'),[
        tr('Длительность, {{0}}','Duration, {{0}}',period),
        tr('Относительная производительность','Relative rate'),
      ],[
        {label:named ? tr('Анна','Anna') : actor.name,values:[format(a),format(b)]},
        {label:named ? tr('Вера','Vera') : tr('Второй исполнитель','Second contributor'),values:[format(b),format(a)]},
      ],tr('Исполнитель','Contributor')),
      body:named ? tr('Анна за {{0}} {{2}} выполняет столько же, сколько Вера за {{1}} {{2}}. При равном объёме работы производительности обратно пропорциональны времени. Производительность Анны относится к производительности Веры как {{1}} к {{0}}.',
        'Anna does as much in {{0}} {{2}} as Vera does in {{1}} {{2}}. For equal amounts of work, rates are inversely proportional to times. The ratio of Anna’s rate to Vera’s is {{1}} to {{0}}.',format(a),format(b),period) : tr('При равном объёме работы производительности обратно пропорциональны времени. Если один выполняет свою часть за {{0}} {{2}}, а другой такую же часть за {{1}} {{2}}, их производительности относятся как {{1}} к {{0}}.',
        'For equal amounts of work the rates are inversely proportional to the times. If one person does a share in {{0}} {{2}} and the other does the same share in {{1}} {{2}}, their rates are in the ratio {{1}} to {{0}}.',format(a),format(b),period)},
    {title:tr('Производительность при самостоятельной работе', 'Work rate when working alone'),
      body:tr('Вместе они выполняют {{0}} = {{1}} {{2}}. Первая из двух производительностей составляет {{3}}/({{3}} + {{4}}) общей и равна {{1}} × {{3}} ÷ ({{3}} + {{4}}) = {{5}} {{2}}.',
        'Their combined rate is {{0}} = {{1}} {{2}}. The first work rate is {{3}}/({{3}} + {{4}}) of the total, giving {{1}} × {{3}} ÷ ({{3}} + {{4}}) = {{5}} {{2}}.',
        divisionText(batch,together),format(rate),rateUnit,format(b),format(a),format(solo))},
    {title:tr('Время на заказ', 'Time for the order'),
      body:tr('Делим объём заказа на найденную производительность. {{0}} = {{1}} {{2}}.',
        'Divide the size of the order by this work rate. {{0}} = {{1}} {{2}}.',divisionText(target,solo),format(elapsed),period) + conversion,
      moment:{minutes:result.answerKey,caption:tr('Заказ выполнен', 'Order complete')}}
  ]
}

function equalPrintRuns(problem:Problem, result:Solution): Step[] | undefined {
  const {question,scene,relations = []} = problem
  if (question.kind !== 'parameter' || !scene.independentStocks || result.status !== 'solved' || scene.actors.length !== 2) return
  const bound = new Map<string,Scalar>([['batch',{param:question.paramId}]])
  const eq = equality(relations,['sub',['div','batch','slow'],['div','batch','fast']],'gap',bound)
  if (!eq) return
  const slower = stagedOrder(problem,eq,['zero',['div','batch','slow']],['slow','zero'])
  const faster = stagedOrder(problem,eq,['zero',['div','batch','fast']],['fast','zero'])
  if (!slower || !faster) return
  const parameter = problem.parameters.find(p => p.id === question.paramId)!
  if (!unitConversion(parameter.unit,'item')) return
  const read = reader(problem)
  const rateUnit = parameter.unit + '/h'
  const slow = read(eq.get('slow')!,rateUnit).exact(), fast = read(eq.get('fast')!,rateUnit).exact()
  if (slow.cmp(0) <= 0 || fast.cmp(slow) <= 0) return
  const slowTime = q(60).div(slow), fastTime = q(60).div(fast), saving = slowTime.sub(fastTime)
  const gap = read(eq.get('gap')!,'min').exact()
  if (gap.cmp(0) <= 0 || gap.div(saving).cmp(result.answerKey) !== 0) return
  const print = parameter.label === tr('Число листов в одном тираже','Sheets in one print run')
  const table = modelTable(tr('Один и тот же объём','The same amount of work'),[
    tr('Производительность, {{0}}','Rate, {{0}}',unitName(rateUnit)),
    print ? tr('Время на лист, мин','Time per sheet, min') : tr('Время на изделие, мин','Time per item, min'),
  ],[
    {label:slower.name,values:[format(slow),divisionText(q(60),slow) + ' = ' + format(slowTime)]},
    {label:faster.name,values:[format(fast),divisionText(q(60),fast) + ' = ' + format(fastTime)]},
  ],tr('Исполнитель','Contributor'))
  if (print) return [
    {title:tr('Время печати одного листа','Time to print one sheet'),model:table,
      body:tr('В часе 60 мин. Разделим 60 на число листов, которые машина печатает за час.',
        'An hour is 60 minutes. Divide 60 by the number of sheets each machine prints in an hour.')},
    {title:parameter.label,body:tr('На каждом листе более быстрая машина экономит {{0}} − {{1}} = {{2}} мин. На всём тираже экономия составила {{3}} мин. Число листов в каждом тираже равно {{4}} = {{5}}.',
      'The faster machine saves {{0}} − {{1}} = {{2}} min on every sheet. It saves {{3}} min over the whole run. Each run therefore contains {{4}} = {{5}} sheets.',format(slowTime),format(fastTime),format(saving),format(gap),divisionText(gap,saving),format(q(result.answerKey)))}
  ]
  return [
    {title:tr('Время на одно изделие', 'Time per item'),model:table,
      body:tr('В часе 60 мин. Разделим 60 на число изделий, которые каждый исполнитель делает за час.',
        'An hour is 60 minutes. Divide 60 by the number of items each contributor makes in an hour.')},
    {title:parameter.label,body:tr('На каждом изделии разница составляет {{0}} − {{1}} = {{2}} мин. Обе партии одинаковы. Чтобы получить разницу {{3}} мин, нужно {{4}} = {{5}} изделий в каждой партии.',
      'The time difference per item is {{0}} − {{1}} = {{2}} min. The two runs contain equal numbers of items. A time difference of {{3}} min therefore means {{4}} = {{5}} items in each run.',
      format(slowTime),format(fastTime),format(saving),format(gap),divisionText(gap,saving),format(q(result.answerKey)))}
  ]
}

export function workshopArithmetic(problem:Problem, result:Solution) {
  if (result.status !== 'solved' || problem.scene.environment !== 'work') return
  const joint = jointOrder(problem,result.answerKey)
  if (joint) return joint
  const steps = teamTransfer(problem,result.answerKey) ?? swappedWork(problem,result.answerKey) ?? equalContributions(problem,result) ?? equalPrintRuns(problem,result)
  return steps && {steps}
}
