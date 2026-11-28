import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Lesson } from '../domain/model'
import { CardFigures } from './sheetsFigures'
import { paginateVariants } from './sheetsLayout'
import './sheets.css'

export interface SheetEntry {
  lesson: Lesson
  statement: string
  answer: string
  approximation?: string
}

interface SheetSettings {
  perPage: 2|4
  drawing: boolean
  nameLine: boolean
  print: 'cards'|'answers'|'both'
  decimals: boolean
}

export function VariantCard({entry,number,drawing,nameLine = false}:{
  entry:SheetEntry; number:number; drawing:boolean; nameLine?:boolean
}) {
  return <article className="variant-card" data-variant={number}>
    <header><h3>Вариант {number}</h3>
      {nameLine && <p className="variant-name">Фамилия, имя <span/></p>}
    </header>
    <p className="variant-statement">{entry.statement}</p>
    <CardFigures lesson={entry.lesson} drawing={drawing}/>
  </article>
}

function AnswerKey({entries,decimals}:{entries:readonly SheetEntry[]; decimals:boolean}) {
  return <section className="variant-answer-key">
    <h2>Ответы для учителя</h2>
    <p>{entries[0].lesson.title}</p>
    <table><thead><tr><th scope="col">Вариант</th><th scope="col">Точный ответ</th></tr></thead>
      <tbody>{entries.map((entry,i) => <tr key={i}><th scope="row">{i+1}</th><td>{entry.answer}
        {decimals && entry.approximation && <span className="variant-approximation">≈ {entry.approximation}</span>}
      </td></tr>)}</tbody>
    </table>
  </section>
}

export function VariantSheets({entries,plan,settings,preview}:{
  entries:readonly SheetEntry[]; plan:readonly number[]; settings:SheetSettings; preview:boolean
}) {
  const source = useRef<HTMLDivElement>(null)
  const print = useRef<HTMLDivElement>(null)
  const screen = useRef<HTMLDivElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const [scale,setScale] = useState(1)
  const {perPage,drawing,nameLine,print:mode,decimals} = settings
  useLayoutEffect(() => {
    const sourceNode = source.current, printNode = print.current
    if (!sourceNode || !printNode) return
    let active = true
    const layout = () => {
      if (!active) return
      paginateVariants(printNode,sourceNode,plan,perPage)
      screen.current?.replaceChildren(...[...printNode.children].map(page => page.cloneNode(true)))
    }
    layout()
    void document.fonts?.ready.then(layout)
    document.fonts?.addEventListener('loadingdone',layout)
    return () => {
      active = false
      document.fonts?.removeEventListener('loadingdone',layout)
    }
  },[entries,plan,perPage,drawing,nameLine,mode,decimals,preview])
  useLayoutEffect(() => {
    const node = viewport.current
    if (!node) return
    const fit = () => {
      const paperWidth = 210 * 96 / 25.4
      const inset = 24
      if (node.clientWidth > 0) setScale(Math.min(1,(node.clientWidth-inset)/paperWidth))
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(node)
    return () => observer.disconnect()
  },[preview,entries.length])
  if (!entries.length) return null
  return <>
    {createPortal(<>
      <div ref={source} hidden className="variant-sheet-source">
        {mode !== 'answers' && entries.map((entry,i) => <VariantCard key={i} {...{entry,drawing,nameLine}} number={i+1}/>)}
        {mode !== 'cards' && <AnswerKey {...{entries,decimals}}/>}
      </div>
      <div ref={print} className="variant-print-root"/>
    </>,document.body)}
    {preview && <div ref={viewport} className="variant-sheet-preview" role="region" aria-label="Предварительный просмотр листов A4">
      <div ref={screen} className="variant-preview-pages" style={{zoom:scale}}/>
    </div>}
  </>
}
