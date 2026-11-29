import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { displayLesson } from '../content/builtinLocale'
import { catalog } from '../content/catalog'
import { resolveStatement } from '../content/statementBindings'
import { builtinDocument } from '../content/taskbookMetadata'
import { validateLesson } from '../domain/validation'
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
    expect(pole.match(/data-contact="[^"]+" data-at="180"/gu)).toHaveLength(2)
    const bridge = render('train-bridge','en')
    expect(bridge).toContain('540 m')
    expect(bridge).not.toContain('72 s')
    expect(pole).not.toContain('data-front-travel')
    expect(bridge).toContain('<strong>540 m</strong><span>Section length</span>')
    expect(bridge).toContain('<strong>180 m</strong><span>Train length</span>')
    expect(bridge).toContain('data-contact="front-entry" data-at="127"')
    expect(bridge).toContain('data-contact="rear-clearance" data-at="233"')
  })

  it('shows only the relevant train ends for the same tunnel at different stated speeds', () => {
    for (const speed of ['72','108']) {
      const tunnel = render('ege-rail-passage-05','en',{'parameter:speed':speed,'parameter:lengthObstruction':'525'})
      expect(tunnel).toContain('525 m')
      expect(tunnel).toContain('data-train-end="front" data-at="127"')
      expect(tunnel).toContain('data-train-end="rear" data-at="233"')
      expect(tunnel).not.toContain('data-left=')
      expect(tunnel).not.toContain('945 m')
      expect(tunnel).toContain('Distance travelled by the front')
      expect(tunnel).toContain('<strong>525 m</strong><span>Section length</span>')
      expect(tunnel).toContain('<strong>? m</strong><span>Train length</span>')
      expect(tunnel).toContain('Only the train ends at the marks are shown.')
    }
  })

  it.each([
    ['ru','12','Первые 30 с — 24 км/ч, затем — 12 км/ч'],
    ['ru','6','Первые 30 с — 24 км/ч, затем — 6 км/ч'],
    ['en','6','First 30 s at 24 km/h, then 6 km/h'],
  ] as const)('separates the timed speed schedule from the approach in %s at %s', (language,reduced,caption) => {
    const markup = render('train-pole-slowdown',language,{'parameter:reduced-speed':reduced})
    const schedule = markup.slice(markup.lastIndexOf('</svg>')).replaceAll('\u00a0',' ')
    expect(schedule).toContain(caption)
    expect(markup.match(/<svg[\s\S]*?<\/svg>/gu)?.join('')).not.toMatch(/30 (?:с|s)|24 (?:км\/ч|km\/h)/u)
    expect(markup).toContain(language === 'ru' ? 'До столба в начале · 180 м' : 'Initial distance to the pole · 180 m')
  })

  it('draws the right-hand entrance for an authored westbound bridge passage', () => withAppLocale('en', () => {
    const lesson = displayLesson(structuredClone(rail.find(item => item.id === 'train-bridge')!))
    lesson.parameters.find(parameter => parameter.id === 'train-speed')!.value = '-36'
    lesson.scene.actors[0].initial = '720'
    lesson.question = {kind:'trainPassage',actorId:'train',entryMarkId:'exit',exitMarkId:'entry'}
    expect(() => validateLesson(lesson)).not.toThrow()
    const premises = readPrintPremises(lesson,resolveStatement({lesson}).text)!
    const bridge = renderToStaticMarkup(<RailTeachingDiagram lesson={lesson} language="en" premises={premises}/>)
    expect(bridge).toContain('Bridge length</dt><dd>540 m')
    expect(bridge).toContain('data-contact="front-entry" data-at="233"')
    expect(bridge).toContain('data-contact="rear-clearance" data-at="127"')
  }))

  it('uses verified obstruction names when the scenery artwork has changed', () => {
    const pole = render('exercise-train-pole','en',undefined,lesson => {
      lesson.scene.landmarks[0].artwork = 'tunnel'
    })
    expect(pole).toContain('data-track-drawing="pole"')
    expect(pole).toContain('Pole')
    expect(pole).not.toContain('Tunnel')
  })

  it('switches coincident ends using the motion directions and shows only given lengths', () => {
    const oncoming = render('exercise-train-crossing','en')
    expect(oncoming).toContain('Fronts align')
    expect(oncoming).toContain('Rears align')
    const snapshots = oncoming.match(/<svg[\s\S]*?<\/svg>/gu)!
    expect(snapshots).toHaveLength(2)
    expect(snapshots[0]).toContain('data-contact="first-contact"')
    expect(snapshots[0]).not.toContain('last-contact')
    expect(snapshots[1]).toContain('data-contact="last-contact"')
    expect(snapshots[1]).not.toContain('first-contact')
    expect(oncoming).toContain('Each snapshot has its own reference point.')
    expect(oncoming).toContain('data-rear-gap="combined-lengths"><span>Between the rears</span>')
    expect(oncoming).toContain('<span aria-label="Length of Train 1">? m</span> + <span aria-label="Length of Train 2">700 m</span>')
    expect(oncoming).toContain('data-rear-gap="closed"><span>Between the rears</span><strong>0 m</strong>')
    expect(oncoming).toContain('length 700 m')
    expect(oncoming).not.toContain('300 m')
    expect(snapshots[0]).toContain('data-train-end="front" data-at="90" data-heading="1"')
    expect(snapshots[1]).toContain('data-train-end="rear" data-at="90" data-heading="1"')
    expect(oncoming).toMatch(/data-left="90" data-right="135" data-heading="-1"/u)
    const overtaking = render('exercise-train-overtake','en')
    expect(overtaking).toContain('Faster train’s front at the slower train’s rear')
    expect(overtaking).toContain('Faster train’s rear at the slower train’s front')
    expect(overtaking).not.toContain('data-heading="-1"')
    expect(overtaking).not.toContain('data-rear-gap')
    const pole = render('exercise-train-pole','en')
    expect(pole).not.toContain('Each snapshot has its own reference point.')
  })

  it('keeps the route midpoint and printed duration facts while values vary', () => {
    const midpoint = render('practice-route-rail-midpoint','ru',{'parameter:distance':'120'})
    expect(midpoint).toContain('120 км')
    expect(midpoint).toContain('Место встречи')
    expect(midpoint).toContain('Еловой · отправился позже')
    expect(midpoint).toContain('Еловой · быстрее')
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
