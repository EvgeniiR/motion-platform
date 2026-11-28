import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Dialog } from '../app/ui'
import { displaySizes, type DisplaySize, type DisplayTheme } from './preferences'
import { getDisplay, serverDisplay, setDisplay, subscribeDisplay } from './displayStore'

function useDisplay() {
  return useSyncExternalStore(subscribeDisplay, getDisplay, serverDisplay)
}

export function useDisplayLabelScale(): number {
  return displaySizes[useDisplay().size].labels
}

const themeChoices: ReadonlyArray<readonly [DisplayTheme, string]> = [['light','Светлая'], ['dark','Тёмная']]
const sizeChoices: ReadonlyArray<readonly [DisplaySize, string]> = [['normal','Обычный'], ['larger','Крупнее'], ['large','Крупный']]

export function DisplayPreferencesButton({className}: {className?: string}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const restoreFocus = useRef(false)
  const current = useDisplay()
  useLayoutEffect(() => {
    if (!open && restoreFocus.current) {
      restoreFocus.current = false
      button.current?.focus({preventScroll:true})
    }
  }, [open])
  return <>
    <button ref={button} type="button" className={'wb-secondary display-trigger' + (className ? ' ' + className : '')}
      aria-haspopup="dialog" onClick={() => setOpen(true)}>Вид</button>
    {open && <Dialog title="Вид" onClose={() => { restoreFocus.current = true; setOpen(false) }}>
      <div className="display-settings wb-dialog-form">
        <fieldset>
          <legend>Тема</legend>
          <div className="display-choices">
            {themeChoices.map(([value,label]) => <label key={value}>
              <input type="radio" name={id + '-theme'} checked={current.theme === value} onChange={() => setDisplay({theme:value})}/>
              {label}
            </label>)}
          </div>
        </fieldset>
        <fieldset>
          <legend>Размер</legend>
          <div className="display-choices">
            {sizeChoices.map(([value,label]) => <label key={value}>
              <input type="radio" name={id + '-size'} checked={current.size === value} onChange={() => setDisplay({size:value})}/>
              {label}
            </label>)}
          </div>
        </fieldset>
        {current.temporary && <p className="display-storage-status" role="status">Настройки действуют в этой вкладке. Браузер не сохранил их на устройстве.</p>}
      </div>
    </Dialog>}
  </>
}
