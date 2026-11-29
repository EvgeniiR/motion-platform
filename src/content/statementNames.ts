import type { Actor, Lesson } from '../domain/model'
import { appLocale } from '../i18n/messages'
import { actorProseName } from './actorProseName'
import { catalog } from './catalog'
import { displayLesson } from './builtinLocale'

// Only catalog role labels take a lower-case initial in running text. A name
// supplied by a teacher is a literal, including its case and punctuation.
const role = /^(?:Перв(?:ый|ая|ое)|Втор(?:ой|ая|ое)|Трет(?:ий|ья|ье)|Быстрый|Медленный|Синяя|Зелёная|Автобус|Автокурьер|Автомобиль|Байдарка|Баржа|Баркас|Библиобус|Велогонщик|Велосипедистка?|Внедорожник|Головной|Городской|Грузовой|Замыкающий|Инспекционная|Катер|Курьер|Лодка|Микроавтобус|Новый|Подающая труба|Слив|Плот|Понтон|Поезд|Прежний|Проводник|Путешественник|Ремонтный|Сервисный|Снегоукладчик|Теплоход|Туристический|Фургон|Шаттл|Электросамокат|Электрофургон|Яхта)(?: |$)/u

interface Wording {
  actors: Map<string, Actor>
  parameters: Set<string>
}

const key = (id: string, label: string) => JSON.stringify([id, label])
const localized = new Map<string, {byLesson: Map<string, Wording>; detached: Wording}>()

function wording(lesson: Lesson): Wording | undefined {
  const locale = appLocale()
  let index = localized.get(locale)
  if (!index) {
    const byLesson = new Map<string, Wording>()
    const detached: Wording = {actors:new Map(), parameters:new Set()}
    for (const original of catalog) {
      const view = displayLesson(original)
      const fields: Wording = {actors:new Map(), parameters:new Set()}
      for (const actor of view.scene.actors) {
        const name = key(actor.id, actor.name)
        fields.actors.set(name, actor)
        detached.actors.set(name, actor)
      }
      for (const parameter of view.parameters) {
        const label = key(parameter.id, parameter.label)
        fields.parameters.add(label)
        detached.parameters.add(label)
      }
      byLesson.set(original.id, fields)
    }
    localized.set(locale, index = {byLesson, detached})
  }
  // A published lesson and an opened variant both lose their catalog ID.
  // Their field IDs and complete labels remain available. Authored changes
  // within a catalog lesson are compared only with that lesson's own fields.
  return index.byLesson.get(lesson.id) ??
    (lesson.id === 'shared-task' || /^(?:copy|variant)-[0-9]+(?:-[0-9]+){3}$/u.test(lesson.id) ? index.detached : undefined)
}

export function statementSubjectName(lesson: Lesson, actor: Actor): string {
  const original = wording(lesson)?.actors.get(key(actor.id, actor.name))
  if (!original || original.glyph !== actor.glyph) return actor.name
  if (appLocale() === 'en') return actorProseName(original)
  return role.test(actor.name) ? actor.name[0].toLowerCase() + actor.name.slice(1) : actor.name
}

export function catalogQuantityLabel(lesson: Lesson, id: string, label: string): boolean {
  return wording(lesson)?.parameters.has(key(id, label)) ?? false
}
