import type { Lesson } from '../domain/model';
import { q } from '../domain/rational';
import { validateLesson } from '../domain/validation';

export interface NotebookStep {
  id: string;
  text: string;
  at?: string;
}

export interface LessonDocument {
  version: 1;
  lesson: Lesson;
  notes: NotebookStep[];
  statementOverride?: string;
}

interface SavedLesson {
  id: string;
  title: string;
  updated: string;
}

type StorageIssue =
  | 'unavailable'
  | 'full'
  | 'invalid-document'
  | 'unreadable-draft'
  | 'unreadable-lesson'
  | 'draft-changed';

export class LessonStorageError extends Error {
  readonly issue: StorageIssue;

  constructor(issue: StorageIssue, cause?: unknown) {
    super(issue, { cause });
    this.name = 'LessonStorageError';
    this.issue = issue;
  }
}

export const DRAFT_STORAGE_KEY = 'mathplatform.motion.draft';
export const SAVED_LESSON_PREFIX = 'mathplatform.motion.lesson.';

// Remember our tab's last draft read or write so stale tabs can detect intervening changes.
let observedDraft: { store: Storage; text: string | null } | undefined;

function accessStorage<T>(action: (store: Storage) => T): T {
  try {
    return action(window.localStorage);
  } catch (error) {
    if (error instanceof LessonStorageError) throw error;
    if (error instanceof Error && error.name === 'QuotaExceededError') {
      throw new LessonStorageError('full', error);
    }
    throw new LessonStorageError('unavailable', error);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function decodeStep(value: unknown): NotebookStep {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id || typeof value.text !== 'string') {
    throw new Error('Invalid notebook step');
  }
  const step: NotebookStep = { id: value.id, text: value.text };
  if (value.at !== undefined) {
    if (typeof value.at !== 'string' || q(value.at).cmp(0) < 0) {
      throw new Error('Invalid notebook time');
    }
    step.at = value.at;
  }
  return step;
}

function decodeDocument(value: unknown): LessonDocument {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.notes)) {
    throw new Error('Invalid lesson document');
  }
  validateLesson(value.lesson);
  const notes = Array.from(value.notes, decodeStep);
  if (new Set(notes.map((step) => step.id)).size !== notes.length) {
    throw new Error('Duplicate notebook step ID');
  }
  const doc: LessonDocument = { version: 1, lesson: value.lesson, notes };
  if (value.statementOverride !== undefined) {
    if (typeof value.statementOverride !== 'string') throw new Error('Invalid authored statement');
    doc.statementOverride = value.statementOverride;
  }
  return doc;
}

function encodeDocument(doc: LessonDocument): string {
  try {
    return JSON.stringify(decodeDocument(doc));
  } catch (error) {
    throw new LessonStorageError('invalid-document', error);
  }
}

function parseDraft(text: string | null): LessonDocument | undefined {
  if (text === null) return undefined;
  try {
    return decodeDocument(JSON.parse(text));
  } catch (error) {
    throw new LessonStorageError('unreadable-draft', error);
  }
}

function parseSavedLesson(text: string): { updated: string; doc: LessonDocument } {
  try {
    const entry: unknown = JSON.parse(text);
    if (!isRecord(entry) || typeof entry.updated !== 'string' || !Number.isFinite(Date.parse(entry.updated))) {
      throw new Error('Invalid saved lesson record');
    }
    return { updated: new Date(entry.updated).toISOString(), doc: decodeDocument(entry.doc) };
  } catch (error) {
    throw new LessonStorageError('unreadable-lesson', error);
  }
}

export function readDraft(): LessonDocument | undefined {
  return accessStorage((store) => {
    const text = store.getItem(DRAFT_STORAGE_KEY);
    const doc = parseDraft(text);
    observedDraft = { store, text };
    return doc;
  });
}

export function writeDraft(doc: LessonDocument): void {
  const text = encodeDocument(doc);
  accessStorage((store) => {
    const current = store.getItem(DRAFT_STORAGE_KEY);
    if (current !== text) {
      if (observedDraft?.store === store && observedDraft.text !== current) {
        throw new LessonStorageError('draft-changed');
      }
      if (observedDraft?.store !== store) parseDraft(current);
      store.setItem(DRAFT_STORAGE_KEY, text);
    }
    observedDraft = { store, text };
  });
}

export function listLessons(onUnreadable?: (count: number) => void): SavedLesson[] {
  const { entries, unreadable } = accessStorage((store) => {
    const entries: SavedLesson[] = [];
    let unreadable = 0;

    for (let index = 0; index < store.length; index += 1) {
      const key = store.key(index);
      if (!key?.startsWith(SAVED_LESSON_PREFIX)) continue;
      const text = store.getItem(key);
      if (text === null) continue;
      try {
        const { doc, updated } = parseSavedLesson(text);
        entries.push({ id: key.slice(SAVED_LESSON_PREFIX.length), title: doc.lesson.title, updated });
      } catch {
        unreadable += 1;
      }
    }
    entries.sort((left, right) => right.updated.localeCompare(left.updated) || left.id.localeCompare(right.id));
    return { entries, unreadable };
  });

  if (unreadable) onUnreadable?.(unreadable);
  return entries;
}

// A saved lesson is a snapshot. An exact retry can reuse its ID, and revisions get a new ID.
export function saveLesson(doc: LessonDocument, id?: string): string {
  const text = encodeDocument(doc);
  return accessStorage((store) => {
    if (id !== undefined) {
      const existing = store.getItem(SAVED_LESSON_PREFIX + id);
      if (existing !== null) {
        try {
          if (JSON.stringify(parseSavedLesson(existing).doc) === text) return id;
        } catch {
          // An unreadable snapshot still owns its key.
        }
      }
    }

    let generatedId: string;
    do {
      const random = globalThis.crypto.getRandomValues(new Uint32Array(4));
      generatedId = Array.from(random, (part) => part.toString(16).padStart(8, '0')).join('');
    } while (store.getItem(SAVED_LESSON_PREFIX + generatedId) !== null);

    const updated = new Date().toISOString();
    store.setItem(SAVED_LESSON_PREFIX + generatedId, JSON.stringify({ updated, doc: JSON.parse(text) }));
    return generatedId;
  });
}

export function loadLesson(id: string): LessonDocument | undefined {
  return accessStorage((store) => {
    const text = store.getItem(SAVED_LESSON_PREFIX + id);
    return text === null ? undefined : parseSavedLesson(text).doc;
  });
}
