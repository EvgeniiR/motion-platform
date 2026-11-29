import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { displayLesson } from '../content/builtinLocale'
import { catalog } from '../content/catalog'
import { resolveStatement } from '../content/statementBindings'
import { builtinDocument } from '../content/taskbookMetadata'
import { withAppLocale, type AppLocale } from '../i18n/locale'
import { varyLesson } from '../variants/sources'
import { readPrintPremises } from './printPremises'
import { RailTeachingDiagram } from './RailTeachingDiagram'

const rail = catalog.filter(lesson => lesson.scene.environment === 'rail')

function render(id: string, language: AppLocale = 'ru', values?: Record<string,string>, mutate?: (lesson: typeof rail[number]) => void) {
  return withAppLocale(language, () => {
    const original = rail.find(lesson => lesson.id === id)!
    const lesson = displayLesson(values ? varyLesson(original,values) : structuredClone(original))
    const {statement} = builtinDocument(lesson)
    const condition = resolveStatement({lesson,statement}).text
    mutate?.(lesson)
    const premises = readPrintPremises(lesson,condition,statement)
    if (!premises) return ''
    return renderToStaticMarkup(<RailTeachingDiagram {...{lesson,language,premises}}/>)
  })
}

describe('rail worksheet teaching diagrams', () => {
  it.each(rail.map(({id}) => id))('%s has a meaningful figure in both languages', id => {
    for (const language of ['ru','en'] as const) {
      const markup = render(id,language)
      expect(markup,id + ' ' + language).toContain('data-rail-diagram=')
      expect(markup).toContain(language === 'ru' ? 'без масштаба' : 'not to scale')
      expect(markup).toContain('role="img"')
    }
  })

  it('reuses the pole or section boundaries without printing a derived length or time', () => {
    const pole = render('exercise-train-pole','en')
    expect(pole).toContain('36 s')
    expect(pole).not.toContain('800 m')
    expect(pole.match(/data-at="180"/gu)).toHaveLength(2)
    const bridge = render('train-bridge','en')
    expect(bridge).toContain('540 m')
    expect(bridge).not.toContain('72 s')
    expect(bridge).toContain('data-contact="front-entry" data-at="127"')
    expect(bridge).toContain('data-contact="rear-clearance" data-at="233"')
  })

  it('switches coincident ends using the motion directions and shows only given lengths', () => {
    const oncoming = render('exercise-train-crossing','en')
    expect(oncoming).toContain('Fronts align')
    expect(oncoming).toContain('Rears align')
    expect(oncoming).toContain('length 700 m')
    expect(oncoming).not.toContain('300 m')
    expect(oncoming).toMatch(/data-left="109" data-right="180" data-heading="1"/u)
    expect(oncoming).toMatch(/data-left="180" data-right="251" data-heading="-1"/u)
    const overtaking = render('exercise-train-overtake','en')
    expect(overtaking).toContain('Faster train reaches the rear')
    expect(overtaking).toContain('Faster train’s rear clears the front')
    expect(overtaking).not.toContain('data-heading="-1"')
  })

  it('keeps the route midpoint and printed duration facts while values vary', () => {
    const midpoint = render('practice-route-rail-midpoint','ru',{'parameter:distance':'120'})
    expect(midpoint).toContain('120 км')
    expect(midpoint).toContain('Место встречи')
    expect(midpoint).not.toContain('60 км/ч')
    const timed = render('exercise-train-times','en',{'parameter:gap':'3'})
    expect(timed).toContain('Travel time')
    expect(timed).toContain('3 h')
  })

  it('suppresses a catalog contact model after a relevant scene edit', () => {
    expect(render('exercise-train-crossing','en',undefined,lesson => {
      lesson.scene.actors[1].initial = '0'
    })).toBe('')
  })
})
