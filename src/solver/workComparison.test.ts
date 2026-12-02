import { describe, expect, it } from 'vitest'
import { type Lesson, type WorkComparisonFact, type WorkRun, type WorkTimeUnit } from '../domain/model'
import { withAppLocale } from '../i18n/locale'
import { comparisonFactText, comparisonQuestionText } from '../content/workComparisonText'
import { validateLesson } from '../domain/validation'
import { resolveScene } from './sceneInference'
import { solve } from './solve'
import { analyzeWorkComparison } from './workComparison'

const completion = (run: WorkRun, value: string, unit: WorkTimeUnit = 'min'): WorkComparisonFact =>
  ({id: run, kind: 'completion', run, value, unit})
const difference = (value: string, longer: 'first'|'second' = 'second'): WorkComparisonFact =>
  ({id: 'gap', kind: 'difference', value, unit: 'min', longer})
function example(facts: WorkComparisonFact[], questionRun: WorkRun = 'second', tank = true): Lesson {
  return {id: 'example', title: 'Три опыта', parameters: [],
    scene: {environment: tank ? 'tank' : 'work', unit: tank ? 'L' : 'item', period: tank ? 'minute' : 'hour',
      extent: tank ? '120' : '90', initialStock: '0', duration: '10', landmarks: [],
      actors: ['a', 'b'].map(id => ({id, name: id, color: '#345678', glyph: tank ? 'inlet' : 'worker', stages: [], initial: '0'}))},
    question: {kind: 'stockTarget', target: tank ? '120' : '90'}, workComparison: {actorIds: ['a', 'b'], questionRun, facts}}
}
function display(lesson: Lesson, run: WorkRun) {
  const result = resolveScene(lesson, run)
  if (result.kind !== 'absolute') throw new Error(result.kind)
  return result
}
const inverse = () => example([completion('first', '4/5', 'h'), completion('together', '30')])

describe('independent constant-rate experiments with a common quantity', () => {
  it('infers the second inlet and compiles each local clock through first completion', () => {
    const lesson = inverse()
    const result = solve(lesson)
    expect(result).toMatchObject({status: 'solved', answer: '80 мин', moment: {minutes: '80', workRun: 'second'}})
    expect(result.steps.find(step => step.model)?.model?.rows).toEqual([
      {label:'Вместе',values:['120 ÷ 30 = 4','30','120']},
      {label:'a',values:['120 ÷ 48 = 2,5','48','120']},
      {label:'b',values:['4 − 2,5 = 1,5','120 ÷ 1,5','120']},
    ])
    for (const [run, duration, stock] of [['first', '48', '30'], ['second', '80', '18'], ['together', '30', '48']] as const) {
      const {simulation} = display(lesson, run)
      expect(simulation.duration.toString()).toBe(duration)
      expect(simulation.stateAt(0).stock?.toString()).toBe('0')
      expect(simulation.stateAt(12).stock?.toString()).toBe(stock)
      expect(simulation.stateAt(duration).stock?.toString()).toBe('120')
    }
    lesson.workComparison!.facts[1].value = '24'
    expect(solve(lesson).answer).toBe('48 мин')
  })

  it('stops a completed order inside an authored display window', () => {
    const lesson = example([completion('first','6'), completion('second','3')], 'together', false)
    lesson.scene.initialStock = '30'
    const display = resolveScene(lesson, 'together', {comparisonWindow:'stated'})
    if (display.kind !== 'absolute') throw new Error(display.kind)
    const {simulation} = display
    expect(simulation.duration.toString()).toBe('10')
    expect(simulation.stateAt(1).stock?.toString()).toBe('60')
    expect(simulation.stateAt(2).stock?.toString()).toBe('90')
    const end = simulation.stateAt(10)
    expect(end.stock?.toString()).toBe('90')
    expect(end.actors.map(a => a.workActivity)).toEqual(['paused','paused'])
  })

  it('uses named participants after reordering the base actors', () => {
    const lesson = inverse()
    lesson.scene.actors.reverse()
    expect(display(lesson, 'first').lesson.scene.actors.map(actor => actor.id)).toEqual(['a'])
    expect(display(lesson, 'second').lesson.scene.actors.map(actor => actor.id)).toEqual(['b'])
  })

  it('uses percent stock when no physical capacity is supplied', () => {
    const lesson = inverse()
    lesson.scene.unit = '%'
    lesson.scene.extent = '100'
    lesson.question = {kind: 'stockTarget', target: '100'}
    for (const [run, at12] of [['first','25'], ['second','15'], ['together','40']] as const)
      expect(display(lesson, run).simulation.stateAt(12).stock?.toString()).toBe(at12)
    expect(solve(lesson).steps.map(s => s.body).join(' ')).toContain('%/мин')
  })

  it('adds known solo workshop rates for a common order and preserves a nonzero starting stock', () => {
    const lesson = example([completion('first','7.5','h'), completion('second','5','h')], 'together', false)
    const pair = () => display(lesson, 'together').simulation
    expect(solve(lesson)).toMatchObject({answer: '3 ч', moment: {minutes: '180', workRun: 'together'}})
    const half = pair().stateAt(90)
    expect(half.actors.map(a => a.distance.toString())).toEqual(['18','27'])
    expect(half.stock?.toString()).toBe('45')
    lesson.scene.extent = '180'
    lesson.question = {kind: 'stockTarget', target: '180'}
    expect(pair().stateAt(90).stock?.toString()).toBe('90')
    lesson.scene.initialStock = '90'
    expect(pair().stateAt(0).stock?.toString()).toBe('90')
    expect(pair().stateAt(90).stock?.toString()).toBe('135')
    expect(pair().duration.toString()).toBe('180')
  })

  it('uses the rational-equation solver and excludes the negative duration in either direction', () => {
    for (const longer of ['first','second'] as const) {
      const lesson = example([completion('together','20'), difference('42',longer)], longer)
      const result = solve(lesson)
      expect(result).toMatchObject({status:'solved', answer:'70 мин'})
      expect(result.steps.some(step => step.body.includes('30 мин не подходит'))).toBe(true)
      expect(display(lesson, longer === 'first' ? 'second' : 'first').simulation.duration.toString()).toBe('28')
      expect(display(lesson, 'together').simulation.stateAt(10).stock?.toString()).toBe('60')
    }
    expect(solve(example([completion('together','20'),difference('0')])).answer).toBe('40 мин')
  })

  it('compares only the remaining items and solves in the unit used for the rates', () => {
    const lesson = example([completion('together','20'),difference('42')], 'second', false)
    lesson.scene.period = 'minute'
    lesson.scene.initialStock = '12'
    lesson.scene.extent = '96'
    lesson.question = {kind:'stockTarget',target:'96'}
    const partial = solve(lesson)
    expect(partial.steps.map(s=>s.body).join(' ')).toContain('96 − 12 = 84 шт.')
    expect(partial.steps.map(s=>s.body).join(' ')).toContain('оставшуюся работу (84 шт.)')
    expect(partial.steps.find(step => step.model)?.model?.rows).toEqual([
      {label:'a',values:['1/t','t','1']},
      {label:'b',values:['1/(t + 42)','t + 42','1']},
      {label:'Вместе',values:['1/20','20','1']},
    ])
    expect(partial.steps.find(step => step.methodKey === 'joint-completion:fraction-equation')?.body).toContain('1/t + 1/(t + 42) = 1/20')
    const calculation = partial.steps.find(step => step.methodKey === 'joint-completion:solve-equation')?.body
    expect(calculation).toContain('20t(t + 42)')
    expect(calculation).toContain('20(t + 42) + 20t = t(t + 42)')
    expect(calculation).toContain('Вычитаем левую часть из правой')
    expect(calculation).toContain('t² + 2t − 840 = 0')
    expect(calculation).toContain('(t − 28)(t + 30) = 0')
    expect(calculation).not.toContain('0,05')
    expect(partial.steps[0].body).not.toContain('4,2')
    expect(partial.equationSteps).toBeUndefined()
    expect(partial.steps.at(-1)?.body).toContain('1/28 + 1/70 = 1/20')
    expect(partial.steps.at(-1)?.moment).toMatchObject({minutes:'70',workRun:'second'})
    lesson.scene.period = 'hour'
    lesson.workComparison!.facts = [completion('together','2','h'),{...difference('180'),unit:'min'}]
    const hourly = solve(lesson)
    expect(hourly.steps.find(step => step.methodKey === 'joint-completion:solve-equation')?.body).toContain('t² − t − 6 = 0')
    expect(hourly).toMatchObject({answer:'6 ч',moment:{minutes:'360',workRun:'second'}})
  })

  it('clears exact rational times without introducing fractions into the resulting equation', () => {
    const result = solve(example([completion('together','2/7'), difference('1/6')]))
    expect(result).toMatchObject({status:'solved', answer:'2/3 мин'})
    const calculation = result.steps.find(step => step.methodKey === 'joint-completion:solve-equation')?.body
    expect(calculation).toContain('2t(6t + 1)')
    expect(calculation).toContain('2(6t + 1) + 12t = 7t(6t + 1)')
    expect(calculation).toContain('42t² − 17t − 2 = 0')
  })

  it('compares daily work rates across mixed units with playback cues in minutes', () => {
    const first = completion('first', '21', 'd')
    const lesson = example([first, completion('together', '216', 'h')], 'second', false)
    lesson.scene.period = 'day'
    // 1/9 − 1/21 = 4/63 jobs per day.
    lesson.scene.unit = 'job'
    lesson.scene.extent = '1'
    lesson.question = {kind: 'stockTarget', target: '1'}
    const result = solve(lesson)
    expect(result).toMatchObject({answer: '15,75 дня', moment: {minutes: '22680', workRun: 'second'}})
    expect(result.steps.map(step => step.body).join(' ')).toContain('216 ч = 9 сут')
    expect(result.steps.find(step => step.model)?.model?.rows.at(-1)?.values[0]).toBe('1/9 − 1/21 = 4/63')
    expect(display(lesson, 'together').simulation.stateAt(1440).stock?.toString()).toBe('1/9')
    expect(comparisonQuestionText(lesson)).toContain('За сколько дней')
    expect(comparisonFactText(lesson, first)).toContain('21 день')
    withAppLocale('en', () => {
      expect(solve(lesson).answer).toBe('15.75 days')
      expect(comparisonQuestionText(lesson)).toContain('How many days')
    })
    lesson.question.answerUnit = 'h'
    expect(solve(lesson).answer).toBe('378 ч')
  })

  it('derives one duration from the other and a directed difference', () => {
    expect(solve(example([completion('first','28'),difference('42')])).answer).toBe('70 мин')
    expect(solve(example([completion('first','70'),difference('42','first')])).answer).toBe('28 мин')
  })

  it('draws a proven sum independently of whether the individual rates are known', () => {
    const lesson = example([completion('together','30')])
    expect(solve(lesson).status).toBe('underdetermined')
    expect(resolveScene(lesson, 'first').kind).toBe('underdetermined')
    const {lesson: joint, simulation} = display(lesson,'together')
    expect(joint.scene.actors.map(a => a.name)).toEqual(['Обе трубы'])
    expect(simulation.stateAt(12).stock?.toString()).toBe('48')
    lesson.workComparison!.questionRun = 'together'
    expect(solve(lesson).answer).toBe('30 мин')
    const empty = example([difference('17')])
    expect(solve(empty).status).toBe('underdetermined')
    expect(analyzeWorkComparison(empty).rates).toEqual({})
  })

  it('keeps the aggregate even when the solo times require irrational roots', () => {
    const lesson = example([completion('together','20'), difference('2')])
    expect(solve(lesson).status).toBe('unsupported')
    expect(resolveScene(lesson,'first').kind).toBe('unsupported')
    expect(display(lesson,'together').simulation.duration.toString()).toBe('20')
  })

  it.each([
    [completion('first','30'), completion('together','30')],
    [completion('first','30'), completion('together','40')],
    [completion('second','0')],
    [completion('second','-3')],
    [completion('first','20'), difference('21','first')],
    [completion('first','48'), completion('second','80'), completion('together','24')],
    [completion('first','48'), completion('second','80'), difference('33')],
    [difference('-1')],
  ])('rejects incompatible times or nonpositive inferred contributions (%j)', (...facts) => {
    const lesson = example(facts)
    expect(solve(lesson).status).toBe('inconsistent')
    expect(resolveScene(lesson,'together').kind).toBe('inconsistent')
  })

  it('requires a reachable positive change and isolated durable actor references', () => {
    const lesson = inverse()
    for (const target of ['0','130']) {
      lesson.question = {kind:'stockTarget', target}
      expect(solve(lesson).status).toBe('inconsistent')
    }
    lesson.workComparison!.actorIds = ['a','removed']
    expect(() => validateLesson(lesson)).toThrow()
    lesson.workComparison!.actorIds = ['a','b']
    lesson.scene.actors[1].glyph = 'outlet'
    expect(() => validateLesson(lesson)).toThrow()
    lesson.scene.actors[1].glyph = 'inlet'
    lesson.observations = [{id:'ambiguous', quantity:{kind:'stock'}, minutes:'0', value:'0'}]
    expect(() => validateLesson(lesson)).toThrow()
  })
})
