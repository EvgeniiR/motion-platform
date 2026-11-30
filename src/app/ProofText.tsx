import type { ReactNode } from 'react'
import { findUnitScale, splitUnit } from '../domain/unitRegistry'
import { InlineQuantities } from './InlineQuantities'

const value = '[−-]?(?:\\d+(?:[.,/]\\d+)*|[A-Za-zα-ωΑ-Ω])[²³]?'
const operator = '[+−×·÷=/<>≤≥]'
const space = '[ \\t\\u00a0]*'
const operation = space + operator + space
const group = '\\(' + space + value + '(?:' + operation + value + ')+' + space + '\\)'
const term = '(?:' + value + '|' + group + ')'
const expression = new RegExp('(?<![\\p{L}\\p{N}])(?:' + term + '(?:' + operation + term + ')+|' + group + ')(?![\\p{L}\\p{N}])', 'gu')
const suffix = /^[ 	\u00a0]*(°(?:\/(?:мин|min))?|[\p{L}][\p{L}\p{N}]*(?:\/[\p{L}][\p{L}\p{N}]*)*)/u

/** Keep short equations and their units together without altering any of the text. */
export function ProofText({text}: {text:string}) {
  const parts: ReactNode[] = []
  let end = 0
  for (const match of text.matchAll(expression)) {
    if (match.index < end) continue
    const after = match.index + match[0].length
    const unit = /[\d)]$/u.test(match[0]) ? suffix.exec(text.slice(after)) : null
    const unitText = unit && splitUnit(unit[1]).every((token,index) => index % 2 || findUnitScale(token)) ? unit[0] : ''
    const punctuation = /^[.,!?;:]+/u.exec(text.slice(after + unitText.length))?.[0] ?? ''
    parts.push(<InlineQuantities key={'text-' + end} text={text.slice(end, match.index)}/>,
      <span key={'formula-' + match.index} className="cp-expression">{match[0] + unitText + punctuation}</span>)
    end = after + unitText.length + punctuation.length
  }
  return <>{parts}<InlineQuantities text={text.slice(end)}/></>
}
