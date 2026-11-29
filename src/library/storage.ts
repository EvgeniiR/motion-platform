import { usesExtendedLessonModel } from '../domain/lessonFeatures'
import { decodeLinkedStatement, type LinkedStatement } from '../content/statementNodes';
import type { Environment, Lesson } from '../domain/model';
import { compileScene } from '../domain/simulation';
import { validateLesson } from '../domain/validation';

import { decodeNotebook, isPrivatePrediction, type NotebookStep } from '../notebook/model';
import { decodeClassVariantSet, isSceneVariantBasis, type ClassVariantSet } from '../variants/model';

export type { NotebookStep } from '../notebook/model';

const lessonDocumentVersions = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export const LATEST_LESSON_DOCUMENT_VERSION = Math.max(...lessonDocumentVersions);

export interface LessonDocument {
  version: typeof lessonDocumentVersions[number];
  lesson: Lesson;
  notes: NotebookStep[];
  statementOverride?: string;
  statement?: LinkedStatement;
  classVariants?: ClassVariantSet;
}

interface SavedLesson {
  id: string;
  title: string;
  environment: Environment;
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

export class UnreadableDraftError extends LessonStorageError {
  constructor(readonly raw: string, cause: unknown) {
    super('unreadable-draft', cause);
  }
}

export const DRAFT_STORAGE_KEY = 'mathplatform.motion.draft';
export const CONFLICTING_DRAFT_KEY = 'mathplatform.motion.conflicting-draft';
export const SAVED_LESSON_PREFIX = 'mathplatform.motion.lesson.';
export const DRAFT_BACKUP_PREFIX = 'mathplatform.motion.draft-backup.';

// Remember our tab's last draft read or write so stale tabs can detect intervening changes.
let observedDraft: { store: Storage; text: string | null; error?: UnreadableDraftError } | undefined;

function accessStorage<T>(
  action: (store: Storage) => T, scope: 'localStorage' | 'sessionStorage' = 'localStorage',
): T {
  try {
    return action(window[scope]);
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

function isLessonDocumentVersion(value: unknown): value is LessonDocument['version'] {
  return lessonDocumentVersions.some(version => version === value);
}

/** The earliest wire version that understands all the teaching data in this document. */
export function requiredLessonDocumentVersion({
  lesson, statement, notes, classVariants,
}: Pick<LessonDocument, 'lesson' | 'statement' | 'notes' | 'classVariants'>): 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 {
  if (notes.some(note => ('observation' in note && note.observation !== undefined) || isPrivatePrediction(note))) return 10;
  if (usesExtendedLessonModel(lesson) || statement?.nodes.some(node => node.kind === 'reference' &&
    node.reference.kind === 'parameter' && node.reference.field === 'integer')) return 9;
  if (lesson.scene.actors.some(actor => actor.glyph === 'marker') || lesson.question.kind === 'averageSpeed' ||
    (lesson.question.kind === 'stockTarget' && lesson.question.answerUnit !== undefined)) return 8;
  if (classVariants !== undefined) return 7;
  if (statement?.nodes.some(node => node.kind === 'reference'
    && node.reference.kind === 'stage' && node.reference.field === 'graph' && node.reference.untilStageId !== undefined)) {
    return 6;
  }
  const hasGraph = lesson.scene.actors.some(actor => actor.stages.some(stage => stage.graph !== undefined));
  const hasNewReference = statement?.nodes.some(node => {
    if (node.kind !== 'reference') return false;
    const reference = node.reference;
    return reference.kind === 'workComparisonSetup'
      || reference.kind === 'workComparisonFact'
      || (reference.kind === 'stage' && reference.field === 'graph');
  });
  if (lesson.workComparison !== undefined || hasGraph || hasNewReference || notes.some(note => note.workRun !== undefined)) {
    return 5;
  }

  if (lesson.eventFacts?.length
    || statement?.nodes.some(node => node.kind === 'reference' && node.reference.kind === 'eventFact')) return 4;
  return statement === undefined ? 2 : 3;
}

export function decodeLessonContent(value: Record<string, unknown>): LessonDocument {
  const { lesson } = value;
  validateLesson(lesson);
  const doc: LessonDocument = { version: 2, lesson, notes: decodeNotebook(value.notes) };
  if (value.statement !== undefined) {
    if (value.statementOverride !== undefined) throw new Error('Invalid linked statement version');
    doc.statement = decodeLinkedStatement(value.statement);
  } else if (value.statementOverride !== undefined) {
    if (typeof value.statementOverride !== 'string') throw new Error('Invalid authored statement');
    doc.statementOverride = value.statementOverride;
  }
  if (value.classVariants !== undefined) doc.classVariants = decodeClassVariantSet(value.classVariants);
  doc.version = requiredLessonDocumentVersion(doc);
  return doc;
}

export function decodeLessonDocument(value: unknown): LessonDocument {
  if (!isRecord(value) || !isLessonDocumentVersion(value.version)) {
    throw new Error('Invalid lesson document');
  }
  const doc = decodeLessonContent(value);
  if ((value.version === 1 ? 2 : value.version) !== doc.version) {
    throw new Error('The lesson requires document version ' + doc.version);
  }
  return doc;
}

/** Choose the wire version when serializing the current editable lesson. */
export function serializeLessonDocument(doc: LessonDocument): LessonDocument {
  const required = requiredLessonDocumentVersion(doc);
  const version = required >= 4 || doc.version >= 4 ? required : doc.version;
  return decodeLessonDocument({ ...doc, version });
}

/** Open a freshly checked row as its own editable lesson. */
export function openVariantDocument(source: LessonDocument, checkedLesson: Lesson): LessonDocument {
  const fromScene = source.classVariants !== undefined && isSceneVariantBasis(source.classVariants.basis);
  const { lesson, statement, statementOverride } = structuredClone({
    lesson: checkedLesson,
    statement: fromScene ? undefined : source.statement,
    statementOverride: fromScene ? undefined : source.statementOverride,
  });
  lesson.id = 'variant-' + globalThis.crypto.getRandomValues(new Uint32Array(4)).join('-');
  const notes: NotebookStep[] = [];
  return {
    version: requiredLessonDocumentVersion({ lesson, statement, notes }),
    lesson,
    notes,
    ...(statement === undefined ? {} : { statement }),
    ...(statementOverride === undefined ? {} : { statementOverride }),
  };
}

function encodeDocument(doc: LessonDocument): string {
  try {
    return JSON.stringify(serializeLessonDocument(doc));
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
    const doc = decodeLessonDocument(JSON.parse(text));
    compileScene(doc.lesson);
    return doc;
  } catch (error) {
    throw new UnreadableDraftError(text, error);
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
    try {
      const doc = parseDraft(text);
      observedDraft = { store, text };
      return doc;
    } catch (error) {
      if (error instanceof UnreadableDraftError) observedDraft = { store, text, error };
      throw error;
    }
  });
}

export function readConflictingDraft(): LessonDocument | undefined {
  return accessStorage(store => parseDraft(store.getItem(CONFLICTING_DRAFT_KEY)), 'sessionStorage');
}

export function writeConflictingDraft(doc: LessonDocument): void {
  const text = encodeDocument(doc);
  accessStorage(store => store.setItem(CONFLICTING_DRAFT_KEY, text), 'sessionStorage');
}

export function clearConflictingDraft(): void {
  accessStorage(store => store.removeItem(CONFLICTING_DRAFT_KEY), 'sessionStorage');
}

function checkDraftConflict(store: Storage, current: string | null, retry?: string): void {
  const observed = observedDraft?.store === store ? observedDraft : undefined;
  if (observed?.text === current) {
    if (observed.error) throw observed.error;
    return;
  }
  if (observed && current !== retry) throw new LessonStorageError('draft-changed');
  parseDraft(current);
}

export function writeDraft(doc: LessonDocument): void {
  const text = encodeDocument(doc);
  accessStorage((store) => {
    const current = store.getItem(DRAFT_STORAGE_KEY);
    checkDraftConflict(store, current, text);
    if (current !== text) store.setItem(DRAFT_STORAGE_KEY, text);
    observedDraft = { store, text };
  });
}

function* storageRecords(store: Storage, prefix: string) {
  for (let index = 0; index < store.length; index += 1) {
    const key = store.key(index);
    if (!key?.startsWith(prefix)) continue;
    const text = store.getItem(key);
    if (text !== null) yield { id: key.slice(prefix.length), text };
  }
}

export function listDraftBackups() {
  return accessStorage(store => [...storageRecords(store, DRAFT_BACKUP_PREFIX)]
    .map(({ id, text }) => ({ id, raw: text, savedAt: Number(id.split('.')[0]) }))
    .sort((left, right) => right.savedAt - left.savedAt || left.id.localeCompare(right.id)));
}

/** Keep an exact copy before changing the active draft. A retry reuses the same backup. */
export async function recoverUnreadableDraft(
  draft: UnreadableDraftError, currentLesson: () => LessonDocument,
): Promise<void> {
  const recover = async () => accessStorage((store) => {
    const current = store.getItem(DRAFT_STORAGE_KEY);
    if (current !== draft.raw) throw new LessonStorageError('draft-changed');

    const next = currentLesson();
    const text = encodeDocument(next);
    compileScene(next.lesson);
    const backedUp = [...storageRecords(store, DRAFT_BACKUP_PREFIX)].some(entry => entry.text === current);
    if (!backedUp) {
      const key = unusedStorageKey(store, DRAFT_BACKUP_PREFIX + Date.now() + '.');
      store.setItem(key, current);
    }

    if (store.getItem(DRAFT_STORAGE_KEY) !== current) throw new LessonStorageError('draft-changed');
    store.setItem(DRAFT_STORAGE_KEY, text);
    observedDraft = { store, text };
  });
  const locks = globalThis.navigator?.locks;
  return locks ? locks.request('mathplatform.motion.draft-recovery', recover) : recover();
}

function findSavedVersion(store: Storage, canonical: string): string | undefined {
  for (const { id, text } of storageRecords(store, SAVED_LESSON_PREFIX)) {
    try {
      if (canonicalDocument(JSON.stringify(parseSavedLesson(text).doc)) === canonical) return id;
    } catch {
      // Unreadable snapshots keep their own keys and are not equivalent to a readable lesson.
    }
  }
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
    const backupId = previous && canonicalPrevious && shouldPreserve && findSavedVersion(store, canonicalPrevious) === undefined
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

    for (const { id, text } of storageRecords(store, SAVED_LESSON_PREFIX)) {
      try {
        const { doc, updated } = parseSavedLesson(text);
        entries.push({ id, title: doc.lesson.title, environment: doc.lesson.scene.environment, updated });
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

function unusedStorageKey(store: Storage, prefix: string): string {
  let key: string;
  do {
    const random = globalThis.crypto.getRandomValues(new Uint32Array(4));
    key = prefix + Array.from(random, (part) => part.toString(16).padStart(8, '0')).join('');
  } while (store.getItem(key) !== null);
  return key;
}

function storeSavedLesson(store: Storage, text: string): string {
  const key = unusedStorageKey(store, SAVED_LESSON_PREFIX);
  const updated = new Date().toISOString();
  store.setItem(key, JSON.stringify({ updated, doc: JSON.parse(text) }));
  return key.slice(SAVED_LESSON_PREFIX.length);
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

/** Keep an independent device copy. Exact repeats reuse the existing version. */
export async function saveLessonCopy(doc: LessonDocument): Promise<{ id: string; added: boolean }> {
  const text = encodeDocument(doc);
  const canonical = canonicalDocument(text);
  const install = async () => accessStorage((store) => {
    const existing = findSavedVersion(store, canonical);
    return existing === undefined
      ? { id: storeSavedLesson(store, text), added: true }
      : { id: existing, added: false };
  });
  // File imports and recovery saves share a lock so exact concurrent copies reuse one entry.
  const locks = globalThis.navigator?.locks;
  return locks ? locks.request('mathplatform.motion.lesson-file-install', install) : install();
}

export const installLessonFile = saveLessonCopy;

export function loadLesson(id: string): LessonDocument | undefined {
  return accessStorage((store) => {
    const text = store.getItem(SAVED_LESSON_PREFIX + id);
    return text === null ? undefined : parseSavedLesson(text).doc;
  });
}
