import { tr } from '../i18n/messages'
export function ReadingChoice({measured, change}: {measured: boolean; change: (value: boolean) => void}) {
  return <label className="wb-reading-switch">
    <input type="checkbox" checked={measured} onChange={event => change(event.target.checked)}/>
    {tr('Показать вычисленные значения', 'Show calculated values')}
  </label>
}
