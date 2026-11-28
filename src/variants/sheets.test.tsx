import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { generateStatement, catalog } from '../content/catalog'
import type { Lesson } from '../domain/model'
import { VariantCard } from './sheets'

function card(lesson:Lesson,drawing:boolean) {
  return renderToStaticMarkup(<VariantCard number={3} drawing={drawing} entry={{
    lesson, statement:generateStatement(lesson), answer:'FOR THE KEY ONLY',
  }}/>)
}

describe('printed variant premises', () => {
  it('keeps a graphical motion law and its labelled exact vertices without optional drawing', () => {
    const lesson = catalog.find(entry => entry.id === 'road-graph-cyclist')!
    const html = card(lesson,false)
    expect(html).toContain('Координата x, км')
    expect(html).toContain('(30 мин, −1 км)')
    expect(html).not.toContain('variant-vertices')
    const authored = renderToStaticMarkup(<VariantCard number={1} drawing={false} entry={{lesson,statement:'Изучите график.',answer:'18 км/ч'}}/>)
    expect(authored).toContain('(0; 2), (10; 5), (20; 5), (30; -1)')
    expect(html).toContain('Время t, мин')
    expect(html).not.toContain('FOR THE KEY ONLY')
    expect(html).not.toContain('variant-premises')
    expect(html.replace(/<[^>]*>/gu,'')).not.toContain('18 км/ч')
  })
  it('prints the same condition when only unknown sample values or the animation horizon change', () => {
    for (const original of catalog) {
      const changed = structuredClone(original)
      for (const parameter of changed.parameters) if (!parameter.given) parameter.value = '987654321'
      changed.scene.duration = '987654321'
      expect(card(changed,true),original.id).toBe(card(original,true))
    }
  })
  it('preserves measured runs without printing inferred solo times', () => {
    const lesson = catalog.find(entry => entry.id === 'tank-compared-inlets')!
    const html = card(lesson,true)
    expect(html).toContain('Время в опытах')
    expect(html).toContain('Северная')
    expect(html).toContain('0,8 ч')
    expect(html).toContain('Вместе')
    expect(html).toContain('30 мин')
    expect(html).not.toContain('80 мин')
  })
  it('identifies the author’s barge and shows clock hands at the given starting time', () => {
    const river = structuredClone(catalog.find(entry => entry.id === 'river-current-from-return')!)
    river.scene.actors[0].vessel = 'barge'
    expect(card(river,true)).toContain('data-figure="barge"')
    expect(card(catalog.find(entry => entry.id === 'clock-hands')!,true)).toContain('Начало отсчёта 3:00')
  })
})
