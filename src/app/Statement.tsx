import { GivenMotionFigures } from '../graphAuthoring/GivenMotionFigures'
import { Fragment, type MouseEventHandler } from 'react'
import { resolveStatement, resolveStatementReference } from '../content/statementBindings'
import type { LessonDocument } from '../library/storage'
import { PrintLessonButton } from '../printing/PrintLessonButton'
import { Icon } from './ui'
import './statementAuthoring.css'

export function CustomQuestionPrompt({doc}: {doc:LessonDocument}) {
  const question = doc.lesson.question
  if (question.kind !== 'custom') return null
  const resolved = resolveStatement(doc)
  const authored = resolved.mode !== 'automatic' && resolved.text.trim() ? resolved.text : undefined
  const separateQuestion = Boolean(question.text.trim()) && !authored?.includes(question.text.trim())
  if (!authored && !separateQuestion) return null
  return <section className="wb-notebook-prompt" aria-label="Задание для решения" tabIndex={-1}>
    {authored && <><h2>Авторское условие</h2><p>{authored}</p></>}
    {separateQuestion && <><h2>{authored ? 'Вопрос сцены' : 'Вопрос'}</h2><p>{question.text}</p></>}
  </section>
}

export function Statement({doc, edit, variants, projectGraph, graphProjected}: {
  graphProjected?: boolean
  projectGraph?: (source:HTMLButtonElement) => void
  doc: LessonDocument; edit: () => void; variants?: MouseEventHandler<HTMLButtonElement>
}) {
  const result = resolveStatement(doc)
  const authored = result.mode !== 'automatic'
  let paragraphs = [result.text]
  let question: string | undefined
  if (!authored) {
    if (doc.lesson.question.kind === 'custom') {
      question = doc.lesson.question.text
      const body = question ? result.text.slice(0, -question.length) : result.text
      paragraphs = body.split(/\n\n/).filter(Boolean)
    } else {
      paragraphs = result.text.split(/\n\n/).filter(Boolean)
      question = paragraphs.pop()
    }
  }
  return <div className="wb-pane-body">
    <div className="wb-pane-title wb-statement-heading">
      <h2>Условие задачи</h2>
      <div className="wb-statement-heading-actions">
        <PrintLessonButton subject={doc}/>
        <button type="button" className="wb-icon" aria-label="Редактировать условие" onClick={edit}><Icon name="edit"/></button>
      </div>
    </div>
    {authored && <div className="sa-origin" data-testid="statement-origin"><strong>Авторское условие</strong>
      <p>{result.mode === 'linked' ? 'Вставки обновляются из настроек. Остальной текст написан автором и может отличаться от данных сцены.' :
        'Текст не связан с настройками. Проверьте, что он соответствует данным и вопросу сцены.'}</p>
      {result.missing > 0 && <button type="button" className="wb-text" onClick={edit}>Исправить связи ({result.missing})</button>}
    </div>}
    <div className="wb-statement" data-testid="statement">
      {doc.statement && result.mode === 'linked' ? <p className="sa-reading">{doc.statement.nodes.map(node => {
        if (node.kind === 'text') return <Fragment key={node.id}>{node.text}</Fragment>
        const part = resolveStatementReference(doc.lesson, node.reference)
        return <span key={node.id} className="sa-chip" data-reference-id={node.id} data-status={part.status}
          title={part.status === 'missing' ? 'Источник отсутствует' : part.status === 'unknown' ? 'Значение не задано в условии' : 'Связано с настройками сцены'}>{part.text}</span>
      })}</p> : paragraphs.map((p,i) => <p key={i}>{p}</p>)}
      {!graphProjected && <GivenMotionFigures lesson={doc.lesson}/>}
      {projectGraph && !graphProjected && <button type="button" className="wb-secondary" onClick={event => projectGraph(event.currentTarget)}>
        <Icon name="expand"/>Развернуть график
      </button>}
      {question && !graphProjected && <div className="wb-question"><strong>Вопрос</strong><p>{question}</p></div>}
    </div>
    {variants && <button type="button" className="wb-secondary wb-statement-variants" aria-haspopup="dialog" onClick={variants}>
      <Icon name="layers"/>Варианты задачи
    </button>}
  </div>
}
