import { describe, expect, it } from 'vitest'
import { displayLesson } from '../content/builtinLocale'
import { catalog } from '../content/catalog'
import { withAppLocale } from '../i18n/locale'
import { project } from './facts'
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
    expect(result?.body).toContain('550 шт.')
    expect(result?.body).toContain('(x − 3) шт./ч')
    expect(result?.body).toContain('475 шт.')
    expect(result?.positiveRates).toEqual([{op:'sub',left:{param:'x'},right:{param:'adv'}}, {param:'x'}])

    source.scene.actors[0].stages[1].start = {kind:'time',minutes:'20'}
    expect(setup(source)).toBeUndefined()
  })

  it('derives duration comparisons for a single modelled run and its stated alternative', () => {
    expect(setup(lesson('exercise-tiling'))?.body).toContain('2 сут')
    expect(setup(lesson('fipi-mr2026-profile-10.4'))?.body).toContain('104 л')
  })

  it('ties a combined rate to the individual follow-up order in the same lesson', () => {
    const source = lesson('exercise-gosha-problems')
    expect(setup(source)?.body).toContain('33 шт.')
    expect(setup(source)?.body).toContain('прибавляем производительность второго участника')
    expect(setup(source, 1)?.body).toContain('20 шт.')
    source.relations!.pop()
    expect(setup(source)).toBeUndefined()
  })

  it('explains how transferring workers changes equal orders and leaves authored captions available', () => {
    const source = lesson('exercise-team-transfer')
    expect(setup(source)?.body).toContain('число людей × время')
    expect(setup(source)?.body).toContain('прибавляем к вкладу первой бригады и вычитаем')
    source.relations![0].label = 'Compare team contributions'
    expect(setup(source)).toBeUndefined()
  })
})
