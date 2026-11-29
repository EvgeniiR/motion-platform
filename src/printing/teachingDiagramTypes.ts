import type { Lesson } from '../domain/model'
import type { AppLocale } from '../i18n/locale'
import type { PrintPremises } from './printPremises'

/** Render from the translated lesson and verified condition for this print job. */
export interface TeachingDiagramProps {
  readonly lesson: Lesson
  readonly language: AppLocale
  readonly premises: PrintPremises
}
