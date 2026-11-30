import { describe, expect, it } from 'vitest';
import type { Lesson, Parameter, Scalar } from '../domain/model';
import { catalog } from '../content/catalog';
import { solve } from './solve';

const variable = (param: string): Scalar => ({ param });
const operation = (op: 'add' | 'sub' | 'mul' | 'div', left: Scalar, right: Scalar): Scalar => ({ op, left, right });
function parameter(id: string, unit = '1'): Parameter {
  return { id, label: id, unit, given: false, value: '99' };
}
function inverse(parameters: Parameter[], id: string): Lesson {
  return { id: 'inverse', title: 'Test', parameters, relations: [],
    scene: { environment: 'work', unit: 'job', period: 'hour', extent: '1', duration: '400', landmarks: [], actors: [] },
    question: { kind: 'parameter', paramId: id } };
}
function given(problem: Lesson, left: Scalar, right: Scalar, unit = '1') {
  problem.relations!.push({ id: 'r' + problem.relations!.length, left, right, unit });
}
function sharedJob() {
  const t = parameter('t', 'h');
  t.role = 'duration';
  t.domain = { min: '0', minExclusive: true };
  const known = (id: string, value: string, unit: string) => ({ id, label: id, value, unit, given: true });
  const problem = inverse([t, known('job', '1', 'job'), known('joint', '6', 'h'), known('delay', '5', 'h')], 't');
  const first = operation('div', variable('job'), variable('t'));
  const second = operation('div', variable('job'), operation('add', variable('t'), variable('delay')));
  given(problem, operation('mul', operation('add', first, second), variable('joint')), variable('job'), 'job');
  return problem;
}
describe('inverse algebra from stated equations', () => {
  it('solves the two-worker equation, filters the negative root and checks the original units and denominators', () => {
    const problem = sharedJob();
    Object.defineProperty(problem.parameters[0], 'value', { get() { throw new Error('Sample was read'); } });
    const result = solve(problem);
    expect(result).toMatchObject({ status: 'solved', answer: '10 ч' });
    const proof = result.steps.map(step => step.title + ' ' + step.body).join('\n');
    expect(proof).toContain('169');
    expect(proof).toContain('6·(1/t + 1/(t + 5)) = 1');
    expect(proof).toContain('t² − 7t − 30 = 0');
    expect(proof).toContain('t ≠ 0, t + 5 ≠ 0');
    expect(proof).toContain('t > 0');
    expect(proof).toContain('6·(1/10 + 1/(10 + 5)) = 1');
    expect(proof).not.toMatch(/\bx\b/);
    expect(proof).toContain('Проверка в исходном равенстве');
    expect(result.steps.filter(step => step.title === 'Составляем уравнение')).toHaveLength(1);
  });

  it('explains the actual solo durations of the named workers when their rates match the given order', () => {
    const problem = sharedJob();
    const relation = problem.relations![0];
    const sum = (relation.left as Extract<Scalar, { op: string }>).left as Extract<Scalar, { op: string }>;
    const worker = (id: string, name: string, rate: Scalar) => ({
      id, name, initial: '0', color: '#123', glyph: 'worker' as const,
      stages: [{ id: id + '-start', rate, start: { kind: 'time' as const, minutes: '0' } }],
    });
    problem.scene.actors = [worker('b', 'Ирина', sum.right), worker('a', 'Борис', sum.left)];
    problem.parameters.find(p => p.id === 'delay')!.value = '9';
    const result = solve(problem);
    expect(result.answer).toBe('9 ч');
    expect(result.steps.find(step => step.title === 'Составляем уравнение')?.body)
      .toContain('Борис выполнит заказ за t часов, Ирина — за t + 9 часов');
    expect(result.steps.find(step => step.title === 'Проверка в исходном равенстве')?.body)
      .toContain('После вычисления получаем 1 = 1.');
    problem.scene.actors[1].stages[0].rate = '2';
    const generic = solve(problem).steps.find(step => step.title === 'Составляем уравнение')?.body;
    expect(generic).not.toContain('Борис');
    expect(generic).toContain('6·(1/t + 1/(t + 9)) = 1');
  });

  it('keeps the nonnegative duration premise when an explicit lower bound is removed', () => {
    const problem = sharedJob();
    delete problem.parameters[0].domain;
    problem.parameters[0].value = '-3';
    const result = solve(problem);
    expect(result).toMatchObject({ status: 'solved', answer: '10 ч' });
    expect(result.steps.find(s => s.title === 'Исключаем корень -3')?.body).toContain('Длительность не может быть отрицательной');
    problem.parameters[0].given = true;
    expect(solve(problem).status).toBe('inconsistent');
  });

  it('accepts positive and negative roots for an ordinary signed time offset', () => {
    const x = parameter('offset', 'h');
    x.label = 'Смещение времени';
    const problem = inverse([x], x.id);
    const offset = variable(x.id);
    given(problem, operation('mul', operation('sub', offset, '10'), operation('add', offset, '3')), '0', 'h*h');
    const result = solve(problem);
    expect(result.status).toBe('underdetermined');
    expect(result.steps.map(s => s.body).join(' ')).toContain('10 ч');
    expect(result.steps.map(s => s.body).join(' ')).toContain('-3 ч');
    expect(result.steps.map(s => s.body).join(' ')).toContain('Обозначим величину «Смещение времени» через x');
    expect(result.steps.map(s => s.body).join(' ')).toContain('(x − 10)·(x + 3) = 0');
  });

  it('withholds a step cue when two admissible roots give different positions at the same time', () => {
    const u = variable('u');
    const problem = inverse([parameter('u','')], 'u');
    given(problem, operation('mul', operation('sub', u, '1'), operation('sub', u, '3')), '0');
    problem.scene = {environment:'road', unit:'m', period:'minute', duration:'3', extent:'6', landmarks:[], actors:[{
      id:'r', name:'R', glyph:'runner', color:'#228866', initial:'0', stages:[
        {id:'start', start:{kind:'time',minutes:'0'}, rate:u},
        {id:'change', start:{kind:'time',minutes:'1'}, rate:operation('sub','4',u)},
      ],
    }]};
    problem.question = {kind:'position', actorId:'r', minutes:'2'};
    const result = solve(problem);
    expect(result).toMatchObject({status:'solved',answer:'4 м'});
    expect(result.steps.some(step => step.moment?.minutes === '1')).toBe(false);
    expect(result.evidence).toBeUndefined();
    expect(result.steps.filter(step => step.title === 'От 0 до 1 мин')).toHaveLength(2);
  });

  it('keeps a common meeting graph when the first differing stage begins after the meeting', () => {
    const later = variable('later');
    const problem = inverse([parameter('later','min')], 'later');
    given(problem, operation('mul', operation('sub', later, '5/2'), operation('sub', later, '4')), '0', 'min*min');
    problem.scene = {environment:'road', unit:'m', period:'minute', extent:'10', duration:'10', landmarks:[], actors:[
      {id:'a', name:'A', glyph:'runner', color:'#228866', initial:'0', stages:[
        {id:'start', start:{kind:'time',minutes:'0'}, rate:'1'}, {id:'stop', start:{kind:'time',minutes:later}, rate:'0'},
      ]},
      {id:'b', name:'B', glyph:'runner', color:'#224466', initial:'2', stages:[]},
    ]};
    problem.question = {kind:'firstCoincidence', firstId:'a', secondId:'b', afterMinutes:'0'};
    const result = solve(problem);
    expect(result, JSON.stringify(result.steps)).toMatchObject({status:'solved', answerKey:'2', evidence:{kind:'meeting', rows:[
      {minutes:'0', values:['0','2']}, {minutes:'2', values:['2','2']},
    ]}});
    expect(result.evidence).not.toHaveProperty('continuation');
  });

  it('intersects duration and authored bounds when building a feasible witness', () => {
    const duration = parameter('elapsed', 'min');
    duration.role = 'duration';
    duration.domain = { max: '0' };
    const problem = inverse([duration], duration.id);
    expect(solve(problem)).toMatchObject({ status: 'solved', answer: '0 мин' });
    duration.domain = { max: '-1' };
    const result = solve(problem);
    expect(result.status).toBe('inconsistent');
    expect(result.steps[0].body).toContain('Длительность');
  });

  it('rejects a pole introduced by clearing a denominator', () => {
    const x = variable('x');
    const problem = inverse([parameter('x')], 'x');
    given(problem, operation('div', operation('mul', x, x), x), '0');
    const result = solve(problem);
    expect(result.status).toBe('inconsistent');
    expect(result.steps.map(s => s.body).join(' ')).toContain('знаменатель');
  });

  it('derives a unique target of a rank-deficient linear system', () => {
    const problem = inverse(['a', 'b', 'c'].map(id => parameter(id)), 'c');
    const sum = operation('add', variable('a'), variable('b'));
    given(problem, sum, '5');
    given(problem, operation('add', sum, variable('c')), '12');
    expect(solve(problem)).toMatchObject({ status: 'solved', answer: '7' });
    problem.question = { kind: 'parameter', paramId: 'a' };
    expect(solve(problem).status).toBe('underdetermined');
    given(problem, sum, '8');
    expect(solve(problem).status).toBe('inconsistent');
  });

  it('uses the elementary square root with signed roots and a lawful zero', () => {
    const problem = inverse([parameter('x', 'h')], 'x');
    const x = variable('x');
    given(problem, operation('mul', x, x), '1/9', 'h*h');
    let result = solve(problem);
    expect(result.status).toBe('underdetermined');
    expect(result.steps.map(s => s.body).join(' ')).toContain('±1/3');
    problem.parameters[0].domain = {max:'0'};
    result = solve(problem);
    expect(result.answer).toBe('-1/3 ч');
    expect(result.steps.map(s => s.body).join(' ')).toContain('−√(1/9)');
    problem.relations![0].right = '0';
    result = solve(problem);
    expect(result.answer).toBe('0 ч');
    expect(result.steps.map(s => s.body).join(' ')).not.toContain('Дискриминант');
  });

  it('reports irrational roots honestly, and detects no real roots', () => {
    const problem = inverse([parameter('x')], 'x');
    const square = operation('mul', variable('x'), variable('x'));
    given(problem, square, '2');
    let result = solve(problem);
    expect(result.status).toBe('unsupported');
    expect(result.steps.map(s => s.body).join(' ')).toContain('иррациональный');
    problem.relations![0].right = '-1';
    result = solve(problem);
    expect(result.status).toBe('inconsistent');
    expect(result.steps[0].body).toContain('Действительных корней нет');
  });

  it('states both boundaries on a speed root in its units and distinguishes an independent quantity bound', () => {
    const speed = {...parameter('speed','km/h'),label:'Скорость велосипедиста',domain:{min:'0',minExclusive:true,max:'20'}};
    const problem = inverse([speed], 'speed');
    const v = variable('speed');
    given(problem, operation('mul', operation('sub',v,'25'), operation('sub',v,'15')), '0', 'km/h*km/h');
    const rejection = solve(problem).steps.find(step => step.title === 'Исключаем корень 25');
    expect(rejection?.body).toContain('Требуется 0 км/ч < x ≤ 20 км/ч.');
    const amount = {...parameter('amount','item'),label:'Размер партии',domain:{min:'2',max:'8',maxExclusive:true}};
    const order = inverse([amount], 'amount');
    given(order, variable('amount'), '8', 'item');
    expect(solve(order).steps[0].body).toContain('Размер партии = 8 шт. По условию это значение должно быть не меньше 2 шт. и меньше 8 шт.');
  });

  it('uses the original authored units for the requested parameter and rejects incompatible units', () => {
    const problem = inverse([parameter('speed', 'km/h')], 'speed');
    given(problem, variable('speed'), '10', 'm/s');
    expect(solve(problem)).toMatchObject({ status: 'solved', answer: '36 км/ч' });
    problem.relations![0].unit = 'L/min';
    expect(solve(problem).status).toBe('inconsistent');
  });

  it('uses relations together with graph givens and validates them on non-parameter questions', () => {
    const problem = inverse([parameter('p', 'm'), parameter('v', 'm/min')], 'p');
    Object.assign(problem.scene, { environment: 'road', unit: 'm', period: 'minute',
      actors: [{ id: 'a', name: 'A', glyph: 'runner', color: '#123', initial: variable('p'),
        stages: [{ id: 's', start: { kind: 'time', minutes: '0' }, rate: variable('v') }] }] });
    given(problem, variable('v'), '3', 'm/min');
    problem.observations = [{ id: 'o', quantity: { kind: 'position', actorId: 'a' }, minutes: '2', value: '11' }];
    expect(solve(problem).answer).toBe('5 м');
    problem.question = { kind: 'position', actorId: 'a', minutes: '4' };
    expect(solve(problem).answer).toBe('17 м');
    given(problem, variable('p'), '8', 'm');
    expect(solve(problem).status).toBe('inconsistent');
  });

  it('intersects domain bounds with a linear relation before picking witnesses', () => {
    const a = parameter('a');
    const b = parameter('b');
    a.domain = { min: '0' };
    b.domain = { min: '0' };
    const problem = inverse([a, b], 'a');
    given(problem, operation('add', variable('a'), variable('b')), '0');
    expect(solve(problem)).toMatchObject({ status: 'solved', answer: '0' });
    a.domain.minExclusive = true;
    expect(solve(problem).status).toBe('inconsistent');
  });

  it('enforces a stated domain for disclosed values, singleton bounds and concrete witnesses', () => {
    const x = parameter('x');
    x.domain = { min: '1/7', max: '1/7' };
    const problem = inverse([x], 'x');
    expect(solve(problem).answer).toBe('1/7');
    problem.parameters[0].given = true;
    expect(solve(problem).status).toBe('inconsistent');
    problem.parameters[0].given = false;
    x.domain = { min: '103', max: '104', minExclusive: true, maxExclusive: true };
    expect(solve(problem).status).toBe('underdetermined');
  });
});

it('explains the two shares of a complete order, then identifies the requested worker after rejecting negative time',() => {
  const lesson = structuredClone(catalog.find(l => l.id === 'inverse-shared-order')!)
  lesson.scene.actors[0].name = 'Вера'
  lesson.scene.actors.reverse()
  const result = solve(lesson)
  const text = result.steps.map(s => s.body).join(' ')
  expect(result.steps).toHaveLength(3)
  expect(text).toContain('Примем весь заказ за 1.')
  expect(result.steps[1].model).toMatchObject({
    rows:[
      {label:'Вера',values:['1/t','6','6/t']},
      {label:'Нина',values:['1/(t + 5)','6','6/(t + 5)']},
      {label:'Вместе',values:['1/t + 1/(t + 5)','6','1'],total:true},
    ],
    followup:'6/t + 6/(t + 5) = 1.',
  })
  expect(text).toContain('Вера выполнит заказ самостоятельно за 10 ч.')
  expect(text).toContain('3/5 + 2/5 = 1')
  expect(result.equationSteps?.[0].body).toContain('t² − 7t − 30 = 0')
  expect(text).not.toContain('1 = 1')
})
