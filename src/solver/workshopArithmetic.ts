import { tr } from '../i18n/messages'
import type { Scalar } from '../domain/model'
import { q } from '../domain/rational'
import { unitConversion } from '../domain/units'
import { format, reader, type Problem, type Solution, type Step, unitName } from './facts'
import { workerForOrderRate } from '../domain/workRate'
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
function jointOrder(problem:Problem, answer:string): Step[] | undefined {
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
  return [
    {title:tr('Доли заказа за час','Shares of the order completed in one hour'),
      body:tr('Примем весь заказ за 1. Пусть {{0}} выполнит его самостоятельно за t часов. Тогда {{1}} выполнит заказ за t + {{2}} часов. За час они выполняют соответственно 1/t и 1/(t + {{2}}) заказа.',
        'Count the whole order as one job. Suppose {{0}} can finish it alone in t hours. Then {{1}} needs t + {{2}} hours. In one hour they complete fractions 1/t and 1/(t + {{2}}) of the order, respectively.',first.name,second.name,D)},
    {title:tr('Весь заказ выполнен вдвоём','Together they complete the whole order'),
      body:tr('За {{0}} ч вклады составят {{0}}/t и {{0}}/(t + {{1}}). Вместе это весь заказ, поэтому {{0}}/t + {{0}}/(t + {{1}}) = 1. Умножим обе части на t(t + {{1}}). Получим {{0}}·(t + {{1}}) + {{0}}t = t(t + {{1}}).',
        'In {{0}} h their shares are {{0}}/t and {{0}}/(t + {{1}}). Together these make the whole order, so {{0}}/t + {{0}}/(t + {{1}}) = 1. Multiply by t(t + {{1}}) to get {{0}}·(t + {{1}}) + {{0}}t = t(t + {{1}}).',J,D)},
    {title:tr('Время самостоятельной работы','Time to finish alone'), body:roots.explanation+' '+
      tr('Время работы положительно, поэтому {{0}} ч не подходит. {{1}} выполнит заказ самостоятельно за {{2}} ч.',
        'A working time must be positive, so reject {{0}} h. {{1}} takes {{2}} h to complete the order alone.',format(bad),first.name,T)},
  ]
}

function teamTransfer(problem:Problem, answer:string): Step[] | undefined {
  const {question,scene,relations = []} = problem
  if (question.kind !== 'parameter' || !scene.independentStocks || !unitConversion(scene.unit,'чел.·h')) return
  const parameter = problem.parameters.find(p => p.id === question.paramId)!
  const bound = new Map<string,Scalar>([['total',{param:question.paramId}]])
  const elapsed = equality(relations,'total',['add','before','after'],bound)
  if (!elapsed) return
  const work = equality(relations, ['add',['mul','first','before'],['mul',['add','first','moved'],'after']],
    ['add',['mul','second','before'],['mul','remain','after']],elapsed)
  if (!work || !equality(relations,'remain',['sub','second','moved'],work)) return
  const read = reader(problem)
  const timings = ['zero','before','total']
  if (scene.actors.length !== 2 || !stagedOrder(problem,work,timings,['first',['add','first','moved'],'zero']) ||
    !stagedOrder(problem,work,timings,['second','remain','zero'])) return
  const count = (key:string) => read(work.get(key)!,'чел.').exact()
  const first = count('first'), second = count('second'), moved = count('moved')
  const before = read(work.get('before')!,'h').exact()
  const startGap = second.sub(first).mul(before)
  const firstAfter = first.add(moved), secondAfter = second.sub(moved)
  const rateGap = firstAfter.sub(secondAfter)
  if ([first,second,moved,before,rateGap,startGap,secondAfter].some(value => value.cmp(0) <= 0)) return
  const after = startGap.div(rateGap), total = before.add(after)
  const hours = unitConversion(parameter.unit,'h')
  if (!hours || total.cmp(q(answer).mul(hours)) !== 0) return
  return [
    {title:tr('Опережение второй бригады', 'The second team’s lead'),
      body:tr('Все работают одинаково быстро, поэтому сравним труд в человеко-часах. До перехода во второй бригаде на {{0}} − {{1}} = {{2}} чел. больше. За {{3}} ч она опередила первую на {{2}} × {{3}} = {{4}} чел.·ч.',
        'Everyone works at the same rate, so compare the work in person-hours. The second team starts with {{0}} − {{1}} = {{2}} more people. After {{3}} h its lead is {{2}} × {{3}} = {{4}} person-hours.',
        format(second),format(first),format(second.sub(first)),format(before),format(startGap))},
    {title:tr('Как первая бригада наверстала отставание', 'How the first team caught up'),
      body:tr('После перехода в первой бригаде {{0}} + {{1}} = {{2}} чел., во второй {{3}} − {{1}} = {{4}} чел. Каждый час отставание сокращается на {{2}} − {{4}} = {{5}} чел.·ч.',
        'After the transfer the first team has {{0}} + {{1}} = {{2}} people and the second has {{3}} − {{1}} = {{4}}. Each hour the first team makes up {{2}} − {{4}} = {{5}} person-hours.',
        format(first),format(moved),format(firstAfter),format(second),format(secondAfter),format(rateGap))},
    {title:tr('Время от начала работы', 'Time from the start'),
      body:tr('Одинаковые заказы закончены одновременно, поэтому к концу отставание исчезло. После перехода прошло {{0}} = {{1}} ч. Всего {{2}} + {{1}} = {{3}} ч.',
        'The teams finish equal orders together, so the lead is zero at the end. After the transfer they work for {{0}} = {{1}} h. The total time is {{2}} + {{1}} = {{3}} h.',divisionText(startGap,rateGap),format(after),format(before),format(total)) + (hours.cmp(1) === 0 ? '' : ' ' + format(total) + ' ' + unitName('h') + ' = ' + format(q(answer)) + ' ' + unitName(parameter.unit) + '.'),
      moment:{minutes:total.mul(60).toString(),caption:tr('Оба заказа выполнены', 'Both orders are complete')}}
  ]
}

function swappedWork(problem:Problem, answer:string): Step[] | undefined {
  const {question,scene,relations = []} = problem
  if (question.kind !== 'parameter' || !scene.independentStocks || scene.unit !== '%') return
  const parameter = problem.parameters.find(p => p.id === question.paramId)!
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
  const read = reader(problem)
  if (read(equalShares.get('half')!,'1').exact().cmp('1/2') !== 0) return
  const k = read(equalShares.get('k')!,'1').exact()
  if (k.cmp(0) <= 0) return
  const total = read(equalShares.get('total')!,parameter.unit).exact()
  const factor = k.mul(k), parts = factor.add(1), other = total.div(parts)
  if (other.mul(factor).cmp(answer) !== 0) return
  return [
    {title:tr('Сравним время до и после обмена', 'Compare the time before and after the swap'),
      body:tr('В задании «{{1}}» у каждого ровно половина работы. На одинаковый объём время обратно пропорционально производительности. Поэтому отношение времени до обмена ко времени после него равно {{0}}.',
        'For “{{1}}”, each person completed exactly half the work. For equal amounts of work, time is inversely proportional to the work rate. The ratio of the time before the swap to the time after it is therefore {{0}}.', format(k),halves.name)},
    {title:tr('Сравним число готовых изделий', 'Compare the numbers of items completed'),
      body:tr('В задании «{{2}}» отношение производительностей равно {{0}}, и отношение времени работы тоже {{0}}. Число готовых изделий пропорционально произведению этих величин. Значит, количества относятся как {{0}} × {{0}} = {{1}} к 1.',
        'For “{{2}}”, the ratio of the work rates is {{0}} and the ratio of the working times is also {{0}}. Output is rate times time, so the numbers of items are in the ratio {{0}} × {{0}} = {{1}} to 1.',format(k),format(factor),items.name)},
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
  const timeUnit = scene.period === 'hour' ? 'h' : 'min'
  const read = reader(problem)
  const a = read(joint.get('a')!,timeUnit).exact(), b = read(joint.get('b')!,timeUnit).exact()
  const batch = read(joint.get('batch')!,scene.unit).exact(), together = read(joint.get('joint')!,timeUnit).exact()
  const target = read(question.target,scene.unit).exact(), initial = read(scene.initialStock ?? '0',scene.unit).exact()
  if (initial.cmp(0) !== 0 || [a,b,batch,together,target].some(x => x.cmp(0) <= 0)) return
  const rate = batch.div(together), solo = rate.mul(b).div(a.add(b)), elapsed = target.div(solo)
  if (elapsed.mul(timeUnit === 'h' ? 60 : 1).cmp(result.answerKey) !== 0) return
  const period = unitName(timeUnit), rateUnit = unitName(scene.unit+'/'+timeUnit,solo)
  const answerUnit = question.answerUnit ?? 'min'
  const requested = answerUnit === 'h' ? q(result.answerKey).div(60) : q(result.answerKey)
  const conversion = timeUnit === answerUnit ? '' : ' ' + format(elapsed) + ' ' + period + ' = ' + format(requested) + ' ' + unitName(answerUnit) + '.'
  const named = actor.name === tr('Анна одна','Anna alone') && joint.get('other') && problem.parameters.some(p => p.label === tr('Производительность Веры','Vera’s work rate') && JSON.stringify({param:p.id}) === JSON.stringify(joint.get('other')))
  return [
    {title:tr('Как делится общая выработка', 'How to split the combined rate'),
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
  if (!eq || !stagedOrder(problem,eq,['zero',['div','batch','slow']],['slow','zero']) ||
      !stagedOrder(problem,eq,['zero',['div','batch','fast']],['fast','zero'])) return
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
  if (print) return [
    {title:tr('Время печати одного листа','Time to print one sheet'),body:tr('В часе 60 мин. На более быстрой машине лист печатается за 60 ÷ {{0}} = {{1}} мин, на другой — за 60 ÷ {{2}} = {{3}} мин.',
      'An hour is 60 min. On the faster machine a sheet takes 60 ÷ {{0}} = {{1}} min, and on the slower machine it takes 60 ÷ {{2}} = {{3}} min.',format(fast),format(fastTime),format(slow),format(slowTime))},
    {title:parameter.label,body:tr('На каждом листе более быстрая машина экономит {{0}} − {{1}} = {{2}} мин. На всём тираже экономия составила {{3}} мин. Число листов в каждом тираже равно {{4}} = {{5}}.',
      'The faster machine saves {{0}} − {{1}} = {{2}} min on every sheet. It saves {{3}} min over the whole run. Each run therefore contains {{4}} = {{5}} sheets.',format(slowTime),format(fastTime),format(saving),format(gap),divisionText(gap,saving),format(q(result.answerKey)))}
  ]
  return [
    {title:tr('Время на одно изделие', 'Time per item'),
      body:tr('В часе 60 мин. При выработке {{0}} {{4}} на одно изделие уходит 60 ÷ {{0}} = {{1}} мин, а при выработке {{2}} {{4}} — 60 ÷ {{2}} = {{3}} мин.',
        'An hour is 60 min. At {{0}} {{4}}, one item takes 60 ÷ {{0}} = {{1}} min. At {{2}} {{4}}, one takes 60 ÷ {{2}} = {{3}} min.',format(slow),format(slowTime),format(fast),format(fastTime),unitName(rateUnit))},
    {title:parameter.label,body:tr('На каждом изделии разница составляет {{0}} − {{1}} = {{2}} мин. Обе партии одинаковы. Чтобы получить разницу {{3}} мин, нужно {{4}} = {{5}} изделий в каждой партии.',
      'The time difference per item is {{0}} − {{1}} = {{2}} min. The two runs contain equal numbers of items. A time difference of {{3}} min therefore means {{4}} = {{5}} items in each run.',
      format(slowTime),format(fastTime),format(saving),format(gap),divisionText(gap,saving),format(q(result.answerKey)))}
  ]
}

export function workshopArithmetic(problem:Problem, result:Solution): Step[] | undefined {
  if (result.status !== 'solved' || problem.scene.environment !== 'work') return
  return jointOrder(problem,result.answerKey) ?? teamTransfer(problem,result.answerKey) ?? swappedWork(problem,result.answerKey) ?? equalContributions(problem,result) ?? equalPrintRuns(problem,result)
}
