import { useState } from 'react'
import { generateStatementQuestion } from '../content/statement'
import { resolveStatement, type StatementSource } from '../content/statementBindings'
import type { Lesson } from '../domain/model'
import { Contradiction, project } from '../solver/facts'
import { reduceGivens } from '../solver/relations'
import { DomainError, validateLesson } from '../domain/validation'
import { errorDestination, fieldErrorSummary } from './authoringNavigation'
import { Icon } from './ui'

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
  return <section className="aw-preview" aria-label="Предпросмотр условия">
    <h3><Icon name="statement"/>{readingAuthored ? 'Авторское условие' : 'Условие по сцене'}</h3>
    {contradiction && <p role="status" className="wb-error">{contradiction}</p>}
    {incomplete ? <>
      <p>{invalidField ? fieldErrorSummary(invalidField) : 'Проверьте данные для условия.'}</p>
      {invalidField && locate && <button className="aw-link" type="button" onClick={() => locate(invalidField)}>Перейти к полю</button>}
    </> : <>
      {paragraphs.map((part, index) => <p key={index}>{part}</p>)}
      {question && <p className="aw-preview-question">{question}</p>}
      {missing > 0 && <small>Связи для исправления в редакторе условия: {missing}.</small>}
    </>}
    {hasAuthored && <button className="aw-link" type="button" onClick={() => setShowGenerated(!showGenerated)}>
      {readingAuthored ? 'Сравнить с условием по сцене' : 'Показать авторское условие'}</button>}
  </section>
}
