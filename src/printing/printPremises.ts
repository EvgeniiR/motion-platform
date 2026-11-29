import { displayDocument, displayLesson } from '../content/builtinLocale'
import { boundStatement, builtinTemplate } from '../content/builtinStatement'
import { catalog } from '../content/catalog'
import { generatedStatementNodes } from '../content/statement'
import { resolveStatement } from '../content/statementBindings'
import { resolveStatementAtom, resolveStatementQuantity, type LinkedStatement, type StatementAtom, type StatementNode } from '../content/statementNodes'
import { canonicalJson } from '../domain/canonicalJson'
import { withoutSceneArtwork } from '../domain/sceneArtwork'
import type { Lesson, Scalar } from '../domain/model'
import { q } from '../domain/rational'

const catalogLessons = new Map(catalog.map(lesson => [lesson.id, lesson]))

/** Built-in prose identifies the problem semantically. If the teacher edits the
 * scene independently, it is no longer safe to read the prose as that model. */
function sameCatalogStructure(lesson: Lesson) {
  const original = catalogLessons.get(lesson.id)
  if (!original) return false
  const shape = (lesson: Lesson) => {
    const {duration: _duration, ...scene} = withoutSceneArtwork(lesson).scene
    return {
      scene,
      question: lesson.question,
      parameters: lesson.parameters.map(({id,label,unit,given,role,domain}) => ({id,label,unit,given,role,domain})),
      observations: lesson.observations,
      eventFacts: lesson.eventFacts,
      relations: lesson.relations,
      workComparison: lesson.workComparison && {
        ...lesson.workComparison,
        facts: lesson.workComparison.facts.map(({value: _value, ...fact}) => fact),
      },
    }
  }
  return canonicalJson(shape(lesson)) === canonicalJson(shape(displayLesson(original)))
}

function verifiedNodes(lesson: Lesson, condition: string, verifiedStatement?: LinkedStatement, verifiedCatalogId?: string) {
  const template = builtinTemplate(lesson.id)
  const checkedSource = verifiedCatalogId && catalogLessons.has(verifiedCatalogId) ? verifiedCatalogId : undefined
  const canonical = sameCatalogStructure(lesson)
  const canonicalStatement = template && canonical ? boundStatement(template) : undefined
  const statement = verifiedStatement ?? canonicalStatement
  if (statement) {
    const doc = {lesson, statement}
    const rendered = resolveStatement(doc)
    if (!rendered.missing && rendered.text === condition) {
      const matchedCatalog = canonicalStatement && (statement === canonicalStatement ||
        resolveStatement({lesson, statement:canonicalStatement}).text === condition)
      const catalogId = verifiedStatement && checkedSource ? checkedSource : matchedCatalog ? lesson.id : undefined
      return {nodes:displayDocument(doc).statement.nodes, automatic:false, catalogId}
    }
  }
  if (resolveStatement({lesson}).text === condition) {
    const catalogId = checkedSource && !builtinTemplate(checkedSource)
      ? checkedSource : canonical && !template ? lesson.id : undefined
    return {nodes:generatedStatementNodes(lesson), automatic:true, catalogId}
  }
}

function parameterId(value: Scalar, absolute: boolean): string | undefined {
  if (typeof value === 'string') return
  if ('param' in value) return value.param
  // A negative directed field and its explicitly stated magnitude can share one source.
  if (absolute && value.op === 'sub' && value.left === '0') return parameterId(value.right, true)
}

function matchesReference(node: StatementNode, atom: StatementAtom) {
  if (node.kind !== 'reference') return false
  const ref = node.reference
  return ref.kind === atom.kind && Object.keys(atom).every(key => Reflect.get(ref, key) === Reflect.get(atom, key))
}

export function readPrintPremises(lesson: Lesson, condition: string, verifiedStatement?: LinkedStatement, verifiedCatalogId?: string) {
  const proof = verifiedNodes(lesson, condition, verifiedStatement, verifiedCatalogId)
  if (!proof) return
  const {nodes, automatic, catalogId} = proof
  const usedParameters = new Set<string>()
  const has = (atom: StatementAtom) => nodes.some(node => matchesReference(node, atom))
  const valueOf = (atom: StatementAtom) => {
    if (!has(atom)) return
    const value = resolveStatementAtom(lesson, atom)
    if (value.status === 'resolved') return value.text
  }
  function quantity(scalar: Scalar, unit: string, atom?: StatementAtom, absolute = false) {
    const paramId = parameterId(scalar, absolute)
    const bound = paramId && has({kind:'parameter', paramId, field:'value'})
    if (!((atom && has(atom)) || bound)) return
    // A signed stage field can refer to a magnitude printed in a different
    // unit. Reuse the bound value instead of converting it to the scene unit.
    const value = resolveStatementQuantity(lesson, bound ? {param:paramId} : scalar, unit, absolute)
    if (value.status === 'resolved') {
      if (paramId) usedParameters.add(paramId)
      return value.text
    }
  }
  return {has, valueOf, quantity, condition, usedParameters, automatic, catalogId}
}

export type PrintPremises = NonNullable<ReturnType<typeof readPrintPremises>>

export function printRiverCoordinateOrigin(source: Lesson, condition: string, verifiedStatement?: LinkedStatement) {
  const lesson = displayLesson(source)
  if (lesson.scene.environment !== 'river' || lesson.question.kind !== 'position') return
  const origin = lesson.scene.landmarks.find(mark => typeof mark.at === 'string' && q(mark.at).cmp(0) === 0)
  if (origin && readPrintPremises(lesson,condition,verifiedStatement)?.has({kind:'landmark',markId:origin.id,field:'name'})) return origin.label
}

/** A standalone generated graph paragraph can use the plot on paper. Keep
 * authored wording and any graph text that also states a direction of travel. */
export function graphReadingPrintStatement(lesson: Lesson, condition: string) {
  if (lesson.question.kind !== 'graphSpeed' || lesson.scene.landmarks.length || resolveStatement({lesson}).text !== condition) return condition
  const graphParagraphs = new Set(generatedStatementNodes(lesson).flatMap(node => {
    if (node.kind !== 'reference' || node.reference.kind !== 'stage' || node.reference.field !== 'graph') return []
    const ref = node.reference
    const actor = lesson.scene.actors.find(entry => entry.id === ref.actorId)
    if (!actor || actor.stages.some(stage => stage.graph?.direction !== undefined)) return []
    const resolved = resolveStatementAtom(lesson,ref,node.form)
    return resolved.status === 'resolved' ? [resolved.text] : []
  }))
  return condition.split('\n\n').filter(paragraph => !graphParagraphs.has(paragraph)).join('\n\n')
}
