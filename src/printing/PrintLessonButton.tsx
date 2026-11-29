import { useLayoutEffect, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { resolveStatement, type StatementSource } from '../content/statementBindings'
import { GivenMotionFigures } from '../graphAuthoring/GivenMotionFigures'
import './sourceLessonPrint.css'

export function PrintLessonButton({ subject }: { subject: StatementSource }) {
  const [sheet, setSheet] = useState<{ lesson: StatementSource['lesson']; paragraphs: string[] }>()
  const printing = sheet !== undefined

  useLayoutEffect(() => {
    if (!printing) return
    const finish = () => setSheet(undefined)
    window.addEventListener('afterprint', finish)
    return () => window.removeEventListener('afterprint', finish)
  }, [printing])

  function print() {
    // Preserve every line break while giving the browser paragraph boundaries.
    const paragraphs = resolveStatement(subject).text.split(/(?<=\n)(?=\r?\n[^\r\n])/u)
    // The browser captures the printable document as soon as print() is called.
    flushSync(() => setSheet({ lesson: subject.lesson, paragraphs }))
    window.print()
  }

  return <>
    <button type="button" className="wb-secondary" onClick={print}>Печать условия</button>
    {sheet && createPortal(<article className="source-lesson-print">
      <h1>{sheet.lesson.title}</h1>
      <div className="source-lesson-print__statement">
        {sheet.paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
      </div>
      <GivenMotionFigures lesson={sheet.lesson} paper/>
    </article>, document.body)}
  </>
}
