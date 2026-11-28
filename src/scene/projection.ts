import { resolveQuantity } from '../domain/units';
import { type Lesson } from '../domain/model';
import { trainLeftEnd } from '../domain/train';
import { q, type Rational } from '../domain/rational';
import type { Simulation } from '../domain/simulation';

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

const labels = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
export function measure(value: Rational): string {
  if (value.denominator === 1n) return value.toString();
  const printable = value.toNumber();
  if (!Number.isFinite(printable)) return value.toString();
  const rounded = Number(printable.toFixed(2));
  const text = labels.format(rounded);
  return value.cmp(q(rounded)) === 0 ? text : '≈' + text;
}

export const ringRadius = 94;

export function racingLane(index: number, participantCount: number) {
  return participantCount <= 1 ? ringRadius : 82 + index/(participantCount-1)*25;
}

export function roundPoint(degrees: number, radius: number) {
  const radians = degrees * Math.PI / 180
  return {x: radius * Math.sin(radians), y: -radius * Math.cos(radians)}
}

export function angle(position: Rational, extent: Rational) {
  return position.mod(extent).div(extent).toNumber() * 360;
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
