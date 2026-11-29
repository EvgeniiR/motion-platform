import type { ReactElement } from 'react'
import { RoadComparisonTeachingDiagram } from './RoadComparisonTeachingDiagram'
import { RoadEncounterTeachingDiagram } from './RoadEncounterTeachingDiagram'
import { RoadJourneyTeachingDiagram } from './RoadJourneyTeachingDiagram'
import { RoadStagedTeachingDiagram } from './RoadStagedTeachingDiagram'
import type { TeachingDiagramProps } from './teachingDiagramTypes'

export function RoadTeachingDiagram(props: TeachingDiagramProps): ReactElement | null {
  const {scene} = props.lesson
  if (scene.environment !== 'road' || scene.actors.some(actor => actor.stages.some(stage => stage.graph))) return null
  return RoadEncounterTeachingDiagram(props) ?? RoadStagedTeachingDiagram(props) ??
    RoadJourneyTeachingDiagram(props) ?? RoadComparisonTeachingDiagram(props)
}
