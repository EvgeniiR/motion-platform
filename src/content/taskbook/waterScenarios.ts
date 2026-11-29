import { resolveQuantity } from '../../domain/units'
import type { Scalar } from '../../domain/model'
import type { AuthoredCase } from './authoredCase'
import { SceneBuilder, actor, add, div, mul, neg, stage, sub, time } from './builder'

const speed = 'km/h'

const seasons: AuthoredCase = {
  id:'river-seasonal-speed-ratios', title:'Один катер в два сезона', family:'Течение в разные сезоны',
  level:'profile', topics:['math:current', 'math:inference'], sourceIds:['reshu-profile-500253'],
  expected:{value:'6', unit:speed},
  statementTemplate:'Катер испытали на одной реке весной и летом. Его скорость в стоячей воде в обоих опытах одинакова. Отношение скорости по течению к скорости против течения весной равно {springRatio}, а летом — {summerRatio}. К лету скорость течения уменьшилась на {drop}. {question}',
  build() {
    const b = new SceneBuilder({...this, question:'springCurrent', givens:{springRatio:2, summerRatio:'7/5', drop:3}, answer:this.expected})
    const springRatio = b.given('springRatio', 'Весеннее отношение скоростей', '')
    const summerRatio = b.given('summerRatio', 'Летнее отношение скоростей', '')
    const drop = b.given('drop', 'Уменьшение скорости течения', speed)
    for (const parameter of b.parameters) {
      parameter.domain = {min:parameter.id === 'drop' ? '0' : '1', minExclusive:true}
    }
    const own = b.unknown('ownSpeed', 'Собственная скорость катера', 18, speed)
    const spring = b.unknown('springCurrent', 'Скорость течения весной', 6, speed)
    const summer = b.unknown('summerCurrent', 'Скорость течения летом', 3, speed)
    b.eq(sub(spring, summer), drop, speed)
    function run(id: string, label: string, flow: Scalar, ratio: Scalar) {
      b.eq(add(own, flow), mul(ratio, sub(own, flow)), speed)
      return {...actor(id, label, 'boat', '0', [
        stage(id + '-down', time(), own), stage(id + '-up', time('30'), neg(own)),
      ]), current:flow}
    }
    return b.lesson({environment:'river', unit:'km', period:'hour', extent:'15', duration:'60', landmarks:[],
      actors:[run('spring', 'Весенний опыт', spring, springRatio), run('summer', 'Летний опыт', summer, summerRatio)]},
    {kind:'parameter', paramId:'springCurrent'})
  },
}

const cargo: AuthoredCase = {
  id:'sea-cargo-overtaking', title:'Просвет между сухогрузами', family:'Полный обгон судов',
  level:'profile', topics:['math:pursuit','math:passage','math:gap'], sourceIds:['reshu-profile-99610'],
  expected:{value:'4.8', unit:speed},
  statementTemplate:'Сухогрузы «Маяк» и «Волна» идут параллельно в одном направлении. Длина «Маяка» — {leadLength}, длина «Волны» — {fastLength}. Сначала нос «Волны» находится на {before} позади кормы «Маяка». Через {elapsed} корма «Волны» уже на {after} впереди носа «Маяка». {question}',
  build() {
    const b = new SceneBuilder({...this, question:'difference', givens:{leadLength:140, fastLength:100, before:180, after:220, elapsed:8}, answer:this.expected})
    const lead = b.given('leadLength', 'Длина «Маяка»', 'm')
    const fast = b.given('fastLength', 'Длина «Волны»', 'm')
    const before = b.given('before', 'Начальный просвет', 'm')
    const after = b.given('after', 'Конечный просвет', 'm')
    const elapsed = b.given('elapsed', 'Промежуток между замерами', 'min')
    for (const parameter of b.parameters) parameter.domain = {min:'0', minExclusive:true}
    const base = b.unknown('baseSpeed', 'Скорость «Маяка» относительно берега', 12, speed)
    const difference = b.unknown('difference', 'Разность скоростей сухогрузов', '4.8', speed)
    const start = add(add(fast, before), lead)
    const gain = b.unknown('gain', 'Путь обгона между замерами', 640, 'm')
    const metresPerMinute = b.unknown('gainRate', 'Скорость обгона', 80, 'm/min')
    b.eq(gain, add(add(before, lead), add(fast, after)), 'm')
    b.eq(metresPerMinute, div(gain, elapsed), 'm/min')
    b.eq(difference, metresPerMinute, speed)
    const fastSpeed = add(base, difference)
    const boats = [
      {...actor('lead','Маяк','boat',start,[stage('lead-moves', time(), base)]), length:lead},
      {...actor('fast','Волна','boat',fast,[stage('fast-moves', time(), fastSpeed),
        stage('final-reading', time(elapsed), fastSpeed)]), length:fast},
    ].map(boat => ({...boat, vessel:'barge' as const}))
    const lesson = b.lesson({environment:'lake', unit:'m', period:'minute', extent:add(start, after),
      duration:resolveQuantity(elapsed, b.parameters, 'min').toString(), landmarks:[], actors:boats}, {kind:'parameter', paramId:'difference'})
    lesson.eventFacts = [{id:'observation-window', kind:'elapsed', fromStageId:'fast-moves', toStageId:'final-reading', minutes:elapsed}]
    return lesson
  },
}

export const waterScenarios: readonly AuthoredCase[] = [seasons, cargo]
