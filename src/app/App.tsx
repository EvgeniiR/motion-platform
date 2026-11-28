import { useCallback, useEffect, useRef, useState } from 'react'
import { catalog, generateStatement } from '../content/catalog'
import type { Lesson, Observation } from '../domain/model'
import { compileScene } from '../domain/simulation'
import { describeDomainError } from '../domain/validation'
import Library, { type LibraryLink } from '../library/Library'
import { isOriginalBuiltin, parseBuiltinLink } from '../library/builtinLinks'
import { readDraft, replaceDraft, saveLesson, writeDraft, type LessonDocument } from '../library/storage'
import { storageErrorMessage } from '../library/storageMessages'
import { parseTaskLink } from '../taskbook/links'
import { Field, TextField } from './Fields'
import { blankLesson, Settings } from './Settings'
import { Workspace } from './Workspace'
import { environmentLabels } from './labels'
import { readLessonLink, withoutLessonLink } from './lessonLinks'
import { Brand, Dialog, Icon } from './ui'
import './workbench.css'

type Modal = { kind: 'library'; link?: LibraryLink } | { kind: 'save' | 'statement' } | { kind: 'settings'; actor?: string; section?: 'Величины'; parameter?: string; fresh?: Lesson }

function libraryFromLink(url: URL): Modal | undefined {
  const builtin = parseBuiltinLink(url, catalog)
  if (builtin) return {kind:'library', link:{builtin}}
  const snapshot = parseTaskLink(url)
  if (snapshot) return {kind:'library', link:{snapshot}}
}

function initialDocument() {
  const initial: LessonDocument = {version:2, lesson:catalog[0], notes:[]}
  try {
    const saved = readDraft()
    if (saved) { compileScene(saved.lesson); return {doc:saved, saved:true, error:''} }
    return {doc:initial,saved:false,error:''}
  } catch (err) { return {doc:initial,saved:false,error:storageErrorMessage(err)} }
}

export default function App() {
  const [initial] = useState(initialDocument)
  const [doc, setDoc] = useState(initial.doc)
  const [saved,setSaved] = useState(initial.saved)
  const [issue,setIssue] = useState(initial.error)
  const [epoch,setEpoch] = useState(0)
  const [modal,setModal] = useState<Modal | undefined>(() => libraryFromLink(new URL(window.location.href)))
  const [message,setMessage] = useState('')
  const [undo,setUndo] = useState<Lesson>()
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    function navigate() {
      const url = new URL(window.location.href)
      const linked = libraryFromLink(url)
      setModal(current => {
        if (linked) return linked
        if (current?.kind === 'library' && current.link) return undefined
        return current
      })
    }
    window.addEventListener('popstate', navigate)
    return () => window.removeEventListener('popstate', navigate)
  }, [])
  const notify = useCallback((text: string) => {
    clearTimeout(timer.current)
    setMessage(text)
    timer.current=setTimeout(() => setMessage(''), 4500)
  }, [])
  function commit(next: LessonDocument) {
    setDoc(next)
    try { writeDraft(next); setSaved(true); setIssue('') }
    catch (err) { setSaved(false); setIssue(storageErrorMessage(err)) }
  }
  function resetWorkspace() {
    setEpoch(n => n+1)
    setUndo(undefined)
  }
  function clearLibraryLink() {
    const url = new URL(window.location.href)
    if (readLessonLink(url)) window.history.replaceState(window.history.state, '', withoutLessonLink(url))
  }
  function closeLibrary() {
    clearLibraryLink()
    setModal(undefined)
  }
  function open(next: LessonDocument) {
    try {
      compileScene(next.lesson)
      commit(next)
      resetWorkspace()
      setModal(undefined)
    } catch (err) { setIssue(describeDomainError(err)); setModal(undefined) }
  }
  function openFromLibrary(next: LessonDocument, source: 'built-in' | 'saved') {
    if (source === 'built-in') {
      compileScene(next.lesson)
      const previous = isOriginalBuiltin(doc, catalog) ? undefined : doc
      const archived = replaceDraft(next, previous)
      setDoc(next)
      setSaved(true)
      setIssue('')
      resetWorkspace()
      if (archived) notify('Предыдущий урок доступен в разделе «Мои задачи»')
    } else {
      open(next)
    }
    closeLibrary()
  }
  const editActor = useCallback((actor:string) => setModal({kind:'settings', actor}), [])
  function commitLesson(lesson: Lesson) {
    setUndo(doc.lesson)
    commit({...doc,lesson})
  }
  function applyLesson(lesson: Lesson) {
    if (modal?.kind === 'settings' && modal.fresh) {
      open({version:2,lesson,notes:[]})
    } else {
      commitLesson(lesson)
      setModal(undefined)
    }
    notify('Настройки сцены применены')
  }
  function observations(value: Observation[]) {
    const next = {...doc.lesson,observations:value}
    try {
      compileScene(next)
      commitLesson(next)
    } catch (err) { setIssue(describeDomainError(err)) }
  }
  return <div className="wb-app">
    <header className="wb-topbar"><div className="wb-topbar-inner">
      <div className="wb-product"><Brand/><span className="wb-product-name">Движение и работа</span></div>
      <div className="wb-global-actions">
        <button className="wb-library-link" onClick={() => setModal({kind:'library'})}><Icon name="library"/>Библиотека</button>
        <button className="wb-primary" onClick={() => setModal({kind:'save'})}><Icon name="save"/>Сохранить</button>
      </div>
    </div></header>
    <main className="wb-main">
      {issue && <div role="alert" className="wb-error">{issue}<button className="wb-text" onClick={() => setIssue('')}>Закрыть</button></div>}
      <div className="wb-lesson-header"><div className="wb-lesson-heading">
        <div className="wb-context"><Icon name="layers" size={15}/>Математическая модель<span aria-hidden="true">/</span>{environmentLabels[doc.lesson.scene.environment]}</div>
        <h1>{doc.lesson.title}</h1>
      </div><div className="wb-lesson-actions">
        <button className="wb-secondary wb-new" onClick={() => setModal({kind:'settings',fresh:blankLesson()})}><Icon name="plus"/>Новый урок</button>
        <button className="wb-secondary" onClick={() => setModal({kind:'settings'})}><Icon name="sliders"/>Настроить сцену</button>
      </div></div>
      <Workspace key={epoch} doc={doc} paused={!!modal} editActor={editActor} editValues={parameter => setModal({kind:'settings',section:'Величины',parameter})}
        editStatement={() => setModal({kind:'statement'})} changeNotes={notes => commit({...doc,notes})} changeObservations={observations} changeLesson={lesson => {
          commitLesson(lesson)
          notify('Положение отметки изменено')
        }} notify={notify}/>
      <footer className="wb-footer"><span><Icon name={saved ? 'check' : 'file'} size={15}/>{saved ? 'Черновик сохранён на устройстве' : 'Локальный урок'}</span>
        {undo && <button className="wb-text" onClick={() => { commit({...doc,lesson:undo}); setUndo(undefined); notify('Изменение сцены отменено') }}><Icon name="undo" size={15}/>Отменить изменение сцены</button>}
      </footer>
    </main>
    <Library catalog={catalog} document={doc} open={modal?.kind === 'library'}
      initialLink={modal?.kind === 'library' ? modal.link : undefined}
      onOpen={openFromLibrary} onClearLink={clearLibraryLink} onClose={closeLibrary}/>
    {modal?.kind === 'settings' && <Settings lesson={modal.fresh ?? doc.lesson} isNew={!!modal.fresh} initialActor={modal.actor} initialSection={modal.section} initialParameter={modal.parameter}
      onApply={applyLesson} onClose={() => setModal(undefined)}/>}
    {modal?.kind === 'save' && <SaveDialog doc={doc} onClose={() => setModal(undefined)} onSaved={() => { setModal(undefined); notify('Версия добавлена в библиотеку') }}/>}
    {modal?.kind === 'statement' && <StatementDialog doc={doc} onClose={() => setModal(undefined)} apply={text => {
      const next = {...doc}
      if (text === undefined) delete next.statementOverride
      else next.statementOverride=text
      commit(next); setModal(undefined)
    }}/>}
    <div className={'wb-toast'+(message ? ' is-visible' : '')} role="status">{message}</div>
  </div>
}

function SaveDialog({doc, onClose, onSaved}: {doc: LessonDocument; onClose: () => void; onSaved: () => void}) {
  const [name,setName]=useState(doc.lesson.title)
  const [error,setError]=useState('')
  return <Dialog title="Сохранить урок" onClose={onClose}><form className="wb-dialog-form" onSubmit={e => {
    e.preventDefault()
    if (!name.trim()) { setError('Введите название версии.'); return }
    try { saveLesson({...doc,lesson:{...doc.lesson,title:name.trim()}}); onSaved() }
    catch (err) { setError(storageErrorMessage(err)) }
  }}>
    <TextField label="Название версии" value={name} set={setName}/>
    <p className="wb-hint">В библиотеке на этом устройстве сохранится копия урока с условием и вашим решением.</p>
    {error && <p role="alert" className="wb-error">{error}</p>}
    <div className="wb-dialog-actions"><button type="button" className="wb-secondary" onClick={onClose}>Отмена</button><button className="wb-primary">Сохранить версию</button></div>
  </form></Dialog>
}

function StatementDialog({doc, onClose, apply}: {doc:LessonDocument; onClose: () => void; apply: (text?: string) => void}) {
  const generated=generateStatement(doc.lesson)
  const [text,setText]=useState(doc.statementOverride ?? generated)
  const [automatic,setAutomatic]=useState(doc.statementOverride === undefined)
  return <Dialog title="Редактировать условие" onClose={onClose}><form className="wb-dialog-form" onSubmit={e => {
    e.preventDefault(); apply(automatic ? undefined : text)
  }}>
    <Field label="Текст условия"><textarea rows={10} value={text} required onChange={e => { setText(e.target.value); setAutomatic(false) }}/></Field>
    <p className="wb-hint">{automatic ? 'Условие обновляется при изменении сцены.' : 'Авторский текст сохранится при изменении сцены.'}</p>
    {!automatic && <button type="button" className="wb-text" onClick={() => { setText(generated); setAutomatic(true) }}><Icon name="undo"/>Вернуть текст из сцены</button>}
    <div className="wb-dialog-actions"><button type="button" className="wb-secondary" onClick={onClose}>Отмена</button><button className="wb-primary">Применить</button></div>
  </form></Dialog>
}
