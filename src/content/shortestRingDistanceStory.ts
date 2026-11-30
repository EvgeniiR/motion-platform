import { shortestRingDistances } from './exercises/shortestRingDistances'
import { join, localPhrase as say, type StatementStory, type StoryContext } from './statementStory'

/** Describe the measured shortest arcs while the model draws their inferred layout. */
export function shortestRingDistanceStory(ctx: StoryContext): StatementStory | undefined {
  const evidence = shortestRingDistances(ctx.lesson)
  if (!evidence) return
  const name = (markId: string) => ctx.bind({kind:'landmark',markId,field:'name'},undefined,'place')
  const distances = [evidence.fourthStation,...evidence.loop].map(({from,to,paramId}) => say('{{0}}–{{1}} — {{2}}', '{{0}}–{{1}} = {{2}}',
    name(from), name(to), ctx.bind({kind:'parameter',paramId,field:'value'})))
  return {facts:[say('На кольцевой дороге четыре заправки. Кратчайшие расстояния между ними по дороге — {{0}}.',
    'Four petrol stations lie on a circular road. The shortest distances along the road are {{0}}.',join(distances, ', '))],
    includesBounds:true, includesRelations:true}
}
