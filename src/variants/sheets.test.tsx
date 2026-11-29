import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { documentForIndependentCopy } from '../content/builtinLocale'
import { generateStatement, catalog } from '../content/catalog'
import { builtinDocument } from '../content/taskbookMetadata'
import type { Lesson } from '../domain/model'
import { setAppLocale } from '../i18n/locale'
import { openVariantDocument } from '../library/storage'
import { solve } from '../solver/solve'
import { runVariants } from './engine'
import { VariantCard } from './sheets'

afterEach(() => setAppLocale('ru'))

function card(lesson:Lesson,drawing:boolean) {
  return renderToStaticMarkup(<VariantCard number={3} drawing={drawing} entry={{
    lesson, statement:generateStatement(lesson), answer:'FOR THE KEY ONLY',
  }}/>)
}

describe('printed variant premises', () => {
  it.each(['ru','en'] as const)('prints verified givens from a detached catalog lesson in %s', async locale => {
    setAppLocale(locale)
    const source = builtinDocument(catalog.find(lesson => lesson.id === 'practice-flow-paired-pump-tests')!)
    const request = {kind:'search', count:1} as const
    const initial = await runVariants(source,request)
    expect(initial.added).toHaveLength(1)
    const copy = documentForIndependentCopy({...source,lesson:initial.added[0].lesson})
    const detached = openVariantDocument(copy,copy.lesson)
    const checked = await runVariants(detached,request)
    expect(checked.added).toHaveLength(1)
    const row = checked.added[0]
    const print = (entry: typeof row) => renderToStaticMarkup(<VariantCard number={1} drawing entry={entry}/>)
    expect(row.verifiedStatement).toEqual(detached.statement)
    expect(print(row)).toContain('data-schematic="tank"')

    const edited = structuredClone(detached)
    const extra = ' One pipe changes its rate.'
    edited.statement!.nodes.push({id:'extra',kind:'text',text:extra})
    expect((await runVariants(edited,request)).status).toBe('unavailable')
    expect(print({...row,statement:row.statement + extra})).not.toContain('data-schematic')

    const editedScene = structuredClone(detached)
    editedScene.lesson.scene.actors[0].stages[0].rate = '1'
    expect((await runVariants(editedScene,request)).status).toBe('unavailable')
  })

  it('keeps a graphical motion law and its labelled exact vertices without optional drawing', () => {
    const lesson = catalog.find(entry => entry.id === 'road-graph-cyclist')!
    const html = card(lesson,false)
    expect(html).toContain('Координата x, км')
    expect(html).not.toContain('(30 мин, −1 км)')
    expect(html).toContain('aria-description="Вершины')
    expect(html).not.toContain('paper-graph-vertices')
    expect(html).toContain('paper-graph-zero')
    const authored = renderToStaticMarkup(<VariantCard number={1} drawing={false} entry={{lesson,statement:'Изучите график.',answer:'18 км/ч'}}/>)
    expect(authored).toContain('>30</text>')
    expect(authored).toContain('(30; -1)')
    const linked = renderToStaticMarkup(<VariantCard number={1} drawing={false} entry={{
      lesson,statement:generateStatement(lesson),authoredStatement:true,answer:'18 км/ч',
    }}/>)
    expect(linked).toContain('(30 мин, −1 км)')
    expect(html).toContain('Время t, мин')
    expect(html).not.toContain('FOR THE KEY ONLY')
    expect(html).not.toContain('problem-schematic')
    expect(card(lesson,true)).not.toContain('data-schematic')
    expect(card(lesson,true)).toContain('paper-graph-plot')
    expect(html.replace(/<[^>]*>/gu,'')).not.toContain('18 км/ч')
  })

  it('provides separate time and coordinate writing fields when the solver proves both', () => {
    const lesson = catalog.find(entry => entry.id === 'cyclist-pursuit')!
    const solution = solve(lesson)
    const html = renderToStaticMarkup(<VariantCard number={1} drawing={false} entry={{
      lesson, statement:generateStatement(lesson), answer:solution.answer, solution,
    }}/>)
    expect(html).toContain('От старта первого до встречи <span></span> мин')
    expect(html).toContain('Координата встречи <span></span> км')
    const authored = renderToStaticMarkup(<VariantCard number={1} drawing={false} entry={{
      lesson, statement:'Найдите момент встречи по общей шкале времени.', answer:solution.answer, solution,
    }}/>)
    expect(authored).toContain('Время встречи <span></span> мин')
    expect(html).not.toContain(solution.answer)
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
