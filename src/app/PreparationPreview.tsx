import { tr } from '../i18n/messages'
import { useState } from 'react'
import { generateStatementQuestion } from '../content/statement'
import { resolveStatement, type StatementSource } from '../content/statementBindings'
import type { Lesson } from '../domain/model'
import { Contradiction, project } from '../solver/facts'
import { reduceGivens } from '../solver/relations'
import { DomainError, validateLesson } from '../domain/validation'
import { errorDestination, fieldErrorSummary } from './authoringNavigation'
import { Icon } from './ui'
import { InlineQuantities } from './InlineQuantities'

type AuthoredStatement = Omit<StatementSource, 'lesson'>

export function PreparationPreview({draft, authored, locate}: {
  draft: Lesson; authored?: AuthoredStatement; locate?: (error: DomainError) => void
}) {
  const [showGenerated, setShowGenerated] = useState(false)
  const hasAuthored = authored?.statement !== undefined || authored?.statementOverride !== undefined
  const readingAuthored = hasAuthored && !showGenerated
  let paragraphs: string[] = []
  let question = ''
  let missing = 0
  let incomplete = false
  let incompleteField: DomainError | undefined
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
    if (error instanceof DomainError && errorDestination(error,draft)) incompleteField = error
  }
  const invalidField = incompleteField
  return <section className="aw-preview" aria-label={tr('Предпросмотр условия', 'Statement preview')}>
    <h3><Icon name="statement"/>{readingAuthored ? tr('Авторское условие', 'Written statement') : tr('Условие по данным сцены', 'Statement from the scene settings')}</h3>
    {contradiction && <p role="status" className="wb-error">{contradiction}</p>}
    {incomplete ? <>
      <p>{invalidField ? fieldErrorSummary(invalidField) : tr('Исправьте данные, чтобы составить условие.', 'Fix the scene settings to generate the statement.')}</p>
      {invalidField && locate && <button className="aw-link" type="button" onClick={() => locate(invalidField)}>{tr('Перейти к полю', 'Go to field')}</button>}
    </> : <>
      {paragraphs.map((part, index) => <p key={index}><InlineQuantities text={part}/></p>)}
      {question && <p className="aw-preview-question"><InlineQuantities text={question}/></p>}
      {missing > 0 && <small>{tr('Связи, которые нужно исправить в редакторе условия: {{0}}.', 'Links to fix in the statement editor: {{0}}.', missing)}</small>}
    </>}
    {hasAuthored && <button className="aw-link" type="button" onClick={() => setShowGenerated(!showGenerated)}>
      {readingAuthored ? tr('Сравнить с условием по данным сцены', 'Compare with the generated statement') : tr('Показать авторское условие', 'Show the written statement')}</button>}
  </section>
}
