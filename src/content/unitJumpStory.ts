import { DomainError } from '../domain/errors'
import { parameterDomain } from '../domain/model'
import { Contradiction, project, Unproved } from '../solver/facts'
import { unitJumpEndpointFacts } from '../solver/unitJumpEndpoint'
import { join, localPhrase as say, type StatementStory, type StoryContext } from './statementStory'

/** State the single-jump rule without the extreme paths or endpoint equation. */
export function unitJumpStory(ctx: StoryContext): StatementStory | undefined {
  const {lesson, amount, domainText} = ctx
  if (lesson.scene.environment !== 'road' || lesson.scene.unit !== '1' || lesson.scene.landmarks.length ||
      lesson.question.kind !== 'parameter') return
  try {
    const facts = unitJumpEndpointFacts(project(lesson))
    if (!facts || !lesson.parameters.some(parameter => parameter.id === facts.answerId && !parameter.given)) return
    const premise = say('Кузнечик начинает в точке 0 на числовой прямой. За один прыжок он перемещается ровно на единицу влево или вправо. Всего прыжков — {{0}}.',
      'A grasshopper starts at zero on a number line. Each jump moves it exactly one unit left or right. It makes exactly {{0}} jumps.',
      amount({param:facts.jumpCountId}, '1'))
    const bounds = lesson.parameters.filter(parameter => {
      const domain = parameterDomain(parameter)
      if (domain?.max !== undefined) return true
      if (parameter.id === facts.jumpCountId) return domain?.min !== '1' || domain.minExclusive || !domain.integer
      if (parameter.id === facts.answerId) return domain?.min !== '0' || !domain.minExclusive || domain.integer
      return true
    })
    return {facts: [premise, join(bounds.map(domainText), ' ')], includesRunSetup: true, includesRelations: true, includesBounds: true}
  } catch (error) {
    if (!(error instanceof DomainError || error instanceof Contradiction || error instanceof Unproved || error instanceof RangeError)) throw error
  }
}
