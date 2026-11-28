import { decodeLinkedStatement, type LinkedStatement } from '../content/statementNodes';
import type { Lesson } from '../domain/model';
import { validateLesson } from '../domain/validation';

import { decodeNotebook, type NotebookStep } from '../notebook/model';

export type { NotebookStep } from '../notebook/model';

export interface LessonDocument {
  version: 1 | 2 | 3;
  lesson: Lesson;
  notes: NotebookStep[];
  statementOverride?: string;
  statement?: LinkedStatement;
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

export function decodeLessonDocument(value: unknown): LessonDocument {
  if (!isRecord(value) || (value.version !== 1 && value.version !== 2 && value.version !== 3)) {
    throw new Error('Invalid lesson document');
  }
  validateLesson(value.lesson);
  const doc: LessonDocument = { version: 2, lesson: value.lesson, notes: decodeNotebook(value.notes) };
  if (value.version === 3) {
    if (value.statementOverride !== undefined) throw new Error('Invalid linked statement version');
    return { ...doc, version: 3, statement: decodeLinkedStatement(value.statement) };
  }
  if (value.statement !== undefined) throw new Error('Linked statements require document version 3');
  if (value.statementOverride !== undefined) {
    if (typeof value.statementOverride !== 'string') throw new Error('Invalid authored statement');
    doc.statementOverride = value.statementOverride;
  }
  return doc;
}

function encodeDocument(doc: LessonDocument): string {
  try {
    return JSON.stringify(decodeLessonDocument(doc));
  } catch (error) {
    throw new LessonStorageError('invalid-document', error);
  }
}

function canonicalDocument(text: string): string {
  return JSON.stringify(JSON.parse(text), (_key, value: unknown) => {
    if (!isRecord(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]));
  });
}

export function sameLessonDocument(left: LessonDocument, right: LessonDocument): boolean {
  return canonicalDocument(encodeDocument(left)) === canonicalDocument(encodeDocument(right));
}

function parseDraft(text: string | null): LessonDocument | undefined {
  if (text === null) return undefined;
  try {
    return decodeLessonDocument(JSON.parse(text));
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
    return { updated: new Date(entry.updated).toISOString(), doc: decodeLessonDocument(entry.doc) };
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

function checkDraftConflict(store: Storage, current: string | null): void {
  if (observedDraft?.store === store) {
    if (observedDraft.text !== current) throw new LessonStorageError('draft-changed');
  } else {
    parseDraft(current);
  }
}

export function writeDraft(doc: LessonDocument): void {
  const text = encodeDocument(doc);
  accessStorage((store) => {
    const current = store.getItem(DRAFT_STORAGE_KEY);
    if (current !== text) {
      checkDraftConflict(store, current);
      store.setItem(DRAFT_STORAGE_KEY, text);
    }
    observedDraft = { store, text };
  });
}

function* savedLessonRecords(store: Storage) {
  for (let index = 0; index < store.length; index += 1) {
    const key = store.key(index);
    if (!key?.startsWith(SAVED_LESSON_PREFIX)) continue;
    const text = store.getItem(key);
    if (text !== null) yield { id: key.slice(SAVED_LESSON_PREFIX.length), text };
  }
}

function hasSavedVersion(store: Storage, canonical: string): boolean {
  for (const { text } of savedLessonRecords(store)) {
    try {
      if (canonicalDocument(JSON.stringify(parseSavedLesson(text).doc)) === canonical) return true;
    } catch {
      // Unreadable snapshots keep their own keys and are not equivalent to a readable lesson.
    }
  }
  return false;
}

/** Prepare a replacement only after the active authored lesson has a named copy. */
export function replaceDraft(next: LessonDocument, previousToPreserve?: LessonDocument): boolean {
  const text = encodeDocument(next);
  const previous = previousToPreserve && encodeDocument(previousToPreserve);
  const canonicalPrevious = previous && canonicalDocument(previous);
  const shouldPreserve = !!canonicalPrevious && canonicalPrevious !== canonicalDocument(text);

  return accessStorage((store) => {
    const current = store.getItem(DRAFT_STORAGE_KEY);
    checkDraftConflict(store, current);
    const backupId = previous && canonicalPrevious && shouldPreserve && !hasSavedVersion(store, canonicalPrevious)
      ? storeSavedLesson(store, previous)
      : undefined;

    try {
      if (store.getItem(DRAFT_STORAGE_KEY) !== current) throw new LessonStorageError('draft-changed');
      if (current !== text) store.setItem(DRAFT_STORAGE_KEY, text);
    } catch (error) {
      if (backupId) {
        try {
          const storedDraft = parseDraft(store.getItem(DRAFT_STORAGE_KEY));
          if (storedDraft && canonicalDocument(encodeDocument(storedDraft)) === canonicalPrevious) {
            store.removeItem(SAVED_LESSON_PREFIX + backupId);
          }
          // Otherwise the backup may hold the only complete version of the teacher's work.
        } catch {
          // Keep the backup if the device can no longer confirm the original is present.
        }
      }
      throw error;
    }
    observedDraft = { store, text };
    return shouldPreserve;
  });
}

export function listLessons(onUnreadable?: (count: number) => void): SavedLesson[] {
  const { entries, unreadable } = accessStorage((store) => {
    const entries: SavedLesson[] = [];
    let unreadable = 0;

    for (const { id, text } of savedLessonRecords(store)) {
      try {
        const { doc, updated } = parseSavedLesson(text);
        entries.push({ id, title: doc.lesson.title, updated });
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

function storeSavedLesson(store: Storage, text: string): string {
  let id: string;
  do {
    const random = globalThis.crypto.getRandomValues(new Uint32Array(4));
    id = Array.from(random, (part) => part.toString(16).padStart(8, '0')).join('');
  } while (store.getItem(SAVED_LESSON_PREFIX + id) !== null);

  const updated = new Date().toISOString();
  store.setItem(SAVED_LESSON_PREFIX + id, JSON.stringify({ updated, doc: JSON.parse(text) }));
  return id;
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
    return storeSavedLesson(store, text);
  });
}

export function loadLesson(id: string): LessonDocument | undefined {
  return accessStorage((store) => {
    const text = store.getItem(SAVED_LESSON_PREFIX + id);
    return text === null ? undefined : parseSavedLesson(text).doc;
  });
}
