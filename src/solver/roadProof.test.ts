import { describe, expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import { setAppLocale } from '../i18n/locale'
import { proofMoments } from './evidence'
import { project } from './facts'
import { premises } from './intervals'
import { solve } from './solve'

function copy(id:string) {
  const lesson = structuredClone(catalog.find(l => l.id === id)!)
  lesson.id = 'classroom-copy'
  lesson.scene.actors.reverse()
  for (const p of lesson.parameters.filter(p => !p.given)) p.value = '999'
  return lesson
}

describe('road proofs from the disclosed journey',() => {
  it('measures the head start and catch duration on their own clocks after a change of unit',() => {
    const lesson = copy('ege-road-delayed-catch-01')
    Object.assign(lesson.parameters.find(p => p.id === 'delayMinutes')!,{unit:'s',value:'900'})
    const solution = solve(lesson)
    expect(solution.answerKey).toBe('30')
    const bodies = solution.steps.map(s => s.body).join(' ')
    expect(bodies).toContain('12 × 0,25 = 3 км')
    expect(bodies).toContain('3 ÷ 6 = 0,5 ч = 30 мин')
    expect(solution.steps.at(-1)?.moment).toMatchObject({minutes:'45',markId:'meeting-point'})
  })

  it('uses the requested speed and the stated lower bound even when the auxiliary parameters are renamed',() => {
    const lesson = copy('fipi-mr2026-profile-10.2')
    const sum = lesson.relations!.find(eq => eq.unit === 'h/km')!.right
    if (typeof sum !== 'object' || !('op' in sum) || sum.op !== 'add') throw new Error('Expected the sum of the two driving durations')
    const firstLeg = sum.left
    sum.left = sum.right
    sum.right = firstLeg
    for (const eq of lesson.relations!.reverse()) [eq.left,eq.right] = [eq.right,eq.left]
    lesson.parameters.find(p => p.id === 'excess')!.label = 'Другая подпись'
    const solution = solve(lesson)
    expect(solution.answerKey).toBe('63')
    expect(solution.steps.map(s => s.body).join(' ')).toContain('x > 30 км/ч')
    const model = solution.steps[0].model
    expect(model?.rows.map(row => row.label)).toEqual(['Авто 1','Авто 2 (1)','Авто 2 (2)'])
    expect(model?.rows.map(row => row.values)).toEqual([
      ['x','S','S / x'],
      ['x − 7','0,5S','0,5S / (x − 7)'],
      ['72','0,5S','0,5S / 72'],
    ])
    expect(model?.followup).toContain('S / x = 0,5S / (x − 7) + 0,5S / 72')
    expect(solution.steps.at(-1)?.body).toContain('16 км/ч меньше 30 км/ч')
    expect(solution.steps[1].body).toContain('144·(x − 7) = x·(x − 7) + 72·x')
    expect(solution.steps[1].body).toContain('Вычитаем левую часть из правой, раскрываем скобки и приводим подобные слагаемые. Получаем x² − 79x + 1008 = 0.')
    expect(solution.steps[1].body).toContain('(x − 63)(x − 16) = 0')
    lesson.scene.actors.find(actor => actor.id === 'first')!.name = 'Белая машина'
    lesson.scene.actors.find(actor => actor.id === 'second')!.name = 'Красная машина'
    expect(solve(lesson).steps[0].model?.rows.map(row => row.label)).toEqual(['Белая машина','Красная машина (1)','Красная машина (2)'])
    lesson.parameters.find(p => p.id === 'lower')!.value = '15'
    expect(solve(lesson).status).toBe('underdetermined')
    expect(solution.steps.at(-1)?.established).toEqual({parameterId:'firstSpeed',value:'63'})
  })

  it('ties the return and the two overtakes to their observed contacts',() => {
    const lesson = copy('practice-encounter-returning-courier')
    const solved = solve(lesson)
    expect(solved.answerKey).toBe('66')
    expect(solved.steps.map(s => s.body).join(' ')).toContain('x² = (110 − x)(33 + x)')
    expect(solved.steps[2].body).toContain('2x² − 77x − 3630 = 0')
    expect(solved.steps[3].body).toContain('Курьер')
    expect(solved.steps[3].body).toContain('Фургон')
    expect(solved.steps.flatMap(s => s.moment?.minutes ?? [])).toEqual(['90','150'])
    lesson.eventFacts = []
    expect(solve(lesson).steps.map(s => s.body).join(' ')).not.toContain('x² = (110 − x)(33 + x)')
    const riders = solve(copy('practice-encounter-three-riders'))
    expect(riders.answerKey).toBe('20')
    expect(riders.steps[1].body).toContain('Второй велосипедист, затем Первый велосипедист. Между ними 70 мин (7/6 ч).')
    expect(riders.steps[1].body).toContain('12/(x − 12) − 4/(x − 8) = 7/6')
    expect(riders.steps[2].body).toContain('x > 12')
  })

  it('works the meeting after a stop in one phase table and keeps the four replay points', () => {
    const result = solve(copy('road-meeting-stop'))
    expect(result.answerKey).toBe('30')
    expect(result.steps).toHaveLength(1)
    expect(result.steps[0].model?.rows.map(row => row.values[2])).toEqual([
      '10 − 12 × 1/6 = 8', '8 − 30 × 1/6 = 3', '0',
    ])
    expect(result.steps[0].model?.followup).toContain('20 + 10 = 30 мин')
    expect(proofMoments(result).map(moment => moment.minutes)).toEqual(['0','10','20','30'])
  })

  it('shows the planned travel time and the available moving time after an edited delay',() => {
    const lesson = copy('ege-road-recover-delay-01')
    lesson.parameters.find(p => p.id === 'delayMinutes')!.value = '20'
    setAppLocale('en')
    try {
      const solution = solve(lesson)
      expect(solution.answerKey).toBe('54')
      expect(solution.steps[1].body).toContain('20 min = 1/3 h')
      expect(solution.steps[1].model?.rows.map(row => row.values)).toEqual([
        ['36','36','36 / 36 = 1'],
        ['?','36','1 − 1/3 = 2/3'],
      ])
      expect(solution.steps[2].body).toContain('36 ÷ (2/3) = 54 km/h')
    } finally { setAppLocale('ru') }
  })

  it('adds the outward and return paths only if the walkers meet after the stop',() => {
    const lesson = copy('practice-encounter-lookout-stop')
    const solution = solve(lesson)
    expect(solution.steps[1].body).toContain('4 × 1,75 = 7 км')
    expect(solution.steps[2].body).toContain('2 ÷ 10 = 0,2 ч')
    expect(solution.steps.at(-1)?.body).toContain('7 + 0,8 = 7,8 км')
    lesson.parameters.find(p => p.id === 'pause')!.value = '60'
    const atTurn = solve(lesson)
    expect(atTurn.answerKey).toBe('9')
    expect(atTurn.steps[0].title).not.toBe(solution.steps[0].title)
  })

  it('shows the return distance, its time origin and the magnitude of a descending graph reading',() => {
    const checkpoint = copy('road-second-checkpoint')
    checkpoint.parameters.find(p => p.id === 'restart')!.value = '43'
    const passes = solve(checkpoint)
    expect(passes.answerKey).toBe('51')
    expect(passes.steps[1].body).toContain('6000 − 4000 = 2000 м')
    expect(passes.steps.at(-1)?.model?.followup).toContain('43 + 8 = 51 мин')
    const graph = copy('road-graph-cyclist')
    if (graph.question.kind !== 'graphSpeed') throw new Error('Expected graph speed')
    graph.question.stageId = 'back'
    const speed = solve(graph)
    expect(speed.answerKey).toBe('36')
    expect(speed.steps[0].body).toContain('5 − (-1) = 6 км')
    expect(speed.steps[0].body).toContain('6 ÷ (1/6) = 36 км/ч')
  })

  it('names the actual physical change at the end of a road leg',() => {
    for (const lang of ['ru','en'] as const) {
      setAppLocale(lang)
      try {
        const plain = premises(project(copy('practice-encounter-ridge')))
        expect(plain.starts.get('return')?.reason?.body).toContain(lang === 'ru' ? 'поворачивает обратно' : 'turns back')
        const stopped = premises(project(copy('practice-encounter-lookout-stop')))
        expect(stopped.starts.get('wait')?.reason?.body).toContain(lang === 'ru' ? 'останавливается' : 'stops')
        expect(stopped.starts.get('return')?.reason?.body).toContain(lang === 'ru' ? 'Остановка длится 15 мин' : 'The stop lasts 15 min')
      } finally { setAppLocale('ru') }
    }
  })

  it('labels each observed arrival and distinguishes a later cutoff from a departure',() => {
    const lesson = copy('road-second-checkpoint')
    const rows = () => {
      const result = solve(lesson)
      if (result.evidence?.kind !== 'route') throw new Error('Expected the route table')
      return result.evidence.rows
    }
    expect(rows().map(r => r.caption)).toEqual(['Отправление · Лагерь','Первое прибытие · Контрольный пункт','Начало остановки','Начало обратного пути','Второе прибытие · Контрольный пункт'])
    if (lesson.question.kind !== 'arrival') throw new Error('Expected an arrival')
    Object.assign(lesson.question,{afterMinutes:'15',ordinal:1})
    expect(rows()[0]).toMatchObject({minutes:'15',caption:'Ищем только после 15 мин'})
    expect(rows().at(-1)).toMatchObject({minutes:'48',caption:'Первое прибытие · Контрольный пункт'})
    const pier = solve(copy('river-pier-return'))
    expect(pier.moment?.caption).toContain('Первое возвращение')
    setAppLocale('en')
    try {
      const walk = solve(copy('road-walking-gap'))
      if (walk.evidence?.kind !== 'route') throw new Error('Expected the gap table')
      expect(walk.evidence.rows.map(r => r.caption)).toEqual(['At the same point','The gap first reaches 0.45 km'])
      const pass = solve(copy('road-gap-after-pass'))
      if (pass.evidence?.kind !== 'route') throw new Error('Expected the gap after passing')
      expect(pass.evidence.rows[0]).toMatchObject({minutes:'0',value:'0',caption:'At the same point'})
      expect(pass.answerKey).toBe('12')
    } finally { setAppLocale('ru') }
  })

  it('constructs the target crossing and average secant from the stage rates',() => {
    const separation = solve(copy('road-walking-gap')).evidence
    expect(separation?.kind).toBe('route')
    if (separation?.kind !== 'route') throw new Error('Expected the route graph')
    expect(separation.construction?.join(' ')).toContain('(v + 2,25) − v = 2,25 км/ч')
    expect(separation.construction?.join(' ')).toContain('0,45 ÷ (3/80) = 12 мин')
    const average = solve(copy('ege-road-average-time-03')).evidence
    if (average?.kind !== 'route') throw new Error('Expected the route graph')
    expect(average.construction?.join(' ')).toContain('0 + 0,6 × 20 = 12 км')
    expect(average.construction?.at(-1)).toContain('93 ÷ (5/3) = 55,8 км/ч')
    const legs = solve(copy('ege-road-average-distance-01')).evidence
    if (legs?.kind !== 'route') throw new Error('Expected the route table')
    expect(legs.construction?.[0]).toContain('16 ÷ 24 × 60 = 40 мин')
    expect(legs.construction?.[1]).toContain('16 + 16 = 32 км')
    expect(legs.construction?.join(' ')).not.toContain('0,4 × 40')
  })
})
