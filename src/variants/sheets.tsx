import { tr } from '../i18n/messages'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Lesson } from '../domain/model'
import { displayQuantityUnit } from '../domain/units'
import { displayLesson } from '../content/builtinLocale'
import type { LinkedStatement } from '../content/statementBindings'
import type { Solution } from '../solver/solve'
import { automaticCatalogVariantSource } from '../printing/automaticCatalogVariantSource'
import { PrintProblemFigures } from '../printing/PrintProblemFigures'
import { graphReadingPrintStatement, printRiverCoordinateOrigin, readPrintPremises } from '../printing/printPremises'
import { paginateVariants } from './sheetsLayout'
import './sheets.css'

export interface SheetEntry {
  lesson: Lesson
  statement: string
  authoredStatement?: boolean
  verifiedStatement?: LinkedStatement
  verifiedCatalogId?: string
  answer: string
  solution?: Solution
  approximation?: string
}

interface SheetSettings {
  instruction?: string
  perPage: 2|4
  drawing: boolean
  nameLine: boolean
  print: 'cards'|'answers'|'both'
  decimals: boolean
}

function cardTitle(title:string) {
  if (title.length <= 140) return title
  const characters = Array.from(title)
  return characters.slice(0,104).join('').trimEnd() + '… ' + characters.slice(-30).join('').trimStart()
}

export function VariantCard({entry,number,drawing,nameLine = false,instruction}:{
  entry:SheetEntry; number:number; drawing:boolean; nameLine?:boolean; instruction?:string
}) {
  const lesson = displayLesson(entry.lesson)
  const statement = entry.authoredStatement ? entry.statement : graphReadingPrintStatement(lesson,entry.statement)
  const meetingPair = lesson.question.kind === 'catch' && !lesson.question.answerQuantity &&
    entry.solution?.answerKey?.includes(',')
  const verifiedCatalogId = entry.verifiedCatalogId ??
    (!entry.authoredStatement && !entry.verifiedStatement && (drawing || meetingPair)
      ? automaticCatalogVariantSource(lesson,entry.statement) : undefined)
  const timeFromFirstStart = meetingPair && (verifiedCatalogId ?? lesson.id) === 'cyclist-pursuit' &&
    readPrintPremises(lesson,entry.statement,entry.verifiedStatement,verifiedCatalogId)?.catalogId === 'cyclist-pursuit'
  return <article className="variant-card paper-problem" data-variant={number}>
    <header>
      <h3>{tr('Вариант', 'Variant')} {number}</h3>
      {nameLine && <p className="variant-name">{tr('Фамилия, имя', 'Name')} <span/></p>}
      <p className="variant-card-title">{cardTitle(lesson.title)}</p>
    </header>
    {instruction && <p className="variant-instruction">{instruction}</p>}
    <p className="variant-statement">{statement.split(/(?<![\p{L}\p{N}])([\p{L}°%]{1,12}\.?\/[\p{L}]{1,8})(?!\p{L})/u)
      .map((part,index) => index % 2 ? <span className="variant-unit" key={index}>{part}</span> : part)}</p>
    <PrintProblemFigures lesson={lesson} statement={entry.statement} verifiedStatement={entry.verifiedStatement}
      verifiedCatalogId={verifiedCatalogId} drawing={drawing}/>
    {meetingPair ? <div className="paper-answer-line paper-answer-line--compound">
      <div>{timeFromFirstStart
        ? tr('От старта первого до встречи','Time from the first start to the meeting')
        : tr('Время встречи','Meeting time')} <span/> {displayQuantityUnit('min')}</div>
      <div>{tr('Координата встречи','Meeting coordinate')} <span/> {displayQuantityUnit(lesson.scene.unit)}</div>
    </div> : <p className="paper-answer-line">{tr('Ответ', 'Answer')} <span/></p>}
  </article>
}

function AnswerKey({entries,decimals}:{entries:readonly SheetEntry[]; decimals:boolean}) {
  const title = displayLesson(entries[0].lesson).title
  const originOf = (entry: SheetEntry) => printRiverCoordinateOrigin(entry.lesson,entry.statement,entry.verifiedStatement)
  const origin = originOf(entries[0])
  const heading = origin && entries.slice(1).every(entry => originOf(entry) === origin)
    ? tr('Координата от {{0}}','Coordinate from {{0}}',origin) : tr('Точный ответ', 'Exact answer')
  return <section className="variant-answer-key" data-short-title={cardTitle(title)}>
    <h2>{tr('Ответы для учителя', 'Teacher answer key')}</h2>
    <p>{title}</p>
    <table><thead><tr><th scope="col">{tr('Вариант', 'Variant')}</th><th scope="col">{heading}</th></tr></thead>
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
  const [pageCount,setPageCount] = useState(0)
  const [zoomMode,setZoomMode] = useState('page')
  const [scrollsSideways,setScrollsSideways] = useState(false)
  const scrollHint = useId()
  const {perPage,drawing,nameLine,print:mode,decimals,instruction} = settings
  useLayoutEffect(() => {
    const sourceNode = source.current, printNode = print.current
    if (!sourceNode || !printNode) return
    let active = true
    const layout = () => {
      if (!active) return
      paginateVariants(printNode,sourceNode,plan,perPage)
      setPageCount(printNode.childElementCount)
      screen.current?.replaceChildren(...[...printNode.children].map(page => page.cloneNode(true)))
    }
    layout()
    viewport.current?.scrollTo(0,0)
    void document.fonts?.ready.then(layout)
    document.fonts?.addEventListener('loadingdone',layout)
    return () => {
      active = false
      document.fonts?.removeEventListener('loadingdone',layout)
    }
  },[entries,plan,perPage,drawing,nameLine,mode,decimals,instruction,preview])
  useLayoutEffect(() => {
    const node = viewport.current
    if (!node) return
    const body = node.closest<HTMLElement>('.cv-body')
    const fit = () => {
      const paperWidth = 210 * 96 / 25.4
      const paperHeight = 297 * 96 / 25.4
      const rect = node.getBoundingClientRect()
      const viewportBottom = Math.min(window.innerHeight,body?.getBoundingClientRect().bottom ?? window.innerHeight)
      // Account for the dialog footer, controls, borders and both paper margins.
      const styles = getComputedStyle(node)
      const maxHeight = parseFloat(styles.maxHeight)
      // Expanded phone settings scroll with the dialog. Fit the paper to its
      // own pane instead of shrinking it into the space below the settings.
      const optionsScroll = styles.getPropertyValue('--cv-print-options-scroll').trim() === '1'
      const height = Math.max(1,(optionsScroll ? maxHeight : Math.min(maxHeight,viewportBottom - rect.top)) - 28)
      const width = node.clientWidth - 24
      if (width > 0) {
        setScale(zoomMode === 'actual' ? 1 : Math.min(1,width/paperWidth,zoomMode === 'page' ? height/paperHeight : 1))
        setScrollsSideways(zoomMode === 'actual' && node.clientWidth < paperWidth)
      }
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(node)
    if (body) observer.observe(body)
    const controls = body?.querySelector('.cv-print-controls')
    if (controls) observer.observe(controls)
    const toolbar = node.previousElementSibling
    if (toolbar) observer.observe(toolbar)
    window.addEventListener('resize',fit)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize',fit)
    }
  },[preview,entries.length,zoomMode])
  if (!entries.length) return null
  return <>
    {createPortal(<>
      <div ref={source} hidden className="variant-sheet-source">
        {mode !== 'answers' && entries.map((entry,i) => <VariantCard key={i} {...{entry,drawing,nameLine,instruction}} number={i+1}/>)}
        {mode !== 'cards' && <AnswerKey {...{entries,decimals}}/>}
      </div>
      <div ref={print} className="variant-print-root"/>
    </>,document.body)}
    {preview && <section role="region" aria-label={tr('Предпросмотр печати на A4', 'A4 print preview')}>
      <div className="variant-preview-toolbar"><span>{tr('Листов A4 — {{0}}', 'A4 sheets — {{0}}', pageCount)}</span>
      <label className="variant-preview-scale">{tr('Масштаб просмотра', 'Preview zoom')}
        <select value={zoomMode} onChange={event => setZoomMode(event.target.value)}>
          <option value="page">{tr('Лист целиком', 'Whole page')}</option><option value="width">{tr('По ширине', 'Fit width')}</option><option value="actual">100 %</option>
        </select>
      </label></div>
      {scrollsSideways && <p className="variant-preview-hint" id={scrollHint}>{tr('Прокрутите влево или вправо, чтобы увидеть лист целиком.', 'Scroll left or right to see the rest of the page.')}</p>}
      <div ref={viewport} className="variant-sheet-preview" role="group" aria-label={tr('Листы A4', 'A4 sheets')}
        aria-describedby={scrollsSideways ? scrollHint : undefined} tabIndex={0}>
        <div ref={screen} className="variant-preview-pages" style={{zoom:scale}}/>
      </div>
    </section>}
  </>
}
