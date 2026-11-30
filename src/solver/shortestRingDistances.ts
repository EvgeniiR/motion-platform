import { shortestRingDistances } from '../content/exercises/shortestRingDistances'
import type { Lesson } from '../domain/model'
import { resolveQuantity } from '../domain/units'
import { tr } from '../i18n/messages'
import { Contradiction, Unproved } from './facts'

/** Check the observed distances before using the authored antipodal layout. */
export function checkShortestRingDistances(lesson: Lesson): void {
  const evidence = shortestRingDistances(lesson)
  if (!evidence) return
  const givens = lesson.parameters.filter(parameter => parameter.given)
  const read = ({paramId}: {paramId:string}) => resolveQuantity({param:paramId},givens,lesson.scene.unit)
  const ab = read(evidence.fourthStation)
  const [ac,cd,da] = evidence.loop.map(read)
  if ([ab,ac,cd,da].some(distance => distance.cmp(0) <= 0))
    throw new Contradiction(tr('Кратчайшие расстояния между разными заправками должны быть положительными.',
      'Shortest distances between distinct stations must be positive.'))
  const lap = ac.add(cd).add(da)
  const triangle = [ac,cd,da].map(distance => lap.cmp(distance.mul(2)))
  if (triangle.includes(-1))
    throw new Contradiction(tr('Кратчайшее расстояние между двумя заправками не может превышать сумму расстояний через третью.',
      'The shortest distance between two stations cannot exceed the length of a route through the third.'))
  if (ab.cmp(ac) === 0 && ab.cmp(da) === 0)
    throw new Contradiction(tr('На кольце есть не более двух точек на заданном расстоянии от A. В них не могут находиться три разные заправки.',
      'There are at most two points at the stated distance from A. Three distinct stations cannot occupy those points.'))
  if (triangle.includes(0))
    throw new Unproved(tr('Кратчайшие дуги трёх заправок могут уложиться на одной части кольца. Для такого расположения нужен другой способ решения.',
      'The shortest arcs between three stations can fit on one part of the ring. This arrangement needs a different solution method.'))
  const halfLap = ab.mul(2).cmp(lap)
  if (halfLap > 0)
    throw new Contradiction(tr('Расстояние AB превышает половину длины кольца, которая следует из расстояний AC, CD и DA.',
      'AB exceeds half the lap length determined by AC, CD and DA.'))
  if (halfLap < 0)
    throw new Unproved(tr('Из этих расстояний не следует, что B находится напротив A. Автоматический разбор рассчитан на расположение напротив.',
      'These distances allow B away from the point opposite A. The automatic solution supports the opposite position.'))
}
