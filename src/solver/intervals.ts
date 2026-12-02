import { actorProseName } from '../content/actorProseName'
import { tr } from '../i18n/messages';
import { divisionText } from './notation';
import { riverCurrent, isAccumulation, isCyclic, minutesPerPeriod, type Actor, type Stage } from '../domain/model';
import { minutesToStock } from '../domain/stock';
import { sceneUnits } from '../domain/units';
import { q, type Rational } from '../domain/rational';
import { Contradiction, format, Linear, number, type Problem, reader, type Step, unitName, Unproved } from './facts';

export interface Motion { actor: Actor; position: Linear; rate: Linear; throughWater?: Linear; distance?: Rational; next: number }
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
export function premises(problem: Problem, {order = 'bounded'}: {order?: 'bounded' | 'prefix' | 'unbounded'} = {}): Premises {
  const { scene } = problem;
  const read = reader(problem);
  const units = sceneUnits(scene);
  const extent = read(scene.extent, units.quantity).exact();
  if (extent.cmp(0) <= 0) throw new Contradiction(tr('Размер сцены должен быть положительным.', 'The scene must have a positive extent.'));
  const period = q(minutesPerPeriod(scene.period));
  const unit = unitName(scene.unit);
  const current = read(scene.current ?? '0', units.rate);
  const water = scene.environment === 'river' || scene.environment === 'lake';
  if (scene.environment !== 'river' && current.exact().cmp(0) !== 0)
    throw new Contradiction(tr('Течение задано только для речной сцены.', 'A current can be specified only for a river.'));
  requireUnique(scene.landmarks.map(mark => mark.id), tr('Две отметки имеют один идентификатор.', 'Two landmarks share the same identifier.'));
  requireUnique(scene.actors.map(actor => actor.id), tr('Два участника имеют один идентификатор.', 'Two participants share the same identifier.'));
  requireUnique(scene.actors.flatMap(actor => actor.stages.map(stage => stage.id)), tr('Два этапа имеют один идентификатор.', 'Two stages share the same identifier.'));
  const marks = new Map(scene.landmarks.map(mark => [mark.id, mark]));
  let actors = new Map<string, Motion>();
  for (const actor of scene.actors) {
    if (actor.length !== undefined) {
      const length = read(actor.length, units.quantity);
      // Keep an unknown length affine until the readings establish it. Concrete
      // candidates must still satisfy the model's positive length constraint.
      if (!length.terms.size && length.constant.cmp(0) <= 0) throw new Contradiction(tr('Длина участника должна быть положительной.', 'A participant’s length must be positive.'));
    }
    actors.set(actor.id, { actor, next: 0, rate: number(0), position: read(actor.initial, units.quantity), distance: q(0) });
  }
  let now = q(0);
  const finiteWork = scene.finiteWork && order !== 'unbounded';
  let stock = finiteWork ? read(scene.initialStock ?? '0', units.quantity).exact() : undefined;
  if (stock && (stock.cmp(0) < 0 || stock.cmp(extent) > 0))
    throw new Contradiction(tr('Начальное количество выходит за пределы заказа.', 'The initial amount is outside the order size.'));
  function candidate(motion: Motion): Candidate | undefined {
    const stage = motion.actor.stages[motion.next];
    if (!stage) return;
    const trigger = stage.start;
    const id = motion.actor.id;
    if (trigger.kind === 'afterPrevious') {
      const previous = switchedAt.get(id);
      if (!previous) throw new Contradiction(tr('Для отсчёта длительности нужен предыдущий этап.', 'A duration measured from the previous stage needs a preceding stage.'));
      const duration = read(trigger.minutes, units.time).exact();
      if (duration.cmp(0) < 0) throw new Contradiction(tr('Длительность этапа должна быть неотрицательной.', 'A stage duration must be nonnegative.'));
      const end = previous.add(duration);
      const stopped = scene.environment === 'road' && !motion.rate.terms.size && motion.rate.constant.cmp(0) === 0;
      return { id, stage, delay: end.sub(now), reason: {
        title: stopped ? tr('Конец остановки', 'End of the stop') : tr('Длительность предыдущего этапа', 'Duration of the previous stage'),
        body: stopped ? tr('Остановка длится {{0}} мин. Она закончится через {{1}} + {{0}} = {{2}} мин от начала отсчёта.',
          'The stop lasts {{0}} min and ends {{1}} + {{0}} = {{2}} min after time zero.',format(duration),format(previous),format(end)) :
          tr('Предыдущий этап длится {{0}} мин. От начала отсчёта пройдёт {{1}} + {{0}} = {{2}} мин.',
          'The previous stage lasts {{0}} min. The time since the start is {{1}} + {{0}} = {{2}} min.',
          format(duration), format(previous), format(end)),
      } };
    }
    if (trigger.kind === 'time') {
      const delay = read(trigger.minutes, units.time).exact().sub(now);
      if (delay.cmp(0) < 0)
        throw new Contradiction(tr('Момент начала этапа предшествует началу предыдущего этапа или отсчёта.', 'This stage starts before the preceding stage or before time zero.'));
      return { id, stage, delay };
    }
    const source = actors.get(trigger.actorId);
    if (!source) throw new Contradiction(tr('Условие начала этапа ссылается на отсутствующего участника.', 'The stage starts in response to a participant missing from the problem.'));
    let gap: Rational;
    let speed: Rational;
    let description: string;
    let title: string;
    if (trigger.kind === 'distance') {
      if (source.distance === undefined) throw new Unproved(tr('Момент достижения заданного пути зависит от неизвестной скорости.', 'The time needed to cover the given distance depends on an unknown speed.'));
      const target = read(trigger.distance, units.quantity).exact();
      if (target.cmp(0) < 0) throw new Contradiction(tr('Пройденный путь не может быть отрицательным.', 'Distance travelled cannot be negative.'));
      gap = target.sub(source.distance);
      if (gap.cmp(0) < 0) throw new Contradiction(tr('К началу этапа участник уже прошёл больше указанного пути.', 'By the start of this stage, the participant has already travelled farther than the given distance.'));
      title = tr('Когда пройден заданный путь', 'Time to cover the given distance');
      description = tr('{{0}} пройдёт ещё {{1}} {{2}}.', '{{0}} has {{1}} {{2}} left to travel.',
        actorProseName(source.actor, 'start'), format(gap), unit);
      if (gap.cmp(0) === 0) return { id, stage, delay: q(0) };
      speed = source.rate.exact().abs();
    } else {
      const mark = marks.get(trigger.markId);
      if (!mark) throw new Contradiction(tr('В правиле начала этапа указана отсутствующая отметка.', 'The stage start refers to a missing landmark.'));
      gap = read(mark.at, units.quantity).minus(source.position).exact();
      const cyclic = isCyclic(scene.environment);
      if (cyclic) gap = gap.mod(extent);
      if (gap.cmp(0) === 0) return { id, stage, delay: q(0) };
      speed = source.rate.exact();
      if (cyclic && speed.cmp(0) < 0) gap = gap.sub(extent);
      title = tr('Время до отметки «{{1}}»', 'When {{0}} reaches {{1}}', actorProseName(source.actor), mark.label);
      description = tr('{{3}} пройдёт {{1}} {{2}} до отметки «{{0}}».', '{{3}} travels {{1}} {{2}} to reach {{0}}.',
        mark.label, format(gap.abs()), unit, actorProseName(source.actor, 'start'));
    }
    if (speed.cmp(0) === 0) return;
    const delay = gap.div(speed).mul(period);
    if (delay.cmp(0) < 0) return;
    const calculation = divisionText(gap.abs(), speed.abs()) + (period.cmp(1) === 0 ? '' : ' × ' + format(period));
    const reason = {
      title,
      moment: {minutes: now.add(delay).toString(), caption: title, ...(trigger.kind === 'reaches' && {markId: trigger.markId})},
      body: description + tr(' При скорости {{0}} {{1}} на это уйдёт {{2}} = {{3}} мин.',
        ' At {{0}} {{1}}, this takes {{2}} = {{3}} min.', format(speed.abs()), unitName(units.rate), calculation, format(delay))
        + (now.cmp(0) === 0 ? '' : tr(' От начала отсчёта {{0}} + {{1}} = {{2}} мин.',
          ' The time since the start is {{0}} + {{1}} = {{2}} min.', format(now), format(delay), format(now.add(delay)))),
    };
    return { id, stage, delay, reason };
  }

  const intervals: Interval[] = [];
  const starts: Premises['starts'] = new Map();
  const switchedAt = new Map<string, Rational>();
  while (true) {
    if (stock?.cmp(extent) === 0) {
      actors = new Map([...actors].map(([id, motion]) => [id, {...motion, rate:number(0)}]));
      break;
    }
    const candidates = [...actors.values()].map(candidate).filter((c): c is Candidate => c !== undefined);
    const switchDelay = candidates.reduce<Rational | undefined>((min, c) => !min || c.delay.cmp(min) < 0 ? c.delay : min, undefined);
    const total = stock && switchDelay?.cmp(0) !== 0 ? netRate({start:now,actors}) : number(0);
    if (order === 'prefix' && total.terms.size) break;
    const rate = total.exact();
    const finish = stock && minutesToStock(stock, extent, rate, period);
    const finishing = finish && (!switchDelay || finish.cmp(switchDelay) <= 0);
    const delay = finishing ? finish : switchDelay;
    if (!delay) break;
    if (delay.cmp(0) > 0) {
      const end = now.add(delay);
      intervals.push({ start: now, end, actors });
      actors = new Map([...actors].map(([id, motion]) => [id, later(motion, delay, period)]));
      stock = stock?.add(rate.mul(delay).div(period));
      now = end;
    }
    if (finishing) continue;
    for (const { id, stage, reason, delay: d } of candidates) {
      if (d.cmp(delay) !== 0) continue;
      const authored = read(stage.rate, units.rate);
      if (scene.finiteWork && !authored.terms.size && authored.constant.cmp(0) < 0)
        throw new Contradiction(tr('Темп выполнения конечного заказа должен быть неотрицательным.', 'A finite order requires nonnegative production rates.'));
      if (stage.docked && (!water || authored.exact().cmp(0) !== 0))
        throw new Contradiction(tr('На этапе стоянки у берега собственная скорость должна быть нулевой.', 'A vessel moored at the bank must have zero commanded speed.'));
      const motion = actors.get(id)!;
      const rate = water && !stage.docked ? authored.plus(read(riverCurrent(scene, motion.actor), units.rate)) : authored;
      if (stage.start.kind !== 'afterPrevious' && switchedAt.get(id)?.cmp(now) === 0 && rate.minus(motion.rate).exact().cmp(0) !== 0)
        throw new Contradiction(tr('В один момент участнику назначены две разные скорости.', 'The participant has two different speeds assigned at the same instant.'));
      actors.set(id, { ...motion, next: motion.next + 1, rate, throughWater:water && !stage.docked ? authored : undefined });
      switchedAt.set(id, now);
      if (reason) {
        const startsMoving = !isAccumulation(scene.environment) && !motion.rate.terms.size && motion.rate.constant.cmp(0) === 0
          && !rate.terms.size && rate.constant.cmp(0) !== 0;
        const name = actorProseName(motion.actor, 'start');
        if (startsMoving) {
          reason.body += tr(' {{0}} начинает движение в этот момент.', ' {{0}} starts moving at this time.', name);
        } else if (scene.environment === 'road') {
          // A reached landmark already explains the event. Add only a known change in motion.
          if (!motion.rate.terms.size && !rate.terms.size) {
            const before = motion.rate.constant, after = rate.constant;
            if (before.cmp(0) * after.cmp(0) < 0)
              reason.body += tr(' Здесь {{0}} поворачивает обратно.', ' Here {{0}} turns back.', actorProseName(motion.actor));
            else if (after.cmp(0) === 0 && before.cmp(0) !== 0)
              reason.body += tr(' Здесь {{0}} останавливается.', ' Here {{0}} stops.', actorProseName(motion.actor));
            else if (after.cmp(before) !== 0)
              reason.body += tr(' {{0}} продолжает движение со скоростью {{1}} {{2}}.', ' {{0}} continues at {{1}} {{2}}.',
                name,format(after.abs()),unitName(units.rate));
          }
        } else {
          reason.body += tr(' {{0}} начинает следующий этап.', ' {{0}} starts the next stage.', name);
        }
      }
      starts.set(stage.id, { time: now, reason });
    }
  }
  intervals.push({ start: now, actors });
  return { intervals, starts, extent, period };
}

export function participant(interval: Interval, id: string): Motion {
  const motion = interval.actors.get(id);
  if (!motion) throw new Contradiction(tr('В вопросе указан отсутствующий участник.', 'The question refers to a missing participant.'));
  return motion;
}

export function netRate(interval: Interval): Linear {
  return [...interval.actors.values()].reduce((sum, motion) => sum.plus(motion.rate), number(0));
}

export function at(motion: Motion, elapsed: Rational, proof: Premises) {
  return motion.position.plus(motion.rate.times(elapsed.div(proof.period)));
}
