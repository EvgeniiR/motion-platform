import { describe, expect, it } from 'vitest';
import { type Lesson, type Scalar, type Stage } from '../domain/model';
import { validateLesson } from '../domain/validation';
import { createTaskSnapshot, decodeTaskSnapshot, openTaskCopy } from '../sharing/snapshot';
import { solve } from './solve';

function stage(id: string, minutes: string, rate: Scalar): Stage {
  return { id, start: { kind: 'time', minutes }, rate };
}
function race(first: Scalar, second: Scalar, options: Partial<Extract<Lesson['question'], {kind: 'firstCoincidence'}>> = {}) {
  const question = { kind: 'firstCoincidence' as const, firstId: 'a', secondId: 'b', afterMinutes: '0', ...options };
  return { question, id: 'event', title: 'Event', parameters: [],
    scene: { unit: 'm', period: 'minute', environment: 'ring', extent: '12', duration: '10', landmarks: [],
      actors: [
        { id: 'a', name: 'A', glyph: 'runner', initial: '0', color: '#123', stages: [stage('one', '0', first)] },
        { id: 'b', name: 'B', glyph: 'runner', initial: '0', color: '#456', stages: [stage('two', '0', second)] },
      ] },
  } satisfies Lesson;
}
function time(lesson: Lesson, expected: string) {
  expect(solve(lesson)).toMatchObject({ status: 'solved', answer: expected + ' мин от начала' });
}

describe('numbered instants on exact stage intervals', () => {
  it('counts the second right angle strictly after 03:00, including both quarter-turn phases', () => {
    const problem: Lesson = race('1/2', '6', { ordinal: 2, separation: {param: 'angle'} });
    Object.assign(problem.scene, { environment: 'clock', unit: 'deg', extent: '360' });
    Object.assign(problem.scene.actors[0], { initial: '90', glyph: 'hourHand', name: 'Часовая стрелка' });
    Object.assign(problem.scene.actors[1], { glyph: 'minuteHand', name: 'Минутная стрелка' });
    problem.parameters = [{ id: 'angle', label: 'Угол', value: '1/4', given: true, unit: 'turn' }];
    time(problem, '720/11');
    const proof = solve(problem).steps.map(step => step.body).join(' ');
    expect(proof).toContain('часовая стрелка у отметки 3, минутная — у отметки 12. Между ними 90°');
    expect(proof).toContain('360° ÷ 60 = 6°, часовая — 360° ÷ 720 = 0,5°');
    expect(proof).toContain('5,5°/мин');
    expect(proof).toContain('прямой угол с противоположной стороны');
    expect(proof).toContain('180 + 180 = 360°');
    expect(proof).not.toMatch(/остаток|0·360|Прибавляем к 0 мин/);
  });

  it('reads edited hand positions and opposite directions from the scene', () => {
    const clock: Lesson = race('1/2','-6');
    Object.assign(clock.scene, {environment:'clock', unit:'deg', extent:'360'});
    Object.assign(clock.scene.actors[0], {initial:'47.5', glyph:'hourHand', name:'Часовая стрелка'});
    Object.assign(clock.scene.actors[1], {initial:'210', glyph:'minuteHand', name:'Минутная стрелка'});
    const result = solve(clock);
    expect(result.answerKey).toBe('25');
    expect(result.steps[0].body).toContain('47,5°');
    expect(result.steps[0].body).toContain('210°');
    expect(result.steps[1].body).toContain('−6,5°/мин');
    expect(result.steps[1].model?.rows.map(row => row.values[0])).toEqual(['0,5', '−6', '−6 − 0,5 = −6,5']);
    expect(result.steps[2].body).toContain('162,5° по часовой стрелке');
  });

  it('explains a full relative turn between successive coincidences and both uneven gaps for a general angle', () => {
    const clock: Lesson = race('1/2', '6', { ordinal: 10 });
    Object.assign(clock.scene, { environment: 'clock', unit: 'deg', extent: '360' });
    Object.assign(clock.scene.actors[0], { initial: '47.5', glyph: 'hourHand' });
    Object.assign(clock.scene.actors[1], { initial: '210', glyph: 'minuteHand' });
    const coincidence = solve(clock);
    expect(coincidence.answer).toBe('625 мин от начала');
    expect(coincidence.steps.map(step => step.body).join(' ')).toContain('197,5 + 9·360 = 3437,5°');
    const arbitrary = solve(race('0', '1', { ordinal: 3, separation: '2' }));
    expect(arbitrary.steps.map(step => step.body).join(' ')).toContain('смещения по направлению относительного движения равны 2 м и 10 м');
    expect(arbitrary.steps[2].model?.rows.map(row => row.values)).toEqual([['2', '2'], ['10', '10']]);
    expect(arbitrary.answer).toBe('14 мин от начала');
  });

  it('cancels a shared hidden speed and skips directly to the requested lap', () => {
    const v = { param: 'v' };
    const problem: Lesson = race(v, { op: 'add', left: v, right: '21' }, { ordinal: 3 });
    Object.assign(problem.scene, { unit: 'km', period: 'hour', extent: '14' });
    problem.scene.actors[0].initial = '7';
    problem.parameters = [{ id: 'v', label: 'v', unit: 'km/h', given: false, get value(): string { throw new Error('Read hidden speed'); } }];
    time(problem, '100');
    expect(solve(problem).steps[0].model?.rows.map(row => row.values[0])).toEqual(['v + 21', 'v', '(v + 21) − v = 21']);
  });

  it('merges the two residues at zero and at half a turn and handles a huge ordinal without enumerating', () => {
    const problem = race('0', '1', { ordinal: Number.MAX_SAFE_INTEGER, separation: '6' });
    time(problem, '108086391056891886');
    problem.question.separation = '0';
    time(problem, '108086391056891892');
  });

  it('counts negative relative motion, nonzero starting phase and an exact qualifying cutoff', () => {
    const problem = race('1', '-2', { ordinal: 3, separation: '2', afterMinutes: '1/3' });
    problem.scene.actors[1].initial = '3';
    // 3 - 3t equals ±2 (mod 12). Hits at 1/3, 5/3, 13/3, 17/3, ...
    time(problem, '17/3');
  });

  it('counts a root at a reversal only once, before moving through the next opposite residue', () => {
    const problem = race('0', '1', { ordinal: 2, separation: '2' });
    problem.scene.actors[1].stages.push(stage('turn', '2', '-1'));
    time(problem, '6');
    problem.question.afterMinutes = '2';
    time(problem, '14');
  });

  it('distinguishes the onset of a continuous match from the nonexistent next matching instant', () => {
    const problem = race('0', '1', { ordinal: 1, separation: '2' });
    problem.scene.actors[1].stages.push(stage('pause', '2', '0'), stage('go', '4', '1'));
    time(problem, '2');
    problem.question.ordinal = 2;
    expect(solve(problem)).toMatchObject({ status: 'unreachable', answer: expect.stringContaining('не существует') });
    problem.question.afterMinutes = '3';
    expect(solve(problem).status).toBe('unreachable');
    problem.question.afterMinutes = '4';
    time(problem, '16');
  });

  it('keeps permanent separation distinct from continuous occupation or missing facts', () => {
    const problem: Lesson = race('4', '4', { ordinal: 5, separation: '2' });
    expect(solve(problem)).toMatchObject({ status: 'unreachable', answer: expect.stringContaining('не наступит') });
    problem.question = { kind: 'firstCoincidence', firstId: 'a', secondId: 'b', afterMinutes: '0', separation: { param: 's' } };
    problem.parameters = [{ id: 's', label: 's', unit: 'm', value: '6', given: false }];
    problem.scene.actors[1].stages[0].rate = '5';
    expect(solve(problem).status).toBe('underdetermined');
  });

  it('counts separate meetings on a straight route without reusing a shared endpoint', () => {
    const problem: Lesson = race('0', '1', { ordinal: 2 });
    problem.scene.environment = 'road';
    problem.scene.actors[1].initial = '-1';
    problem.scene.actors[1].stages.push(stage('faster', '1', '2'), stage('turn', '3', '-1'));
    time(problem, '7');
  });
});

describe('meeting question interchange', () => {
  it('preserves explicit ordinal and scalar shape in a public snapshot and strips extra fields', () => {
    const separation: Scalar = { op: 'div', left: { param: 'span' }, right: '3' };
    Object.assign(separation, { cachedPrivate: 'private value' });
    const problem: Lesson = race('0', '1', { ordinal: 4, separation });
    problem.parameters = [{ id: 'span', label: 'S', unit: 'm', given: true, value: '12' }];
    const snapshot = createTaskSnapshot({ version: 1, lesson: problem, notes: [] });
    expect(snapshot.lesson.question).toEqual({ ...problem.question, separation: { op: 'div', left: { param: 'span' }, right: '3' } });
    const restored = openTaskCopy(decodeTaskSnapshot(JSON.parse(JSON.stringify(snapshot))));
    time(restored.lesson, '20');
    const old = race('0', '1');
    const oldCopy = createTaskSnapshot({ version: 1, lesson: old, notes: [] });
    expect(oldCopy.lesson.question).toEqual(old.question);
    time(oldCopy.lesson, '12');
  });

  it('checks ordinals, units and the separation range for each environment', () => {
    for (const ordinal of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, '2', null]) {
      const problem = race('0', '1');
      Object.assign(problem.question, {ordinal});
      expect(() => validateLesson(problem)).toThrow(/ordinal/);
    }
    const problem: Lesson = race('0', '1', { separation: { param: 's' } });
    problem.parameters = [{ id: 's', label: 'S', unit: 'min', value: '3', given: true }];
    expect(() => validateLesson(problem)).toThrow(/units/i);
    problem.parameters[0].unit = 'm';
    for (const bad of ['-1', '7']) {
      problem.parameters[0].value = bad;
      expect(() => validateLesson(problem)).toThrow(/separation/);
    }
    problem.parameters[0].value = '3';
    problem.scene.environment = 'road';
    expect(() => validateLesson(problem)).not.toThrow();
    problem.scene.environment = 'work';
    expect(() => validateLesson(problem)).toThrow(/separation/);
  });
});
