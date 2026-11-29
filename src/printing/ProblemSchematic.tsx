import type { ReactElement } from 'react'
import { displayLesson } from '../content/builtinLocale'
import type { LinkedStatement } from '../content/statementNodes'
import type { Environment, Lesson } from '../domain/model'
import { appLocale } from '../i18n/locale'
import { CircularTeachingDiagram } from './CircularTeachingDiagram'
import { RailTeachingDiagram } from './RailTeachingDiagram'
import { RoadTeachingDiagram } from './RoadTeachingDiagram'
import { TankTeachingDiagram } from './TankTeachingDiagram'
import { BoundGivens, RecordedMeasurements } from './TeachingDiagramFallback'
import { WaterTeachingDiagram } from './WaterTeachingDiagram'
import { WorkTeachingDiagram } from './WorkTeachingDiagram'
import { readPrintPremises } from './printPremises'
import type { TeachingDiagramProps } from './teachingDiagramTypes'
import './problemSchematic.css'

const diagrams: Record<Environment, (props: TeachingDiagramProps) => ReactElement | null> = {
  road: RoadTeachingDiagram,
  rail: RailTeachingDiagram,
  river: WaterTeachingDiagram,
  lake: WaterTeachingDiagram,
  ring: CircularTeachingDiagram,
  clock: CircularTeachingDiagram,
  work: WorkTeachingDiagram,
  tank: TankTeachingDiagram,
}

export function ProblemSchematic({lesson: source, statement, verifiedStatement, verifiedCatalogId}: {
  lesson: Lesson; statement: string; verifiedStatement?: LinkedStatement; verifiedCatalogId?: string;
}) {
  const lesson = displayLesson(source)
  const premises = readPrintPremises(lesson,statement,verifiedStatement,verifiedCatalogId)
  if (!premises) return null
  const props = {lesson,premises,language:appLocale()}

  // Independently authored prose can bind givens without establishing the
  // topology, timing or roles a teaching diagram needs.
  if (!premises.automatic && !premises.catalogId) return BoundGivens(props)
  const diagram = diagrams[lesson.scene.environment](props)
  if (diagram) return diagram

  premises.usedParameters.clear()
  const measurements = RecordedMeasurements(props)
  if (measurements) return measurements
  // The declared graph already teaches these catalogue problems.
  if (premises.catalogId && lesson.scene.actors.some(actor => actor.stages.some(stage => stage.graph))) return null
  return BoundGivens(props)
}
