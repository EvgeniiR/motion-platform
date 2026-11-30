import { describe, expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import { readPrintPremises } from '../printing/printPremises'
import { runVariants } from '../variants/engine'
import { catalog } from './catalog'
import { generatedStatementNodes, generateStatement } from './statement'
import { resolveStatement } from './statementBindings'
import { withFirstSceneStoryWording } from './statementWording'
import { builtinDocument } from './taskbookMetadata'

function example(id: string) {
  return structuredClone(catalog.find(lesson => lesson.id === id)!)
}

const comparisons = catalog.filter(lesson =>
  /^ege-road-(?:equal-arrival|time-gap|recover-delay)-/u.test(lesson.id) || lesson.id === 'fipi-mr2026-profile-10.5')

describe('same-route arrival conditions', () => {
  it.each(comparisons.map(lesson => [lesson.id] as const))('states the measured givens and preserves linked catalog wording in %s', id => {
    const lesson = example(id)
    const doc = builtinDocument(lesson)
    for (const locale of ['ru','en'] as const) withAppLocale(locale, () => {
      const text = generateStatement(lesson)
      expect(text).not.toMatch(/Координата отметки|Landmark .* is at/u)
      expect(text).not.toMatch(/По условию|We are given/u)
      const statement = {version:1 as const, nodes:generatedStatementNodes(lesson)}
      expect(resolveStatement({lesson,statement})).toMatchObject({text,missing:0,unknown:0})
      expect(resolveStatement(doc)).toEqual(withFirstSceneStoryWording(() => resolveStatement(doc)))
    })
  })

  it.each([
    ['ege-road-equal-arrival-02','firstSegmentDistance',{'parameter:firstSegmentSpeed':'72','parameter:secondSpeedAdvantage':'48'},'96'],
    ['ege-road-time-gap-03','timeDifferenceHours',{'parameter:distance':'165'},'66'],
    ['ege-road-recover-delay-01','delayMinutes',{'parameter:delayMinutes':'20'},'54'],
  ] as const)('keeps the givens printable and checks a numerical variant of editable %s', async (id,paramId,values,answer) => {
    const lesson = example(id)
    lesson.id = 'teacher-' + id
    const text = generateStatement(lesson)
    const sources = readPrintPremises(lesson,text)!
    expect(sources.has({kind:'parameter',paramId,field:'value'})).toBe(true)
    const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
    const variants = await runVariants({lesson,statement},{kind:'teacher',values})
    expect(variants.status,variants.message).toBe('ok')
    expect(variants.added[0]?.solution.answerKey).toBe(answer)
    expect(variants.added[0].statement).toBe(generateStatement(variants.added[0].lesson))
  })

  it('explains simultaneous arrival with two speed stages, leaving the unknown and labelled premises live', () => {
    const lesson = example('ege-road-equal-arrival-02')
    lesson.id = 'teacher-equal-arrival'
    lesson.scene.actors[0].name = 'Аня'
    lesson.parameters.find(p => p.id === 'constantSpeed')!.label = 'v'
    const speed = lesson.parameters.find(p => p.id === 'constantSpeed')!
    Object.defineProperty(speed,'value',{get() {throw new Error('Read the illustrative speed')}})
    speed.domain!.max = '90'
    lesson.relations![0].label = 'Уточнение учителя.'
    const text = generateStatement(lesson)
    expect(text).toContain('Аня сохраняет постоянную скорость')
    expect(text).toContain('Оба приезжают к пункту «Финиш» одновременно.')
    expect(text).toContain('v — скорость, с которой едет Аня.')
    expect(text).toContain('v ≤ 90 км/ч')
    expect(text).toContain('Уточнение учителя.')

    const statement = {version:1 as const,nodes:generatedStatementNodes(lesson)}
    lesson.scene.actors[0].name = 'Вера'
    lesson.scene.landmarks.find(mark => mark.id === 'finish')!.label = 'Станция'
    lesson.parameters.find(p => p.id === 'secondSpeedAdvantage')!.value = '30'
    const edited = resolveStatement({lesson,statement}).text
    expect(edited).toContain('Вера сохраняет постоянную скорость')
    expect(edited).toContain('на 30 км/ч быстрее')
    expect(edited).toContain('к пункту «Станция»')
  })

  it('distinguishes time saved on an independent trip from an earlier arrival on a shared clock', () => {
    const lesson = example('ege-road-time-gap-03')
    let text = generateStatement(lesson)
    expect(text).toContain('одновременно выезжают')
    expect(text).toContain('на 0,5 ч раньше')
    lesson.scene.actors[0].trialId = 'Опыт А'
    lesson.scene.actors[1].trialId = 'Опыт Б'
    text = generateStatement(lesson)
    expect(text).toContain('на 0,5 ч меньше времени')
    expect(text).toContain('Время каждого заезда отсчитывается от его старта.')
    expect(text).not.toContain('одновременно выезжают')
    expect(text).not.toContain('Время в каждом опыте отсчитывают заново')

    const schedule = example('ege-road-recover-delay-01')
    expect(generateStatement(schedule)).toContain('Моменты обоих прибытий отсчитывают от планового времени выезда.')
    expect(generateStatement(schedule)).not.toContain('Время в каждом опыте отсчитывают заново')
  })

  it('falls back if an equality uses a different source or if a delayed start is too late', () => {
    const lesson = example('ege-road-time-gap-01')
    const distance = lesson.parameters.find(p => p.id === 'distance')!
    lesson.parameters.push({...distance,id:'other-span',label:'Другая длина'})
    const comparison = lesson.relations![0]
    if (typeof comparison.left !== 'object' || !('op' in comparison.left) ||
        typeof comparison.left.left !== 'object' || !('op' in comparison.left.left)) throw new Error('Expected two duration terms')
    comparison.left.left.left = {param:'other-span'}
    expect(generateStatement(lesson)).toContain('По условию')
    expect(generateStatement(lesson)).not.toContain('Каждый проезжает')

    const schedule = example('ege-road-recover-delay-01')
    schedule.parameters.find(p => p.id === 'delayMinutes')!.value = '65'
    expect(generateStatement(schedule)).toContain('65 мин')
    expect(generateStatement(schedule)).not.toContain('Моменты обоих прибытий')
  })
})
