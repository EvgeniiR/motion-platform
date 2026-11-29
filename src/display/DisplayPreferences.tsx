import { createContext, useContext, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Dialog } from '../app/ui'
import { appLocale, changeLocale, type AppLocale } from '../i18n/locale'
import { tr } from '../i18n/messages'
import { displaySizes, type DisplaySize, type DisplayTheme } from './preferences'
import { getDisplay, serverDisplay, setDisplay, subscribeDisplay } from './displayStore'

export const LocaleChangeGuard = createContext<() => string | undefined>(() => undefined)

// Inline controls such as a bookmark time may have edits awaiting their own Apply button.
let pendingEdits = 0
export function usePendingLanguageEdit(dirty: boolean) {
  useLayoutEffect(() => {
    if (!dirty) return
    pendingEdits++
    return () => { pendingEdits-- }
  }, [dirty])
}

function useDisplay() {
  return useSyncExternalStore(subscribeDisplay, getDisplay, serverDisplay)
}

export function useDisplayLabelScale(): number {
  return displaySizes[useDisplay().size].labels
}

const themeChoices: ReadonlyArray<readonly [DisplayTheme, string]> = [
  ['light', tr('Светлая', 'Light')], ['dark', tr('Тёмная', 'Dark')],
]
const sizeChoices: ReadonlyArray<readonly [DisplaySize, string]> = [
  ['normal', tr('Обычный', 'Standard')], ['larger', tr('Увеличенный', 'Large')], ['large', tr('Крупный', 'Extra large')],
]
const languages = [['ru', 'Русский'], ['en', 'English']] as const

export function DisplayPreferencesButton({className}: {className?: string}) {
  const [open, setOpen] = useState(false)
  const [issue, setIssue] = useState('')
  const canReload = useContext(LocaleChangeGuard)
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const restoreFocus = useRef(false)
  const current = useDisplay()
  const title = tr('Вид', 'View')
  useLayoutEffect(() => {
    if (!open && restoreFocus.current) {
      restoreFocus.current = false
      button.current?.focus({preventScroll:true})
    }
  }, [open])

  function selectLanguage(locale: AppLocale) {
    if (locale === appLocale()) {
      changeLocale(locale)
      setIssue('')
      return
    }
    const reason = pendingEdits ? tr(
      'Примените или отмените текущие правки, затем смените язык.',
      'Apply or discard the current edits before switching languages.',
    ) : canReload()
    if (reason) setIssue(reason)
    else changeLocale(locale)
  }

  return <>
    <button ref={button} type="button" className={'wb-secondary display-trigger' + (className ? ' ' + className : '')}
      aria-haspopup="dialog" onClick={() => { setIssue(''); setOpen(true) }}>{title}</button>
    {open && <Dialog title={title} onClose={() => { restoreFocus.current = true; setOpen(false) }}>
      <div className="display-settings wb-dialog-form">
        <fieldset>
          <legend>{tr('Язык', 'Language')}</legend>
          <div className="display-choices">
            {languages.map(([value,label]) => <label lang={value} key={value}>
              <input type="radio" name={id + '-language'} checked={appLocale() === value}
                onChange={() => selectLanguage(value)}
                onClick={() => { if (appLocale() === value) selectLanguage(value) }}/>
              {label}
            </label>)}
          </div>
          {issue && <p role="alert">{issue}</p>}
        </fieldset>
        <fieldset>
          <legend>{tr('Тема', 'Theme')}</legend>
          <div className="display-choices">
            {themeChoices.map(([value,label]) => <label key={value}>
              <input type="radio" name={id + '-theme'} checked={current.theme === value} onChange={() => setDisplay({theme:value})}/>
              {label}
            </label>)}
          </div>
        </fieldset>
        <fieldset>
          <legend>{tr('Размер текста и схем', 'Text and diagram size')}</legend>
          <div className="display-choices">
            {sizeChoices.map(([value,label]) => <label key={value}>
              <input type="radio" name={id + '-size'} checked={current.size === value} onChange={() => setDisplay({size:value})}/>
              {label}
            </label>)}
          </div>
        </fieldset>
        {current.temporary && <p className="display-storage-status" role="status">{tr(
          'Браузер не смог сохранить настройки. Они действуют до закрытия или перезагрузки вкладки.',
          'The browser couldn’t save these settings. They apply until you close or reload this tab.',
        )}</p>}
      </div>
    </Dialog>}
  </>
}
