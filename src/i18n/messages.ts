import { appLocale } from './locale'
export { appLocale, setAppLocale } from './locale'

/** Select an interface message and insert its arguments in that language's word order. */
export function tr(ru: string, en: string, ...values: (string | number | bigint)[]): string {
  const message = appLocale() === 'ru' ? ru : en
  if (!values.length) return message
  return message.replace(/\{\{(\d+)\}\}/g, (slot, index: string) => {
    const value = values[Number(index)]
    return value === undefined ? slot : String(value)
  })
}
