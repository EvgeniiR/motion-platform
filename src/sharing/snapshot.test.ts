import { describe, expect, it } from 'vitest';
import { catalog } from '../content/catalog';
import type { LessonDocument } from '../library/storage';
import { createTaskSnapshot, decodeTaskSnapshot, openTaskCopy, PublicIllustrationError } from './snapshot';

const privateSample = '321/97';

function lessonDocument(): LessonDocument {
  return {
    version: 2,
    lesson: {
      id: 'PRIVATE_LESSON_ID', title: 'Train at a bridge',
      parameters: [
        { id: 'known-rate', label: 'v', unit: 'm/min', given: true, value: '12' },
        {
          id: 'delay', label: 'Δt', unit: 'min', given: false, value: privateSample, role: 'duration',
          domain: { min: '0', minExclusive: true, max: '30', maxExclusive: false },
        },
      ],
      scene: {
        environment: 'rail', extent: '500', unit: 'm', period: 'minute', duration: '30',
        landmarks: [
          { id: 'start', at: '100', label: 'Near bank', role: 'bridgeStart' },
          { id: 'end', at: '280', label: 'Far bank', role: 'bridgeEnd' },
        ],
        actors: [
          {
            id: 'train', glyph: 'train', name: 'Train', color: '#123abc', initial: '0', length: '50',
            stages: [
              { id: 'go', rate: { op: 'mul', left: { param: 'known-rate' }, right: '2' }, start: { kind: 'time', minutes: { param: 'delay' } } },
              { id: 'stop', rate: '0', start: { kind: 'reaches', actorId: 'train', markId: 'end' } },
            ],
          },
        ],
      },
      question: { kind: 'parameter', paramId: 'delay' },
      relations: [{ id: 'given-relation', left: { param: 'delay' }, right: '2', unit: 'min' }],
      observations: [{ id: 'given-observation', quantity: { kind: 'position', actorId: 'train' }, minutes: '5', value: '72' }],
    },
    statementOverride: 'Teacher’s condition\nwith spacing  ',
    notes: [
      { id: 'text-step', text: 'PRIVATE_NOTE', at: '7654321/17', stage: { actorId: 'train', stageId: 'go', label: 'PRIVATE_TRACE' } },
      { id: 'formula-step', text: 'Exact expression', kind: 'formula', formula: 'd = v * t' },
      {
        id: 'table-step', text: 'Measured time', kind: 'table', table: {
          caption: 'Time and motion', columns: [{ id: 'time', label: 't', unit: 'min' }], rows: [{ id: 'row', cells: ['5/3'] }],
        },
      },
      {
        id: 'graph-step', text: 'Own graph', kind: 'graph', graph: {
          caption: 'Point chart', xAxis: { label: 't', unit: 'min' }, yAxis: { label: 's', unit: 'm' },
          points: [{ id: 'point', x: '5/3', y: '-' }], connect: true,
        },
      },
    ],
  };
}

const publicIllustrations = { delay: '5/2' };

function outgoingJSON(doc = lessonDocument()) {
  const snapshot = createTaskSnapshot(doc, { publicIllustrations });
  const data = JSON.stringify(snapshot);
  return { snapshot, data };
}

describe('public lesson projection', () => {
  it('whitelists authored fields and never forwards a hidden private sample or implicit notes', () => {
    const doc = lessonDocument();
    Object.assign(doc, { ownerId: 'PRIVATE_ACCOUNT', answer: 'PRIVATE_ANSWER' });
    Object.assign(doc.lesson, { cachedTrace: 'PRIVATE_TRACE' });
    Object.assign(doc.lesson.scene, { playbackPosition: 'PRIVATE_PLAYHEAD' });
    Object.assign(doc.lesson.scene.actors[0].stages[0].rate, { substitution: 'PRIVATE_SUBSTITUTION' });
    Object.assign(doc.lesson.parameters[1].domain!, { memo: 'PRIVATE_MEMO' });
    Object.assign(doc.lesson.observations![0].quantity, { dataSource: 'PRIVATE_SOURCE' });
    const { snapshot, data } = outgoingJSON(doc);
    expect(data).not.toMatch(/PRIVATE_/);
    expect(data).not.toContain(privateSample);
    expect(snapshot.notes).toBeUndefined();
    expect(snapshot.statementOverride).toBe(doc.statementOverride);
    expect(snapshot.lesson.parameters).toEqual([
      doc.lesson.parameters[0],
      { ...doc.lesson.parameters[1], value: '5/2', domain: { min: '0', minExclusive: true, max: '30', maxExclusive: false } },
    ]);
    expect(snapshot.lesson.scene.actors[0].stages[0].rate).toEqual({ op: 'mul', left: { param: 'known-rate' }, right: '2' });
    expect(snapshot.lesson.observations![0].quantity).toEqual({ kind: 'position', actorId: 'train' });
    expect(snapshot.lesson.relations).toEqual(doc.lesson.relations);
    expect(snapshot.lesson.scene.landmarks).toEqual(doc.lesson.scene.landmarks);
    expect(doc.lesson.parameters[1].value).toBe(privateSample);
    expect(decodeTaskSnapshot(JSON.parse(data))).toEqual(snapshot);
  });

  it('requires explicit exact public values and respects authored bounds', () => {
    const doc = lessonDocument();
    expect(() => createTaskSnapshot(doc)).toThrow(PublicIllustrationError);
    expect(() => createTaskSnapshot(doc, { publicIllustrations: { delay: '' } })).toThrow('missing');
    expect(() => createTaskSnapshot(doc, { publicIllustrations: { delay: '1/0' } })).toThrow('invalid');
    expect(() => createTaskSnapshot(doc, { publicIllustrations: { delay: '0' } })).toThrow('outside');
    const explicitSame = createTaskSnapshot(doc, { publicIllustrations: { delay: privateSample } });
    expect(explicitSame.lesson.parameters[1]).toMatchObject({ value: privateSample, given: false });
    const inherited = Object.create({ delay: '5/2' });
    expect(() => createTaskSnapshot(doc, { publicIllustrations: inherited })).toThrow('missing');
  });

  it('publishes fully given lessons with no illustration prompt', () => {
    const doc: LessonDocument = { version: 1, lesson: catalog[0], notes: [] };
    const snapshot = createTaskSnapshot(doc);
    expect(snapshot.lesson.parameters).toEqual(doc.lesson.parameters);
    expect(snapshot.lesson.id).toBe('shared-task');
  });

  it('includes only explicitly selected authored notebook contents and creates independent copies', () => {
    const doc = lessonDocument();
    Object.assign(doc.notes[2], { cachedAnswer: 'PRIVATE_ANSWER' });
    if (doc.notes[2].kind === 'table') Object.assign(doc.notes[2].table.rows[0], { secret: 'PRIVATE_CELL' });
    const snapshot = createTaskSnapshot(doc, { includeNotes: true, publicIllustrations });
    expect(snapshot.notes?.[0]).toEqual({ id: 'text-step', text: 'PRIVATE_NOTE' });
    expect(snapshot.notes?.[1]).toEqual(doc.notes[1]);
    expect(snapshot.notes?.[3]).toEqual(doc.notes[3]);
    expect(JSON.stringify(snapshot)).not.toMatch(/PRIVATE_TRACE|PRIVATE_ANSWER|PRIVATE_CELL|7654321/);
    expect(doc.notes[0].at).toBe('7654321/17');
    expect(Object.isFrozen(snapshot.lesson.scene.actors[0])).toBe(true);
    const copy = openTaskCopy(snapshot);
    const otherCopy = openTaskCopy(snapshot);
    expect(copy.lesson.id).not.toBe(otherCopy.lesson.id);
    expect(copy.lesson.id).not.toBe(doc.lesson.id);
    copy.lesson.parameters[1].value = '15';
    copy.notes[0].text = 'New solution';
    expect(otherCopy.lesson.parameters[1].value).toBe('5/2');
    expect(snapshot.notes?.[0].text).toBe('PRIVATE_NOTE');
  });
});

describe('public lesson wire decoder', () => {
  it.each([
    ['account', (data: WireInput) => { data.owner = 'private'; }],
    ['private lesson ID', (data: WireInput) => { data.lesson.id = 'private'; }],
    ['cached answer', (data: WireInput) => { data.lesson.question.answer = 'private'; }],
    ['trace on trigger', (data: WireInput) => { data.lesson.scene.actors[0].stages[0].start.trace = 'private'; }],
    ['extra scalar operand', (data: WireInput) => { data.lesson.scene.actors[0].stages[0].rate.left.value = privateSample; }],
    ['private duration bound metadata', (data: WireInput) => { data.lesson.parameters[1].domain.metadata = 'private'; }],
    ['observation metadata', (data: WireInput) => { data.lesson.observations[0].quantity.trace = 'private'; }],
    ['solution bookmark', (data: WireInput) => { data.notes = [{ id: 'note', text: 'published', at: '2' }]; }],
    ['notebook point metadata', (data: WireInput) => { data.notes = [{ id: 'note', text: '', kind: 'graph', graph: { caption: '', xAxis: { label: '', unit: '' }, yAxis: { label: '', unit: '' }, points: [{ id: 'p', x: '1', y: '2', secret: true }], connect: false } }]; }],
  ])('rejects %s at any depth', (_, change) => {
    const input = JSON.parse(outgoingJSON().data);
    change(input);
    expect(() => decodeTaskSnapshot(input)).toThrow(/snapshot field/);
  });

  it('rejects future wire formats, invalid geometry and arbitrary CSS colors', () => {
    const input = JSON.parse(outgoingJSON().data);
    expect(() => decodeTaskSnapshot({ ...input, version: 99 })).toThrow('Unsupported');
    input.lesson.scene.actors[0].color = 'url(https://example.invalid/paint.svg)';
    expect(() => decodeTaskSnapshot(input)).toThrow('hexadecimal');
    input.lesson.scene.actors[0].color = '#abc';
    input.lesson.scene.actors[0].stages[1].start = { kind: 'time', minutes: '1' };
    expect(() => decodeTaskSnapshot(input)).toThrow();
  });
});

// Wire mutations deliberately append keys outside the typed contract.
type WireInput = Record<string, any>;
