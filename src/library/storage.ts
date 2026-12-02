import { canonicalJson } from '../domain/canonicalJson';
import { usesExtendedLessonModel } from '../domain/lessonFeatures'
import { decodeLinkedStatement, type LinkedStatement } from '../content/statementNodes';
import type { Environment, Lesson } from '../domain/model';
import { compileScene } from '../domain/simulation';
import { validateLesson } from '../domain/validation';

import { decodeNotebook, isPrivatePrediction, type NotebookStep } from '../notebook/model';
import { decodeClassVariantSet, isSceneVariantBasis, type ClassVariantSet } from '../variants/model';

export type { NotebookStep } from '../notebook/model';

const lessonDocumentVersions = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as const;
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
  | 'draft-changed'
  | 'account-workspace-ended';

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
const languageReloadDraftKey = 'mathplatform.motion.language-reload-draft';
const languageReloadAccountCopyKey = 'mathplatform.motion.language-reload-account-copy';
export const SAVED_LESSON_PREFIX = 'mathplatform.motion.lesson.';
export const DRAFT_BACKUP_PREFIX = 'mathplatform.motion.draft-backup.';
const accountPrefix = 'mathplatform.motion.account-device.';
export const ACCOUNT_EXIT_KEY = 'mathplatform.motion.account-exit';

/** Device-only provenance. This is never part of a lesson file or account payload. */
export interface AccountDeviceWorkspace {
  uid: string;
  generation: string;
}

function accountRoot(uid: string) { return accountPrefix + encodeURIComponent(uid).replaceAll('.', '%2E') + '.'; }
function generationKey(uid: string) { return accountRoot(uid) + 'generation'; }
function scopePrefix(scope?: AccountDeviceWorkspace) {
  return scope ? accountRoot(scope.uid) + scope.generation + '.' : '';
}
const initialGeneration = '00000000-0000-0000-0000-000000000000';
function generation(store: Storage, uid: string) { return store.getItem(generationKey(uid)) ?? initialGeneration; }
function assertScope(store: Storage, scope?: AccountDeviceWorkspace) {
  if (scope && generation(store, scope.uid) !== scope.generation) throw new LessonStorageError('account-workspace-ended');
}

function writeScoped(store: Storage, key: string, text: string, scope?: AccountDeviceWorkspace) {
  assertScope(store, scope);
  store.setItem(key, text);
  if (scope && generation(store, scope.uid) !== scope.generation) {
    store.removeItem(key);
    throw new LessonStorageError('account-workspace-ended');
  }
}

export function accountDeviceWorkspace(uid: string): AccountDeviceWorkspace {
  return accessStorage(store => ({ uid, generation: generation(store, uid) }));
}

export function accountWorkspaceInvalidated(key: string | null, scope: AccountDeviceWorkspace) {
  return (key === null || key === generationKey(scope.uid))
    && accessStorage(store => generation(store, scope.uid) !== scope.generation);
}

export function accountDeviceHasDraft(scope: AccountDeviceWorkspace) {
  return accessStorage(store => {
    assertScope(store, scope);
    return store.getItem(scopePrefix(scope) + DRAFT_STORAGE_KEY) !== null;
  });
}

export function clearAccountDeviceCopies(scope: AccountDeviceWorkspace): void {
  accessStorage(store => {
    if (generation(store, scope.uid) !== scope.generation) return;
    // Advance the generation before removal, so an old tab cannot restore its draft or archives.
    const base = accountRoot(scope.uid);
    const next = crypto.randomUUID();
    try {
      store.setItem(generationKey(scope.uid), next);
    } catch (failure) {
      if (!(failure instanceof Error && failure.name === 'QuotaExceededError')) throw failure;
      const owned = [...storageRecords(store, base)].find(({ id }) => id !== 'generation');
      if (!owned) throw failure;
      // Free space from the confirmed copies only, then invalidate outstanding writes.
      store.removeItem(base + owned.id);
      store.setItem(generationKey(scope.uid), next);
    }
    for (const { id } of [...storageRecords(store, base)]) {
      if (id !== 'generation' && !id.startsWith(generation(store, scope.uid) + '.')) store.removeItem(base + id);
    }
  });
}

export function announceAccountExit(uid: string, clearedGuest: boolean, removeCopies: boolean) {
  accessStorage(store => store.setItem(ACCOUNT_EXIT_KEY, JSON.stringify({ uid, clearedGuest, removeCopies, nonce: crypto.randomUUID() })));
}

export function clearGuestDraft(expected: LessonDocument): void {
  accessStorage(store => {
    const current = store.getItem(DRAFT_STORAGE_KEY);
    const durable = parseDraft(current);
    if (durable && !sameLessonDocument(durable, expected)) throw new LessonStorageError('draft-changed');
    store.removeItem(DRAFT_STORAGE_KEY);
    observedDraft.set(DRAFT_STORAGE_KEY, { store, text: null });
  });
}

// Remember our tab's last draft read or write so stale tabs can detect intervening changes.
const observedDraft = new Map<string, { store: Storage; text: string | null; error?: UnreadableDraftError }>();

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
}: Pick<LessonDocument, 'lesson' | 'statement' | 'notes' | 'classVariants'>): Exclude<LessonDocument['version'], 1> {
  if (classVariants?.instruction || lesson.scene.period === 'day' ||
    (lesson.question.kind === 'stockTarget' && lesson.question.answerUnit === 'd') ||
    lesson.workComparison?.facts.some(fact => fact.unit === 'd') ||
    notes.some(note => note.kind === 'graph' && note.graph.prediction?.timeUnit === 'd')) return 14;
  if (lesson.scene.finiteWork) return 13;
  if (lesson.question.kind === 'speedProfile') return 12;
  if (statement?.nodes.some(node => node.kind === 'reference' && node.form !== undefined)) return 11;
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
  return canonicalJson(JSON.parse(text));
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

function parseSavedLesson(text: string): { updated: string; doc: LessonDocument; pendingLanguageReload?: boolean } {
  try {
    const entry: unknown = JSON.parse(text);
    if (!isRecord(entry) || typeof entry.updated !== 'string' || !Number.isFinite(Date.parse(entry.updated))) {
      throw new Error('Invalid saved lesson record');
    }
    return { updated: new Date(entry.updated).toISOString(), doc: decodeLessonDocument(entry.doc),
      pendingLanguageReload: entry.pendingLanguageReload === true };
  } catch (error) {
    throw new LessonStorageError('unreadable-lesson', error);
  }
}

export function readDraft(scope?: AccountDeviceWorkspace): LessonDocument | undefined {
  const key = scopePrefix(scope) + DRAFT_STORAGE_KEY;
  return accessStorage((store) => {
    assertScope(store, scope);
    const text = store.getItem(key);
    try {
      const doc = parseDraft(text);
      observedDraft.set(key, { store, text });
      return doc;
    } catch (error) {
      if (error instanceof UnreadableDraftError) observedDraft.set(key, { store, text, error });
      throw error;
    }
  });
}

/** Verify the visible draft without accepting another tab's writes as this tab's baseline. */
export function matchesDeviceDraft(doc: LessonDocument, scope?: AccountDeviceWorkspace): boolean {
  return accessStorage(store => {
    assertScope(store, scope);
    const stored = parseDraft(store.getItem(scopePrefix(scope) + DRAFT_STORAGE_KEY));
    return stored !== undefined && sameLessonDocument(stored, doc);
  });
}

/** Keep a guest draft in this tab during the interval between verification and navigation. */
export function stageGuestDraftForLanguageReload(doc: LessonDocument): void {
  const text = encodeDocument(doc);
  accessStorage(store => store.setItem(languageReloadDraftKey, text), 'sessionStorage');
}

/**
 * Keep private lesson bytes under the verified account generation. Only the tab's random
 * record ID goes in sessionStorage, so removing account copies also removes the handoff.
 */
export function stageAccountDraftForLanguageReload(doc: LessonDocument, scope: AccountDeviceWorkspace): void {
  const encoded = encodeDocument(doc);
  const tabKey = languageReloadAccountCopyKey + '.' + scopePrefix(scope);
  const id = accessStorage(store => {
    const previous = store.getItem(tabKey);
    if (previous) return previous;
    const next = crypto.randomUUID();
    store.setItem(tabKey, next);
    return next;
  }, 'sessionStorage');
  accessStorage(store => {
    const prefix = scopePrefix(scope) + SAVED_LESSON_PREFIX;
    let key = prefix + id;
    const existing = store.getItem(key);
    if (existing !== null && !parseSavedLesson(existing).pendingLanguageReload) {
      const next = crypto.randomUUID();
      accessStorage(session => session.setItem(tabKey, next), 'sessionStorage');
      key = prefix + next;
    }
    writeScoped(store, key, JSON.stringify({
      updated: new Date().toISOString(), doc: JSON.parse(encoded), pendingLanguageReload: true,
    }), scope);
  });
}

/** Open the checked account draft and promote the temporary copy only if another tab changed it. */
export function finishAccountDraftLanguageReload(scope: AccountDeviceWorkspace): {
  document?: LessonDocument; preserved: boolean;
} | undefined {
  const tabKey = languageReloadAccountCopyKey + '.' + scopePrefix(scope);
  let id: string | null;
  try { id = accessStorage(store => store.getItem(tabKey), 'sessionStorage'); }
  catch { return; }
  if (!id) return;
  const recovery = accessStorage(store => {
    assertScope(store, scope);
    const prefix = scopePrefix(scope);
    const copyKey = prefix + SAVED_LESSON_PREFIX + id;
    const raw = store.getItem(copyKey);
    if (raw === null) return;
    const copy = parseSavedLesson(raw);
    if (!copy.pendingLanguageReload) return;

    const draftKey = prefix + DRAFT_STORAGE_KEY;
    const text = store.getItem(draftKey);
    let document: LessonDocument | undefined;
    let unreadable: UnreadableDraftError | undefined;
    try { document = parseDraft(text); }
    catch (error) {
      if (!(error instanceof UnreadableDraftError)) throw error;
      unreadable = error;
    }
    const preserved = !document || !sameLessonDocument(document, copy.doc);
    if (preserved) {
      const record = JSON.parse(raw);
      delete record.pendingLanguageReload;
      writeScoped(store, copyKey, JSON.stringify(record), scope);
    } else store.removeItem(copyKey);
    observedDraft.set(draftKey, { store, text, error: unreadable });
    return { document, preserved };
  });
  accessStorage(store => store.removeItem(tabKey), 'sessionStorage');
  return recovery;
}

export function takeGuestDraftForLanguageReload(): LessonDocument | undefined {
  return accessStorage(store => {
    const text = store.getItem(languageReloadDraftKey);
    if (text === null) return;
    store.removeItem(languageReloadDraftKey);
    return parseDraft(text);
  }, 'sessionStorage');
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

function checkDraftConflict(store: Storage, key: string, current: string | null, retry?: string): void {
  const last = observedDraft.get(key);
  const observed = last?.store === store ? last : undefined;
  if (observed?.text === current) {
    if (observed.error) throw observed.error;
    return;
  }
  if (observed && current !== retry) throw new LessonStorageError('draft-changed');
  parseDraft(current);
  // Storage may have been unavailable when this tab first tried to read the draft.
  if (!observed && current !== null && current !== retry) throw new LessonStorageError('draft-changed');
}

export function writeDraft(doc: LessonDocument, scope?: AccountDeviceWorkspace): void {
  const text = encodeDocument(doc);
  const key = scopePrefix(scope) + DRAFT_STORAGE_KEY;
  accessStorage((store) => {
    assertScope(store, scope);
    const current = store.getItem(key);
    checkDraftConflict(store, key, current, text);
    if (current !== text) writeScoped(store, key, text, scope);
    observedDraft.set(key, { store, text });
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

export function listDraftBackups(scope?: AccountDeviceWorkspace) {
  return accessStorage(store => {
    assertScope(store, scope);
    return [...storageRecords(store, scopePrefix(scope) + DRAFT_BACKUP_PREFIX)]
      .map(({ id, text }) => ({ id, raw: text, savedAt: Number(id.split('.')[0]) }))
      .sort((left, right) => right.savedAt - left.savedAt || left.id.localeCompare(right.id));
  });
}

/** Keep an exact copy before changing the active draft. A retry reuses the same backup. */
export async function recoverUnreadableDraft(
  draft: UnreadableDraftError, currentLesson: () => LessonDocument, scope?: AccountDeviceWorkspace,
): Promise<void> {
  const key = scopePrefix(scope) + DRAFT_STORAGE_KEY;
  const backupPrefix = scopePrefix(scope) + DRAFT_BACKUP_PREFIX;
  const recover = async () => accessStorage((store) => {
    assertScope(store, scope);
    const current = store.getItem(key);
    if (current !== draft.raw) throw new LessonStorageError('draft-changed');

    const next = currentLesson();
    const text = encodeDocument(next);
    compileScene(next.lesson);
    const backedUp = [...storageRecords(store, backupPrefix)].some(entry => entry.text === current);
    if (!backedUp) {
      const backup = unusedStorageKey(store, backupPrefix + Date.now() + '.');
      writeScoped(store, backup, current, scope);
    }

    if (store.getItem(key) !== current) throw new LessonStorageError('draft-changed');
    writeScoped(store, key, text, scope);
    observedDraft.set(key, { store, text });
  });
  const locks = globalThis.navigator?.locks;
  return locks ? locks.request('mathplatform.motion.draft-recovery', recover) : recover();
}

function findSavedVersion(store: Storage, canonical: string, prefix = SAVED_LESSON_PREFIX): string | undefined {
  for (const { id, text } of storageRecords(store, prefix)) {
    try {
      const record = parseSavedLesson(text);
      if (!record.pendingLanguageReload && canonicalDocument(JSON.stringify(record.doc)) === canonical) return id;
    } catch {
      // Unreadable snapshots keep their own keys and are not equivalent to a readable lesson.
    }
  }
}

/** Prepare a replacement only after the active authored lesson has a named copy. */
export function replaceDraft(next: LessonDocument, previousToPreserve?: LessonDocument, scope?: AccountDeviceWorkspace): boolean {
  const key = scopePrefix(scope) + DRAFT_STORAGE_KEY;
  const prefix = scopePrefix(scope) + SAVED_LESSON_PREFIX;
  const text = encodeDocument(next);
  const previous = previousToPreserve && encodeDocument(previousToPreserve);
  const canonicalPrevious = previous && canonicalDocument(previous);
  const shouldPreserve = !!canonicalPrevious && canonicalPrevious !== canonicalDocument(text);

  return accessStorage((store) => {
    assertScope(store, scope);
    const current = store.getItem(key);
    checkDraftConflict(store, key, current);
    const backupId = previous && canonicalPrevious && shouldPreserve && findSavedVersion(store, canonicalPrevious, prefix) === undefined
      ? storeSavedLesson(store, previous, scope)
      : undefined;

    try {
      if (store.getItem(key) !== current) throw new LessonStorageError('draft-changed');
      if (current !== text) writeScoped(store, key, text, scope);
    } catch (error) {
      if (backupId) {
        try {
          const storedDraft = parseDraft(store.getItem(key));
          if (storedDraft && canonicalDocument(encodeDocument(storedDraft)) === canonicalPrevious) {
            store.removeItem(prefix + backupId);
          }
          // Otherwise the backup may hold the only complete version of the teacher's work.
        } catch {
          // Keep the backup if the device can no longer confirm the original is present.
        }
      }
      throw error;
    }
    observedDraft.set(key, { store, text });
    return shouldPreserve;
  });
}

export function listLessons(
  onUnreadable?: (count: number) => void,
  scope?: AccountDeviceWorkspace,
  titleFor: (lesson: Lesson) => string = lesson => lesson.title,
): SavedLesson[] {
  const { entries, unreadable } = accessStorage((store) => {
    const entries: SavedLesson[] = [];
    let unreadable = 0;

    assertScope(store, scope);
    for (const { id, text } of storageRecords(store, scopePrefix(scope) + SAVED_LESSON_PREFIX)) {
      try {
        const { doc, updated, pendingLanguageReload } = parseSavedLesson(text);
        if (pendingLanguageReload) continue;
        entries.push({ id, title: titleFor(doc.lesson), environment: doc.lesson.scene.environment, updated });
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

function storeSavedLesson(store: Storage, text: string, scope?: AccountDeviceWorkspace): string {
  const prefix = scopePrefix(scope) + SAVED_LESSON_PREFIX;
  const key = unusedStorageKey(store, prefix);
  const updated = new Date().toISOString();
  writeScoped(store, key, JSON.stringify({ updated, doc: JSON.parse(text) }), scope);
  return key.slice(prefix.length);
}

// A saved lesson is a snapshot. An exact retry can reuse its ID, and revisions get a new ID.
export function saveLesson(doc: LessonDocument, id?: string, scope?: AccountDeviceWorkspace): string {
  const text = encodeDocument(doc);
  const prefix = scopePrefix(scope) + SAVED_LESSON_PREFIX;
  return accessStorage((store) => {
    assertScope(store, scope);
    if (id !== undefined) {
      const existing = store.getItem(prefix + id);
      if (existing !== null) {
        try {
          if (JSON.stringify(parseSavedLesson(existing).doc) === text) return id;
        } catch {
          // An unreadable snapshot still owns its key.
        }
      }
    }
    return storeSavedLesson(store, text, scope);
  });
}

/** Keep an independent device copy. Exact repeats reuse the existing version. */
export async function saveLessonCopy(doc: LessonDocument, scope?: AccountDeviceWorkspace): Promise<{ id: string; added: boolean }> {
  const text = encodeDocument(doc);
  const canonical = canonicalDocument(text);
  const install = async () => accessStorage((store) => {
    assertScope(store, scope);
    const existing = findSavedVersion(store, canonical, scopePrefix(scope) + SAVED_LESSON_PREFIX);
    return existing === undefined
      ? { id: storeSavedLesson(store, text, scope), added: true }
      : { id: existing, added: false };
  });
  // File imports and recovery saves share a lock so exact concurrent copies reuse one entry.
  const locks = globalThis.navigator?.locks;
  return locks ? locks.request('mathplatform.motion.lesson-file-install', install) : install();
}

export const installLessonFile = saveLessonCopy;

export function loadLesson(id: string, scope?: AccountDeviceWorkspace): LessonDocument | undefined {
  return accessStorage((store) => {
    assertScope(store, scope);
    const text = store.getItem(scopePrefix(scope) + SAVED_LESSON_PREFIX + id);
    return text === null ? undefined : parseSavedLesson(text).doc;
  });
}
