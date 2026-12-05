import { tr } from '../i18n/messages'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { DisplayPreferencesButton, LocaleChangeGuard } from '../display/DisplayPreferences'
import { catalog } from '../content/catalog'
import { displayBuiltinTitle, documentForIndependentCopy } from '../content/builtinLocale'
import { losesStatementLink } from '../content/statementBindings'
import { canonicalJson } from '../domain/canonicalJson'
import type { Lesson, Observation } from '../domain/model'
import { compileScene } from '../domain/simulation'
import { describeDomainError } from '../domain/validation'
import Library, { type LibraryEntry } from '../library/Library'
import LessonHandout, { type LessonLink } from '../library/LessonHandout'
import { AccountPanel, useCloudConnection } from '../cloud/CloudLibrary'
import { SignOutDialog, type SignOutChoice } from '../cloud/SignOutDialog'
import type { Account } from '../cloud/client'
import { discardPendingSaveReturn, takeAccountLink, takeAccountReturn, takeProviderReturn,
  type AccountLink, type AccountReturn, type ProviderReturn } from '../cloud/accountLink'
import { createTaskbookClient } from '../taskbook/client'
import { isOriginalBuiltin, parseBuiltinLink } from '../library/builtinLinks'
import { DraftConflictRecovery, DraftRecovery, UnsavedDraftRecovery, type DraftConflict } from '../library/DraftRecovery'
import { downloadLessonFile, lessonFileErrorMessage } from '../library/lessonFile'
import { ACCOUNT_EXIT_KEY, accountDeviceHasDraft, accountDeviceWorkspace, accountWorkspaceInvalidated,
  announceAccountExit, clearAccountDeviceCopies, clearConflictingDraft, clearGuestDraft, finishAccountDraftLanguageReload, LessonStorageError, matchesDeviceDraft, readConflictingDraft, writeConflictingDraft, openVariantDocument, readDraft, recoverUnreadableDraft,
  replaceDraft, requiredLessonDocumentVersion, sameLessonDocument, saveLesson, saveLessonCopy, stageAccountDraftForLanguageReload, stageGuestDraftForLanguageReload, takeGuestDraftForLanguageReload, UnreadableDraftError, writeDraft, type AccountDeviceWorkspace, type LessonDocument } from '../library/storage'
import { storageErrorMessage } from '../library/storageMessages'
import { parseTaskLink } from '../taskbook/links'
import { ClassVariantsDialog } from '../variants/ClassVariantsDialog'
import SaveDialog, { type SaveFields, type SaveAttempts } from './SaveDialog'
import { StatementDialog } from './StatementDialog'
import { blankLesson, Settings } from './Settings'
import type { Destination } from './authoringNavigation'
import { Workspace } from './Workspace'
import { reportTelemetry } from './telemetry'
import { readLessonLink, withoutLessonLink } from './lessonLinks'
import { Brand, Dialog, Icon } from './ui'
import './workbench.css'

type AccountEntry = AccountReturn & { link?: AccountLink; providerReturn?: boolean; outcome?: ProviderReturn }
type StatementFields = Pick<LessonDocument, 'statement' | 'statementOverride'>
type ProblemContent = Pick<LessonDocument, 'lesson'> & StatementFields

type Modal =
  | { kind: 'library'; entry?: LibraryEntry; account?: AccountEntry }
  | { kind: 'handout'; link: LessonLink; url: string }
  | { kind: 'save'; initial?: SaveFields }
  | { kind: 'sign-out'; user: Account; workspace?: AccountDeviceWorkspace }
  | { kind: 'statement' }
  | { kind: 'variants' }
  | { kind: 'settings'; actor?: string; section?: 'Величины'; parameter?: string; destination?: Destination; fresh?: Lesson; fromVariants?: boolean; repair?: Lesson }

function handoutFromLink(url: URL): Modal | undefined {
  const builtin = parseBuiltinLink(url, catalog)
  if (builtin) return {kind:'handout', link:{builtin}, url:url.href}
  const snapshot = parseTaskLink(url)
  if (snapshot) return {kind:'handout', link:{snapshot}, url:url.href}
}

function accountEntry(): AccountEntry | undefined {
  const link = takeAccountLink()
  if (link) return { ...(takeAccountReturn('email') ?? { destination: 'account' }), link }
  const provider = takeProviderReturn()
  if (provider) return { ...provider, providerReturn: true }
}

function deviceDocument(): { doc: LessonDocument; saved: boolean; error: string; unreadableDraft?: UnreadableDraftError } {
  const initial: LessonDocument = {version:2, lesson:catalog[0], notes:[]}
  try {
    const saved = readDraft()
    if (saved) return {doc:saved,saved:true,error:''}
    return {doc:initial,saved:false,error:''}
  } catch (error) {
    if (error instanceof UnreadableDraftError) return {doc:initial,saved:false,error:'',unreadableDraft:error}
    return {doc:initial,saved:false,error:storageErrorMessage(error)}
  }
}

function storeConflictingDraft(doc: LessonDocument): DraftConflict {
  try {
    writeConflictingDraft(doc)
    return { persisted: true, wasPersisted: true }
  } catch (failure) {
    return { persisted: false, wasPersisted: false, error: storageErrorMessage(failure) }
  }
}

function initialDocument(): ReturnType<typeof deviceDocument> & { conflict?: DraftConflict } {
  let handoff: LessonDocument | undefined
  try { handoff = takeGuestDraftForLanguageReload() } catch { /* Fall back to durable drafts. */ }
  try {
    const draft = readConflictingDraft()
    if (draft) return { doc: draft, saved: false, error: '', conflict: { persisted: true, wasPersisted: true } }
  } catch { /* Device drafts remain available when tab storage cannot be read. */ }
  const device = deviceDocument()
  if (!handoff || (device.saved && sameLessonDocument(handoff, device.doc))) return device
  return { doc: handoff, saved: false, error: '', conflict: storeConflictingDraft(handoff) }
}

function draftNeedsRecovery(doc: LessonDocument, saved: boolean, conflict?: DraftConflict): boolean {
  if (!conflict) return !saved && !isOriginalBuiltin(doc, catalog)
  if (!conflict.persisted) return true
  try {
    const persisted = readConflictingDraft()
    return !persisted || !sameLessonDocument(persisted, doc)
  } catch {
    return true
  }
}

const workspaceKey = 'mathplatform.motion.active-account-workspace'

function storedWorkspace(): string | null {
  try { return window.sessionStorage.getItem(workspaceKey) } catch { return null }
}

function rememberWorkspace(uid?: string) {
  try {
    if (uid) window.sessionStorage.setItem(workspaceKey, uid)
    else window.sessionStorage.removeItem(workspaceKey)
  } catch { /* The draft remains available in the verified account library. */ }
}

function sameWorkspace(left?: AccountDeviceWorkspace, right?: AccountDeviceWorkspace) {
  return left?.uid === right?.uid && left?.generation === right?.generation
}

export default function App() {
  const [initial] = useState(initialDocument)
  const [doc, setDoc] = useState(initial.doc)
  const latestDoc = useRef(initial.doc)
  const workspaceRoot = useRef<HTMLDivElement>(null)
  const [saved,setSaved] = useState(initial.saved)
  const [activeWorkspace,setActiveWorkspace] = useState<AccountDeviceWorkspace>()
  const [deviceEpoch,setDeviceEpoch] = useState(0)
  const priorLocal = useRef<ReturnType<typeof initialDocument>>(undefined)
  const unsavedAccountEdits = useRef(new Map<string, { workspace: AccountDeviceWorkspace; document: LessonDocument }>())
  const [issue,setIssue] = useState(initial.error)
  const [guestWriteFailure,setGuestWriteFailure] = useState<{ doc: LessonDocument; message: string }>()
  const [conflict,setConflict] = useState(initial.conflict)
  const [unreadableDraft,setUnreadableDraft] = useState(initial.unreadableDraft)
  const [recoveryError,setRecoveryError] = useState('')
  const [continuing,setContinuing] = useState(false)
  const [epoch,setEpoch] = useState(0)
  const [modal,setModal] = useState<Modal | undefined>(() => handoutFromLink(new URL(window.location.href)))
  const account = modal?.kind === 'library' ? modal.account : undefined
  const accountPanel = account?.link || account?.destination === 'save' ? account : undefined
  const cloud = useCloudConnection(Boolean(accountPanel))
  const signedInUid = cloud.paused ? undefined : cloud.session?.uid
  const deviceWorkspace = useMemo(() => {
    if (!signedInUid) return
    try { return accountDeviceWorkspace(signedInUid) } catch { return undefined }
  }, [signedInUid, deviceEpoch])
  const hasDeviceDraft = Boolean(deviceWorkspace && !sameWorkspace(activeWorkspace, deviceWorkspace) && (() => {
    try {
      return accountDeviceHasDraft(deviceWorkspace)
        || sameWorkspace(deviceWorkspace, unsavedAccountEdits.current.get(deviceWorkspace.uid)?.workspace)
    } catch { return false }
  })())
  const taskbook = useMemo(() => cloud.connection?.capabilities.taskbook
    ? createTaskbookClient(cloud.connection.client) : undefined, [cloud.connection])
  const localDraft = activeWorkspace ? priorLocal.current?.doc : doc
  const localConflict = activeWorkspace ? priorLocal.current?.conflict : conflict
  const legacyDraft = !localConflict && localDraft && !isOriginalBuiltin(localDraft, catalog) ? localDraft : undefined
  const saveAttempts = useRef<SaveAttempts>(new WeakMap())
  const latestNamedCopy = useRef<{document: LessonDocument; workspace: AccountDeviceWorkspace}>(undefined)
  const accountRevision = useRef(0)
  const lessonHeading = useRef<HTMLHeadingElement>(null)
  const variantTrigger = useRef<HTMLButtonElement>(null)
  const [message,setMessage] = useState('')
  const [undo,setUndo] = useState<ProblemContent>()
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useLayoutEffect(() => {
    // Consume one-time account returns only after this application has mounted.
    const incoming = accountEntry()
    if (incoming) setModal({ kind: 'library', entry: 'account', account: incoming })
  }, [])
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    function readIncomingAccount() {
      const incoming = accountEntry()
      if (!incoming) return false
      accountRevision.current += 1
      setModal({ kind: 'library', entry: 'account', account: incoming })
      return true
    }
    function navigate() {
      if (readIncomingAccount()) return
      const linked = handoutFromLink(new URL(window.location.href))
      setModal(current => linked ?? (current?.kind === 'handout' ? undefined : current))
    }
    window.addEventListener('popstate', navigate)
    window.addEventListener('hashchange', readIncomingAccount)
    return () => {
      window.removeEventListener('popstate', navigate)
      window.removeEventListener('hashchange', readIncomingAccount)
    }
  }, [])
  useEffect(() => {
    if (!account?.providerReturn || account.outcome || !cloud.session) return
    resumeAccountDestination(account)
  }, [account, cloud.session])
  const guestFailure = guestWriteFailure?.doc === localDraft ? guestWriteFailure : undefined
  const needsUnloadWarning = Boolean(guestFailure) || unsavedAccountEdits.current.size > 0 ||
    Boolean(activeWorkspace ? !saved : conflict && !conflict.persisted && (!conflict.copy || conflict.copy === 'file'))
  useEffect(() => {
    if (!needsUnloadWarning) return
    function warnAboutUnsavedDraft(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warnAboutUnsavedDraft)
    return () => window.removeEventListener('beforeunload', warnAboutUnsavedDraft)
  }, [needsUnloadWarning])
  const notify = useCallback((text: string) => {
    clearTimeout(timer.current)
    setMessage(text)
    timer.current=setTimeout(() => setMessage(''), 4500)
  }, [])
  function restoreGuest(clearedDraft = false, keepUnsavedAccountEdits = false) {
    if (keepUnsavedAccountEdits && activeWorkspace && !saved) {
      unsavedAccountEdits.current.set(activeWorkspace.uid, { workspace: activeWorkspace, document: latestDoc.current })
    }
    const previous = priorLocal.current
    const guest = previous && !previous.saved && !clearedDraft ? previous : initialDocument()
    priorLocal.current = undefined
    useDocument(guest.doc, undefined, guest.saved)
    setUnreadableDraft(guest.unreadableDraft)
    setConflict(guest.conflict)
    setIssue(guest.error)
    setModal(undefined)
    resetWorkspace()
  }

  function useDocument(next: LessonDocument, workspace: AccountDeviceWorkspace | undefined, written: boolean) {
    if (!workspace) setGuestWriteFailure(previous => !written && previous?.doc === next ? previous : undefined)
    latestDoc.current = next
    setDoc(next)
    setActiveWorkspace(workspace)
    setConflict(undefined)
    setSaved(written)
    setUnreadableDraft(undefined)
    setIssue('')
  }

  function resumeDeviceDraft(workspace: AccountDeviceWorkspace, close = true) {
    try {
      const retained = unsavedAccountEdits.current.get(workspace.uid)
      const unsaved = retained && sameWorkspace(retained.workspace, workspace) ? retained.document : undefined
      if (retained && !unsaved) unsavedAccountEdits.current.delete(workspace.uid)
      const recovery = finishAccountDraftLanguageReload(workspace)
      if (recovery?.preserved) notify(tr('Предыдущий черновик аккаунта сохранён отдельной копией на устройстве.',
        'The previous account draft was saved as a separate copy on this device.'))
      const next = unsaved ?? (recovery ? recovery.document : readDraft(workspace))
      if (!next) return
      priorLocal.current = { doc, saved, error: issue, unreadableDraft, conflict }
      rememberWorkspace(workspace.uid)
      useDocument(next, workspace, !unsaved)
      unsavedAccountEdits.current.delete(workspace.uid)
      if (unsaved) notify(tr('В этой вкладке остались несохранённые правки. Сохраните версию или скачайте файл урока.', 'This tab has unsaved changes. Save a version or download the lesson file.'))
      resetWorkspace()
      if (close) setModal(undefined)
    } catch (failure) {
      rememberWorkspace()
      setIssue(storageErrorMessage(failure))
      if (close) setModal(undefined)
    }
  }

  useLayoutEffect(() => {
    if (activeWorkspace) {
      if (cloud.paused || (cloud.session !== undefined && signedInUid !== activeWorkspace.uid)) {
        restoreGuest(false, true)
      }
    } else if (deviceWorkspace?.uid === storedWorkspace()) {
      resumeDeviceDraft(deviceWorkspace, false)
    }
  }, [cloud.session, cloud.paused, deviceWorkspace, activeWorkspace])

  useEffect(() => {
    function receiveExit(event: StorageEvent) {
      try {
        const exit = event.key === ACCOUNT_EXIT_KEY && event.newValue ? JSON.parse(event.newValue) : undefined
        if (exit?.removeCopies && unsavedAccountEdits.current.delete(exit.uid)) setDeviceEpoch(value => value + 1)
        if (exit && (exit.uid === signedInUid || exit.uid === activeWorkspace?.uid)) {
          if (activeWorkspace || (exit.clearedGuest && saved)) restoreGuest(exit.clearedGuest, !exit.removeCopies)
          else setModal(undefined)
          cloud.acceptAccount(null)
          setDeviceEpoch(value => value + 1)
        } else if (activeWorkspace && accountWorkspaceInvalidated(event.key, activeWorkspace)) {
          unsavedAccountEdits.current.delete(activeWorkspace.uid)
          rememberWorkspace()
          restoreGuest()
          setDeviceEpoch(value => value + 1)
        }
      } catch { /* Account data stays scoped when storage is temporarily unavailable. */ }
    }
    window.addEventListener('storage', receiveExit)
    return () => window.removeEventListener('storage', receiveExit)
  }, [activeWorkspace, signedInUid, saved, cloud.acceptAccount])

  useEffect(() => {
    const uid = activeWorkspace?.uid ?? signedInUid
    if (!uid) return
    function hidePrivateWorkspace() {
      if (workspaceRoot.current) workspaceRoot.current.style.visibility = 'hidden'
    }
    async function verifyRestoredWorkspace(event: PageTransitionEvent) {
      if (!event.persisted) return
      async function stillVerified() {
        try {
          const user = await cloud.checkAccount()
          return user?.uid === uid && (!activeWorkspace || !accountWorkspaceInvalidated(null, activeWorkspace))
        } catch { return false }
      }
      if (!await stillVerified()) {
        if (activeWorkspace) restoreGuest(false, true)
        else setModal(undefined)
        setDeviceEpoch(value => value + 1)
      }
      requestAnimationFrame(() => { if (workspaceRoot.current) workspaceRoot.current.style.visibility = '' })
    }
    window.addEventListener('pagehide', hidePrivateWorkspace)
    window.addEventListener('pageshow', verifyRestoredWorkspace)
    return () => {
      window.removeEventListener('pagehide', hidePrivateWorkspace)
      window.removeEventListener('pageshow', verifyRestoredWorkspace)
    }
  }, [activeWorkspace, signedInUid, cloud.checkAccount])

  function requestSignOut(user: Account) {
    let workspace: AccountDeviceWorkspace | undefined
    try {
      workspace = accountDeviceWorkspace(user.uid)
    } catch { /* Report storage cleanup independently from server sign-out. */ }
    setModal({ kind: 'sign-out', user, workspace })
  }

  async function signOut(user: Account, workspace: AccountDeviceWorkspace | undefined, choice: SignOutChoice, localDraft?: LessonDocument) {
    let archivedEdits = false
    if (!choice.removeCopies && activeWorkspace?.uid === user.uid && !saved) {
      try {
        writeDraft(latestDoc.current, activeWorkspace)
        setSaved(true)
      } catch {
        await saveLessonCopy(latestDoc.current, activeWorkspace)
        archivedEdits = true
      }
    }
    try {
      await cloud.client.signOut(user)
    } catch (failure) {
      if (await cloud.client.account().catch(() => undefined) !== null) throw failure
    }
    let cleanupIssue = ''
    let clearedGuest = false
    try {
      if (choice.removeCopies) clearAccountDeviceCopies(workspace ?? accountDeviceWorkspace(user.uid))
      if (choice.removeGuest && localDraft) {
        clearGuestDraft(localDraft)
        clearedGuest = true
      }
    } catch (failure) {
      cleanupIssue = tr('Вы вышли из аккаунта. Не удалось удалить все выбранные копии. {{0}}', 'You signed out. Some of the selected copies could not be removed. {{0}}', storageErrorMessage(failure))
    }
    try { announceAccountExit(user.uid, clearedGuest, choice.removeCopies) } catch { /* Other tabs also recheck the shared session on return. */ }
    if (choice.removeCopies) {
      unsavedAccountEdits.current.delete(user.uid)
      if (storedWorkspace() === user.uid) rememberWorkspace()
    }
    if (activeWorkspace || clearedGuest) restoreGuest(clearedGuest)
    else setModal(undefined)
    cloud.acceptAccount(null)
    setDeviceEpoch(value => value + 1)
    if (cleanupIssue) setIssue(cleanupIssue)
    else if (archivedEdits) notify(tr('Вы вышли. Последние правки сохранены отдельным уроком на устройстве в этом аккаунте.', 'You signed out. Your latest changes were saved as a separate lesson on this device for this account.'))
    else notify(choice.removeCopies ? tr('Вы вышли из аккаунта. Локальные копии аккаунта удалены.', 'You signed out. Your account copies were removed from this device.') : tr('Вы вышли из аккаунта. Локальные копии сохранены до следующего входа.', 'You signed out. Your local copies will be available when you sign in again.'))
  }

  function preserveConflictingDraft(next: LessonDocument) {
    setGuestWriteFailure(undefined)
    const recovery = storeConflictingDraft(next)
    setSaved(false)
    setIssue('')
    setUnreadableDraft(undefined)
    setConflict(current => ({
      ...recovery,
      wasPersisted: recovery.wasPersisted || Boolean(current?.wasPersisted),
    }))
    return recovery.error
  }
  function commit(next: LessonDocument) {
    reportTelemetry('scene-edited')
    latestDoc.current = next
    setDoc(next)
    return persistDraft(next)
  }
  function persistDraft(next: LessonDocument) {
    if (!activeWorkspace && conflict) return preserveConflictingDraft(next)
    try {
      writeDraft(next, activeWorkspace)
      if (!activeWorkspace) setGuestWriteFailure(undefined)
      setSaved(true)
      setUnreadableDraft(undefined)
      setIssue('')
    }
    catch (err) {
      if (!activeWorkspace && err instanceof LessonStorageError && err.issue === 'draft-changed') return preserveConflictingDraft(next)
      const message = storageErrorMessage(err)
      setSaved(false)
      if (!activeWorkspace) setGuestWriteFailure({ doc: next, message })
      if (err instanceof UnreadableDraftError) {
        setUnreadableDraft(err)
        setIssue('')
      } else {
        setIssue(activeWorkspace ? message : '')
      }
      return message
    }
  }
  function markConflictCopy(source: LessonDocument, copy: NonNullable<DraftConflict['copy']>) {
    if (latestDoc.current !== source) return
    setConflict(current => current && {
      ...current,
      copy: copy === 'file' ? current.copy ?? copy : copy,
      error: undefined,
    })
  }
  function downloadCurrentDraft() {
    try {
      downloadLessonFile(doc)
      if (conflict) markConflictCopy(doc, 'file')
      else notify(tr('Проверьте список загрузок в браузере.', 'Check your browser’s downloads.'))
    } catch (error) {
      const message = lessonFileErrorMessage(error)
      if (conflict) setConflict(current => current && { ...current, error: message })
      else setIssue(message)
    }
  }
  function openDeviceDraft() {
    if (!conflict?.copy) return
    const next = deviceDocument()
    if (next.error) {
      setConflict({ ...conflict, error: next.error })
      return
    }
    try { clearConflictingDraft() }
    catch (error) {
      if (conflict.wasPersisted) {
        setConflict({ ...conflict, error: storageErrorMessage(error) })
        return
      }
    }
    latestDoc.current = next.doc
    setDoc(next.doc)
    setSaved(next.saved)
    setUnreadableDraft(next.unreadableDraft)
    setConflict(undefined)
    resetWorkspace()
    requestAnimationFrame(() => lessonHeading.current?.focus({ preventScroll: true }))
  }
  async function continueWithCurrentLesson() {
    if (!unreadableDraft || continuing) return
    setContinuing(true)
    setRecoveryError('')
    try {
      await recoverUnreadableDraft(unreadableDraft, () => latestDoc.current, activeWorkspace)
    } catch (error) {
      setRecoveryError(storageErrorMessage(error))
      return
    } finally {
      setContinuing(false)
    }
    setUnreadableDraft(undefined)
    setRecoveryError('')
    if (!activeWorkspace) setGuestWriteFailure(undefined)
    setSaved(true)
    setIssue('')
    notify(tr('Исходный черновик сохранён в разделе «Мои задачи»', 'The original draft was saved to My lessons'))
    requestAnimationFrame(() => lessonHeading.current?.focus({ preventScroll: true }))
  }
  function closeVariants() {
    setModal(undefined)
    requestAnimationFrame(() => variantTrigger.current?.focus({preventScroll:true}))
  }
  function resetWorkspace() {
    setEpoch(n => n+1)
    setUndo(undefined)
  }
  function closeHandout() {
    const url = new URL(window.location.href)
    if (readLessonLink(url)) window.history.replaceState(window.history.state, '', withoutLessonLink(url))
    setModal(undefined)
    requestAnimationFrame(() => lessonHeading.current?.focus({ preventScroll: true }))
  }
  function resumeAccountDestination(returnTo: AccountReturn) {
    if (returnTo.destination === 'save') {
      discardPendingSaveReturn()
      setModal({ kind: 'save', initial: { name: returnTo.title ?? doc.lesson.title, destination: 'account' } })
    } else {
      setModal({ kind: 'library', entry: returnTo.destination })
    }
  }
  function closeAccountPanel() {
    if (accountPanel?.destination === 'save') resumeAccountDestination(accountPanel)
    else setModal(undefined)
  }
  function installLesson(next: LessonDocument, workspace?: AccountDeviceWorkspace, source = doc) {
    if (!activeWorkspace && !workspace && conflict) throw new LessonStorageError('draft-changed')
    compileScene(next.lesson)
    const changingWorkspace = !sameWorkspace(workspace, activeWorkspace)
    let previous = isOriginalBuiltin(source, catalog) ? undefined : source
    let archived: boolean
    try {
      if (changingWorkspace) {
        if (activeWorkspace && !saved) saveLesson(source, undefined, activeWorkspace)
        if (!workspace && priorLocal.current?.conflict) throw new LessonStorageError('draft-changed')
        if (!workspace && priorLocal.current && !priorLocal.current.saved && !isOriginalBuiltin(priorLocal.current.doc, catalog)) {
          saveLesson(priorLocal.current.doc)
        }
        previous = readDraft(workspace)
      }
      archived = replaceDraft(next, previous, workspace)
    } catch (error) {
      if (error instanceof UnreadableDraftError && !changingWorkspace) setUnreadableDraft(error)
      throw error
    }
    if (changingWorkspace && workspace && !activeWorkspace) priorLocal.current = { doc, saved, error: issue, unreadableDraft, conflict }
    if (!workspace) priorLocal.current = undefined
    rememberWorkspace(workspace?.uid)
    useDocument(next, workspace, true)
    resetWorkspace()
    if (archived) notify(tr('Предыдущий урок доступен в разделе «Мои задачи»', 'The previous lesson is available in My lessons'))
    if (modal?.kind === 'handout') closeHandout()
    else {
      setModal(undefined)
      if (modal?.kind === 'library') requestAnimationFrame(() => lessonHeading.current?.focus({ preventScroll: true }))
      if (modal?.kind === 'variants') requestAnimationFrame(() => lessonHeading.current?.focus())
    }
  }
  const editActor = useCallback((actor:string) => setModal({kind:'settings', actor}), [])
  function writeProblem(content: ProblemContent) {
    const next = {...doc, ...content}
    commit({...next, version:requiredLessonDocumentVersion(next)})
  }
  function commitLesson(lesson: Lesson, {statement, statementOverride}: StatementFields = doc) {
    const previous = {lesson:doc.lesson, statement:doc.statement, statementOverride:doc.statementOverride}
    const next = {lesson, statement, statementOverride}
    if (canonicalJson(next) !== canonicalJson(previous)) setUndo(previous)
    writeProblem(next)
  }
  function applyLesson(lesson: Lesson) {
    if (modal?.kind === 'settings' && modal.fresh) {
      installLesson({version:2,lesson,notes:[]})
      reportTelemetry('scene-edited')
      return
    }
    if (modal?.kind === 'settings' && losesStatementLink(doc, lesson)) {
      setModal({...modal, repair:lesson})
      return
    }
    commitLesson(lesson)
    finishSceneApply()
  }
  function finishSceneApply(repairedStatement = false) {
    setModal(modal?.kind === 'settings' && modal.fromVariants ? {kind:'variants'} : undefined)
    notify(repairedStatement ? tr('Сцена и условие применены', 'Scene and statement applied')
      : tr('Настройки сцены применены', 'Scene settings applied'))
  }
  function observations(value: Observation[]) {
    const next = {...doc.lesson,observations:value}
    try {
      compileScene(next)
      commitLesson(next)
    } catch (err) { setIssue(describeDomainError(err)) }
  }
  function languageChangeWarning() {
    const suspendedGuest = priorLocal.current
    const guestNeedsRecovery = suspendedGuest && draftNeedsRecovery(suspendedGuest.doc, suspendedGuest.saved, suspendedGuest.conflict)
    if (continuing || guestFailure || guestNeedsRecovery || draftNeedsRecovery(latestDoc.current, saved, conflict) ||
      unsavedAccountEdits.current.size > 0 || (activeWorkspace && !saved)) {
      return tr('Завершите сохранение правок перед сменой языка.', 'Finish saving your changes before switching languages.')
    }
    let stageAccountCopy = false
    if (activeWorkspace) {
      if (storedWorkspace() !== activeWorkspace.uid) {
        rememberWorkspace(activeWorkspace.uid)
        if (storedWorkspace() !== activeWorkspace.uid) {
          return tr('Браузер не может открыть этот черновик автоматически после смены языка.', 'The browser cannot reopen this draft automatically after a language change.')
        }
      }
      try {
        const copy = latestNamedCopy.current
        const hasCopy = copy?.document === latestDoc.current && sameWorkspace(copy.workspace, activeWorkspace)
        stageAccountCopy = matchesDeviceDraft(latestDoc.current, activeWorkspace)
        if (!stageAccountCopy && !hasCopy) {
          return tr('Черновик аккаунта изменился в другой вкладке. Сохраните отдельную версию перед сменой языка.',
            'Your account draft changed in another tab. Save a separate version before switching languages.')
        }
      } catch (failure) {
        return storageErrorMessage(failure)
      }
    }

    const guest = activeWorkspace ? suspendedGuest : { doc: latestDoc.current, saved }
    if (guest?.saved) {
      const issue = prepareGuestLanguageReload(guest, suspendedGuest)
      if (issue) return issue
    }
    if (activeWorkspace && stageAccountCopy) {
      try { stageAccountDraftForLanguageReload(latestDoc.current, activeWorkspace) }
      catch (failure) { return storageErrorMessage(failure) }
    }
  }

  function prepareGuestLanguageReload(guest: { doc: LessonDocument }, suspendedGuest?: ReturnType<typeof initialDocument>) {
    let matches = false
    try { matches = matchesDeviceDraft(guest.doc) } catch { /* Recover the visible draft from this tab. */ }
    if (matches) {
      try { stageGuestDraftForLanguageReload(guest.doc) }
      catch (failure) { return storageErrorMessage(failure) }
      return
    }
    if (suspendedGuest) {
      const recovery = storeConflictingDraft(guest.doc)
      priorLocal.current = { ...suspendedGuest, saved: false, conflict: recovery }
      return recovery.error
    }
    return preserveConflictingDraft(guest.doc)
  }
  return <LocaleChangeGuard.Provider value={languageChangeWarning}><div className="wb-app" ref={workspaceRoot}>
    <header className="wb-topbar"><div className="wb-topbar-inner">
      <div className="wb-product"><Brand/><span className="wb-product-name">{tr('Движение и работа', 'Motion and Work')}</span></div>
      <div className="wb-global-actions" data-account={cloud.connection ? 'available' : undefined}>
        <DisplayPreferencesButton/>
        <button className="wb-library-link wb-library-trigger" aria-haspopup="dialog" onClick={() => setModal({kind:'library'})}><Icon name="library"/>{tr('Библиотека', 'Library')}</button>
        <button className="wb-primary wb-save-trigger" aria-haspopup="dialog" onClick={() => setModal({kind:'save'})}><Icon name="save"/>{tr('Сохранить', 'Save')}</button>
        {cloud.connection && <button className="wb-library-link wb-account-trigger"
          title={cloud.session?.email} aria-haspopup="dialog" onClick={() => setModal({kind:'library', entry:'account'})}>
          <Icon name="account"/>{cloud.session === null ? tr('Войти', 'Sign in') : tr('Аккаунт', 'Account')}
        </button>}
      </div>
    </div></header>
    <main className="wb-main">
      {!activeWorkspace && conflict && <DraftConflictRecovery conflict={conflict} onSave={() => setModal({kind:'save'})}
        onDownload={downloadCurrentDraft} onOpenDraft={openDeviceDraft}/>}
      {unreadableDraft && <DraftRecovery raw={unreadableDraft.raw} error={recoveryError}
        continuing={continuing} onContinue={continueWithCurrentLesson}/>}
      {!activeWorkspace && guestFailure && !unreadableDraft && <UnsavedDraftRecovery error={guestFailure.message}
        onRetry={() => persistDraft(doc)} onDownload={downloadCurrentDraft}/>}
      {issue && <div role="alert" className="wb-error">{issue}<button className="wb-text" onClick={() => setIssue('')}>{tr('Закрыть', 'Close')}</button></div>}
      <div className="wb-lesson-header">
        <h1 ref={lessonHeading} tabIndex={-1} className="wb-lesson-heading">{displayBuiltinTitle(doc.lesson.id, doc.lesson.title)}</h1>
        <div className="wb-lesson-actions">
          <button className="wb-secondary wb-new" onClick={() => setModal({kind:'settings',fresh:blankLesson()})}><Icon name="plus"/>{tr('Новый урок', 'New lesson')}</button>
          <button className="wb-secondary" onClick={() => setModal({kind:'settings'})}><Icon name="sliders"/>{tr('Настроить сцену', 'Edit scene')}</button>
        </div>
      </div>
      <Workspace key={epoch} doc={doc} paused={!!modal} editActor={editActor} editSource={destination => setModal({kind:'settings',destination})} editValues={parameter => setModal({kind:'settings',section:'Величины',parameter})}
        editStatement={() => setModal({kind:'statement'})} openVariants={modal?.kind === 'handout' ? undefined : event => {
          variantTrigger.current = event.currentTarget
          setModal({kind:'variants'})
        }} changeNotes={notes => commit({...doc,notes})} changeObservations={observations} changeLesson={(lesson,message) => {
          commitLesson(lesson)
          notify(message ?? tr('Положение отметки изменено', 'Landmark position updated'))
        }} notify={notify}/>
      <footer className="wb-footer"><span><Icon name={saved ? 'check' : 'file'} size={15}/>{saved ? (activeWorkspace ? tr('Черновик аккаунта на этом устройстве', 'Account draft on this device') : tr('Черновик сохранён на устройстве', 'Draft saved on this device')) : tr('Урок на устройстве', 'Lesson on this device')}</span>
        {undo && <button className="wb-text" onClick={() => { writeProblem(undo); setUndo(undefined); notify(tr('Изменение сцены отменено', 'Scene change undone')) }}><Icon name="undo" size={15}/>{tr('Отменить изменение сцены', 'Undo scene change')}</button>}
      </footer>
    </main>
    <Library key={deviceEpoch} catalog={catalog} document={doc}
      open={modal?.kind === 'library' && !accountPanel}
      entry={modal?.kind === 'library' ? modal.entry : undefined}
      cloud={cloud} taskbook={taskbook} accountEntry={account?.destination === 'save' ? undefined : account?.destination}
      providerOutcome={account?.outcome} onOpen={installLesson} deviceWorkspace={deviceWorkspace}
      onRequestSignOut={requestSignOut} onResumeDeviceDraft={hasDeviceDraft && deviceWorkspace ? () => resumeDeviceDraft(deviceWorkspace) : undefined}
      onSaveCurrent={() => setModal({kind:'save'})}
      onClose={() => setModal(undefined)}/>
    {modal?.kind === 'handout' && <LessonHandout key={modal.url} link={modal.link} client={taskbook} checking={cloud.checking}
      hasDraft={saved || !isOriginalBuiltin(doc, catalog)} onOpen={installLesson} onClose={closeHandout}/>}
    {accountPanel && <Dialog title={accountPanel.destination === 'save' ? tr('Сохранение урока в аккаунте', 'Save lesson to your account') : tr('Аккаунт Math Platform', 'Math Platform account')}
      onClose={closeAccountPanel}>
      <AccountPanel key={accountRevision.current} cloud={cloud} link={accountPanel.link}
        returnTo={accountPanel.destination === 'save' ? { destination: 'save', title: accountPanel.title ?? doc.lesson.title } : accountPanel}
        saveLabel={accountPanel.destination === 'save' ? displayBuiltinTitle(doc.lesson.id, accountPanel.title ?? doc.lesson.title) : undefined}
        providerOutcome={accountPanel.outcome} waitingForProvider={accountPanel.providerReturn && !accountPanel.outcome}
        onBackToSave={accountPanel.destination === 'save' ? closeAccountPanel : undefined}
        onDiscardToken={() => setModal(current => {
          if (current?.kind !== 'library' || !current.account?.link?.token) return current
          return { ...current, account: { ...current.account, link: { ...current.account.link, token: null } } }
        })}
        onAuthenticated={() => resumeAccountDestination(accountPanel)}/>
    </Dialog>}
    {modal?.kind === 'settings' && <Settings authoredStatement={modal.fresh ? undefined : doc} lesson={modal.fresh ?? doc.lesson} isNew={!!modal.fresh} initialActor={modal.actor} initialSection={modal.section} initialParameter={modal.parameter} initialDestination={modal.destination}
      onApply={applyLesson} onClose={() => setModal(modal.fromVariants ? {kind:'variants'} : undefined)}>
      {modal.repair && <StatementDialog doc={doc} sceneDraft={modal.repair}
        onClose={() => setModal({...modal, repair:undefined})}
        apply={(fields,lesson) => {
          commitLesson(lesson, fields)
          finishSceneApply(true)
        }}/>}
    </Settings>}
    {modal?.kind === 'sign-out' && <SignOutDialog account={modal.user}
      current={activeWorkspace?.uid === modal.user.uid ? doc : undefined}
      currentSaved={saved}
      legacy={legacyDraft}
      onClose={() => setModal({ kind: 'library', entry: 'account' })}
      onConfirm={choice => signOut(modal.user, modal.workspace, choice, legacyDraft)}/>}
    {modal?.kind === 'save' && <SaveDialog doc={doc} deviceWorkspace={activeWorkspace} cloud={cloud} initial={modal.initial}
      conflict={Boolean(!activeWorkspace && conflict)} attempts={saveAttempts.current}
      onDownloaded={!activeWorkspace && conflict ? () => markConflictCopy(doc, 'file') : undefined}
      onClose={() => setModal(undefined)}
      onSignIn={title => setModal({ kind: 'library', entry: 'account', account: { destination: 'save', title } })}
      onSaved={destination => {
        if (activeWorkspace) latestNamedCopy.current = { document: doc, workspace: activeWorkspace }
        else if (conflict) markConflictCopy(doc, destination)
        setModal(undefined)
        notify(destination === 'account' ? tr('Версия сохранена в аккаунте', 'Version saved to your account') : tr('Версия сохранена на устройстве', 'Version saved on this device'))
      }}/>}
    {modal?.kind === 'variants' && <ClassVariantsDialog doc={doc} onClose={closeVariants}
      onEditSource={() => setModal({kind:'settings',fromVariants:true})}
      onOpen={(lesson,classVariants,number) => {
        const source = {...doc,classVariants}
        const copy = documentForIndependentCopy({...source, lesson})
        const title = tr('{{0}} — вариант № {{1}}', '{{0}} — Variant {{1}}', copy.lesson.title, number)
        installLesson(openVariantDocument(copy, {...copy.lesson, title}), activeWorkspace, source)
      }}
      onStore={classVariants => {
        const next = {...doc}
        if (classVariants) next.classVariants = classVariants
        else delete next.classVariants
        return commit(next)
      }}/>}
    {modal?.kind === 'statement' && <StatementDialog doc={doc} onClose={() => setModal(undefined)} apply={(fields,lesson) => {
      commitLesson(lesson, fields)
      setModal(undefined)
    }}/>}
    <div className="wb-message" role="status">{message}</div>
  </div></LocaleChangeGuard.Provider>
}
