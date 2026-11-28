import { minutesPerPeriod, type Actor, type Lesson, type Scalar } from './model'
import { q, type Rational } from './rational'
import { displayUnit, resolveQuantity, sceneUnits } from './units'

export const clockTimePattern = '(0?[1-9]|1[0-2]):([0-5][0-9])'
const timeOfDay = new RegExp('^' + clockTimePattern + '$')

interface ClockStart {
  time: string
  hour: Actor
  minute: Actor
  extent: Rational
}

/** Identify an ordinary twelve-hour clock using stated facts alone. */
function ordinaryClock(lesson: Lesson): ClockStart | undefined {
  const { scene } = lesson
  if (scene.environment !== 'clock' || scene.actors.length !== 2) return
  const hour = scene.actors.find(actor => actor.glyph === 'hourHand')
  const minute = scene.actors.find(actor => actor.glyph === 'minuteHand')
  if (!hour || !minute) return

  const unit = displayUnit(scene.unit, 'en')
  if (unit !== '°' && unit !== 'turn') return
  // An absent parameter makes resolution fail without consulting its sample value.
  const givens = lesson.parameters.filter(parameter => parameter.given)
  const units = sceneUnits(scene)
  const known = (value: Scalar, reference: string) => resolveQuantity(value, givens, reference)
  try {
    const extent = known(scene.extent, units.quantity)
    if (extent.cmp(unit === '°' ? 360 : 1) !== 0) return
    const steady = (actor: Actor, minutesPerTurn: number) => {
      if (actor.stages.length !== 1) return false
      const [stage] = actor.stages
      return !stage.docked && stage.start.kind === 'time' && known(stage.start.minutes, units.time).cmp(0) === 0 &&
        known(stage.rate, units.rate).cmp(extent.div(minutesPerTurn).mul(minutesPerPeriod(scene.period))) === 0
    }
    if (!steady(hour, 720) || !steady(minute, 60)) return

    const sinceTwelve = known(hour.initial, units.quantity).mul(720).div(extent)
    const pastHour = known(minute.initial, units.quantity).mul(60).div(extent)
    if (sinceTwelve.denominator !== 1n || sinceTwelve.cmp(0) < 0 || sinceTwelve.cmp(720) >= 0 ||
        pastHour.cmp(sinceTwelve.mod(60)) !== 0) return
    const hours = sinceTwelve.div(60).floor() || 12n
    return {time: hours + ':' + pastHour.toString().padStart(2, '0'), hour, minute, extent}
  } catch {
    // An incomplete draft, unknown fact or unit mismatch has no conventional reading.
    return
  }
}

export function conventionalClockStart(lesson: Lesson): string | undefined {
  return ordinaryClock(lesson)?.time
}

export function clockStartField(lesson: Lesson) {
  const clock = ordinaryClock(lesson)
  if (!clock) return
  return {time: clock.time, editable: typeof clock.hour.initial === 'string' && typeof clock.minute.initial === 'string'}
}

/** Replace independent initial coordinates together in the editor's draft. */
export function setClockStart(lesson: Lesson, text: string): boolean {
  const match = timeOfDay.exec(text)
  if (!match) return false
  const clock = ordinaryClock(lesson)
  if (!clock || typeof clock.hour.initial !== 'string' || typeof clock.minute.initial !== 'string') return false
  const minutes = q(match[2])
  const elapsed = q(match[1]).mod(12).mul(60).add(minutes)
  clock.hour.initial = clock.extent.mul(elapsed).div(720).toString()
  clock.minute.initial = clock.extent.mul(minutes).div(60).toString()
  return true
}

/** The signed, shorter arc in degrees, with clockwise chosen for a half-turn. */
export function smallerClockArc(first: Rational, second: Rational, extent: Rational) {
  const clockwise = second.sub(first).mod(extent)
  const displacement = clockwise.mul(2).cmp(extent) > 0 ? clockwise.sub(extent) : clockwise
  return displacement.mul(360).div(extent)
}
