import { describe, expect, it } from 'vitest'
import { displayLesson } from '../content/builtinLocale'
import { catalog } from '../content/catalog'
import { withAppLocale } from '../i18n/locale'
import { project } from './facts'
import { solve } from './solve'
import { workEquationSetup } from './workEquationSetup'

function lesson(id: string) {
  return structuredClone(displayLesson(catalog.find(item => item.id === id)!))
}

function setup(source: ReturnType<typeof lesson>, index = 0) {
  const problem = project(source)
  return workEquationSetup(problem, problem.relations![index], source.question.kind === 'parameter' ? source.question.paramId : undefined)
}

describe('equation setup for work rates and filling', () => {
  it('uses the named solo actor and the rates as fractions of one job in both languages', () => {
    withAppLocale('ru', () => {
      const result = setup(lesson('exercise-pool-second-pipe'))
      expect(result?.body).toContain('1/3,6 всего объёма за час')
      expect(result?.body).toContain('вычитаем известную производительность из общей')
      expect(result?.positiveRates).toEqual([{param:'x'}])
    })
    withAppLocale('en', () => {
      const source = lesson('exercise-garden-bed')
      source.id = 'teacher-edited'
      source.parameters.find(parameter => parameter.id === 'joint')!.value = '10'
      source.parameters.find(parameter => parameter.id === 'x')!.value = '77'
      source.scene.actors.reverse()
      const relation = source.relations![0]
      const {left, right} = relation
      relation.left = right
      relation.right = left

      const result = setup(source)
      expect(result?.body).toContain('1/10 of the job per minute')
      expect(result?.body).toContain('Masha completes 1/20')
      expect(result?.body).toContain('for Dasha alone')
      expect(result?.body).not.toContain('77')
    })
  })

  it('matches each denominator to a pipe and explains the given time gap before adding fractions', () => {
    const source = lesson('exercise-pool-solo')
    expect(setup(source)?.body).toContain('(x + 6) мин')
    expect(setup(source)?.body).toContain('сумма этих долей')
    source.scene.actors[0].stages[0].start = {kind:'time',minutes:'1'}
    expect(setup(source)).toBeUndefined()
  })

  it('interprets different order volumes and requires both production rates to be positive', () => {
    const source = lesson('exercise-worker-different-fast')
    const result = setup(source)
    expect(result?.model?.rows.map(row => row.values)).toEqual([
      ['x − 3', '550/(x − 3)', '550'],
      ['x', '475/x', '475'],
    ])
    expect(result?.positiveRates).toEqual([{op:'sub',left:{param:'x'},right:{param:'adv'}}, {param:'x'}])

    source.scene.actors[0].stages[1].start = {kind:'time',minutes:'20'}
    expect(setup(source)).toBeUndefined()
  })

  it('uses the rate difference to answer for the faster order without inferring from sample values', () => {
    const source = lesson('ege-work-rate-compare-02')
    source.id = 'independent-orders'
    source.scene.actors.reverse()
    source.parameters.find(parameter => parameter.id === 'firstRate')!.value = '100'
    source.parameters.find(parameter => parameter.id === 'secondRate')!.value = '3'
    const proof = solve(source)
    expect(proof).toMatchObject({answerKey:'32', steps:[
      {body:expect.stringContaining('(x + 8) шт./ч'),methodKey:'separate-orders:rates:slower'},
      {body:expect.stringContaining('192/x − 160/(x + 8) = 3')},
      {body:expect.stringMatching(/x > 0.*\(x − 24\)\(3x \+ 64\) = 0.*24 и −64\/3/su)},
      {body:expect.stringContaining('8 − 5 = 3 ч')},
      {body:expect.stringContaining('24 + 8 = 32 шт./ч')},
    ], equationSteps:[{body:expect.stringContaining('3x² − 8x − 1536 = 0')}]})
    expect(withAppLocale('en', () => solve(source).steps[1].body)).toContain('the stated difference of 3 h')
  })

  it('identifies the workers in the subtraction and shows the expanded quadratic in the main proof', () => {
    const result = solve(lesson('exercise-worker-different-slow'))
    expect(result.answerKey).toBe('10')
    expect(result.steps[1].body).toMatch(/короткого заказа \(Первый рабочий\).*долгого \(Второй рабочий\)/u)
    expect(result.steps[2].body).toMatch(/2x² − 9x − 110 = 0.*\(x − 10\)\(2x \+ 11\) = 0/su)
  })

  it('keeps a more general proof if a denominator no longer matches its own order', () => {
    const source = lesson('ege-work-rate-compare-01')
    source.scene.actors[0].stages[1].start = {kind:'time', minutes:'20'}
    const proof = solve(source)
    expect(proof.answerKey).toBe('12')
    expect(proof.steps.some(step => step.methodKey?.startsWith('separate-orders:'))).toBe(false)
  })

  it('derives duration comparisons for a single modelled run and its stated alternative', () => {
    expect(setup(lesson('exercise-tiling'))?.model?.followup).toContain('2 сут')
    expect(setup(lesson('fipi-mr2026-profile-10.4'))?.model?.rows.map(row => row.values[2])).toEqual(['104', '104'])
  })

  it('ties a combined rate to the individual follow-up order in the same lesson', () => {
    const source = lesson('exercise-gosha-problems')
    expect(setup(source)?.model?.rows.map(row => row.values[2])).toEqual(['33', '33'])
    expect(setup(source)?.body).toContain('прибавляем производительность второго участника')
    expect(setup(source, 1)?.body).toContain('20 шт.')
    source.relations!.pop()
    expect(setup(source)).toBeUndefined()
  })

  it('explains how transferring workers changes equal orders and leaves authored captions available', () => {
    const source = lesson('exercise-team-transfer')
    expect(setup(source)?.body).toContain('число людей × время')
    expect(setup(source)?.model?.rows.map(row=>row.values)).toEqual([['7','16','25'],['x − 7','24','17']])
    const original = solve(source)
    expect(original.steps[0].model?.followup).toContain('16·7 + 24·(x − 7) = 25·7 + 17·(x − 7)')
    const check = original.steps.find(step => step.title === 'Проверяем труд обеих бригад')
    expect(check?.body).toContain('16·7 + 24·(16 − 7) = 25·7 + 17·(16 − 7)')
    expect(check?.body).toContain('328 чел.·сут')
    source.parameters.find(parameter => parameter.id === 'two')!.value = '30'
    expect(solve(source)).toMatchObject({status:'solved', answerKey:'56'})
    expect(solve(source).steps[0].model?.followup).toContain('16·7 + 24·(x − 7) = 30·7 + 22·(x − 7)')
    source.relations![0].label = 'Compare team contributions'
    expect(setup(source)).toBeUndefined()
  })

  it.each([
    ['ru', 'Первая бригада', 'Вторая бригада'],
    ['en', 'First team', 'Second team'],
  ] as const)('labels an exercise team as a whole group in %s', (locale, first, second) => withAppLocale(locale, () => {
    const stored = structuredClone(catalog.find(item => item.id === 'exercise-team-transfer')!)
    expect(displayLesson(stored).scene.actors.map(actor => actor.name)).toEqual([first, second])
    expect(stored.scene.actors.map(actor => actor.name)).toEqual(['Рабочий 1', 'Рабочий 2'])
    stored.scene.actors[0].name = 'Workshop A'
    expect(displayLesson(stored).scene.actors.map(actor => actor.name)).toEqual(['Workshop A', second])
  }))
})
