import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { catalog } from '../content/catalog';
import { createTaskSnapshot, decodeTaskSnapshot, openTaskCopy } from '../sharing/snapshot';
import { defaultVariantSettings, newVariantSet, removeVariant, variantBasis } from '../variants/model';
import { encodeLessonFile, readLessonFile } from './lessonFile';
import { isOriginalBuiltin } from './builtinLinks';
import {
  DRAFT_BACKUP_PREFIX,
  DRAFT_STORAGE_KEY,
  SAVED_LESSON_PREFIX,
  accountDeviceWorkspace,
  clearAccountDeviceCopies,
  clearGuestDraft,
  type LessonDocument,
  decodeLessonDocument,
  installLessonFile,
  listDraftBackups,
  listLessons,
  loadLesson,
  openVariantDocument,
  readDraft,
  recoverUnreadableDraft,
  replaceDraft,
  saveLesson,
  UnreadableDraftError,
  writeDraft,
} from './storage';

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();

  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

function document(title = 'Движение по дороге'): LessonDocument {
  return {
    version: 2,
    lesson: {
      id: 'road',
      title,
      parameters: [],
      scene: {
        environment: 'road',
        unit: 'км',
        period: 'hour',
        extent: '40',
        duration: '120',
        landmarks: [],
        actors: [{ id: 'bicycle', name: 'Велосипедист', glyph: 'cyclist', color: '#116b64', initial: '0', stages: [] }],
      },
      question: { kind: 'position', actorId: 'bicycle', minutes: '10' },
    },
    statementOverride: '  Условие учителя\nВторая строка\n',
    notes: [{ id: 'note', text: '  Решение ученика\nСохраняет переносы.', at: '7/3' }],
  };
}

let storage: MemoryStorage;
beforeEach(() => {
  storage = new MemoryStorage();
  vi.stubGlobal('window', { localStorage: storage });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('account-derived device copies', () => {
  it('clears an account generation and rejects stale writes without touching other owners', () => {
    const guest = document('Guest draft');
    const teacher = accountDeviceWorkspace('teacher');
    const other = accountDeviceWorkspace('other');
    const privateDraft = document('Teacher draft');
    writeDraft(guest);
    writeDraft(privateDraft, teacher);
    const named = saveLesson(privateDraft, undefined, teacher);
    const otherCopy = saveLesson(document('Other teacher'), undefined, other);

    expect(readDraft()).toEqual(guest);
    expect(listLessons()).toEqual([]);
    expect(loadLesson(named, teacher)).toEqual(privateDraft);
    clearAccountDeviceCopies(teacher);
    expect(readDraft()).toEqual(guest);
    expect(loadLesson(otherCopy, other)?.lesson.title).toBe('Other teacher');
    expect(readDraft(accountDeviceWorkspace(teacher.uid))).toBeUndefined();
    expect(listLessons(undefined, accountDeviceWorkspace(teacher.uid))).toEqual([]);
    expect(() => writeDraft(privateDraft, teacher)).toThrow('account-workspace-ended');
    expect(() => saveLesson(privateDraft, undefined, teacher)).toThrow('account-workspace-ended');
    expect(() => loadLesson(named, teacher)).toThrow('account-workspace-ended');
    expect(Array.from({ length: storage.length }, (_, index) => storage.getItem(storage.key(index)!))
      .some(value => value?.includes('Teacher draft'))).toBe(false);
  });

  it('clears only the confirmed old active draft and preserves the named device library', () => {
    const old = document('Old workspace');
    const newer = document('Another tab');
    writeDraft(old);
    const copy = saveLesson(old);
    writeDraft(newer);
    expect(() => clearGuestDraft(old)).toThrow('draft-changed');
    expect(readDraft()).toEqual(newer);
    clearGuestDraft(newer);
    expect(readDraft()).toBeUndefined();
    expect(loadLesson(copy)).toEqual(old);
  });
});

describe('draft storage', () => {
  it('round-trips authored text and anchors without recording transient session state', () => {
    storage.setItem('stereometry.draft', 'other subject draft');
    expect(readDraft()).toBeUndefined();
    const lesson = document();
    const openBoard = { ...lesson, playbackTime: '100', automaticAnswerOpen: true };
    writeDraft(openBoard);
    expect(readDraft()).toEqual(lesson);
    expect(JSON.parse(storage.getItem(DRAFT_STORAGE_KEY)!)).toEqual(lesson);
    expect(storage.getItem('stereometry.draft')).toBe('other subject draft');
  });

  it('migrates a legacy text step without rewriting the source during a read', () => {
    const key = SAVED_LESSON_PREFIX + 'legacy';
    const previous: LessonDocument = { ...document(), version: 1 };
    const raw = JSON.stringify(previous);
    const saved = JSON.stringify({ updated: '2026-01-01', doc: previous });
    storage.setItem(DRAFT_STORAGE_KEY, raw);
    storage.setItem(key, saved);
    expect(readDraft()).toEqual(document());
    expect(loadLesson('legacy')).toEqual(document());
    expect(storage.getItem(DRAFT_STORAGE_KEY)).toBe(raw);
    expect(storage.getItem(key)).toBe(saved);
    writeDraft(previous);
    expect(JSON.parse(storage.getItem(DRAFT_STORAGE_KEY)!)).toEqual(document());
  });

  it('reopens editable formula, table, graph and orphaned stage bookmarks as authored', () => {
    const authored: LessonDocument = {
      ...document(),
      notes: [
        { id: 'formula', kind: 'formula', text: 'Расчёт', formula: ' (18 - 12) * t  ' },
        {
          id: 'table', kind: 'table', text: '', at: '3/2', stage: { actorId: 'missing', stageId: 'removed', label: 'Велосипедист · этап 2' },
          table: {
            caption: 'Пройденный путь',
            columns: [{ id: 'c1', label: 'Время', unit: 'мин' }, { id: 'c2', label: 'Путь', unit: 'км' }],
            rows: [{ id: 'r1', cells: ['3/2', '  1/2  '] }],
          },
        },
        {
          id: 'graph', kind: 'graph', text: '',
          graph: {
            caption: 'Зависимость пути от времени', xAxis: { label: 'Время', unit: 'мин' }, yAxis: { label: 'Путь', unit: 'км' },
            points: [{ id: 'p1', x: '3/2', y: '1/2' }, { id: 'p2', x: '-', y: '' }], connect: false,
          },
        },
      ],
    };
    writeDraft(authored);
    const id = saveLesson(authored);
    expect(readDraft()).toEqual(authored);
    expect(loadLesson(id)).toEqual(authored);
  });

  it.each(['{ broken', JSON.stringify({ ...document(), version: 3 })])(
    'preserves unreadable drafts across read and attempted write (%s)',
    (original) => {
      storage.setItem(DRAFT_STORAGE_KEY, original);
      expect(() => readDraft()).toThrow('unreadable-draft');
      expect(() => writeDraft(document())).toThrow('unreadable-draft');
      expect(storage.getItem(DRAFT_STORAGE_KEY)).toBe(original);
    },
  );

  it('detects a newer draft from another tab while allowing author work to be saved by name', () => {
    writeDraft(document());
    const otherTab = document('Черновик в другой вкладке');
    storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(otherTab));
    const current = document('Мои изменения');
    expect(() => writeDraft(current)).toThrow('draft-changed');
    const id = saveLesson(current);
    expect(loadLesson(id)).toEqual(current);
    expect(readDraft()).toEqual(otherTab);
  });

  it('protects the existing draft when storage becomes available after a failed initial read', () => {
    const original = JSON.stringify(document('Previously saved lesson'));
    storage.setItem(DRAFT_STORAGE_KEY, original);
    vi.spyOn(storage, 'getItem').mockImplementationOnce(() => {
      throw new DOMException('Storage blocked', 'SecurityError');
    });
    expect(() => readDraft()).toThrow('unavailable');
    expect(() => writeDraft(document('Edits to the fallback lesson'))).toThrow('draft-changed');
    expect(storage.getItem(DRAFT_STORAGE_KEY)).toBe(original);
  });

  it('detects a conflict when another tab replaces the observed draft with a newer format', () => {
    writeDraft(document());
    const other = JSON.stringify({ ...document('Newer format'), version: 99 });
    storage.setItem(DRAFT_STORAGE_KEY, other);
    expect(() => writeDraft(document('Current edits'))).toThrow('draft-changed');
    expect(storage.getItem(DRAFT_STORAGE_KEY)).toBe(other);
    expect(() => readDraft()).toThrow('unreadable-draft');
  });

  it('rejects invalid lessons and notebook links before replacing the current draft', () => {
    const draft = document();
    writeDraft(draft);
    const scene = { ...draft.lesson.scene, extent: '0' };
    expect(() => writeDraft({ ...draft, lesson: { ...draft.lesson, scene } })).toThrow('invalid-document');
    expect(() => writeDraft({ ...draft, notes: [{ id: 'id', text: 'step', at: '1/0' }] })).toThrow('invalid-document');
    expect(readDraft()).toEqual(draft);
  });
});

describe('named lessons', () => {
  it('lists snapshots newest first and preserves independent copies under the same title', () => {
    const draft = document();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T10:00:00.000Z'));
    const first = saveLesson(draft);
    vi.setSystemTime(new Date('2026-01-01T11:00:00.000Z'));
    const nextVersion = { ...draft, statementOverride: '' };
    expect(saveLesson(draft, first)).toBe(first);
    const second = saveLesson(nextVersion, first);
    expect(second).not.toBe(first);
    expect(listLessons()).toEqual([
      { id: second, title: draft.lesson.title, environment: draft.lesson.scene.environment, updated: '2026-01-01T11:00:00.000Z' },
      { id: first, title: draft.lesson.title, environment: draft.lesson.scene.environment, updated: '2026-01-01T10:00:00.000Z' },
    ]);
    expect(loadLesson(first)).toEqual(draft);
    expect(loadLesson(second)).toEqual(nextVersion);
    expect(readDraft()).toBeUndefined();
  });

  it('installs a new file once and treats equivalent saved versions as the same lesson', async () => {
    const draft = document('Урок, открытый на доске');
    writeDraft(draft);
    const lesson = document('Урок из файла');
    const first = await installLessonFile(lesson);
    const { title, ...reorderedLesson } = lesson.lesson;
    const reordered: LessonDocument = { ...lesson, version: 1, lesson: { ...reorderedLesson, title } };
    expect(await installLessonFile(reordered)).toEqual({ id: first.id, added: false });
    expect(first.added).toBe(true);
    const newer = { ...lesson, notes: [] };
    const next = await installLessonFile(newer);
    expect(next.added).toBe(true);
    expect(next.id).not.toBe(first.id);
    expect(loadLesson(first.id)).toEqual(lesson);
    expect(loadLesson(next.id)).toEqual(newer);
    expect(readDraft()).toEqual(draft);
  });

  it('reports unreadable entries, preserving their data and the rest of the library', () => {
    const key = SAVED_LESSON_PREFIX + 'future';
    const original = JSON.stringify({ updated: '2026-01-01', doc: { ...document(), version: 3 } });
    storage.setItem(key, original);
    const id = saveLesson(document(), 'future');
    const reportUnreadable = vi.fn();
    expect(id).not.toBe('future');
    expect(listLessons(reportUnreadable).map((lesson) => lesson.id)).toEqual([id]);
    expect(reportUnreadable).toHaveBeenCalledWith(1);
    expect(() => loadLesson('future')).toThrow('unreadable-lesson');
    expect(loadLesson('missing')).toBeUndefined();
    expect(storage.getItem(key)).toBe(original);
  });
});

describe('opening another built-in lesson', () => {
  it('archives an older draft with authored text and reuses an identical named copy on later switches', () => {
    const previous: LessonDocument = { ...document('My lesson'), version: 1 };
    const next = document('Different lesson');
    storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(previous));
    const current = readDraft()!;
    expect(replaceDraft(next, current)).toBe(true);
    const [archive] = listLessons();
    expect(loadLesson(archive.id)).toEqual({ ...previous, version: 2 });
    expect(readDraft()).toEqual(next);
    const { title, ...lesson } = current.lesson;
    const reordered = { ...current, lesson: { title, ...lesson } };
    writeDraft(reordered);
    expect(replaceDraft(next, reordered)).toBe(true);
    expect(listLessons()).toEqual([archive]);
    expect(replaceDraft(next, next)).toBe(false);
    expect(listLessons()).toEqual([archive]);
  });

  it('leaves a pristine draft without a new library copy', () => {
    writeDraft(document());
    const next = document('Different lesson');
    expect(replaceDraft(next)).toBe(false);
    expect(readDraft()).toEqual(next);
    expect(listLessons()).toEqual([]);
  });

  it('preserves the draft if the library copy cannot be saved', () => {
    const previous = document();
    writeDraft(previous);
    const write = storage.setItem.bind(storage);
    vi.spyOn(storage, 'setItem').mockImplementation((key, value) => {
      if (key.startsWith(SAVED_LESSON_PREFIX)) throw new DOMException('Storage quota reached', 'QuotaExceededError');
      write(key, value);
    });
    expect(() => replaceDraft(document('Different lesson'), previous)).toThrow('full');
    expect(readDraft()).toEqual(previous);
    expect(listLessons()).toEqual([]);
  });

  it('discards a redundant temporary copy after a draft write failure', () => {
    const previous = document();
    writeDraft(previous);
    const write = storage.setItem.bind(storage);
    vi.spyOn(storage, 'setItem').mockImplementation((key, value) => {
      if (key === DRAFT_STORAGE_KEY) throw new DOMException('Storage quota reached', 'QuotaExceededError');
      write(key, value);
    });
    expect(() => replaceDraft(document('Different lesson'), previous)).toThrow('full');
    expect(readDraft()).toEqual(previous);
    expect(listLessons()).toEqual([]);
  });

  it('retains the only copy of unsaved edits when the replacement fails', () => {
    const stored = document('Older draft');
    const previous = document('Unsaved edits');
    writeDraft(stored);
    const write = storage.setItem.bind(storage);
    vi.spyOn(storage, 'setItem').mockImplementation((key, value) => {
      if (key === DRAFT_STORAGE_KEY) throw new DOMException('Storage quota reached', 'QuotaExceededError');
      write(key, value);
    });
    expect(() => replaceDraft(document('Different lesson'), previous)).toThrow('full');
    expect(readDraft()).toEqual(stored);
    const [archive] = listLessons();
    expect(loadLesson(archive.id)).toEqual(previous);
    vi.restoreAllMocks();
    expect(replaceDraft(document('Different lesson'), previous)).toBe(true);
    expect(listLessons()).toEqual([archive]);
  });

  it.each(['{ damage', JSON.stringify({...document(), version: 3})])(
    'leaves an unreadable old draft unchanged instead of replacing it', (raw) => {
      storage.setItem(DRAFT_STORAGE_KEY, raw);
      expect(() => replaceDraft(document('Different lesson'))).toThrow('unreadable-draft');
      expect(storage.getItem(DRAFT_STORAGE_KEY)).toBe(raw);
      expect(listLessons()).toEqual([]);
    },
  );

  it('detects a concurrent draft change before adding a library copy', () => {
    const previous = document();
    writeDraft(previous);
    const other = document('Draft changed in another tab');
    storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(other));
    expect(() => replaceDraft(document('Different lesson'), previous)).toThrow('draft-changed');
    expect(readDraft()).toEqual(other);
    expect(listLessons()).toEqual([]);
  });
});

function unreadableDraft() {
  try {
    readDraft();
  } catch (error) {
    if (error instanceof UnreadableDraftError) return error;
    throw error;
  }
  throw new Error('Expected an unreadable draft');
}

describe('unreadable draft backups', async () => {
  it.each(['', '{ malformed', JSON.stringify({ ...document(), version: 99 }, null, 2)])(
    'backs up the exact original before replacing the draft (%s)', async raw => {
      const next = document('Open lesson');
      storage.setItem(DRAFT_STORAGE_KEY, raw);
      const draft = unreadableDraft();
      expect(draft.raw).toBe(raw);
      expect(() => writeDraft(next)).toThrow('unreadable-draft');
      expect(listDraftBackups()).toEqual([]);

      await recoverUnreadableDraft(draft, () => next);
      expect(readDraft()).toEqual(next);
      expect(listDraftBackups()).toEqual([expect.objectContaining({ raw })]);
      expect(listLessons()).toEqual([]);

      writeDraft(document('Continued work'));
      expect(listDraftBackups()).toEqual([expect.objectContaining({ raw })]);
    },
  );

  it('protects a draft whose scene cannot be compiled', async () => {
    const source = document();
    source.lesson.scene.actors[0].stages = [
      { id: 'first', start: { kind: 'time', minutes: '10' }, rate: '1' },
      { id: 'earlier', start: { kind: 'time', minutes: '5' }, rate: '2' },
    ];
    const raw = JSON.stringify(source);
    storage.setItem(DRAFT_STORAGE_KEY, raw);
    const draft = unreadableDraft();
    expect(draft.raw).toBe(raw);
    await recoverUnreadableDraft(draft, document);
    expect(readDraft()).toEqual(document());
    expect(listDraftBackups()).toEqual([expect.objectContaining({ raw })]);
  });

  it('leaves the active text unchanged if the backup exceeds quota', async () => {
    const raw = 'damaged';
    storage.setItem(DRAFT_STORAGE_KEY, raw);
    const draft = unreadableDraft();
    vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage quota reached', 'QuotaExceededError');
    });
    await expect(recoverUnreadableDraft(draft, document)).rejects.toThrow('full');
    expect(storage.getItem(DRAFT_STORAGE_KEY)).toBe(raw);
    expect(listDraftBackups()).toEqual([]);
  });

  it('reuses a durable backup after a failed draft write, including after another read', async () => {
    const raw = 'damaged';
    storage.setItem(DRAFT_STORAGE_KEY, raw);
    const draft = unreadableDraft();
    const write = storage.setItem.bind(storage);
    vi.spyOn(storage, 'setItem').mockImplementation((key, value) => {
      if (key === DRAFT_STORAGE_KEY) throw new DOMException('Storage blocked', 'SecurityError');
      write(key, value);
    });
    await expect(recoverUnreadableDraft(draft, document)).rejects.toThrow('unavailable');
    expect(storage.getItem(DRAFT_STORAGE_KEY)).toBe(raw);
    const backups = listDraftBackups();
    expect(backups).toEqual([expect.objectContaining({ raw })]);

    vi.restoreAllMocks();
    await recoverUnreadableDraft(unreadableDraft(), document);
    expect(readDraft()).toEqual(document());
    expect(listDraftBackups()).toEqual(backups);
  });

  it('prevents a tab that saw an unreadable draft from replacing another tab’s recovery', () => {
    storage.setItem(DRAFT_STORAGE_KEY, 'damaged');
    unreadableDraft();
    const other = document('Recovered in another tab');
    storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(other));
    expect(() => writeDraft(document('Stale tab edits'))).toThrow('draft-changed');
    expect(() => replaceDraft(document('Stale tab replacement'))).toThrow('draft-changed');
    expect(readDraft()).toEqual(other);
  });

  it('checks the active draft before and after archiving', async () => {
    const raw = 'damaged';
    storage.setItem(DRAFT_STORAGE_KEY, raw);
    const draft = unreadableDraft();
    const other = document('Changes in another tab');
    const otherRaw = JSON.stringify(other);
    const write = storage.setItem.bind(storage);
    vi.spyOn(storage, 'setItem').mockImplementation((key, value) => {
      write(key, value);
      if (key.startsWith(DRAFT_BACKUP_PREFIX)) write(DRAFT_STORAGE_KEY, otherRaw);
    });
    await expect(recoverUnreadableDraft(draft, document)).rejects.toThrow('draft-changed');
    await expect(recoverUnreadableDraft(draft, document)).rejects.toThrow('draft-changed');
    expect(readDraft()).toEqual(other);
    expect(listDraftBackups()).toEqual([expect.objectContaining({ raw })]);
  });
});

describe('device storage failures', () => {
  it('surfaces blocked reads and writes', () => {
    vi.stubGlobal('window', {
      get localStorage(): Storage { throw new DOMException('Storage blocked', 'SecurityError'); },
    });
    expect(() => readDraft()).toThrow('unavailable');
    expect(() => writeDraft(document())).toThrow('unavailable');
    expect(() => saveLesson(document())).toThrow('unavailable');
    expect(() => listLessons()).toThrow('unavailable');
  });

  it('surfaces a full store and leaves the last successful write readable', () => {
    const previous = document();
    writeDraft(previous);
    vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage quota reached', 'QuotaExceededError');
    });
    expect(() => writeDraft(document('Изменённый урок'))).toThrow('full');
    expect(() => saveLesson(document())).toThrow('full');
    expect(readDraft()).toEqual(previous);
    expect(listLessons()).toEqual([]);
  });
});

it('keeps linked nodes in device drafts and saved copies while an explicit plain edit stays legacy-compatible', () => {
  const linked = {
    ...document(),
    version: 3 as const,
    statementOverride: undefined,
    statement: {
      version: 1 as const,
      nodes: [
        { id: 'prose', kind: 'text' as const, text: '  Имя: ' },
        { id: 'actor', kind: 'reference' as const, reference: { kind: 'actor' as const, actorId: 'bicycle' } },
      ],
    },
  };
  writeDraft(linked);
  const id = saveLesson(linked);
  expect(readDraft()).toMatchObject({ version: 3, statement: linked.statement });
  expect(loadLesson(id)).toMatchObject({ version: 3, statement: linked.statement });
  expect(() => writeDraft({ ...linked, version: 2 })).toThrow();
  expect(readDraft()).toMatchObject({ version: 3, statement: linked.statement });

  const plain = document();
  expect(replaceDraft(plain, linked)).toBe(true);
  expect(readDraft()).toEqual(plain);
  expect(loadLesson(id)).toMatchObject({ version: 3, statement: linked.statement });
  expect(listLessons()).toHaveLength(1);
});


describe('versioned event facts', () => {
  const lesson = catalog.find(item => item.id === 'river-current-from-return')!;
  const linked: LessonDocument['statement'] = {
    version: 1,
    nodes: [{ id: 'fact', kind: 'reference', reference: { kind: 'eventFact', factId: lesson.eventFacts![0].id } }],
  };

  it.each([
    ['generated', {}],
    ['plain', { statementOverride: '  Пройдённое время.\n' }],
    ['linked', { statement: linked }],
  ] as const)('selects version 4 for an event lesson with %s wording', (_, fields) => {
    const source: LessonDocument = { ...document(), lesson, statementOverride: undefined, ...fields };
    const expected = { ...source, version: 4 };
    writeDraft(source);
    expect(JSON.parse(storage.getItem(DRAFT_STORAGE_KEY)!)).toEqual(expected);
    expect(readDraft()).toEqual(expected);
    expect(loadLesson(saveLesson(source))).toEqual(expected);
    expect(() => decodeLessonDocument({ ...expected, version: 2 })).toThrow();
  });

  it('keeps an orphaned event reference and returns to ordinary versions after removal', () => {
    const plain = document();
    const linkedDoc: LessonDocument = { ...plain, version: 3, statementOverride: undefined, statement: linked };
    writeDraft(linkedDoc);
    expect(readDraft()).toMatchObject({ version: 4, statement: linked });
    expect(() => decodeLessonDocument(linkedDoc)).toThrow('version 4');
    const withoutReference: LessonDocument = { ...linkedDoc, version: 4, statement: undefined };
    expect(replaceDraft(withoutReference, linkedDoc)).toBe(true);
    expect(readDraft()).toMatchObject({ version: 2 });
    expect(loadLesson(listLessons()[0].id)).toMatchObject({ version: 4, statement: linked });
  });
});

describe('private variant documents', () => {
  function variantsFor(source: LessonDocument) {
    return removeVariant(newVariantSet(variantBasis(source), { ...defaultVariantSettings, print: 'both' }, [
      { values: { 'stage:rate': '15' }, source: 'generated' },
      { values: { 'stage:rate': '16' }, source: 'teacher' },
    ]), 0);
  }

  it('round-trips through draft, device library, replacement archive and lesson file', async () => {
    const source: LessonDocument = { ...document(), lesson: structuredClone(catalog[0]) };
    const classVariants = variantsFor(source);
    const privateDoc = { ...source, classVariants };
    const current = { ...privateDoc, version: 7 };
    writeDraft(privateDoc);
    expect(readDraft()).toEqual(current);
    const downloaded = new File([encodeLessonFile(privateDoc)], 'variants.json');
    const restored = await readLessonFile(downloaded);
    expect(restored).toEqual(current);
    const namedId = saveLesson(restored);
    expect(loadLesson(namedId)).toEqual(current);
    expect(await installLessonFile(restored)).toEqual({ id: namedId, added: false });

    const withOriginalStatement: LessonDocument = { version: 2, lesson: source.lesson, notes: [] };
    expect(isOriginalBuiltin(withOriginalStatement, catalog)).toBe(true);
    expect(isOriginalBuiltin({ ...withOriginalStatement, classVariants }, catalog)).toBe(false);
    expect(replaceDraft(document('New lesson'), restored)).toBe(true);
    expect(listLessons().map(({ id }) => id)).toEqual([namedId]);
    expect(() => decodeLessonDocument({ ...current, version: 6 })).toThrow('version 7');
    expect(() => decodeLessonDocument({ ...source, version: 7 })).toThrow('version 2');
  });

  it('retains an unsaved set in the recovery archive when a replacement write fails', () => {
    const original = document();
    writeDraft(original);
    const edited = { ...original, classVariants: variantsFor(original) };
    const write = storage.setItem.bind(storage);
    vi.spyOn(storage, 'setItem').mockImplementation((key, value) => {
      if (key === DRAFT_STORAGE_KEY) throw new DOMException('Storage quota reached', 'QuotaExceededError');
      write(key, value);
    });
    expect(() => replaceDraft(document('New lesson'), edited)).toThrow('full');
    expect(readDraft()).toEqual(original);
    const [backup] = listLessons();
    expect(loadLesson(backup.id)).toEqual({ ...edited, version: 7 });
  });

  it('recovers the explicit scene condition choice and opens a variant with that condition', async () => {
    const source: LessonDocument = {
      ...document(), version: 3, statementOverride: undefined,
      statement: { version: 1, nodes: [{ id: 'text', kind: 'text', text: 'Original wording with literal numbers.' }] },
    };
    const basis = variantBasis(source, 'scene');
    const classVariants = newVariantSet(basis, defaultVariantSettings, [{ values: { 'actor:bicycle:initial': '8' }, source: 'teacher' }]);
    const restored = await readLessonFile(new File([encodeLessonFile({ ...source, classVariants })], 'scene-variant.json'));
    expect(restored.statement).toEqual(source.statement);
    expect(restored.classVariants?.basis).toBe(basis);
    const checked = structuredClone(restored.lesson);
    checked.scene.actors[0].initial = '8';
    const detached = openVariantDocument(restored, checked);
    expect(detached.version).toBe(2);
    expect(detached.notes).toEqual([]);
    expect(detached.lesson.scene.actors[0].initial).toBe('8');
    expect(detached.statement).toBeUndefined();
    expect(detached.statementOverride).toBeUndefined();
    expect(detached.classVariants).toBeUndefined();
  });

  it('detaches a checked row and leaves public snapshots unchanged', () => {
    const doc = document();
    const variantDoc: LessonDocument = { ...doc, version: 7, classVariants: variantsFor(doc) };
    const row = structuredClone(doc.lesson);
    row.scene.actors[0].initial = '13';
    const checked = openVariantDocument(variantDoc, row);
    expect(checked.lesson.id).not.toBe(doc.lesson.id);
    expect(checked.lesson.scene).toEqual(row.scene);
    expect(checked.lesson.scene).not.toBe(row.scene);
    expect(checked).toMatchObject({ notes: [], version: 2, statementOverride: doc.statementOverride });
    expect(Object.hasOwn(checked, 'classVariants')).toBe(false);
    expect(doc.lesson.scene.actors[0].initial).toBe('0');

    for (const includeNotes of [false, true]) {
      const original = createTaskSnapshot(doc, { includeNotes });
      const snapshot = createTaskSnapshot(variantDoc, { includeNotes });
      expect(JSON.stringify(snapshot)).toBe(JSON.stringify(original));
      expect(() => decodeTaskSnapshot({ ...snapshot, classVariants: variantDoc.classVariants })).toThrow('Unexpected public snapshot field');
      const guest = openTaskCopy(snapshot);
      expect(guest.version).toBe(2);
      expect(Object.hasOwn(guest, 'classVariants')).toBe(false);
      expect(guest.notes).toEqual(includeNotes ? [{ id: 'note', text: doc.notes[0].text }] : []);
    }
  });
});
