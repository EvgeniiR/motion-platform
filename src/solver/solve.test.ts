import { describe, expect, it } from 'vitest';
import type { Actor, Environment, Lesson, Question, Scalar, Stage } from '../domain/model';
import { withAppLocale } from '../i18n/locale';
import { solve } from './solve';

const time = (id: string, minutes: Scalar, rate: Scalar): Stage => ({ id, rate, start: { kind: 'time', minutes } });
const value = (param: string): Scalar => ({ param });
const actor = (id: string, initial: Scalar, ...stages: Stage[]): Actor => ({ id, name: id, initial, stages, color: '#123', glyph: 'runner' });
function lesson(environment: Environment, actors: Actor[], question: Question): Lesson {
  return {
    id: 'arbitrary-id', title: 'Test', parameters: [],
    scene: { environment, actors, period: 'hour', unit: 'km', extent: '30', duration: '10', landmarks: [] }, question,
  };
}
function pursuit() {
  const problem = lesson('road', [
    actor('leader', '0', time('start', '0', '12')),
    actor('follower', '0', { id: 'pursuit', rate: value('speed'), start: { kind: 'reaches', actorId: 'leader', markId: 'M' } }),
  ], { kind: 'catch', firstId: 'leader', secondId: 'follower', afterStageId: 'pursuit' });
  problem.parameters = [{ id: 'speed', label: 'Скорость второго', given: true, unit: 'км/ч', value: '18' }];
  problem.scene.landmarks.push({ id: 'M', label: 'М', at: '6' });
  return problem;
}

describe('stage equations from stated facts', () => {
  it('derives both pursuit answers and the starting instant even beyond the viewport', () => {
    const problem = pursuit();
    for (const [mark, start, meeting, place] of [['6', '30', '90', '18'], ['9', '45', '135', '27']]) {
      problem.scene.landmarks[0].at = mark;
      const result = solve(problem);
      expect(result).toMatchObject({ status: 'solved', answer: meeting + ' мин от начала, на отметке ' + place + ' км' });
      expect(result.steps[0].body).toContain(start);
    }
    problem.parameters[0].value = '24';
    expect(solve(problem).answer).toBe('90 мин от начала, на отметке 18 км');
  });

  it('erases hidden values before arithmetic and proves ambiguity with distinct admissible outcomes', () => {
    const problem = pursuit();
    problem.parameters[0].given = false;
    Object.defineProperty(problem.parameters[0], 'value', { get() { throw new Error('Hidden value accessed'); } });
    const result = solve(problem);
    expect(result.status).toBe('underdetermined');
    expect(result.steps).toHaveLength(2);
    expect(result.steps[0].body).not.toEqual(result.steps[1].body);
  });

  it('distinguishes impossible meetings and contradictory stage starts', () => {
    const problem = pursuit();
    problem.parameters[0].value = '12';
    expect(solve(problem).status).toBe('unreachable');
    problem.scene.actors[0].stages[0].rate = '-1';
    expect(solve(problem).status).toBe('unreachable');
    problem.scene.actors[0].stages.push(time('conflict', '0', '2'));
    expect(solve(problem).status).toBe('inconsistent');
  });

  it('finds a meeting at the boundary before the participants reverse direction', () => {
    const problem = lesson('road', [
      actor('a', '0', time('a0', '0', '2'), time('a1', '4', '-2')),
      actor('b', '8', time('b0', '0', '0'), time('b1', '4', '1')),
    ], { kind: 'catch', firstId: 'a', secondId: 'b', afterStageId: 'a0' });
    problem.scene.period = 'minute';
    expect(solve(problem).answer).toBe('4 мин от начала, на отметке 8 км');
  });

  it('derives head-on meeting time and explains uniform separation on the line', () => {
    const problem = lesson('road', [
      actor('a', '0', time('a0', '0', '12')), actor('b', '10', time('b0', '0', '-8')),
    ], { kind: 'firstCoincidence', firstId: 'a', secondId: 'b', afterMinutes: '0' });
    let result = solve(problem);
    expect(result).toMatchObject({ status: 'solved', answer: '30 мин от начала' });
    expect(result.steps[0]).toMatchObject({title:'Скорость сближения', body:expect.stringContaining('12 + 8 = 20 км/ч')});
    expect(result.steps.map(step => step.body).join(' ')).toContain('10 ÷ 20 × 60 = 30');
    problem.scene.actors[0].stages[0].rate = '-12';
    problem.scene.actors[1].stages[0].rate = '8';
    result = solve(problem);
    expect(result.status).toBe('unreachable');
    expect(result.steps[0]).toMatchObject({title:'Скорость удаления', body:expect.stringContaining('12 + 8 = 20 км/ч')});
    problem.scene.actors[1].initial = '0';
    expect(solve(problem).steps[0].body).toContain('участники находятся в одной точке');
    problem.scene.actors[1].stages[0].rate = '-12';
    expect(solve(problem).steps.at(-1)?.body).toMatch(/совпад|кажд|промежут/u);
  });

  it('calculates uniform river legs with signed current and docked stops', () => {
    const problem = lesson('river', [actor('boat', '0',
      time('outward', '0', '5'), { id: 'return', rate: '-5', start: { kind: 'distance', actorId: 'boat', distance: '12' } },
      { ...time('moored', '180', '0'), docked: true },
    )], { kind: 'position', actorId: 'boat', minutes: '300' });
    problem.scene.current = '1';
    expect(solve(problem).answer).toBe('8 км');
  });

  it('accumulates signed contributions, clips at capacity, and starts the next interval from that boundary', () => {
    const problem = lesson('tank', [actor('in', '0', time('start', '0', '8')), actor('out', '0', time('open', '0', '-3'), time('close', '4', '0'))], { kind: 'stockTarget', target: '60' });
    Object.assign(problem.scene, { period: 'minute', unit: 'L', extent: '60', initialStock: '12' });
    const result = solve(problem);
    expect(result.answer).toBe('7,5 мин от начала');
    expect(result.steps.map(s => s.body).join(' ')).toContain('32 л');
    problem.scene.actors[1].stages.push(time('again', '10', '-18'));
    problem.question = { kind: 'stockTarget', target: '2' };
    expect(solve(problem).answer).toBe('15,8 мин от начала');
    problem.question.target = '61';
    expect(solve(problem).status).toBe('unreachable');
  });

  it('uses the finite-order stop for target and participant observations', () => {
    const problem = lesson('work', [
      actor('a','0',time('start','0','3')),
      actor('b','0',time('join','10','5')),
    ], {kind:'stockTarget', target:'24'});
    Object.assign(problem.scene,{period:'minute',unit:'item',extent:'24',duration:'30',finiteWork:true});
    problem.observations = [{id:'stock',quantity:{kind:'stock'},minutes:'15',value:'24'}];
    expect(solve(problem).answerKey).toBe('8');
    problem.question = {kind:'stockTarget',target:'25'};
    expect(solve(problem).status).toBe('unreachable');
    problem.question = {kind:'position',actorId:'b',minutes:'15'};
    expect(solve(problem).answerKey).toBe('0');
    problem.observations[0].value = '25';
    expect(solve(problem).status).toBe('inconsistent');
    problem.parameters = [{id:'rate',label:'Rate',unit:'item/min',given:false,value:'6'}];
    problem.scene.actors[0].stages[0].rate = value('rate');
    problem.observations[0].value = '24';
    problem.observations.push({id:'early',quantity:{kind:'stock'},minutes:'4',value:'12'});
    problem.question = {kind:'stockTarget',target:'24'};
    expect(solve(problem).answerKey).toBe('8');
  });

  it('can answer a finite order from its initial stock or bounds while future rates remain unknown', () => {
    const problem = lesson('work', [actor('a','0',time('start','0',value('rate')))], {kind:'stockTarget', target:'1'});
    Object.assign(problem.scene,{unit:'item',period:'minute',extent:'5',initialStock:'1',finiteWork:true});
    problem.parameters = [{id:'rate',label:'Rate',unit:'item/min',given:false,value:'3',domain:{min:'0',minExclusive:true}}];

    const starting = solve(problem);
    expect(starting).toMatchObject({status:'solved',answerKey:'0',answer:'0 мин от начала'});
    expect(starting.steps.at(-1)?.body).toContain('1 шт. Цель');
    expect(withAppLocale('en', () => solve(problem).steps.at(-1)?.body)).toContain('1 item. The target');
    problem.question = {kind:'stockTarget',target:'1',answerUnit:'h'};
    expect(solve(problem)).toMatchObject({status:'solved',answerKey:'0',answer:'0 ч от начала'});
    problem.question = {kind:'stockTarget',target:'6'};
    const impossible = solve(problem);
    expect(impossible).toMatchObject({status:'unreachable',answer:'Заданное количество выходит за пределы заказа.'});
    expect(impossible.steps.at(-1)?.body).toContain('между 0 и 5 шт. Цель');
    expect(withAppLocale('en', () => solve(problem).steps.at(-1)?.body)).toContain('between 0 and 5 items. The target');
    problem.question = {kind:'stockTarget',target:'2'};
    expect(solve(problem).status).toBe('underdetermined');

    problem.question = {kind:'stockTarget',target:'1'};
    problem.observations = [{id:'stock',quantity:{kind:'stock'},minutes:'0',value:'2'}];
    expect(solve(problem).status).toBe('inconsistent');
  });

  it('recognizes a free common rate cancels in relative motion', () => {
    const problem = lesson('ring', [
      actor('a', '0', time('a0', '0', value('u'))),
      actor('b', '0', time('b0', '0', { op: 'add', left: value('u'), right: '21' })),
    ], { kind: 'firstCoincidence', firstId: 'a', secondId: 'b', afterMinutes: '0' });
    problem.parameters = [{ id: 'u', label: 'u', unit: 'км/ч', given: false, value: '23457' }];
    const result = solve(problem);
    expect(result).toMatchObject({ status: 'solved', answer: '600/7 мин от начала' });
    expect(result.steps.map(s => s.body).join(' ')).not.toContain('23457');
    problem.question = { kind: 'position', actorId: 'b', minutes: '20' };
    expect(solve(problem).status).toBe('underdetermined');
  });

  it('uses the next strictly later clockwise or counterclockwise root', () => {
    const problem = lesson('clock', [actor('h', '0', time('h0', '0', '1/2')), actor('m', '0', time('m0', '0', '6'))],
      { kind: 'firstCoincidence', firstId: 'h', secondId: 'm', afterMinutes: '720/11' });
    Object.assign(problem.scene, { period: 'minute', extent: '360', unit: 'deg' });
    expect(solve(problem).answer).toBe('1440/11 мин от начала');
    problem.scene.actors.reverse();
    problem.question = { kind: 'firstCoincidence', firstId: 'm', secondId: 'h', afterMinutes: '0' };
    expect(solve(problem).answer).toBe('720/11 мин от начала');
    problem.scene.actors[1].stages[0].rate = '6';
    expect(solve(problem)).toMatchObject({ status: 'unreachable', answer: expect.stringContaining('Первого') });
  });

  it('converts declared units before solving and rejects incompatible dimensions even on hidden values', () => {
    const problem = pursuit();
    problem.parameters[0].value = '5';
    problem.parameters[0].unit = 'm/s';
    expect(solve(problem).answer).toBe('90 мин от начала, на отметке 18 км');
    problem.parameters[0].given = false;
    problem.parameters[0].unit = 'L';
    expect(solve(problem).status).toBe('inconsistent');
  });

  it('checks observation-derived bindings against the original conditions before revealing an answer', () => {
    const problem = pursuit();
    problem.parameters[0].given = false;
    problem.scene.duration = '120';
    problem.observations = [{ id: 'read', quantity: { kind: 'position', actorId: 'follower' }, minutes: '60', value: '9' }];
    let result = solve(problem);
    expect(result.answer).toBe('90 мин от начала, на отметке 18 км');
    expect(result.steps.map(step => step.body).join(' ')).toContain('Скорость второго');
    problem.observations.push({ ...problem.observations[0], id: 'other', value: '8' });
    result = solve(problem);
    expect(result.status).toBe('inconsistent');
  });

  it('retains an editable author-defined question outside automatic coverage', () => {
    const problem = lesson('road', [], { kind: 'custom', text: 'Как изменится график?' });
    expect(solve(problem).status).toBe('unsupported');
  });

  it('reserves unsupported for cases without either a proof or two different witnesses', () => {
    const problem = lesson('road', [
      actor('a', '0', time('a0', '0', {
        op: 'div', left: value('u'), right: value('u'),
      })),
    ], { kind: 'position', actorId: 'a', minutes: '60' });
    problem.parameters = [{ id: 'u', label: 'u', value: '15', given: false, unit: '' }];
    expect(solve(problem).status).toBe('unsupported');
  });
});
