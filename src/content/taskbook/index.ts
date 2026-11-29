import { fipiExamples } from './fipi'
import { practiceProblems } from './rows'
import { road } from './road'
import { waterRail } from './waterRail'
import { workRing } from './workRing'

export const practiceLessons = practiceProblems.map(row => {
  if (row.family.startsWith('road-')) return road(row)
  if (row.family.startsWith('rail-') || row.family.startsWith('river-')) return waterRail(row)
  return workRing(row)
})

export const sourceLessons = fipiExamples.map(example => example.build())
