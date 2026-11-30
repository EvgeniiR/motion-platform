import type { ReactNode } from 'react'
import { findUnitScale, splitUnit } from '../domain/unitRegistry'

// Layout keeps the original characters, including the ordinary space copied with a quantity.
const numberAndUnit = /(?<![\p{L}\p{N}])[+−-]?\d+(?:[.,/]\d+)*(?:–\d+(?:[.,/]\d+)*)?[ \t]+([\p{L}°%][\p{L}\p{N}°%]*(?:[/·⋅×⁄*][\p{L}\p{N}°%]+)*)/gu

export function InlineQuantities({text}: {text:string}) {
  const parts: ReactNode[] = []
  let end = 0
  for (const match of text.matchAll(numberAndUnit)) {
    const unit = match[1]
    // Long exact values should still be allowed to wrap on a small screen.
    if (match[0].length > 24 || !splitUnit(unit).every((token, index) => index % 2 || findUnitScale(token))) continue
    parts.push(text.slice(end, match.index), <span key={match.index} className="wb-inline-quantity">{match[0]}</span>)
    end = match.index + match[0].length
  }
  return <>{parts}{text.slice(end)}</>
}
