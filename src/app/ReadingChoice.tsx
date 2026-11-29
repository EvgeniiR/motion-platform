export function ReadingChoice({measured, change}: {measured: boolean; change: (value: boolean) => void}) {
  return <label className="wb-reading-switch">
    <input type="checkbox" checked={measured} onChange={event => change(event.target.checked)}/>
    Показать вычисленные значения
  </label>
}
