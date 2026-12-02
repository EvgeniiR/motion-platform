import { tr } from '../i18n/messages'
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import type { Lesson } from '../domain/model'
import type { LessonDocument } from '../library/storage'
import { storageErrorMessage } from '../library/storageMessages'
import { isCatalogVariantStatement } from './catalogVariantStatement'
import { runVariants, type CheckedVariant, type VariantProgress, type VariantRequest, type VariantResult } from './engine'
import {
  defaultVariantSettings, excludedVariantValues, isSceneVariantBasis, newVariantSet, removeVariant, replaceVariant, restoreExcludedVariant,
  variantBasis, variantCount, variantValuesKey, withTeacherVariant, withVariantCount, withVariantSettings,
  type ClassVariantSet, type StoredVariant, type VariantSettings, type VariantValues,
} from './model'

export type VariantWorkbenchProps = {
  doc: LessonDocument
  onStore: (set: ClassVariantSet | undefined) => string | undefined
  onOpen: (lesson: Lesson, set: ClassVariantSet, number: number) => void
}

type Ready = { kind: 'ready'; set: ClassVariantSet; entries: CheckedVariant[] }
type View = Ready | { kind: 'empty' } | { kind: 'stale' | 'unavailable' | 'check-error'; message: string }
type Work = { title: string; total?: number; progress?: VariantProgress; stopping?: boolean }

const empty: View = {kind:'empty'}
const checkFailed = () => tr('Не удалось проверить варианты. Попробуйте ещё раз.', 'Couldn’t check the variants. Try again.')
const staleSource = () => tr('Исходное условие изменилось. Пересчитайте набор для текущих данных.', 'The source problem has changed. Recalculate the set using the current givens.')
const staleRows = () => tr('Повторная проверка выявила ошибки в сохранённом наборе.', 'Rechecking the saved set revealed problems.')

function invalidRows(result: VariantResult) {
  const invalid = result.invalid[0]
  return invalid ? tr('{{0}} Вариант № {{1}}. {{2}}', '{{0}} Variant {{1}}. {{2}}', staleRows(), invalid.index+1, invalid.reason) : result.message || staleRows()
}

function ready(set: ClassVariantSet, candidates: readonly CheckedVariant[]): Ready {
  const checked = new Map(candidates.map(entry => [variantValuesKey(entry.values), entry]))
  const entries = set.variants.map(row => {
    const entry = checked.get(variantValuesKey(row.values))
    if (!entry) throw new Error('Variant set requires a checked entry for each row')
    return entry
  })
  return {kind:'ready',set,entries}
}

function stored({values, source}: CheckedVariant): StoredVariant {
  return {values,source}
}

function parseCount(text: string) {
  const n = /^\d+$/.test(text.trim()) ? Number(text) : NaN
  return n >= variantCount.min && n <= variantCount.max ? n : undefined
}

export function useVariantWorkbench({doc, onStore, onOpen}: VariantWorkbenchProps) {
  const {lesson, statement, statementOverride} = doc
  const authoredBasis = useMemo(() => variantBasis({lesson,statement,statementOverride}), [lesson,statement,statementOverride])
  const sceneBasis = useMemo(() => variantBasis({lesson}, 'scene'), [lesson])
  const usesCatalogWording = useMemo(() => isCatalogVariantStatement({lesson,statement,statementOverride}),
    [lesson,statement,statementOverride])
  function matchesSource(set: ClassVariantSet) {
    return set.basis === (isSceneVariantBasis(set.basis) ? sceneBasis : authoredBasis)
  }
  const [view, setView] = useState<View>(() => doc.classVariants && !matchesSource(doc.classVariants)
    ? {kind:'stale',message:staleSource()} : empty)
  const [countText, setCountText] = useState(String(doc.classVariants?.count ?? defaultVariantSettings.count))
  const [work, setWork] = useState<Work>()
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [undo, setUndo] = useState<{view: View; saved?: ClassVariantSet}>()
  const [partial, setPartial] = useState<{count: number; apply: () => void}>()
  const running = useRef<AbortController | undefined>(undefined)
  const count = parseCount(countText)
  const current = view.kind === 'ready' ? view : undefined
  const sceneMode = isSceneVariantBasis(current?.set.basis ?? doc.classVariants?.basis ?? '')

  function save(set: ClassVariantSet | undefined) {
    setSaveError(onStore(set) ?? '')
  }

  function show(next: Ready) {
    setView(next)
    setCountText(String(next.set.count))
  }

  function commit(next: Ready) {
    setUndo({view,saved:doc.classVariants})
    show(next)
    save(next.set)
  }

  function undoChange() {
    if (!undo) return
    setView(undo.view)
    setCountText(String(undo.view.kind === 'ready' ? undo.view.set.count : undo.saved?.count ?? defaultVariantSettings.count))
    setUndo(undefined)
    setError('')
    setNotice(tr('Изменение набора отменено.', 'Set change undone.'))
    save(undo.saved)
  }

  function execute(request: VariantRequest, status: Work, accept: (result: VariantResult) => void,
    {fail = () => setError(checkFailed()), byScene = sceneMode}: {fail?: () => void; byScene?: boolean} = {}) {
    if (running.current) return
    const controller = new AbortController()
    running.current = controller
    setWork(status)
    setNotice('')
    setError('')
    void runVariants(byScene ? {lesson} : doc, request, {signal:controller.signal, onProgress: progress => {
      if (running.current !== controller || controller.signal.aborted) return
      setWork({...status,progress})
    }}).then(result => {
      if (running.current !== controller) return
      running.current = undefined
      setWork(undefined)
      try { accept(result) } catch { fail() }
    }, () => {
      if (running.current !== controller) return
      running.current = undefined
      setWork(undefined)
      fail()
    })
  }

  function stop() {
    setWork(value => value ? {...value,stopping:true} : value)
    running.current?.abort()
  }

  function keepOnStop(result: VariantResult, apply: () => void) {
    if (result.added.length) setPartial({count:result.added.length,apply})
    else setNotice(tr('Подбор остановлен. Новые варианты не найдены.', 'Search stopped. No new variants were found.'))
  }

  function settlePartial(keep: boolean) {
    if (!partial) return
    setPartial(undefined)
    if (keep) partial.apply()
    else setNotice(tr('Подбор остановлен.', 'Search stopped.'))
  }

  function searchResult(result: VariantResult, apply: () => void) {
    if (result.invalid.length) {
      setView({kind:'stale',message:staleRows()})
    } else if (result.status === 'cancelled') {
      keepOnStop(result, apply)
    } else if (result.status === 'ok' || result.status === 'short') {
      if (result.status === 'short') setNotice(result.message || tr('Больше подходящих вариантов не найдено.', 'No further suitable variants were found.'))
      apply()
    } else {
      setError(result.message || checkFailed())
    }
  }

  function searchFresh(target: number, recalculation: boolean, byScene = sceneMode) {
    execute({kind:'search',count:target}, {title:tr('Подбираем варианты', 'Finding variants'),total:target}, result => {
      if (result.status === 'unavailable') {
        const message = result.message || tr('Для этого условия подбор вариантов недоступен.', 'The search is unavailable for this statement.')
        if (current) setError(message)
        else setView(recalculation ? {kind:'stale',message} : {kind:'unavailable',message})
        return
      }
      searchResult(result, () => {
        const choices = current?.set ?? doc.classVariants ?? defaultVariantSettings
        const basis = byScene ? sceneBasis : authoredBasis
        const set = newVariantSet(basis, {...choices,count:target}, result.added.map(stored))
        const next = ready(set, result.added)
        if (recalculation || result.status === 'cancelled') commit(next)
        else show(next)
      })
    }, {byScene})
  }

  function prepareScene() {
    searchFresh(count ?? doc.classVariants?.count ?? defaultVariantSettings.count, !!(doc.classVariants || current), true)
  }

  function checkSaved(set: ClassVariantSet, tryCatalogWording = true) {
    if (!matchesSource(set)) {
      setView({kind:'stale',message:staleSource()})
      return
    }
    const savedByScene = isSceneVariantBasis(set.basis)
    const updateWording = savedByScene && usesCatalogWording && tryCatalogWording
    execute({kind:'check',existing:set.variants}, {title:tr('Проверяем сохранённый набор', 'Checking the saved set')}, result => {
      if (result.status !== 'ok' || result.invalid.length || result.entries.length !== set.variants.length) {
        if (updateWording) checkSaved(set, false)
        else setView({kind:'stale',message:invalidRows(result)})
        return
      }
      const checked = updateWording ? {...set,basis:authoredBasis} : set
      show(ready(checked, result.entries))
      if (updateWording) {
        save(checked)
        setNotice(tr('Формулировки обновлены. Числа и настройки печати сохранены.',
          'The wording was updated. Numbers and print settings were kept.'))
      }
    }, {fail:() => setView({kind:'check-error',message:checkFailed()}),byScene:savedByScene && !updateWording})
  }

  const initialize = useEffectEvent(() => {
    if (doc.classVariants) checkSaved(doc.classVariants)
    else searchFresh(defaultVariantSettings.count, false)
  })
  useEffect(() => {
    initialize()
    return () => {
      const operation = running.current
      running.current = undefined
      operation?.abort()
    }
  }, [authoredBasis,sceneBasis])

  function applyCount() {
    if (count === undefined) return
    if (!current) {
      searchFresh(count, view.kind === 'stale', sceneMode && !usesCatalogWording)
      return
    }
    if (count < current.set.count || count <= current.entries.length) {
      setNotice('')
      setError('')
      commit(ready(withVariantCount(current.set,count), current.entries))
      return
    }
    const needed = count - current.entries.length
    execute({kind:'search',count:needed,existing:current.set.variants,excluded:current.set.excluded},
      {title:tr('Дополняем набор', 'Finding more variants'),total:needed}, result => searchResult(result, () => {
        if (count === current.set.count && !result.added.length) return
        commit(ready(withVariantCount(current.set,count,result.added.map(stored)), [...result.entries,...result.added]))
      }))
  }

  function replace(index: number) {
    if (!current) return
    const existing = current.set.variants.filter((_, at) => at !== index)
    execute({kind:'search',count:1,existing,excluded:excludedVariantValues(current.set)},
      {title:tr('Ищем замену для варианта № {{0}}', 'Finding a replacement for variant {{0}}', index + 1),total:1}, result => searchResult(result, () => {
        const [addition] = result.added
        if (!addition) {
          setNotice(tr('Другой подходящий вариант не найден.', 'No suitable replacement was found.'))
          return
        }
        commit(ready(replaceVariant(current.set,index,stored(addition)), [...result.entries,addition]))
        setNotice(tr('Вариант № {{0}} заменён.', 'Variant {{0}} replaced.', index + 1))
      }))
  }

  function remove(index: number) {
    if (!current) return
    commit(ready(removeVariant(current.set,index), current.entries))
    setError('')
    setNotice(tr('Вариант убран из набора. При новом подборе эти числа не появятся.', 'Variant removed. These numbers won’t appear in future searches.'))
  }

  function restoreExcluded(index: number) {
    if (!current) return
    commit(ready(restoreExcludedVariant(current.set,index), current.entries))
    setNotice(tr('Эти числа снова можно использовать при подборе вариантов.', 'These numbers can be used again when finding variants.'))
  }

  function checkTeacher(values: VariantValues, accept: (entry: CheckedVariant | undefined, message: string) => void) {
    if (!current) return
    execute({kind:'teacher',values,existing:current.set.variants}, {title:tr('Проверяем ваш вариант', 'Checking your variant')}, result => {
      if (result.invalid.length) {
        setView({kind:'stale',message:invalidRows(result)})
        return
      }
      accept(result.status === 'ok' ? result.added[0] : undefined, result.message || checkFailed())
    }, {fail:() => accept(undefined, checkFailed())})
  }

  function addTeacher(entry: CheckedVariant) {
    if (!current) return
    commit(ready(withTeacherVariant(current.set,entry.values), [...current.entries,entry]))
    setNotice(tr('Вариант № {{0}} добавлен.', 'Variant {{0}} added.', current.entries.length + 1))
  }

  function changeSettings(patch: Partial<Omit<VariantSettings,'count'>>) {
    if (!current) return
    const set = withVariantSettings(current.set,patch)
    setView({...current,set})
    const authored = patch.instruction !== undefined
    if (doc.classVariants || authored) save(set)
    if (undo) {
      const previous = undo.view
      const oldView = previous.kind === 'ready' ? {...previous,set:withVariantSettings(previous.set,patch)} : previous
      const saved = undo.saved ? withVariantSettings(undo.saved,patch)
        : authored && oldView.kind === 'ready' ? oldView.set : undefined
      setUndo({view:oldView,saved})
    }
  }

  function preserve() {
    if (current && (doc.classVariants !== current.set || saveError)) save(current.set)
  }

  function open(index: number) {
    if (!current) return
    setError('')
    try { onOpen(current.entries[index].lesson,current.set,index+1) }
    catch (err) { setError(storageErrorMessage(err)) }
  }

  function print() {
    if (!current) return
    preserve()
    window.print()
  }

  return {
    view, current, countText, count, sceneMode, usesCatalogWording, prepareScene, work, partial, notice, error, saveError, canUndo:!!undo,
    rebuildWithCatalogWording: () => searchFresh(count ?? current?.set.count ?? defaultVariantSettings.count, true, false),
    preserve, setCountText, applyCount, settlePartial, stop, undoChange, replace, remove, restoreExcluded,
    checkTeacher, addTeacher, changeSettings, open, print, recheck: () => doc.classVariants && checkSaved(doc.classVariants),
  }
}
