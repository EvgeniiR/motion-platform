import { InlineQuantities } from './InlineQuantities'
import { tr } from '../i18n/messages'
import { GivenMotionFigures } from '../graphAuthoring/GivenMotionFigures'
import { type MouseEventHandler } from 'react'
import { resolveStatement, resolveStatementReference } from '../content/statementBindings'
import type { LessonDocument } from '../library/storage'
import { displayDocument } from '../content/builtinLocale'
import { PrintLessonButton } from '../printing/PrintLessonButton'
import { Icon } from './ui'
import './statementAuthoring.css'

export function CustomQuestionPrompt({doc:source}: {doc:LessonDocument}) {
  const doc = displayDocument(source)
  const question = doc.lesson.question
  if (question.kind !== 'custom') return null
  const resolved = resolveStatement(doc)
  const authored = resolved.mode !== 'automatic' && resolved.text.trim() ? resolved.text : undefined
  const separateQuestion = Boolean(question.text.trim()) && !authored?.includes(question.text.trim())
  if (!authored && !separateQuestion) return null
  return <section className="wb-notebook-prompt" aria-label={tr('Задание для решения', 'Problem to solve')} tabIndex={-1}>
    {authored && <><h2>{tr('Авторское условие', 'Written statement')}</h2><p><InlineQuantities text={authored}/></p></>}
    {separateQuestion && <><h2>{authored ? tr('Вопрос из настроек сцены', 'Question from scene settings') : tr('Вопрос', 'Question')}</h2><p><InlineQuantities text={question.text}/></p></>}
  </section>
}

export function Statement({doc:source, edit, variants, projectGraph, graphProjected, warnAboutAuthoredCondition}: {
  warnAboutAuthoredCondition: boolean
  graphProjected?: boolean
  projectGraph?: (source:HTMLButtonElement) => void
  doc: LessonDocument; edit: () => void; variants?: MouseEventHandler<HTMLButtonElement>
}) {
  const doc = displayDocument(source)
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
    <div className="wb-pane-title wb-statement-title">
      <h2>{tr('Условие задачи', 'Problem statement')}</h2>
      <div className="wb-statement-heading-actions">
        <PrintLessonButton subject={doc} compact/>
        <button type="button" className="wb-text wb-statement-edit" aria-label={tr('Редактировать условие', 'Edit statement')} onClick={edit}>
          <Icon name="edit"/>{tr('Редактировать', 'Edit')}
        </button>
      </div>
    </div>
    {warnAboutAuthoredCondition && <div className="sa-origin" data-testid="statement-origin"><strong>{tr('Авторское условие', 'Written statement')}</strong>
      <p>{result.mode === 'linked' ? tr('Связанные величины обновляются из настроек сцены. Сверьте остальной текст с указанными там данными.', 'Linked values update with the scene settings. Check the surrounding text against those settings.') :
        tr('Сверьте текст с данными и вопросом из настроек сцены.', 'Check the written statement against the givens and question in the scene settings.')}</p>
      {result.missing > 0 && <button type="button" className="wb-text" onClick={edit}>{tr('Исправить связи ({{0}})', 'Fix links ({{0}})', result.missing)}</button>}
    </div>}
    <div className="wb-statement" data-testid="statement">
      {doc.statement && result.mode === 'linked' ? <p className="sa-reading">{doc.statement.nodes.map(node => {
        if (node.kind === 'text') return <InlineQuantities key={node.id} text={node.text}/>
        const part = resolveStatementReference(doc.lesson, node.reference, node.form)
        return <span key={node.id} className="sa-chip" data-reference-id={node.id} data-status={part.status}
          title={part.status === 'missing' ? tr('Источник отсутствует', 'Source is missing') : part.status === 'unknown' ? tr('Значение в условии неизвестно', 'Value is unknown in the problem') : tr('Связано с настройками сцены', 'Linked to scene settings')}><InlineQuantities text={part.text}/></span>
      })}</p> : paragraphs.map((p,i) => <p key={i}><InlineQuantities text={p}/></p>)}
      {!graphProjected && <GivenMotionFigures lesson={doc.lesson}/>}
      {projectGraph && !graphProjected && <button type="button" className="wb-secondary" onClick={event => projectGraph(event.currentTarget)}>
        <Icon name="expand"/>{tr('Развернуть график', 'Expand graph')}
      </button>}
      {question && !graphProjected && <div className="wb-question"><strong>{tr('Вопрос', 'Question')}</strong><p><InlineQuantities text={question}/></p></div>}
    </div>
    {variants && <button type="button" className="wb-secondary wb-statement-variants" aria-haspopup="dialog" onClick={variants}>
      <Icon name="layers"/>{tr('Варианты задачи', 'Problem variants')}
    </button>}
  </div>
}
