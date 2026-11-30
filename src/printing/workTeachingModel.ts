import { workRunLabel } from '../content/workComparisonText'
import { resolveStatementQuantity, statementDirection, type StatementAtom } from '../content/statementNodes'
import { minutesPerPeriod, parameterIds, type Scalar, type WorkRun } from '../domain/model'
import { q } from '../domain/rational'
import { displayQuantityUnit, resolveQuantity, sameGivenQuantity, sceneUnits } from '../domain/units'
import { tr } from '../i18n/messages'
import { exact } from '../timeline/labels'
import type { TeachingDiagramProps } from './teachingDiagramTypes'

interface CommonDiagram {title: string; notes?: string[]}
interface Trial {
  active: number[]
  time?: string
}
interface Trials extends CommonDiagram {
  kind: 'trials'
  actors: string[]
  runs: Trial[]
  unitsLabel: string
  rateLabel?: string
  activeLabel: string
  idleLabel: string
}
interface DurationRun {label: string; detail?: string; time?: string}
export interface JointWork {timeLabel: string; total: {label: string; amount?: string}}
interface Durations extends CommonDiagram {
  kind: 'durations'
  runs: [DurationRun, DurationRun]
  gap?: string
  longer?: 0 | 1
  commonStart?: boolean
  together?: JointWork
}
interface PhaseRun {label: string; before?: string; after: string}
interface Phases extends CommonDiagram {
  kind: 'phases'
  start: string
  change: string
  finish: string
  runs: PhaseRun[]
  conditional?: boolean
}
interface EqualOutput extends CommonDiagram {
  kind: 'equal-output'
  runs: [{label: string; time: string}, {label: string; time: string}]
  jointTime: string
  contributionLabel: string
  total: string
}
interface SwapStage {
  label: string
  assignments: {actor: string; task: string}[]
}
interface TaskSwap extends CommonDiagram {
  kind: 'task-swap'
  stages: [SwapStage, SwapStage]
}
export type WorkTeachingModel = Trials | Durations | Phases | EqualOutput | TaskSwap

function quantityLabel(value: string, unit: string) {
  const number = q(value)
  const suffix = displayQuantityUnit(unit, number)
  return exact(number) + (suffix && suffix !== '1' ? ' ' + suffix : '')
}

function given({premises}: TeachingDiagramProps, paramId: string) {
  return premises.valueOf({kind:'parameter',paramId,field:'value'})
}

function literalInStatement(props: TeachingDiagramProps, scalar: Scalar, unit: string, ref: StatementAtom) {
  const sentence = props.premises.valueOf(ref)
  if (!sentence) return
  const amount = resolveStatementQuantity(props.lesson, scalar, unit)
  if (amount.status === 'resolved' && sentence.includes(amount.text)) return amount.text
}

function note(label: string, value?: string) {
  return value ? [label + ' · ' + value] : []
}

function actors({lesson}: TeachingDiagramProps) {
  return lesson.scene.actors.map(actor => actor.name)
}

function trials(title: string, names: string[], runs: Trial[], notes?: string[]): Trials {
  return {kind:'trials', title, actors:names, runs, notes, unitsLabel:tr('Время','Time'),
    activeLabel:tr('работает','working'),idleLabel:tr('не участвует','not taking part')}
}

function gardenTrials(names: string[], solo?: string, together?: string): Trials | undefined {
  if (names.length !== 2 || !solo || !together) return
  return {
    ...trials(tr('Одна и та же грядка','Same garden bed'),names,[
      {active:[0]}, {active:[1],time:solo}, {active:[0,1],time:together},
    ]),
    unitsLabel:tr('Время на всю грядку','Time for the whole bed'),
    rateLabel:tr('Доля грядки за 1\u00a0мин','Share of the bed in 1\u00a0min'),
  }
}

function soloAndJoint(props: TeachingDiagramProps, times: string[], names: string[]) {
  if (times.length !== names.length || names.length < 2 || !times.every(Boolean)) return
  return trials(tr('Один и тот же заказ: по одному и вместе', 'Same job: alone and together'), names,
    [...times.map((time,i) => ({active:[i],time})), {active:names.map((_,i) => i)}],
    note(tr('Объём заказа','Job size'), given(props,'job')))
}

function pairTrials(props: TeachingDiagramProps, names: string[], keys: string[], pairs: number[][]) {
  const times = keys.map(key => given(props,key))
  if (times.some(time => time === undefined)) return
  return trials(tr('Одинаковый заказ в каждом опыте', 'Same job in each trial'), names,
    [...pairs.map((active,i) => ({active,time:times[i]})),{active:[0,1,2]}],
    note(tr('Объём заказа','Job size'),given(props,'job')))
}

function numbered(role: string, count: number) {
  return Array.from({length:count},(_,i) => role + ' ' + (i + 1))
}

const soloRoles = [
  ['Волонтёр','Volunteer'], ['Оформитель','Designer'], ['Техник','Technician'],
  ['Переплётчик','Bookbinder'], ['Архивист','Archivist'],
]
const pairRoles = [
  ['Бригада','Crew'], ['Архивист','Archivist'], ['Монтажник','Installer'],
  ['Сборщик','Assembler'], ['Мастерская','Workshop'],
]

function jointWork(timeLabel: string, label: string, amount?: string): JointWork {
  return {timeLabel,total:{label,amount}}
}

function contributionLabel(time: string) {
  return tr('Вклад за {{0}}','Contribution in {{0}}',time)
}

function durations(title: string, runs: Durations['runs'], gap?: string, longer?: 0 | 1, notes?: string[], together?: JointWork): Durations {
  return {kind:'durations',title,runs,gap,longer:gap ? longer : undefined,notes,together}
}

function compareRuns(props: TeachingDiagramProps): WorkTeachingModel | undefined {
  const {lesson,premises} = props
  if (!lesson.workComparison) return
  const allRuns: WorkRun[] = ['first','second','together']
  const facts = lesson.workComparison.facts.filter(fact => premises.has({kind:'workComparisonFact',factId:fact.id}))
  if (!facts.length) return
  const times = new Map(facts.flatMap(fact => fact.kind === 'completion'
    ? [[fact.run,quantityLabel(fact.value,fact.unit)] as const] : []))
  const difference = facts.find(fact => fact.kind === 'difference')
  const names = allRuns.map(run => workRunLabel(lesson,run))
  const sameTarget = tr('Один и тот же объём в каждом опыте', 'Same amount of work in each trial')
  const notes: string[] = []
  if (premises.catalogId === 'work-compared-machinists') {
    const ref = {kind:'workComparisonSetup'} as const
    const size = literalInStatement(props,lesson.scene.extent,lesson.scene.unit,ref)
    const initial = literalInStatement(props,lesson.scene.initialStock ?? '0',lesson.scene.unit,ref)
    if (size && initial) notes.push(tr('Готово {{0}} + остаток = партия {{1}}', '{{0}} already complete + remaining work = {{1}} total',initial,size))
  }
  const timeTogether = times.get('together')
  const targetLabel = premises.catalogId === 'work-compared-machinists'
    ? tr('Остаток партии','Remaining batch')
    : tr('Общий объём','Combined output')
  if (difference) {
    const isWorkshopKit = premises.catalogId === 'ege-work-together-difference-05'
    if (isWorkshopKit && timeTogether) notes.push(tr(
      'Доля мастерской = {{0}} ÷ её время на весь комплект',
      'Each workshop’s share = {{0}} ÷ its time for the full set',
      timeTogether,
    ))
    return durations(sameTarget,[
      {label:names[0],time:times.get('first')},
      {label:names[1],time:times.get('second')},
    ], quantityLabel(difference.value,difference.unit),q(difference.value).cmp(0) === 0 ? undefined : difference.longer === 'first' ? 0 : 1,
    notes,timeTogether ? jointWork(contributionLabel(timeTogether),isWorkshopKit ? tr('Один комплект','One set') : targetLabel) : undefined)
  }
  if (premises.catalogId === 'fipi-mr2025-profile-10.1') {
    const garden = gardenTrials(names.slice(0,2),times.get('second'),timeTogether)
    if (garden) return garden
  }
  return trials(sameTarget,names.slice(0,2),[
    {active:[0],time:times.get('first')},
    {active:[1],time:times.get('second')},
    {active:[0,1],time:times.get('together')},
  ],notes)
}

function declaredCommonStart({premises}: TeachingDiagramProps) {
  return /одновременно\s+(?:начал|начина|приступ|стартов)|\b(?:start|started|begin|began)\b[^.!?\n]{0,80}\b(?:together|simultaneously|at the same time)\b/iu
    .test(premises.condition)
}

function comparisonOfOrders(props: TeachingDiagramProps, first: string, second: string, advantage: string, gap: string) {
  const firstSize = given(props,first)
  const secondSize = given(props,second)
  const speedGap = given(props,advantage)
  const timeGap = given(props,gap)
  if (!firstSize || !secondSize || !speedGap || !timeGap) return
  return {...durations(tr('Длительности двух заказов','Order durations'),[
    {label:tr('Первый заказ','First order'),detail:firstSize},
    {label:tr('Второй заказ','Second order'),detail:secondSize},
  ],timeGap,1,note(tr('Производительность первого выше на','First worker’s rate is higher by'),speedGap)),
  commonStart:declaredCommonStart(props)}
}

function equalOutput(props: TeachingDiagramProps, names: [string,string], keys: [string,string,string,string],
  contributionLabel: string): EqualOutput | undefined {
  const [first,second,jointTime,total] = keys.map(key => given(props,key))
  if (!first || !second || !jointTime || !total) return
  return {kind:'equal-output',
    title:tr('В каждой пробе выполнен одинаковый объём','Equal output in both trials'),
    runs:[{label:names[0],time:first},{label:names[1],time:second}],
    jointTime,contributionLabel,total}
}

function phases(title: string, change: string, runs: PhaseRun[], notes?: string[], conditional?: boolean): Phases {
  return {kind:'phases',title,start:tr('Начало','Start'),change,finish:tr('Готово','Complete'),runs,notes,conditional}
}

function scheduledWork(props: TeachingDiagramProps) {
  const {lesson,premises} = props
  const {scene,question} = lesson
  if ((!premises.catalogId && !premises.automatic) || question.kind !== 'stockTarget' || scene.independentStocks ||
      !scene.finiteWork || ![1,2,3].includes(scene.actors.length)) return
  const units = sceneUnits(scene)
  const initial = scene.initialStock ?? '0'
  if (!sameGivenQuantity(question.target,scene.extent,lesson.parameters,units.quantity) ||
      sameGivenQuantity(initial,scene.extent,lesson.parameters,units.quantity)) return
  const runs = scene.actors.flatMap(actor => {
    const [stage] = actor.stages
    if (actor.stages.length !== 1 || stage.start.kind !== 'time' || stage.graph) return []
    const rate = premises.quantity(stage.rate, units.rate, {kind:'stage',actorId:actor.id,stageId:stage.id,field:'rate'})
    if (!rate || statementDirection(lesson,stage.rate,units.rate) !== 1) return []
    const start = stage.start.minutes
    if (typeof start === 'string' && q(start).cmp(0) === 0) return [{actor,start,rate,delay:''}]
    const delay = premises.quantity(start,units.time,{kind:'stage',actorId:actor.id,stageId:stage.id,field:'start'})
    return delay ? [{actor,start,rate,delay}] : []
  })
  if (runs.length !== scene.actors.length) return
  const delays = [...new Set(runs.flatMap(run => run.delay ? [run.delay] : []))]
  if (!runs.some(run => !run.delay) || delays.length > 1) return
  const initialRef = {kind:'scene',field:'initialStock'} as const
  const extentRef = {kind:'scene',field:'extent'} as const
  const declaredTarget = premises.quantity(question.target,units.quantity)
    ?? (premises.automatic && premises.has(extentRef) ? premises.quantity(scene.extent,units.quantity,extentRef) : undefined)
  const notes = note(tr('Цель','Target'),declaredTarget)
  if (premises.automatic && premises.has(initialRef) && statementDirection(lesson,initial,units.quantity) === 1)
    notes.push(...note(tr('Уже готово','Already complete'),premises.quantity(initial,units.quantity,initialRef)))
  const [delay] = delays
  if (!delay) return phases(runs.length > 1 ? tr('Работают вместе','Working together') : tr('Работа над заказом','Work on the order'),
    '',runs.map(({actor,rate}) => ({label:actor.name,after:rate})),notes)
  // A checked variant can reach its target before the scheduled second phase.
  // Keep the stated data without placing completion after an unused join event.
  const available = (value:Scalar) => parameterIds(value).every(id => lesson.parameters.some(p => p.id === id && p.given))
  const secondStart = runs.find(run => run.delay)!.start
  if ([initial,scene.extent,secondStart].every(available)) {
    const start = resolveQuantity(initial,lesson.parameters,units.quantity)
    const finish = resolveQuantity(scene.extent,lesson.parameters,units.quantity)
    const time = resolveQuantity(secondStart,lesson.parameters,units.time).div(minutesPerPeriod(scene.period))
    const atJoin = runs.filter(run => !run.delay).reduce((volume,{actor}) =>
      volume.add(resolveQuantity(actor.stages[0].rate,lesson.parameters,units.rate).mul(time)),start)
    if (atJoin.cmp(finish) >= 0) return
  }
  return phases(tr('Подключение к общей работе','Joining the shared job'),
    tr('Через {{0}}','After {{0}}',delay),
    runs.map(({actor,rate,delay:wait}) => ({label:actor.name,before:wait ? undefined : rate,after:rate})),
    [...notes,tr('Второй этап, если заказ ещё не готов.','Second phase if the job is still unfinished.')],true)
}

function knownTransfer(props: TeachingDiagramProps, keys: [string,string,string,string]) {
  const [first,second,moved,before] = keys.map(key => given(props,key))
  if (!first || !second || !moved || !before) return
  return phases(tr('Две бригады и одинаковые заказы','Two crews and equal orders'),tr('Через {{0}}','After {{0}}',before),[
    {label:tr('Бригада 1','Crew 1'),before:first,after:'+ ' + moved},
    {label:tr('Бригада 2','Crew 2'),before:second,after:'− ' + moved},
  ],[tr('Бригада 2 → бригада 1 · {{0}}','Crew 2 → crew 1 · {{0}}',moved),
    ...note(tr('Объём каждого заказа','Size of each order'),given(props,'job'))])
}

function soloAgainstJoint(props: TeachingDiagramProps, labels: {alone: string; joint: string; next: string}, keys: [string,string,string,string]) {
  const [size,target,advantage,gap] = keys.map(key => given(props,key))
  if (!size || !target || !advantage || !gap) return
  return durations(tr('Два способа выполнить пробный заказ','Two ways to finish the trial order'),[
    {label:labels.joint,detail:size},{label:labels.alone,detail:size},
  ],gap,1,[tr('Разница производительностей · {{0}}','Difference in work rates · {{0}}',advantage),
    labels.next + ' · ' + target])
}

function finishGap(props: TeachingDiagramProps, names: [string,string], keys: [string,string,string], longer: 0 | 1, equalSize: string) {
  const [first,second,gap] = keys.map(key => given(props,key))
  if (!first || !second || !gap) return
  const commonStart = declaredCommonStart(props)
  const title = commonStart ? tr('Время работы от общего старта','Working time from the common start')
    : tr('Сравнение времени работы','Working time comparison')
  return {...durations(title,[{label:names[0],detail:first},{label:names[1],detail:second}],gap,longer,[equalSize]),
    commonStart}
}

function switchTasks(props: TeachingDiagramProps, cookies: boolean): TaskSwap | undefined {
  const size = given(props,cookies ? 'total' : 'sheets')
  const ratio = given(props,cookies ? 'ratio' : 'factor')
  if (!size || !ratio) return
  const first = cookies ? tr('Маша','Masha') : tr('Лена','Lena')
  const second = cookies ? tr('Медведь','Bear') : tr('Ира','Ira')
  const equalPart = cookies ? tr('½ банки варенья','½ jar of jam') : tr('½ ленты','½ the ribbon')
  const counted = cookies ? tr('Печенье','Cookies') : tr('Карточки','Cards')
  return {kind:'task-swap',title:tr('Обмен заданиями','Swapping tasks'),stages:[
    {label:tr('До обмена','Before the swap'),assignments:[{actor:first,task:equalPart},{actor:second,task:counted}]},
    {label:tr('После обмена','After the swap'),assignments:[{actor:first,task:counted},{actor:second,task:equalPart}]},
  ],notes:[tr('Всего: {{0}} · {{1}}','{{0}} in total · {{1}}',counted,size),
    tr('Темп на каждом задании, {{0}} : {{1}} = {{2}} : 1','Rates on each task, {{0}} : {{1}} = {{2}} : 1',second,first,ratio)]}
}

function matchingSizes(props: TeachingDiagramProps) {
  const names = actors(props)
  const joint = given(props,'joint')
  const gap = given(props,'gap')
  if (!joint || !gap || names.length !== 2) return
  return durations(tr('Одна работа, три способа','One job, three ways'),[
    {label:names[0]},{label:names[1]},
  ],gap,1,undefined,jointWork(contributionLabel(joint),tr('Вся работа','Whole job'),given(props,'job')))
}

export function workTeachingModel(props: TeachingDiagramProps): WorkTeachingModel | undefined {
  const {lesson,premises,language} = props
  if (lesson.scene.environment !== 'work') return
  if (lesson.workComparison) return compareRuns(props)
  const id = premises.catalogId
  const locale = language === 'ru' ? 0 : 1
  const names = actors(props)
  if (id?.startsWith('ege-work-solo-to-together-')) {
    const role = soloRoles[Number(id.slice(-2)) - 1]?.[locale]
    if (role) return soloAndJoint(props,names.map((_,i) => given(props,'soloHours' + i) ?? ''),numbered(role,names.length))
  }
  if (id?.startsWith('ege-work-pairs-')) {
    const role = pairRoles[Number(id.slice(-2)) - 1]?.[locale]
    if (role) return pairTrials(props,numbered(role,3),['firstSecondHours','firstThirdHours','secondThirdHours'],[[0,1],[0,2],[1,2]])
  }
  if (id?.startsWith('ege-work-rate-compare-')) return comparisonOfOrders(props,'firstVolume','secondVolume','rateDifference','timeDifferenceHours')
  if (id?.startsWith('exercise-worker-equal-')) return comparisonOfOrders(props,'slow','slow','adv','gap')
  if (id?.startsWith('exercise-worker-different-')) return comparisonOfOrders(props,'fast','slow','adv','gap')
  if (id?.startsWith('exercise-worker-solo-times-')) return soloAndJoint(props,['A','B'].map(key => given(props,key) ?? ''),names)
  if (id?.startsWith('exercise-worker-pair-times-')) return pairTrials(props,
    [tr('Игорь','Igor'),tr('Паша','Pasha'),tr('Володя','Volodya')],['A','B','C'],[[0,1],[1,2],[0,2]])
  if (id?.startsWith('exercise-equal-contributions-')) return equalOutput(props,[names[0],names[1]],
    ['one','two','joint','job'],tr('Вклад, ед.','Work units'))
  switch (id) {
    case 'fipi-mr2026-profile-10.1': return comparisonOfOrders(props,'amount','amount','difference','gap')
    case 'work-equal-contributions': return equalOutput(props,[tr('Анна','Anna'),tr('Вера','Vera')],
      ['firstTime','secondTime','joint','batch'],tr('Вклад, шт.','Items made'))
    case 'work-unknown-print-run': return finishGap(props,[tr('Машина 1','Machine 1'),tr('Машина 2','Machine 2')],
      ['fast','slow','gap'],1,tr('Одинаковые тиражи','Identical print runs'))
    case 'exercise-test-questions': return finishGap(props,[names[0],names[1]],['a','b','mins'],0,
      tr('В тестах поровну вопросов','Both tests have the same number of questions'))
    case 'work-transfer-between-teams': return knownTransfer(props,['first','second','moved','before'])
    case 'exercise-team-transfer': return knownTransfer(props,['one','two','move','when'])
    case 'work-simultaneous-swap': return switchTasks(props,false)
    case 'exercise-bear-cookies': return switchTasks(props,true)
    case 'work-solo-joint-time-gap': return soloAgainstJoint(props,{joint:tr('Юра и Лада','Yura and Lada'),
      alone:tr('Юра один','Yura alone'),next:tr('Новый заказ Лады','Lada’s new order')},['batch','target','difference','gap'])
    case 'exercise-gosha-problems': return soloAgainstJoint(props,{joint:tr('Вова и Гоша','Vova and Gosha'),
      alone:tr('Вова один','Vova alone'),next:tr('Отдельный набор Гоши','Gosha’s own set')},['count','target','adv','gap'])
    case 'exercise-printer-paper': return matchingSizes(props)
    case 'exercise-garden-bed': return gardenTrials(names,given(props,'solo'),given(props,'joint'))
    case 'exercise-tiling': {
      const area = given(props,'area')
      const gain = given(props,'gain')
      const days = given(props,'days')
      if (area && gain && days) return durations(tr('Два темпа укладки','Two tiling rates'),[
        {label:tr('По плану','As planned'),detail:area},
        {label:tr('Быстрее','Faster'),detail:area},
      ],days,0,note(tr('Прибавка к дневной выработке','Increase in daily output'),gain))
      return
    }
    case 'exercise-staggered-workers': {
      const delay = given(props,'delay')
      const solo = given(props,'solo')
      const order = given(props,'job')
      if (delay && solo && order) return phases(tr('Фактический порядок работы','Actual work schedule'),tr('Через {{0}}','After {{0}}',delay),[
        {label:names[0],before:tr('Работает один','Works alone'),after:tr('Продолжает','Continues')},
        {label:names[1],after:tr('Присоединяется','Joins')},
      ],[tr('Если бы один рабочий делал весь заказ: {{0}} за {{1}}','If one worker did the entire job: {{0}} in {{1}}',order,solo)])
      return
    }
    case 'exercise-apprentice': {
      const first = given(props,'one')
      const second = given(props,'two')
      const ratio = given(props,'ratio')
      if (first && second && ratio) return phases(tr('Два старта, общий финиш','Two starts, one finish'),tr('Токарь начинает','Turner starts'),[
        {label:names[0],before:tr('Начинает первым','Starts first'),after:tr('Продолжает','Continues')},
        {label:names[1],after:tr('Работает','Works')},
      ],[tr('Время на весь заказ в одиночку: {{0}} · {{1}} / {{2}} · {{3}}','Full job alone: {{0}} · {{1}} / {{2}} · {{3}}',names[0],first,names[1],second),
        tr('Детали ученика и токаря · {{0}} : 1','Output of apprentice and turner · {{0}} : 1',ratio)])
      return
    }
    case 'inverse-shared-order': {
      const gap = given(props,'extra-time')
      const time = resolveStatementQuantity(lesson,{param:'together-time'},'h')
      const joint = premises.has({kind:'relation',relationId:'shared-duration'}) &&
        time.status === 'resolved' && premises.condition.includes(tr('за {{0}}','in {{0}}',time.text)) ? time.text : undefined
      if (gap && joint) return durations(tr('Один и тот же заказ','Same job in each trial'),[
        {label:names[0]}, {label:names[1]},
      ],gap,1,undefined,jointWork(tr('Доли заказа за {{0}}','Shares of the job in {{0}}',joint),tr('Один заказ','One job')))
      return
    }
    default: return scheduledWork(props)
  }
}
