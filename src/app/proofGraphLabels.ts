import type { ProofRow } from '../solver/evidence'
import { displayQuantityUnit } from '../domain/units'
import { exact } from '../timeline/labels'
import { decimalMagnitude } from '../timeline/chart'
import { q, type Rational } from '../domain/rational'

interface Rect { x: number; y: number; width: number; height: number }
function separate(a: Rect, b: Rect) {
  return a.x + a.width + 3 < b.x || b.x + b.width + 3 < a.x || a.y + a.height + 3 < b.y || b.y + b.height + 3 < a.y
}

export function proofGraphLabels(rows: ProofRow[], x: (time: string) => number, y: (value: string) => number,
  bounds: {left: number; right: number; top: number; bottom: number}, unit: string, labelScale = 1) {
  const times = new Set<string>()
  const occupiedTicks: Rect[] = []
  const occupiedValues: Rect[] = []
  const values: {minutes: string; value: string; label: string; x: number; y: number}[] = []
  const priority = {answer:0, meeting:1, pursuit:1, bound:2, after:2, stage:3, start:4}
  const ordered = [...rows].sort((a,b) => priority[a.reason] - priority[b.reason])
  for (const row of ordered) {
    const cx = x(row.minutes)
    const width = exact(q(row.minutes)).length * 6.4 * labelScale
    const tick = {x:cx-width/2,y:bounds.bottom + 4,width,height:12*labelScale}
    if (occupiedTicks.every(other => separate(tick, other))) { times.add(row.minutes); occupiedTicks.push(tick) }
    for (const value of new Set(row.values)) {
      if (row.reason === 'start' && q(value).cmp(0) === 0) continue
      const label = exact(q(value)) + ' ' + displayQuantityUnit(unit,q(value))
      const width = label.length * 6.5 * labelScale + 5, height = 15 * labelScale
      const cy = y(value)
      const left = cx - width - 6, right = cx + 6
      const up = cy - height - 3, down = cy + 4
      const options = [[left,up],[right,up],[left,down],[right,down]]
      for (const [lx,ly] of options) {
        const area = {x:lx,y:ly,width,height}
        if (lx < bounds.left || lx+width > bounds.right || ly < bounds.top-5 || ly+height > bounds.bottom+1) continue
        if (!occupiedValues.every(other => separate(area,other))) continue
        occupiedValues.push(area)
        values.push({minutes:row.minutes,value,label,x:lx+2,y:ly+11*labelScale})
        break
      }
    }
  }
  return {times,values}
}

/** Choose a short interval strictly inside the segment for a second construction point. */
export function constructionInterval(span:Rational) {
  return [20,10,5,1].find(minutes => span.cmp(minutes)>0) ?? decimalMagnitude(span).power.div(2)
}
