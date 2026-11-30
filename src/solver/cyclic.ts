import { actorProseName } from '../content/actorProseName'
import { tr } from '../i18n/messages'
import type { Question } from '../domain/model';
import { q, Rational } from '../domain/rational';
import { format, label, type Problem, type Solution, type Step, unitName } from './facts';
import { differenceText, divisionText, signedValue } from './notation';
import { participant, type Premises } from './intervals';
import { modelTable } from './modelTable';

export function continuousMatch(start: Rational, steps: Step[]): Solution {
  steps.push({ title: tr('Совместное движение', 'Moving together'), body: tr('Условие выполняется непрерывно после {{0}} мин. Между началом этого промежутка и любым следующим подходящим моментом есть ещё один.',
    'The condition holds continuously after {{0}} min. For any matching time after the start of this interval, there is an earlier matching time within the interval.',
    format(start)) });
  return { status: 'unreachable', answer: tr('Первого отдельного момента после {{0}} мин не существует.',
    'There is no first matching instant after {{0}} min.',
    format(start)), steps };
}

// Count on (left, right]. A turn exactly at a root belongs to the preceding interval.
// Distinct positive offsets in (0, L] repeat once per relative revolution.
function arcOffsets(phase: Rational, direction: number, residues: Rational[], extent: Rational) {
  return residues.map(residue => {
    const arc = residue.sub(phase).mul(direction).mod(extent);
    return arc.cmp(0) === 0 ? extent : arc;
  }).sort((a, b) => a.cmp(b));
}

function matchingPhases(separation: Rational, circle: Rational) {
  return separation.cmp(0) === 0 || separation.mul(2).cmp(circle) === 0
    ? [separation] : [separation, circle.sub(separation)];
}

function countCrossings(travel: Rational, offsets: Rational[], circle: Rational): bigint {
  return offsets.reduce((n, offset) => travel.cmp(offset) < 0 ? n : n + 1n + travel.sub(offset).div(circle).floor(), 0n);
}

/** Count the occurrences a strict cutoff excludes, using the same interval
 * endpoints and phases as the ordinal solver. A matching stretch is continuous. */
export function excludedCyclicMatches(proof: Premises, question: Extract<Question, {kind:'firstCoincidence'}>,
  cutoff: Rational, separation: Rational): string {
  const residues = matchingPhases(separation, proof.extent);
  let count = 0n;
  for (const interval of proof.intervals) {
    if (interval.start.cmp(cutoff) >= 0) break;
    const first = participant(interval, question.firstId);
    const second = participant(interval, question.secondId);
    const phase = second.position.minus(first.position).exact().mod(proof.extent);
    const speed = second.rate.minus(first.rate).exact();
    if (speed.cmp(0) === 0) {
      if (residues.some(value => value.cmp(phase) === 0)) return 'continuous';
      continue;
    }
    const end = interval.end && interval.end.cmp(cutoff) < 0 ? interval.end : cutoff;
    const travel = speed.abs().mul(end.sub(interval.start)).div(proof.period);
    count += countCrossings(travel, arcOffsets(phase, speed.cmp(0), residues, proof.extent), proof.extent);
  }
  return count.toString();
}

export function cyclicMeeting(problem: Problem, proof: Premises, question: Extract<Question, { kind: 'firstCoincidence' }>,
  after: Rational, separation: Rational, ordinal: number): Solution {
  const clock = problem.scene.environment === 'clock';
  const circle = proof.extent;
  const scale = clock ? q(360).div(circle) : q(1);
  const unit = clock ? '°' : ' ' + unitName(problem.scene.unit);
  const perHour = problem.scene.period === 'hour';
  const rateUnit = unit + '/' + unitName(perHour ? 'h' : 'min');
  const magnitude = (value: Rational) => format(value.mul(scale));
  const measure = (value: Rational) => magnitude(value) + unit;
  const overlap = separation.cmp(0) === 0;
  const opposite = separation.mul(2).cmp(circle) === 0;
  const quarter = separation.mul(4).cmp(circle) === 0;
  const residues = matchingPhases(separation, circle);
  const event = overlap ? (clock ? tr('Совпадение', 'Overlap') : tr('Встреча', 'Meeting'))
    : clock ? (quarter ? tr('Прямой угол', 'Right angle') : opposite ? tr('Развёрнутый угол', 'Straight angle') : tr('Угол {{0}}', 'Angle of {{0}}', measure(separation)))
      : opposite ? tr('Противоположные точки', 'Diametrically opposite points') : tr('Дуга {{0}}', 'Arc of {{0}}', measure(separation));
  const steps: Step[] = [];
  let remaining = BigInt(ordinal);
  for (const interval of proof.intervals) {
    if (interval.end && interval.end.cmp(after) <= 0) continue;
    const first = participant(interval, question.firstId);
    const second = participant(interval, question.secondId);
    const relativeRate = second.rate.minus(first.rate);
    const speed = relativeRate.exact();
    const start = interval.start.cmp(after) > 0 ? interval.start : after;
    const phase = second.position.minus(first.position).plus(
      relativeRate.times(start.sub(interval.start).div(proof.period)),
    ).exact().mod(circle);
    const shorter = phase.mul(2).cmp(circle) > 0 ? circle.sub(phase) : phase;
    const moment = start.cmp(0) === 0 ? tr('В начале отсчёта', 'At the start,') : tr('Через {{0}} мин от начала', 'At {{0}} min from the start,', format(start));
    const hand = (glyph: string) => glyph === 'hourHand' || glyph === 'minuteHand';
    const hands = clock && hand(first.actor.glyph) && hand(second.actor.glyph);
    const pair = hands ? tr('стрелками', 'the hands') : tr('участниками', 'the participants');
    let configuration = clock ? tr('угол между {{0}} равен {{1}}', 'the angle between {{0}} is {{1}}', pair, measure(shorter))
      : tr('расстояние по меньшей дуге между участниками равно {{0}}',
        'the shorter arc between the participants has length {{0}}',
        measure(shorter));
    if (shorter.cmp(0) === 0) configuration = hands ? tr('стрелки совпадают', 'the hands overlap') : tr('участники находятся в одной точке', 'the participants are at the same point');
    if (hands && start.cmp(0) === 0 && !first.position.terms.size && !second.position.terms.size && shorter.cmp(0) !== 0) {
      const clockMark = (at: Rational) => {
        const mark = at.mod(circle).mul(12).div(circle);
        return mark.denominator === 1n ? (mark.numerator || 12n).toString() : undefined;
      };
      const firstMark = clockMark(first.position.constant);
      const secondMark = clockMark(second.position.constant);
      if (firstMark && secondMark && first.actor.glyph !== second.actor.glyph) {
        const hourFirst = first.actor.glyph === 'hourHand';
        configuration = tr('часовая стрелка у отметки {{0}}, минутная — у отметки {{1}}. Между ними {{2}}',
          'the hour hand points to {{0}} and the minute hand to {{1}}. They are {{2}} apart',
          hourFirst ? firstMark : secondMark, hourFirst ? secondMark : firstMark, measure(shorter));
      } else {
        configuration = tr('положения по часовой стрелке от 12 равны {{0}} ({{1}}) и {{2}} ({{3}}). Между стрелками {{4}}',
          'the clockwise positions from 12 are {{0}} ({{1}}) and {{2}} ({{3}}). The hands are {{4}} apart',
          measure(first.position.constant.mod(circle)), actorProseName(first.actor),
          measure(second.position.constant.mod(circle)), actorProseName(second.actor), measure(shorter));
      }
    }
    const excluded = start.cmp(after) === 0 && shorter.cmp(separation) === 0
      ? tr(' Этот момент пропускаем. Считаем только следующие положения.',
        ' Exclude this instant and count only later occurrences.') : '';
    const initialCaption = clock ? tr('Угол в начале промежутка', 'Angle at the start of the interval')
      : tr('Расстояние по дуге в начале промежутка', 'Arc distance at the start of the interval');
    const initialStep: Step = {
      title:initialCaption, moment:{minutes:start.toString(), caption:initialCaption},
      body:moment + ' ' + configuration + '.' + excluded,
    };
    // Dial marks and clockwise angles describe the same relative position.
    if (hands) initialStep.methodKey = ['clock-angle', start.cmp(0) === 0 ? 'initial' : 'later',
      shorter.cmp(0) === 0 ? 'overlap' : 'apart', excluded ? 'excluded' : 'regular'].join(':');
    steps.push(initialStep);
    const firstRate = label(first.rate.times(scale), problem);
    const secondRate = label(second.rate.times(scale), problem);
    const sense = tr('Положительное направление — по часовой стрелке. ', 'Take clockwise as positive. ');
    const verb = hands ? tr('поворачивается', 'turns') : tr('смещается', 'moves');
    const usualHandRates = hands && !perHour && second.actor.glyph === 'minuteHand' && first.actor.glyph === 'hourHand' &&
      !second.rate.terms.size && !first.rate.terms.size && second.rate.constant.mul(scale).cmp(6) === 0 &&
      first.rate.constant.mul(scale).cmp('1/2') === 0;
    const rateBody = usualHandRates
      ? tr('Оборот минутной стрелки занимает 60 мин, часовой — 12 ч, или 720 мин. За минуту минутная стрелка проходит 360° ÷ 60 = 6°, часовая — 360° ÷ 720 = 0,5°. Минутная выигрывает 6 − 0,5 = 5,5°/мин.',
        'The minute hand makes one turn in an hour and the hour hand in 12 hours, or 720 minutes. In one minute the minute hand turns 360° ÷ 60 = 6° and the hour hand turns 360° ÷ 720 = 0.5°. The minute hand gains 6 − 0.5 = 5.5°/min.')
      : sense + tr('{{1}} за {{0}} {{2}} на {{3}}{{4}}. {{5}} за то же время — на {{6}}{{4}}. Разность скоростей равна {{7}} = {{8}}{{9}}.',
        'In one {{0}}, {{1}} {{2}} {{3}}{{4}} and {{5}} {{2}} {{6}}{{4}}. Their relative velocity is {{7}} = {{8}}{{9}}.',
        (perHour ? tr('час', 'hour') : tr('минуту', 'minute')), actorProseName(second.actor), verb, secondRate, unit,
        actorProseName(first.actor), firstRate, differenceText(second.rate.times(scale), first.rate.times(scale), problem), magnitude(speed), rateUnit);
    const firstSigned = signedValue(first.rate.times(scale), problem);
    const secondSigned = signedValue(second.rate.times(scale), problem);
    const rateModel = usualHandRates ? undefined : modelTable(tr('Скорости в выбранном направлении', 'Velocities in the chosen direction'),
      [clock ? tr('Угловая скорость, {{0}}', 'Angular velocity, {{0}}', rateUnit.trim())
        : tr('Скорость, {{0}}', 'Velocity, {{0}}', rateUnit.trim())], [
        {label:first.actor.name, values:[firstSigned]},
        {label:second.actor.name, values:[secondSigned]},
        {label:tr('Второй относительно первого', 'Second relative to first'), values:[
          differenceText(second.rate.times(scale), first.rate.times(scale), problem) + ' = ' + signedValue(relativeRate.times(scale), problem),
        ], total:true},
      ]);
    steps.push({title:hands ? tr('Скорость относительного поворота', 'Relative angular velocity') : tr('Относительная скорость', 'Relative velocity'),
      body:rateBody, model:rateModel});
    if (speed.cmp(0) === 0) {
      if (residues.some(residue => residue.cmp(phase) === 0)) return continuousMatch(start, steps);
      steps.push({ title: tr('Постоянное расстояние', 'Constant separation'), body: tr('При равных скоростях расстояние между участниками сохраняется. На этом промежутке нужное положение не возникнет.',
        'With equal velocities, the separation stays constant, so the requested configuration never occurs during this interval.') });
      continue;
    }
    const offsets = arcOffsets(phase, speed.cmp(0), residues, circle);
    const end = interval.end;
    if (end) {
      const travel = end.sub(start).mul(speed.abs()).div(proof.period);
      const count = countCrossings(travel, offsets, circle);
      if (count < remaining) {
        steps.push({ title: tr('До смены движения', 'Before the stage changes'),
          body: tr('До {{0}} мин включительно пройден относительный путь {{1}}. Подходящих моментов на этом промежутке — {{2}}. Продолжаем со следующего этапа.',
            'By {{0}} min, the distance travelled relative to the other participant is {{1}}. The number of matching instants up to and including this time is {{2}}. Continue with the next stage.',
            format(end), measure(travel), count.toString()) });
        remaining -= count;
        continue;
      }
    }
    const perTurn = BigInt(offsets.length);
    const turns = (remaining - 1n) / perTurn;
    const withinTurn = Number((remaining - 1n) % perTurn);
    const lastArc = offsets[withinTurn];
    const distance = circle.mul(new Rational(turns)).add(lastArc);
    const wait = distance.div(speed.abs()).mul(proof.period);
    const time = start.add(wait);
    const equallySpaced = residues.length === 1 || quarter;
    const recurrence = quarter ? circle.div(2) : circle;
    let reasoning: string;
    if (equallySpaced) {
      const movement = clock ? tr('относительный поворот', 'relative rotation') : tr('смещение одного участника относительно другого', 'relative displacement');
      const nextEvent = overlap ? (hands ? tr('следующего совпадения стрелок', 'the next overlap of the hands') : tr('следующей встречи', 'the next meeting'))
        : clock ? (quarter ? tr('следующего прямого угла', 'the next right angle') : tr('следующего развёрнутого угла', 'the next straight angle')) : tr('следующего такого расположения на трассе', 'the next matching configuration on the track');
      reasoning = tr('До {{0}} требуется {{1}} на {{2}}.',
        'To reach {{0}}, the required {{1}} is {{2}}.',
        nextEvent, movement, measure(offsets[0]));
      if (hands && overlap) {
        if (phase.cmp(0) === 0) {
          reasoning = tr('Стрелки уже совпадают. До следующего совпадения одна должна обойти другую на полный оборот ({{0}}).',
            'The hands already overlap. They next meet after one full turn of relative motion ({{0}}).', measure(offsets[0]));
        } else if (usualHandRates) {
          reasoning = tr('Чтобы догнать часовую стрелку, минутной осталось отыграть {{0}}.',
            'The minute hand must gain {{0}} to catch the hour hand.', measure(offsets[0]));
        } else {
          reasoning = tr('Если считать стрелку «{{0}}» неподвижной, стрелке «{{1}}» до совпадения осталось пройти {{2}} по часовой стрелке.',
            'With {{0}} held fixed, {{1}} must turn {{2}} clockwise to meet it.',
            actorProseName(speed.cmp(0)>0 ? first.actor : second.actor), actorProseName(speed.cmp(0)>0 ? second.actor : first.actor), measure(offsets[0]));
        }
      }
      if (hands && quarter && shorter.cmp(separation) === 0 && ordinal === 2 && remaining === 2n) {
        reasoning = tr('Если считать одну стрелку неподвижной, другая сначала повернётся на пол-оборота и образует прямой угол с противоположной стороны. Ещё через пол-оборота получится второй прямой угол. Всего нужно 180 + 180 = 360°.',
          'Imagine holding one hand still. After half a relative turn the other hand forms a right angle on the opposite side. A further half turn gives the second right angle, so the total gain is 180 + 180 = 360°.');
      } else if (remaining > 1n) {
        const repeats = remaining - 1n;
        const additional = (repeats === 1n ? '' : repeats + '·') + magnitude(recurrence);
        const repetition = quarter
          ? (hands ? tr(' Следующий прямой угол получится, когда одна стрелка повернётся относительно другой ещё на пол-оборота',
            ' The hands form the next right angle after a further half turn of one hand relative to the other')
            : tr(' Два подходящих положения разделяет пол-оборота относительно другого участника',
              ' The two matching positions are half a turn apart relative to the other participant'))
          : tr(' Такое взаимное положение повторяется через один полный относительный оборот',
            ' The same configuration repeats after a full relative turn');
        reasoning += tr('{{0}} ({{1}}). {{2}}. Получаем {{3}} + {{4}} = {{5}}.',
          '{{0}} ({{1}}). {{2}}. The total is {{3}} + {{4}} = {{5}}.',
          repetition, measure(recurrence), (repeats === 1n ? tr('Прибавляем ещё один такой промежуток', 'Add one more such interval') : tr('Число добавочных промежутков равно {{0}}', 'The number of additional intervals is {{0}}', repeats.toString())), magnitude(offsets[0]), additional, measure(distance));
      }
    } else {
      reasoning = tr('Дуги {{0}} по обе стороны от первого участника соответствуют двум положениям за оборот. Для них смещения по направлению относительного движения равны {{1}}.',
        'An arc of {{0}} on either side of the first participant gives two matching positions per turn. The displacements in the direction of relative motion are {{1}}.',
        measure(separation), offsets.map(measure).join(tr(' и ', ' and ')));
      reasoning += turns === 0n ? tr(' Берём {{0}}.', ' Use {{0}}.', measure(lastArc))
        : tr(' Полные обороты и последний участок вместе дают {{0}}·{{1}} + {{2}} = {{3}}.',
          ' The complete turns and the final arc give {{0}}·{{1}} + {{2}} = {{3}}.',
          turns.toString(), magnitude(circle), magnitude(lastArc), measure(distance));
    }
    const caption = ordinal > 1 ? tr('{{0}} № {{1}}', '{{0}} #{{1}}', event, ordinal) : event;
    // List the distinct matching offsets in a single revolution. The ordinal
    // calculation above still handles arbitrarily many revolutions exactly.
    const offsetModel = !equallySpaced ? modelTable(
      clock ? tr('Два положения за оборот', 'Two configurations in one turn') : tr('Два положения за круг', 'Two configurations in one lap'),
      [clock ? tr('Относительный поворот, °', 'Relative turn, °')
        : tr('Относительный путь, {{0}}', 'Relative distance, {{0}}', unit.trim()),
      tr('Время до положения, мин', 'Time to the configuration, min')],
      offsets.map((offset, i) => ({
        label:tr('Положение {{0}}', 'Configuration {{0}}', i + 1),
        values:[magnitude(offset), format(offset.div(speed.abs()).mul(proof.period))],
      })),
    ) : undefined;
    steps.push({ title: caption, body: reasoning, model:offsetModel });
    const duration = tr('{{0}}{{1}} = {{2}} мин.',
      '{{0}}{{1}} = {{2}} min.',
      divisionText(distance.mul(scale), speed.abs().mul(scale)), (perHour ? ' × 60' : ''), format(wait));
    const fromStart = start.cmp(0) === 0 ? '' : tr(' От начала прошло {{0}} + {{1}} = {{2}} мин.',
      ' The time from the start is {{0}} + {{1}} = {{2}} min.',
      format(start), format(wait), format(time));
    const speedMagnitude = speed.cmp(0) < 0 ? tr('Для времени берём модуль относительной скорости {{0}}{{1}}. ',
      'To find the time, use the magnitude of the relative velocity, {{0}}{{1}}. ',
      magnitude(speed.abs()), rateUnit) : '';
    const finalMoment = {minutes:time.toString(), caption};
    steps.push({ title: tr('Время от начала', 'Time from the start'), moment:finalMoment, body: speedMagnitude + duration + fromStart });
    return { status: 'solved', answerKey:time.toString(), answer: tr('{{0}} мин от начала', '{{0}} min from the start', format(time)), steps,
      moment: finalMoment };
  }
  return { status: 'unreachable', answer: tr('Момент № {{0}} при заданном движении не наступит.',
    'Event #{{0}} never occurs with the given motion.',
    ordinal), steps };
}
