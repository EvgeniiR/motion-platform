import { divisionText } from './notation';
import { riverCurrent, isAccumulation, isCyclic, minutesPerPeriod, type Actor, type Stage } from '../domain/model';
import { sceneUnits } from '../domain/units';
import { q, type Rational } from '../domain/rational';
import { Contradiction, format, Linear, number, type Problem, reader, type Step, unitName, Unproved } from './facts';

export interface Motion { actor: Actor; position: Linear; rate: Linear; distance?: Rational; next: number }
export interface Interval { start: Rational; end?: Rational; actors: Map<string, Motion> }
interface Candidate { id: string; stage: Stage; delay: Rational; reason?: Step }
export interface Premises {
  intervals: Interval[];
  starts: Map<string, { time: Rational; reason?: Step }>;
  extent: Rational;
  period: Rational;
}

function requireUnique(ids: string[], reason: string) {
  if (new Set(ids).size !== ids.length) throw new Contradiction(reason);
}

function later(motion: Motion, minutes: Rational, period: Rational): Motion {
  if (minutes.cmp(0) === 0) return motion;
  const changed = motion.rate.times(minutes.div(period));
  const distance = motion.distance !== undefined && !changed.terms.size
    ? motion.distance.add(changed.constant.abs()) : undefined;
  return { ...motion, position: motion.position.plus(changed), distance };
}

// Each interval is an equation x(t) = x₀ + v·(t−t₀) in the stated quantities.
// Unknown coefficients can cancel before reading a numeric result.
export function premises(problem: Problem): Premises {
  const { scene } = problem;
  const read = reader(problem);
  const units = sceneUnits(scene);
  const extent = read(scene.extent, units.quantity).exact();
  if (extent.cmp(0) <= 0) throw new Contradiction('Размер сцены должен быть положительным.');
  const period = q(minutesPerPeriod(scene.period));
  const unit = unitName(scene.unit);
  const current = read(scene.current ?? '0', units.rate);
  const water = scene.environment === 'river' || scene.environment === 'lake';
  if (scene.environment !== 'river' && current.exact().cmp(0) !== 0)
    throw new Contradiction('Течение задано только для речной сцены.');
  requireUnique(scene.landmarks.map(mark => mark.id), 'Две отметки имеют один идентификатор.');
  requireUnique(scene.actors.map(actor => actor.id), 'Два участника имеют один идентификатор.');
  requireUnique(scene.actors.flatMap(actor => actor.stages.map(stage => stage.id)), 'Два этапа имеют один идентификатор.');
  const marks = new Map(scene.landmarks.map(mark => [mark.id, mark]));
  let actors = new Map<string, Motion>();
  for (const actor of scene.actors) {
    if (actor.length !== undefined) {
      const length = read(actor.length, units.quantity);
      // Keep an unknown length affine until the readings establish it. Concrete
      // candidates must still satisfy the model's positive length constraint.
      if (!length.terms.size && length.constant.cmp(0) <= 0) throw new Contradiction('Длина участника должна быть положительной.');
    }
    actors.set(actor.id, { actor, next: 0, rate: number(0), position: read(actor.initial, units.quantity), distance: q(0) });
  }
  let now = q(0);
  function candidate(motion: Motion): Candidate | undefined {
    const stage = motion.actor.stages[motion.next];
    if (!stage) return;
    const trigger = stage.start;
    const id = motion.actor.id;
    if (trigger.kind === 'afterPrevious') {
      const previous = switchedAt.get(id);
      if (!previous) throw new Contradiction('Для отсчёта длительности нужен предыдущий этап.');
      const duration = read(trigger.minutes, units.time).exact();
      if (duration.cmp(0) < 0) throw new Contradiction('Длительность этапа должна быть неотрицательной.');
      const end = previous.add(duration);
      return { id, stage, delay: end.sub(now), reason: {
        title: 'Длительность предыдущего этапа',
        body: 'Участник «' + motion.actor.name + '» начнёт следующий этап через ' + format(duration)
          + ' мин после предыдущего. От начала отсчёта пройдёт ' + format(previous) + ' + ' + format(duration) + ' = ' + format(end) + ' мин.',
      } };
    }
    if (trigger.kind === 'time') {
      const delay = read(trigger.minutes, units.time).exact().sub(now);
      if (delay.cmp(0) < 0)
        throw new Contradiction('Момент начала этапа предшествует началу предыдущего этапа или отсчёта.');
      return { id, stage, delay };
    }
    const source = actors.get(trigger.actorId);
    if (!source) throw new Contradiction('Условие начала этапа ссылается на отсутствующего участника.');
    let gap: Rational;
    let speed: Rational;
    let destination: string;
    if (trigger.kind === 'distance') {
      if (source.distance === undefined) throw new Unproved('Момент достижения заданного пути зависит от неизвестной скорости.');
      const target = read(trigger.distance, units.quantity).exact();
      if (target.cmp(0) < 0) throw new Contradiction('Пройденный путь не может быть отрицательным.');
      gap = target.sub(source.distance);
      if (gap.cmp(0) < 0) throw new Contradiction('К началу этапа участник уже прошёл больше указанного пути.');
      destination = 'заданного пути';
      if (gap.cmp(0) === 0) return { id, stage, delay: q(0) };
      speed = source.rate.exact().abs();
    } else {
      const mark = marks.get(trigger.markId);
      if (!mark) throw new Contradiction('В правиле начала этапа указана отсутствующая отметка.');
      gap = read(mark.at, units.quantity).minus(source.position).exact();
      const cyclic = isCyclic(scene.environment);
      if (cyclic) gap = gap.mod(extent);
      if (gap.cmp(0) === 0) return { id, stage, delay: q(0) };
      speed = source.rate.exact();
      if (cyclic && speed.cmp(0) < 0) gap = gap.sub(extent);
      destination = 'отметки ' + mark.label;
    }
    if (speed.cmp(0) === 0) return;
    const delay = gap.div(speed).mul(period);
    if (delay.cmp(0) < 0) return;
    const calculation = divisionText(gap.abs(), speed.abs()) + (period.cmp(1) === 0 ? '' : ' × 60');
    const reason = {
      title: 'Начало этапа',
      moment: {minutes: now.add(delay).toString(), caption: 'Начало этапа · ' + motion.actor.name, ...(trigger.kind === 'reaches' && {markId: trigger.markId})},
      body: source.actor.name + ' пройдёт ' + format(gap.abs()) + ' ' + unit + ' до ' + destination + ' за '
        + calculation + ' = ' + format(delay) + ' мин.'
        + (now.cmp(0) === 0 ? '' : ' От начала отсчёта ' + format(now) + ' + ' + format(delay) + ' = ' + format(now.add(delay)) + ' мин.'),
    };
    return { id, stage, delay, reason };
  }

  const intervals: Interval[] = [];
  const starts: Premises['starts'] = new Map();
  const switchedAt = new Map<string, Rational>();
  while (true) {
    const pending = [...actors.values()].filter(m => m.next < m.actor.stages.length);
    if (pending.length === 0) break;
    const candidates = pending.map(candidate).filter((c): c is Candidate => c !== undefined);
    if (!candidates.length) break;
    const delay = candidates.reduce((min, c) => c.delay.cmp(min) < 0 ? c.delay : min, candidates[0].delay);
    if (delay.cmp(0) > 0) {
      const end = now.add(delay);
      intervals.push({ start: now, end, actors });
      actors = new Map([...actors].map(([id, motion]) => [id, later(motion, delay, period)]));
      now = end;
    }
    for (const { id, stage, reason, delay: d } of candidates) {
      if (d.cmp(delay) !== 0) continue;
      const authored = read(stage.rate, units.rate);
      if (stage.docked && (!water || authored.exact().cmp(0) !== 0))
        throw new Contradiction('На этапе стоянки у берега собственная скорость должна быть нулевой.');
      const motion = actors.get(id)!;
      const rate = water && !stage.docked ? authored.plus(read(riverCurrent(scene, motion.actor), units.rate)) : authored;
      if (stage.start.kind !== 'afterPrevious' && switchedAt.get(id)?.cmp(now) === 0 && rate.minus(motion.rate).exact().cmp(0) !== 0)
        throw new Contradiction('В один момент участнику назначены две разные скорости.');
      actors.set(id, { ...motion, next: motion.next + 1, rate });
      switchedAt.set(id, now);
      if (reason) {
        const startsMoving = !isAccumulation(scene.environment) && !motion.rate.terms.size && motion.rate.constant.cmp(0) === 0
          && !rate.terms.size && rate.constant.cmp(0) !== 0;
        reason.body += ' ' + motion.actor.name + (startsMoving ? ' начинает движение в этот момент.' : ' переходит к следующему этапу.');
      }
      starts.set(stage.id, { time: now, reason });
    }
  }
  intervals.push({ start: now, actors });
  return { intervals, starts, extent, period };
}

export function participant(interval: Interval, id: string): Motion {
  const motion = interval.actors.get(id);
  if (!motion) throw new Contradiction('В вопросе указан отсутствующий участник.');
  return motion;
}

export function netRate(interval: Interval): Linear {
  return [...interval.actors.values()].reduce((sum, motion) => sum.plus(motion.rate), number(0));
}
