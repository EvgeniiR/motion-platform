import { containsParameterValue, parameterDomain, parameterIds, type Landmark, type Lesson } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { compileScene } from '../domain/simulation'
import { resolveQuantity } from '../domain/units'

export type LandmarkSource =
  | {editable: false; reason: 'unknown' | 'formula'}
  | {editable: true; unit: string; value: string; scenePerUnit: Rational; parameterLabel?: string}

export function landmarkSource(lesson: Lesson, mark: Landmark): LandmarkSource {
  const { at } = mark
  if (typeof at === 'string') return {editable: true, unit: lesson.scene.unit, value: at, scenePerUnit: q(1)}
  if ('op' in at) {
    const hidden = parameterIds(at).some(id => lesson.parameters.some(p => p.id === id && !p.given))
    return {editable: false, reason: hidden ? 'unknown' : 'formula'}
  }
  const parameter = lesson.parameters.find(p => p.id === at.param)
  if (!parameter?.given) return {editable: false, reason: 'unknown'}
  // Ask the unit system for the scale of one authored unit, including at a zero coordinate.
  const scenePerUnit = resolveQuantity(at, [{...parameter, value: '1'}], lesson.scene.unit)
  return {editable: true, unit: parameter.unit.trim() || lesson.scene.unit, value: parameter.value, scenePerUnit, parameterLabel: parameter.label}
}

export class LandmarkEditError extends Error {
  constructor(readonly reason: 'read-only' | 'number' | 'bounds') { super(reason) }
}

/** A single validated edit replaces a literal or the referenced given in its original unit. */
export function moveLandmark(lesson: Lesson, id: string, input: string): Lesson {
  const mark = lesson.scene.landmarks.find(m => m.id === id)
  if (!mark) throw new LandmarkEditError('read-only')
  const source = landmarkSource(lesson, mark)
  if (!source.editable) throw new LandmarkEditError('read-only')
  let amount: Rational
  try { amount = q(input) } catch { throw new LandmarkEditError('number') }
  if (amount.cmp(source.value) === 0) return lesson
  let next: Lesson
  if (typeof mark.at === 'object' && 'param' in mark.at) {
    const id = mark.at.param
    const parameters = lesson.parameters.map(p => {
      if (p.id !== id) return p
      if (!containsParameterValue(parameterDomain(p), amount)) throw new LandmarkEditError('bounds')
      return {...p, value: amount.toString()}
    })
    next = {...lesson, parameters}
  } else {
    const landmarks = lesson.scene.landmarks.map(m => m.id === id ? {...m, at: amount.toString()} : m)
    next = {...lesson, scene: {...lesson.scene, landmarks}}
  }
  compileScene(next)
  return next
}

/** Choose a legible decimal increment near eight screen pixels. */
export function dragIncrement(unitsPerPixel: Rational): Rational {
  const target = unitsPerPixel.mul(8)
  const approximate = target.toNumber()
  if (approximate <= 0 || !Number.isFinite(approximate)) return target
  const decade = q('1e' + Math.floor(Math.log10(approximate)))
  return [decade, decade.mul(2), decade.mul(5), decade.mul(10)].reduce((best, candidate) =>
    candidate.sub(target).abs().cmp(best.sub(target).abs()) < 0 ? candidate : best)
}

/** Every pointer sample is measured from the exact coordinate at pointerdown. */
export function dragPosition(origin: Rational, deltaPixels: number, scale: Rational, step: Rational, left: Rational, right: Rational) {
  const delta = scale.mul(deltaPixels)
  const count = delta.abs().div(step).add('1/2').floor()
  const candidate = origin.add(step.mul(String(delta.cmp(0) < 0 ? -count : count)))
  return candidate.cmp(left) < 0 ? left : candidate.cmp(right) > 0 ? right : candidate
}
