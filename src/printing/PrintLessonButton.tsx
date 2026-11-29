import { tr } from '../i18n/messages'
import { useLayoutEffect, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { displayLesson } from '../content/builtinLocale'
import { Icon } from '../app/ui'
import { resolveStatement, type StatementSource } from '../content/statementBindings'
import { catalogVariantSource } from '../variants/catalogVariantStatement'
import { PrintProblemFigures } from './PrintProblemFigures'
import { graphReadingPrintStatement } from './printPremises'
import './sourceLessonPrint.css'

export function PrintLessonButton({ subject, compact = false }: { subject: StatementSource; compact?: boolean }) {
  const [sheet, setSheet] = useState<{
    lesson: StatementSource['lesson']
    paragraphs: string[]
    statement: string
    automaticCondition: boolean
    verifiedStatement?: StatementSource['statement']
    verifiedCatalogId?: string
  }>()
  const label = tr('Печать условия', 'Print problem statement')
  const printing = sheet !== undefined

  useLayoutEffect(() => {
    if (!printing) return
    const finish = () => setSheet(undefined)
    window.addEventListener('afterprint', finish)
    return () => window.removeEventListener('afterprint', finish)
  }, [printing])

  function print() {
    // Preserve every line break while giving the browser paragraph boundaries.
    const resolved = resolveStatement(subject)
    const statement = resolved.text
    const paragraphs = (resolved.mode === 'automatic' ? graphReadingPrintStatement(displayLesson(subject.lesson),statement) : statement)
      .split(/(?<=\n)(?=\r?\n[^\r\n])/u)
    const automaticCondition = resolved.mode === 'automatic'
    const verifiedCatalogId = subject.statement ? catalogVariantSource(subject) : undefined
    const verifiedStatement = subject.statementOverride === undefined ? subject.statement : undefined
    // The browser captures the printable document as soon as print() is called.
    flushSync(() => setSheet({ lesson: displayLesson(subject.lesson), paragraphs, statement, automaticCondition, verifiedStatement, verifiedCatalogId }))
    window.print()
  }

  return <>
    <button type="button" className={`source-print-trigger ${compact ? 'wb-icon' : 'wb-secondary'}`}
      onClick={print} aria-label={label} title={label}>
      <Icon name="print"/>
      {!compact && <span>{label}</span>}
    </button>
    {sheet && createPortal(<article className="source-lesson-print paper-problem">
      <h1>{sheet.lesson.title}</h1>
      {sheet.paragraphs.slice(0, -1).map((paragraph, index) =>
        <p className="source-lesson-print__paragraph" key={index}>{paragraph}</p>)}
      <PrintProblemFigures lesson={sheet.lesson} statement={sheet.statement}
        automaticCondition={sheet.automaticCondition} verifiedStatement={sheet.verifiedStatement}
        verifiedCatalogId={sheet.verifiedCatalogId} drawing lead={
        <p className="source-lesson-print__paragraph">{sheet.paragraphs.at(-1)}</p>
      }/>
    </article>, document.body)}
  </>
}
