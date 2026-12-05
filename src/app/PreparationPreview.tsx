import { tr } from '../i18n/messages'
import { useRef, useState } from 'react'
import { generateStatementQuestion } from '../content/statement'
import { resolveStatement, type StatementSource } from '../content/statementBindings'
import type { Lesson } from '../domain/model'
import { Contradiction, project } from '../solver/facts'
import { reduceGivens } from '../solver/relations'
import { DomainError, validateLesson } from '../domain/validation'
import { errorDestination, fieldErrorSummary, type Destination } from './authoringNavigation'
import { InlineQuantities } from './InlineQuantities'
import { questionPrerequisiteForError } from './questionPrerequisites'

type AuthoredStatement = Omit<StatementSource, 'lesson'>

export function PreparationPreview({draft, authored, locate, navigate}: {
  draft: Lesson; authored?: AuthoredStatement; locate?: (error: DomainError) => void
  navigate?: (destination: Destination) => void
}) {
  const [showGenerated, setShowGenerated] = useState(false)
  const panel = useRef<HTMLElement>(null)
  const hasAuthored = authored?.statement !== undefined || authored?.statementOverride !== undefined
  const readingAuthored = hasAuthored && !showGenerated
  let paragraphs: string[] = []
  let question = ''
  let missing = 0
  let incomplete = false
  let incompleteError: DomainError | undefined
  let contradiction = ''
  try {
    validateLesson(draft)
    const result = resolveStatement(readingAuthored ? {...authored, lesson:draft} : {lesson:draft})
    missing = result.missing
    if (!readingAuthored) question = generateStatementQuestion(draft)
    const text = question && result.text.endsWith(question) ? result.text.slice(0, -question.length) : result.text
    paragraphs = readingAuthored ? [text] : text.trim().split(/\n\n/).filter(Boolean)
    if (draft.relations?.length) {
      try { reduceGivens(project(draft)) }
      catch (error) {
        if (error instanceof Contradiction) contradiction = error.message
      }
    }
  } catch (error) {
    incomplete = true
    if (error instanceof DomainError) incompleteError = error
  }
  const prerequisite = incompleteError && questionPrerequisiteForError(draft, incompleteError)
  const errorToLocate = incompleteError && errorDestination(incompleteError,draft) ? incompleteError : undefined
  function switchPreview(generated: boolean) {
    if (generated === showGenerated) return
    setShowGenerated(generated)
    panel.current?.scrollIntoView({block:'start'})
  }
  return <section className="aw-preview" ref={panel} aria-label={tr('Предпросмотр условия', 'Statement preview')}>
    {hasAuthored ? <div className="aw-preview-mode"><div className="aw-switch" role="group" aria-label={tr('Версия условия', 'Statement version')}>
      <button type="button" aria-pressed={!showGenerated} onClick={() => switchPreview(false)}>{tr('Авторское условие', 'Written statement')}</button>
      <button type="button" aria-pressed={showGenerated} onClick={() => switchPreview(true)}>{tr('По данным сцены', 'From scene settings')}</button>
    </div></div> : <h3>{tr('Условие по данным сцены', 'Statement from the scene settings')}</h3>}
    {contradiction && <p role="status" className="wb-error">{contradiction}</p>}
    {incomplete ? <>
      <p>{prerequisite?.message ?? (incompleteError ? fieldErrorSummary(incompleteError, draft) :
        tr('Исправьте данные, чтобы составить условие.', 'Fix the scene settings to generate the statement.'))}</p>
      {prerequisite && navigate
        ? <button className="aw-link" type="button" onClick={() => navigate(prerequisite.destination)}>{prerequisite.action}</button>
        : errorToLocate && locate && <button className="aw-link" type="button" onClick={() => locate(errorToLocate)}>{tr('Перейти к полю', 'Go to field')}</button>}
    </> : <>
      {paragraphs.map((part, index) => <p key={index}><InlineQuantities text={part}/></p>)}
      {question && <p className="aw-preview-question"><InlineQuantities text={question}/></p>}
      {missing > 0 && <small>{tr('Связи, которые нужно исправить в редакторе условия: {{0}}.', 'Links to fix in the statement editor: {{0}}.', missing)}</small>}
    </>}
  </section>
}
