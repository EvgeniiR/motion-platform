import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DRAFT_STORAGE_KEY,
  SAVED_LESSON_PREFIX,
  type LessonDocument,
  listLessons,
  loadLesson,
  readDraft,
  saveLesson,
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
      { id: second, title: draft.lesson.title, updated: '2026-01-01T11:00:00.000Z' },
      { id: first, title: draft.lesson.title, updated: '2026-01-01T10:00:00.000Z' },
    ]);
    expect(loadLesson(first)).toEqual(draft);
    expect(loadLesson(second)).toEqual(nextVersion);
    expect(readDraft()).toBeUndefined();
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
