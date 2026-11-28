import type { ProofRow } from '../solver/evidence'
import { exact } from '../timeline/labels'
import { q } from '../domain/rational'

interface Rect { x: number; y: number; width: number; height: number }
function separate(a: Rect, b: Rect) {
  return a.x + a.width + 3 < b.x || b.x + b.width + 3 < a.x || a.y + a.height + 3 < b.y || b.y + b.height + 3 < a.y
}

export function proofGraphLabels(rows: ProofRow[], x: (time: string) => number, y: (value: string) => number,
  bounds: {left: number; right: number; top: number; bottom: number}, unit: string) {
  const times = new Set<string>()
  const occupiedTicks: Rect[] = []
  const occupiedValues: Rect[] = []
  const values: {minutes: string; value: string; label: string; x: number; y: number}[] = []
  const priority = {answer:0, pursuit:1, start:2, bound:3, stage:4}
  const ordered = [...rows].sort((a,b) => priority[a.reason] - priority[b.reason])
  for (const row of ordered) {
    const cx = x(row.minutes)
    const width = exact(q(row.minutes)).length * 6.4
    const tick = {x:cx-width/2,y:bounds.bottom + 4,width,height:12}
    if (occupiedTicks.every(other => separate(tick, other))) { times.add(row.minutes); occupiedTicks.push(tick) }
    if (row.reason === 'start') continue
    for (const value of new Set(row.values)) {
      const label = exact(q(value)) + ' ' + unit
      const width = label.length * 6.5 + 5, height = 15
      const cy = y(value)
      const left = cx - width - 6, right = cx + 6
      const up = cy - height - 3, down = cy + 4
      const options = [[left,up],[right,up],[left,down],[right,down]]
      for (const [lx,ly] of options) {
        const area = {x:lx,y:ly,width,height}
        if (lx < bounds.left || lx+width > bounds.right || ly < bounds.top-5 || ly+height > bounds.bottom+1) continue
        if (!occupiedValues.every(other => separate(area,other))) continue
        occupiedValues.push(area)
        values.push({minutes:row.minutes,value,label,x:lx+2,y:ly+11})
        break
      }
    }
  }
  return {times,values}
}
