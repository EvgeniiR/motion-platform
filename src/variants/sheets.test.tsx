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
    expect(html).not.toContain('paper-graph-vertices')
    const authored = renderToStaticMarkup(<VariantCard number={1} drawing={false} entry={{lesson,statement:'Изучите график.',answer:'18 км/ч'}}/>)
    expect(authored).toContain('>30</text>')
    expect(authored).toContain('>-1</text>')
    expect(html).toContain('Время t, мин')
    expect(html).not.toContain('FOR THE KEY ONLY')
    expect(html).not.toContain('problem-schematic')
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
  it('lists all exact vertices when fine differences are too close for separate ticks', () => {
    const lesson = structuredClone(catalog.find(entry => entry.id === 'road-graph-cyclist')!)
    const graphStages = lesson.scene.actors[0].stages.filter(stage => stage.graph)
    graphStages[1].graph!.to = '500001/100000'
    graphStages[2].graph!.from = '500001/100000'
    const html = card(lesson,false)
    expect(html).toContain('paper-graph-vertices')
    expect(html).toContain('(0; 2), (10; 5), (20; 500001/100000), (30; -1)')
  })
})
