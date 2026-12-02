import { afterEach, expect, it, vi } from 'vitest';
import { createCloudClient } from '../cloud/client';
import { exerciseById } from '../content/exercises';
import { resolveStatement } from '../content/statementBindings';
import type { Lesson } from '../domain/model';
import { createTaskSnapshot, decodeTaskSnapshot, openTaskCopy } from '../sharing/snapshot';
import { defaultVariantSettings, newVariantSet } from '../variants/model';
import { solve } from '../solver/solve';
import { encodeLessonFile, readLessonFile } from './lessonFile';
import {
  decodeLessonDocument, DRAFT_STORAGE_KEY, installLessonFile, listLessons, loadLesson, readDraft, serializeLessonDocument,
  writeDraft, type LessonDocument,
} from './storage';

const notes: LessonDocument['notes'] = [
  { id: 'student', kind: 'formula', text: '  My draft calculations\n', at: '5/2', formula: '  120 / t  ' },
];

const graphLesson: Lesson = {
  id: 'prepared-graph', title: 'A stated coordinate graph',
  parameters: [{ id: 'sample', label: 'u', unit: 'km/h', value: '777/200', given: false }],
  scene: {
    environment: 'river', period: 'hour', unit: 'km', extent: '12', duration: '10', landmarks: [],
    current: { param: 'sample' },
    actors: [{
      id: 'boat', name: 'Boat', glyph: 'boat', color: '#123456', initial: '2',
      stages: [
        { id: 'segment', start: { kind: 'time', minutes: '0' },
          rate: { op: 'sub', left: '18', right: { param: 'sample' } },
          graph: { quantity: 'position', from: '2', to: '5', endMinutes: '10' } },
        { id: 'stop', start: { kind: 'time', minutes: '10' }, rate: '0', docked: true },
      ],
    }],
  },
  question: { kind: 'position', actorId: 'boat', minutes: '5' },
};

const graph: LessonDocument = {
  version: 3,
  lesson: graphLesson,
  notes,
  statement: {
    version: 1,
    nodes: [
      { id: 'prose', kind: 'text', text: ' Read the stated graph.\n' },
      { id: 'segment', kind: 'reference', reference: { kind: 'stage', actorId: 'boat', stageId: 'segment', field: 'graph' } },
      { id: 'question', kind: 'reference', reference: { kind: 'question' } },
    ],
  },
};

const workLesson: Lesson = {
  id: 'prepared-comparison', title: 'Separate runs and the same target',
  parameters: [],
  scene: {
    environment: 'tank', period: 'minute', unit: 'L', extent: '120', duration: '120', initialStock: '0', landmarks: [],
    actors: [
      { id: 'first', name: 'First inlet', glyph: 'inlet', color: '#123456', initial: '0', stages: [] },
      { id: 'second', name: 'Second inlet', glyph: 'inlet', color: '#345678', initial: '0', stages: [] },
    ],
  },
  question: { kind: 'stockTarget', target: '120' },
  workComparison: {
    actorIds: ['first', 'second'], questionRun: 'second',
    facts: [
      { id: 'first-time', kind: 'completion', value: '4/5', unit: 'h', run: 'first' },
      { id: 'together-time', kind: 'completion', value: '30', unit: 'min', run: 'together' },
    ],
  },
};

const work: LessonDocument = {
  version: 3,
  lesson: workLesson,
  notes: notes.map(note => ({ ...note, workRun: 'second' })),
  statement: {
    version: 1,
    nodes: [
      { id: 'setup', kind: 'reference', reference: { kind: 'workComparisonSetup' } },
      { id: 'first', kind: 'reference', reference: { kind: 'workComparisonFact', factId: 'first-time' } },
      { id: 'joint', kind: 'reference', reference: { kind: 'workComparisonFact', factId: 'together-time' } },
      { id: 'question', kind: 'reference', reference: { kind: 'question' } },
    ],
  },
};

class MemoryStorage implements Storage {
  private readonly entries = new Map<string, string>();
  get length() { return this.entries.size; }
  key(index: number) { return [...this.entries.keys()][index] ?? null; }
  getItem(key: string) { return this.entries.get(key) ?? null; }
  setItem(key: string, value: string) { this.entries.set(key, value); }
  removeItem(key: string) { this.entries.delete(key); }
  clear() { this.entries.clear(); }
}

const account = { uid: '11111111-0000-4000-8000-000000000000', email: 'teacher@example.test' };
const draftRevision = { revision: 2, updatedAt: '2026-11-28T16:00:00.000Z' };

afterEach(() => vi.unstubAllGlobals());

const cases: {
  label: string;
  document: LessonDocument;
  publicIllustrations: Record<string, string>;
  answer: string;
}[] = [
  { label: 'graph', document: graph, publicIllustrations: { sample: '1' }, answer: '3,5 км' },
  { label: 'work comparison', document: work, publicIllustrations: {}, answer: '80 мин' },
];

it.each(cases)('transfers a $label through device, file, account and public copies', async ({ document, publicIllustrations, answer }) => {
  const store = new MemoryStorage();
  vi.stubGlobal('window', { localStorage: store });
  const expected = { ...document, version: 5 };
  writeDraft(document);
  expect(readDraft()).toEqual(expected);
  const previousDraft = store.getItem(DRAFT_STORAGE_KEY);

  const file = new File([await encodeLessonFile(document).text()], 'comparison.json');
  const read = await readLessonFile(file);
  expect(read).toEqual(expected);
  expect(solve(read.lesson)).toMatchObject({ status: 'solved', answer });
  const installed = await installLessonFile(read);
  expect(await installLessonFile(read)).toEqual({ id: installed.id, added: false });
  expect(listLessons()).toHaveLength(1);
  expect(loadLesson(installed.id)).toEqual(read);
  expect(store.getItem(DRAFT_STORAGE_KEY)).toBe(previousDraft);
  expect(() => decodeLessonDocument({ ...read, version: 4 })).toThrow('version 5');

  const remoteRecord = { ...draftRevision, document: expected };
  const send = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(account))
    .mockResolvedValueOnce(Response.json(remoteRecord))
    .mockResolvedValueOnce(Response.json(remoteRecord));
  const cloud = createCloudClient(send);
  await cloud.mutate(account, { kind: 'draft', revision: 1, document });
  expect(JSON.parse(String(send.mock.calls[1][1]?.body))).toEqual({ document: expected });
  await expect(cloud.getDraft(account)).resolves.toEqual(remoteRecord);

  const snapshot = createTaskSnapshot(document, { publicIllustrations, includeNotes: true });
  expect(snapshot.version).toBe(4);
  expect(snapshot.statement).toEqual(document.statement);
  expect(snapshot.notes).toEqual([{ id: 'student', kind: 'formula', text: notes[0].text, formula: '  120 / t  ' }]);
  expect(JSON.stringify(snapshot)).not.toMatch(/777\/200|workRun|prepared-/);
  expect(decodeTaskSnapshot(JSON.parse(JSON.stringify(snapshot)))).toEqual(snapshot);
  expect(() => decodeTaskSnapshot({ ...snapshot, version: 3 })).toThrow('version 5');
  const opened = openTaskCopy(snapshot);
  expect(opened.version).toBe(5);
  expect(opened.lesson.id).not.toBe(document.lesson.id);
  expect(opened.statement).toEqual(document.statement);
  expect(opened.lesson.scene).toEqual(document.lesson.scene);
  expect(opened.lesson.workComparison).toEqual(document.lesson.workComparison);
  expect(solve(opened.lesson)).toMatchObject({ status: 'solved', answer });
});

it('keeps a graph and an event measurement in one document', () => {
  const lesson = {
    ...graphLesson,
    eventFacts: [{ kind: 'elapsed' as const, id: 'graph-time', fromStageId: 'segment', toStageId: 'stop', minutes: '10' }],
  };
  const doc = serializeLessonDocument({ ...graph, lesson });
  expect(doc.version).toBe(5);
  const copy = openTaskCopy(createTaskSnapshot(doc, { publicIllustrations: { sample: '1' } }));
  expect(copy.lesson.eventFacts).toEqual(lesson.eventFacts);
  expect(copy.lesson.scene.actors[0].stages[0].graph).toEqual(lesson.scene.actors[0].stages[0].graph);
  expect(solve(copy.lesson)).toMatchObject({ status: 'solved', answer: '3,5 км' });
});

it('preserves retained work-run bookmarks privately and chooses a public version from published content', () => {
  const { workComparison, ...ordinary } = workLesson;
  expect(workComparison).toBeDefined();
  const copy = serializeLessonDocument({ ...work, lesson: ordinary, statement: undefined });
  expect(copy.version).toBe(5);
  expect(copy.notes[0].workRun).toBe('second');
  const shared = createTaskSnapshot(copy, { includeNotes: true });
  expect(shared.version).toBe(1);
  expect(shared.notes?.[0]).not.toHaveProperty('workRun');

  const orphanedReference = serializeLessonDocument({ ...work, lesson: ordinary, notes: [] });
  expect(orphanedReference.version).toBe(5);
  const publicOrphan = createTaskSnapshot(orphanedReference);
  expect(publicOrphan.version).toBe(4);
  expect(openTaskCopy(publicOrphan).statement).toEqual(work.statement);
});


it('versions a stored graph span while keeping generated and single-stage wording compatible', async () => {
  const lesson = structuredClone(graph.lesson);
  const boat = lesson.scene.actors[0];
  boat.stages[1].start = { kind: 'time', minutes: '20' };
  boat.stages.splice(1, 0, {
    id: 'second-segment', start: { kind: 'time', minutes: '10' }, rate: boat.stages[0].rate,
    graph: { quantity: 'position', from: '5', to: '8', endMinutes: '20' },
  });
  lesson.scene.duration = '20';
  const options = { publicIllustrations: { sample: '1' } };
  const generated = { ...graph, lesson, statement: undefined };
  expect(serializeLessonDocument(generated).version).toBe(5);
  expect(createTaskSnapshot(generated, options).version).toBe(4);
  expect(createTaskSnapshot({ ...graph, lesson }, options).version).toBe(4);

  const bound: LessonDocument = {
    ...graph, lesson,
    statement: { version: 1, nodes: [
      { id: 'intro', kind: 'text', text: '  Read the complete graph.\n' },
      { id: 'span', kind: 'reference', reference: {
        kind: 'stage', field: 'graph', actorId: 'boat', stageId: 'segment', untilStageId: 'stop',
      } },
    ] },
  };
  const file = new File([await encodeLessonFile(bound).text()], 'graph-span.json');
  const restored = await readLessonFile(file);
  expect(restored).toEqual({ ...bound, version: 6 });
  expect(() => decodeLessonDocument({ ...restored, version: 5 })).toThrow('version 6');
  const statement = resolveStatement(restored);
  expect(statement.text).toMatch(/0 мин, 2 км.*10 мин, 5 км.*20 мин, 8 км/s);
  expect(statement.missing).toBe(0);

  const snapshot = createTaskSnapshot(restored, options);
  expect(snapshot.version).toBe(5);
  expect(() => decodeTaskSnapshot({ ...snapshot, version: 4 })).toThrow('version 6');
  const copy = openTaskCopy(snapshot);
  expect(copy.version).toBe(6);
  expect(copy.statement).toEqual(restored.statement);
  expect(resolveStatement(copy).text).toBe(statement.text);
  expect(solve(copy.lesson).answer).toBe('3,5 км');

  boat.vessel = 'ship';
  const artwork = openTaskCopy(createTaskSnapshot(generated, options));
  expect(artwork.version).toBe(5);
  expect(artwork.lesson.scene.actors[0].vessel).toBe('ship');
  const both = openTaskCopy(createTaskSnapshot(bound, options));
  expect(both.version).toBe(6);
  expect(both.lesson.scene.actors[0].vessel).toBe('ship');

  const missing = structuredClone(bound);
  missing.lesson.scene.actors[0].stages[2].id = 'replaced-stop';
  expect(serializeLessonDocument(missing).version).toBe(6);
  const orphan = openTaskCopy(createTaskSnapshot(missing, options));
  expect(orphan.statement).toEqual(bound.statement);
  expect(resolveStatement(orphan).missing).toBe(1);
});


it.each(['period', 'answer', 'fact'] as const)('round-trips days in the %s through private and public formats', field => {
  const doc = structuredClone(work);
  if (field === 'period') doc.lesson.scene.period = 'day';
  if (field === 'answer') doc.lesson.question = { kind: 'stockTarget', target: '120', answerUnit: 'd' };
  if (field === 'fact') doc.lesson.workComparison!.facts[0].unit = 'd';

  const saved = serializeLessonDocument(doc);
  expect(saved.version).toBe(14);
  expect(decodeLessonDocument(saved).lesson).toEqual(doc.lesson);
  expect(() => decodeLessonDocument({ ...saved, version: 13 })).toThrow('version 14');
  const snapshot = createTaskSnapshot(saved);
  expect(snapshot.version).toBe(11);
  expect(() => decodeTaskSnapshot({ ...snapshot, version: 10 })).toThrow();
  const copy = openTaskCopy(snapshot);
  expect(copy.version).toBe(14);
  expect(copy.lesson).toEqual({ ...doc.lesson, id: copy.lesson.id });
});

it('saves the common card instruction privately and keeps the source publication compatible', async () => {
  const settings = newVariantSet('prepared set', defaultVariantSettings);
  const doc = { ...work, classVariants: { ...settings, instruction: 'Explain your reasoning.' } };
  const restored = await readLessonFile(new File([encodeLessonFile(doc)], 'class.json'));
  expect(restored.version).toBe(14);
  expect(restored.classVariants).toEqual(doc.classVariants);
  expect(() => decodeLessonDocument({ ...restored, version: 7 })).toThrow('version 14');
  expect(serializeLessonDocument({ ...doc, classVariants: settings }).version).toBe(7);
  expect(createTaskSnapshot(restored)).toEqual(createTaskSnapshot(work));
});

it('opens existing velocity graph questions in their original file and snapshot formats', () => {
  const lesson = structuredClone(exerciseById.get('exercise-speed-chart')!.lesson);
  for (const question of [
    { kind: 'distance', actorId: 'speed', minutes: '300' },
    { kind: 'averageSpeed', actorId: 'speed', fromMinutes: '0', toMinutes: '300' },
  ] as const) {
    const doc = decodeLessonDocument({ version: 8, lesson: { ...lesson, question }, notes: [] });
    const snapshot = createTaskSnapshot(doc);
    expect(snapshot.version).toBe(6);
    const copy = openTaskCopy(snapshot);
    expect(copy.version).toBe(8);
    expect(solve(copy.lesson).answerKey).toBe(question.kind === 'distance' ? '150' : '30');
  }
});

it('retains a daily prediction privately when the lesson returns to a minute scale', () => {
  const graphStep = {
    id: 'daily-prediction', kind: 'graph' as const, text: '',
    graph: {
      caption: '', xAxis: { label: 'Time', unit: 'd' }, yAxis: { label: 'Volume', unit: 'L' },
      connect: true, points: [{ id: 'sample', x: '1/2', y: '60' }],
      prediction: { quantity: { kind: 'stock' as const }, timeUnit: 'd' as const, bounds: { xMax: '2', yMin: '0', yMax: '120' } },
    },
  };
  const doc = serializeLessonDocument({ ...work, notes: [graphStep] });
  expect(doc.version).toBe(14);
  expect(decodeLessonDocument(doc).notes).toEqual([graphStep]);
  expect(createTaskSnapshot(doc, { includeNotes: true }).version).toBe(4);
});
