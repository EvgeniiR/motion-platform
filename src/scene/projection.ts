import { appLocale } from '../i18n/locale';
import { resolveQuantity } from '../domain/units';
import { type Lesson } from '../domain/model';
import { trainLeftEnd } from '../domain/train';
import { q, type Rational } from '../domain/rational';
import type { Frame, Simulation } from '../domain/simulation';

export function routeBounds(lesson: Lesson, simulation: Simulation) {
  let left = q(0);
  let right = simulation.extent;
  function include(position: Rational) {
    if (position.cmp(left) < 0) left = position;
    if (position.cmp(right) > 0) right = position;
  }
  const lengths = new Map(lesson.scene.actors.filter(a => a.length !== undefined)
    .map(a => [a.id, resolveQuantity(a.length!, lesson.parameters, lesson.scene.unit)]));
  for (const mark of lesson.scene.landmarks) include(resolveQuantity(mark.at, lesson.parameters, lesson.scene.unit));
  // Every coordinate is piecewise linear. Its extrema occur at a boundary.
  for (const time of new Set(['0', simulation.duration.toString(), ...simulation.events.map(e => e.time.toString())])) {
    for (const actor of simulation.stateAt(time).actors) {
      include(actor.position);
      const length = lengths.get(actor.id);
      if (length) include(trainLeftEnd(actor.position, length));
    }
  }
  return { left, right };
}

export function coordinate(value: Rational, low: Rational, high: Rational, start: number, end: number) {
  return start + value.sub(low).div(high.sub(low)).toNumber() * (end - start);
}

export function scaleTicks(low: Rational, high: Rational, pixels: number): Rational[] {
  const divisions = Math.max(2, Math.min(12, Math.floor(pixels / 69)));
  const raw = high.sub(low).toNumber() / divisions;
  if (!Number.isFinite(raw) || raw <= 0) return [low, high];
  const magnitude = Math.floor(Math.log10(raw));
  const factor = 10 ** magnitude;
  if (!factor) return [low, high];
  const steps = [1, 2, 2.5, 5, 6, 10, 1.2, 1.5, 3, 4, 8]
    .filter(n => n * factor >= raw)
    .map(n => q(String(n) + 'e' + magnitude));
  const period = steps.find(s => low.mod(s).cmp(0)===0 && high.mod(s).cmp(0)===0) ?? steps[0] ?? q('1e'+(magnitude+1));
  const ticks: Rational[] = [];
  let at = period.mul(String(low.div(period).floor()));
  if (at.cmp(low) < 0) at = at.add(period);
  for (; at.cmp(high) <= 0 && ticks.length < 32; at = at.add(period)) ticks.push(at);
  // Keep signed route ends visible, replacing a nearby tick if its label would collide.
  const clearance = high.sub(low).mul(37).div(Math.max(1,pixels));
  const interior = ticks.filter(t => t.sub(low).cmp(clearance)>=0 && high.sub(t).cmp(clearance)>=0);
  return [low,...interior,high];
}

const labels = {
  ru: new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }),
  en: new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }),
};
export function measure(value: Rational): string {
  if (value.denominator === 1n) return value.toString();
  const printable = value.toNumber();
  if (!Number.isFinite(printable)) return value.toString();
  const rounded = Number(printable.toFixed(2));
  const text = labels[appLocale()].format(rounded);
  return value.cmp(q(rounded)) === 0 ? text : '≈' + text;
}

export interface RingDeparture { id: string; label: string; actorIndex: number }

// The circumference belongs to the shared centerline. An offset is purely
// pictorial and always uses the same angle as its measured point.
export const ringRadius = 95;
export const ringHalfWidth = 22;
export function racingLane(index: number, participantCount: number) {
  const count = Math.max(2, participantCount);
  return ringRadius - ringHalfWidth + (index + 0.5) * 2 * ringHalfWidth / count;
}

/** Pictorial clearance is radial only. Each lane shares the measured angle,
 * including during a pass across zero in either direction. */
export function ringPlacements(actors: Frame['actors'], extent: Rational) {
  const measured = actors.map(state => ({
    degrees: angle(state.position, extent),
    position: state.position.mod(extent).toString(),
  }));
  const laneScale = Math.min(1, 2.5 / actors.length);
  return measured.map((actor, i) => {
    const lane = racingLane(i, actors.length);
    let nearest = 180;
    for (const [j, other] of measured.entries()) {
      if (i === j) continue;
      const distance = Math.abs(other.degrees - actor.degrees);
      nearest = Math.min(nearest, distance, 360 - distance);
    }
    const proximity = Math.max(0, 1 - nearest / (40 * laneScale));
    const weight = proximity * proximity * (3 - 2 * proximity);
    const visualRadius = lane + 6 * (lane - ringRadius) / (ringHalfWidth / 2) * weight;
    const glyphScale = laneScale * (1 - .14 * weight);
    return {...actor, visualRadius, glyphScale, tip:roundPoint(actor.degrees, visualRadius)};
  });
}

export function roundPoint(degrees: number, radius: number) {
  const radians = degrees * Math.PI / 180
  return {x: radius * Math.sin(radians), y: -radius * Math.cos(radians)}
}

export function angle(position: Rational, extent: Rational) {
  return position.mod(extent).div(extent).toNumber() * 360;
}

/** Face neighbouring landmark illustrations into free route space. Use authored distances so
 * a camera change after a new turning point cannot mirror the same physical place. */
export function faceLandmarks<T extends { at: Rational; id: string }>(marks: T[], extent: Rational) {
  const sorted = [...marks].sort((a,b) => a.at.cmp(b.at) || a.id.localeCompare(b.id));
  const first = sorted[0]?.at;
  const last = sorted.at(-1)?.at;
  const low = first && first.cmp(0) < 0 ? first : q(0);
  const high = last && last.cmp(extent) > 0 ? last : extent;
  // A close pair at a route end can use the outer margin as well.
  const endRoom = high.sub(low).div(16);
  return sorted.map((mark, i) => {
    const left = mark.at.sub(sorted[i-1]?.at ?? low.sub(endRoom));
    const right = (sorted[i+1]?.at ?? high.add(endRoom)).sub(mark.at);
    return {...mark, direction:right.cmp(left) >= 0 ? 1 : -1};
  });
}

/** Choose a visible label beside the actor, keeping nearby measured guides legible. */
export function travellerLabelLeft(at: number, span: number, gap: number, label: number, width: number, guides: readonly number[], compactGap?: number) {
  const leftEnd = at-span;
  const min = 3;
  const max = width-label-min;
  let best: number | undefined;
  let bestScore = Infinity;
  // Keep the ordinary gap on a tie. A measured train has a visible end face and
  // can bring its card closer when that clears a station guide or the viewport edge.
  for (const clearance of compactGap === undefined ? [gap] : [gap, compactGap]) {
    for (const start of [at+clearance, leftEnd-clearance-label]) {
      if (start < min || start > max) continue;
      const end = start+label;
      let score = 0;
      for (const x of guides) {
        if (x > start-3 && x < end+3) score += guides.length+1;
        else if ((end < x && x < leftEnd) || (at < x && x < start)) score++;
      }
      if (score === 0) return start;
      if (score < bestScore) { bestScore = score; best = start; }
    }
  }
  if (best !== undefined) return best;
  const clearance = compactGap ?? gap;
  const roomierSide = width-at >= leftEnd ? at+clearance : leftEnd-clearance-label;
  return Math.max(min, Math.min(max, roomierSide));
}

export function spreadLabels<T extends { x: number; width: number }>(labels: T[], width: number) {
  const ends: number[] = [];
  return [...labels].sort((a, b) => a.x - b.x).map(label => {
    const left = Math.max(3, Math.min(width - label.width - 3, label.x - label.width / 2));
    let row = ends.findIndex(edge => edge + 5 <= left);
    if (row < 0) row = ends.length;
    ends[row] = left + label.width;
    return { ...label, left, row };
  });
}

/** Give the coordinate space on a route sign even when its name is long. */
export function fitLandmarkCaption(label: string, coordinate: string | undefined, limit: number): string {
  function shorten(text: string, room: number) {
    if (text.length <= room) return text;
    const prefix = text.slice(0, room - 1);
    const boundary = prefix.lastIndexOf(' ');
    return (boundary >= room / 2 && text[room - 1] !== ' ' ? prefix.slice(0, boundary) : prefix).trimEnd() + '…';
  }
  if (!coordinate) return shorten(label, limit);
  if (limit < 5) return shorten(coordinate, limit);
  const value = shorten(coordinate, limit - 4);
  return shorten(label, limit - value.length - 3) + ' · ' + value;
}
