import type { ReactNode } from 'react'
import { findUnitScale, splitUnit } from '../domain/unitRegistry'
import { InlineQuantities } from './InlineQuantities'

const variable = '[A-Za-zα-ωΑ-Ω]'
const value = '[−-]?(?:\\d+(?:[.,/]\\d+)*' + variable + '?|' + variable + ')[²³]?'
const operator = '[+−×·÷=/<>≤≥]'
const space = '[ \\t\\u00a0]*'
const operation = space + operator + space
const group = '\\(' + space + value + '(?:' + operation + value + ')*' + space + '\\)[²³]?'
const groupedProduct = '(?:' + value + '[·×]?)?' + group + '(?:[·×]?' + group + ')*'
const radical = '√(?:' + group + '|' + value + ')'
const compound = '(?:' + groupedProduct + '|' + radical + ')'
const term = '(?:' + compound + '|' + value + ')'
const expression = new RegExp('(?<![\\p{L}\\p{N}])(?:' + term + '(?:' + operation + term + ')+|' + compound + ')(?![\\p{L}\\p{N}])', 'gu')
const compactTerm = new RegExp(term + '(?:' + space + '/' + space + term + ')+|' + compound, 'gu')
const suffix = /^[ 	\u00a0]*(°(?:\/(?:мин|min))?|[\p{L}][\p{L}\p{N}]*(?:\/[\p{L}][\p{L}\p{N}]*)*)/u

function expressionTerms(formula:string) {
  const parts: ReactNode[] = []
  let end = 0
  for (const match of formula.matchAll(compactTerm)) {
    // Leave longer terms free to wrap inside a narrow column.
    if (match[0].length > 24) continue
    parts.push(formula.slice(end, match.index), <span key={match.index} className="cp-math-term">{match[0]}</span>)
    end = match.index + match[0].length
  }
  return <>{parts}{formula.slice(end)}</>
}

/** Keep short equations and their units together without altering any of the text. */
export function ProofText({text}: {text:string}) {
  const parts: ReactNode[] = []
  let end = 0
  for (const match of text.matchAll(expression)) {
    if (match.index < end) continue
    const after = match.index + match[0].length
    const unit = /[\d)²³]$/u.test(match[0]) ? suffix.exec(text.slice(after)) : null
    const unitText = unit && splitUnit(unit[1]).every((token,index) => index % 2 || findUnitScale(token)) ? unit[0] : ''
    const punctuation = /^[.,!?;:]+/u.exec(text.slice(after + unitText.length))?.[0] ?? ''
    parts.push(<InlineQuantities key={'text-' + end} text={text.slice(end, match.index)}/>,
      <span key={'formula-' + match.index} className="cp-expression">{expressionTerms(match[0])}{unitText + punctuation}</span>)
    end = after + unitText.length + punctuation.length
  }
  return <>{parts}<InlineQuantities text={text.slice(end)}/></>
}
