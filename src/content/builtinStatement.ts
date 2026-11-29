import { exerciseById } from './exercises'
import type { LinkedStatement, StatementNode, StatementReference } from './statementNodes'
import { additionalCaseById } from './taskbook/additionalCases'
import { fipiExamples } from './taskbook/fipi'
import { problemById } from './taskbook/rows'

const sourceTemplates = new Map(fipiExamples.map(example => [example.id, example.statementTemplate]))

export function builtinTemplate(id: string): string | undefined {
  return exerciseById.get(id)?.statement[0] ?? problemById.get(id)?.statementTemplate ?? additionalCaseById.get(id)?.statementTemplate ?? sourceTemplates.get(id)
}

function templateReference(key: string): StatementReference {
  if (key === 'question') return {kind:'question'}
  if (key === 'setup') return {kind:'workComparisonSetup'}
  if (key.startsWith('fact-')) return {kind:'workComparisonFact', factId:key.slice(5)}
  if (key.startsWith('integer-')) return {kind:'parameter', paramId:key.slice(8), field:'integer'}
  return {kind:'parameter', paramId:key, field:'value'}
}

/** Use the same portable references as a teacher-composed condition. */
export function boundStatement(template: string): LinkedStatement {
  const nodes: StatementNode[] = []
  for (const part of template.split(/(\{[\w-]+\})/u)) {
    if (!part) continue
    const id = 'problem-' + (nodes.length + 1)
    if (part[0] === '{') {
      const key = part.slice(1,-1)
      nodes.push({id, kind:'reference', reference:templateReference(key)})
    } else nodes.push({id, kind:'text', text:part})
  }
  return {version:1, nodes}
}
