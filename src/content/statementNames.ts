import { usesCurrentStatementWording, usesWorkAndRouteStoryWording } from './statementWording'
import type { Actor, Landmark, Lesson } from '../domain/model'
import { appLocale, tr } from '../i18n/messages'
import { actorProseName } from './actorProseName'
import { catalog } from './catalog'
import { catalogWording, lessonWithCatalogWording, type CatalogWording } from './builtinLocale'

// Only catalog role labels take a lower-case initial in running text. A name
// supplied by a teacher is a literal, including its case and punctuation.
const role = /^(?:Перв(?:ый|ая|ое)|Втор(?:ой|ая|ое)|Трет(?:ий|ья|ье)|Быстрый|Медленный|Синяя|Зелёная|Автобус|Автокурьер|Автомобиль|Байдарка|Баржа|Баркас|Библиобус|Велогонщик|Велосипедист(?:ка)?|Внедорожник|Головной|Городской|Грузовой|Замыкающий|Инспекционная|Катер|Курьер|Лодка|Микроавтобус|Новый|Подающая труба|Слив|Плот|Понтон|Поезд|Прежний|Проводник|Путешественник|Ремонтный|Сервисный|Снегоукладчик|Теплоход|Туристический|Фургон|Шаттл|Электросамокат|Электрофургон|Яхта)(?: |$)/u

interface Wording {
  actors: Map<string, Actor>
  parameters: Set<string>
  landmarks: Set<string>
}

const key = (id: string, label: string) => JSON.stringify([id, label])
const localized = new Map<CatalogWording, {byLesson: Map<string, Wording>; detached: Wording}>()
const detachedLesson = (id:string) => id === 'shared-task' || /^(?:copy|variant)-[0-9]+(?:-[0-9]+){3}$/u.test(id)

function wordingIndex(mode:CatalogWording) {
  let index = localized.get(mode)
  if (!index) {
    const byLesson = new Map<string, Wording>()
    const detached: Wording = {actors:new Map(), parameters:new Set(), landmarks:new Set()}
    for (const original of catalog) {
      const view = lessonWithCatalogWording(original, mode)
      const fields: Wording = {actors:new Map(), parameters:new Set(), landmarks:new Set()}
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
      for (const mark of view.scene.landmarks) {
        const label = key(mark.id, mark.label)
        fields.landmarks.add(label)
        detached.landmarks.add(label)
      }
      byLesson.set(original.id, fields)
    }
    localized.set(mode, index = {byLesson, detached})
  }
  return index
}

function wording(lesson: Lesson): Wording | undefined {
  const index = wordingIndex(catalogWording())
  // A published lesson and an opened variant both lose their catalog ID.
  // Their field IDs and complete labels remain available. Authored changes
  // within a catalog lesson are compared only with that lesson's own fields.
  return index.byLesson.get(lesson.id) ?? (detachedLesson(lesson.id) ? index.detached : undefined)
}

/** A detached copy may still have the published labels of the previous classroom edition. */
function releasedDetachedWording(lesson:Lesson): Wording | undefined {
  if (!detachedLesson(lesson.id)) return
  const mode = catalogWording()
  if (mode === 'pupilRussian' || mode === 'currentRussian') return wordingIndex('editedRussian').detached
  if (mode === 'pupilEnglish' || mode === 'currentEnglish') return wordingIndex('editedEnglish').detached
}

export function statementSubjectName(lesson: Lesson, actor: Actor): string {
  const field = key(actor.id, actor.name)
  const original = wording(lesson)?.actors.get(field) ?? releasedDetachedWording(lesson)?.actors.get(field)
  if (!original || original.glyph !== actor.glyph) return actor.name
  if (appLocale() === 'en') return actorProseName(original)
  return role.test(actor.name) ? actor.name[0].toLowerCase() + actor.name.slice(1) : actor.name
}

export function catalogQuantityLabel(lesson: Lesson, id: string, label: string): boolean {
  const field = key(id, label)
  return (wording(lesson)?.parameters.has(field) ?? false) ||
    (releasedDetachedWording(lesson)?.parameters.has(field) ?? false)
}

export function catalogLandmarkLabel(lesson: Lesson, mark: Landmark): boolean {
  return wording(lesson)?.landmarks.has(key(mark.id, mark.label)) ?? false
}

export type LandmarkPhrase = 'fromPlace' | 'towardsPlace' | 'atPlace' | 'placeTitle' | 'ofPlace'

const places: Readonly<Record<string, readonly [string, string, string]>> = {
  'Столб':['от столба','к столбу','у столба'],
  'Лагерь':['из лагеря','к лагерю','у лагеря'],
  'Контрольный пункт':['от контрольного пункта','к контрольному пункту','у контрольного пункта'],
  'Причал':['от причала','к причалу','у причала'],
  'Остров':['от острова','к острову','у острова'],
  'Лодочная станция':['от лодочной станции','к лодочной станции','у лодочной станции'],
  'Буй':['от буя','к бую','у буя'],
  'Набережная':['от набережной','к набережной','у набережной'],
  'Мельница':['от мельницы','к мельнице','у мельницы'],
  'Лесная пристань':['от лесной пристани','к лесной пристани','у лесной пристани'],
  'Паром':['от парома','к парому','у парома'],
  'Верхняя пристань':['от верхней пристани','к верхней пристани','у верхней пристани'],
  'Нижняя пристань':['от нижней пристани','к нижней пристани','у нижней пристани'],
  'Станция':['от станции','к станции','у станции'],
  'Склад':['со склада','на склад','на складе'],
  'Пункт выдачи':['от пункта выдачи','в пункт выдачи','в пункте выдачи'],
}

const englishPlaces = new Set(['Camp','Checkpoint','Pier','Island','Boathouse','Buoy','Embankment','Mill','Forest pier','Ferry','Upstream pier','Downstream pier','Station','Pole','Warehouse','Pickup point'])
const deliveryPlaces = new Set(['Склад','Пункт выдачи','Warehouse','Pickup point'])

export function landmarkPhrase(lesson: Lesson, mark: Landmark, form: LandmarkPhrase): string {
  const i = form === 'fromPlace' ? 0 : form === 'towardsPlace' ? 1 : 2
  const known = catalogLandmarkLabel(lesson, mark) &&
    (usesCurrentStatementWording() || !['Столб','Pole'].includes(mark.label)) &&
    (usesWorkAndRouteStoryWording() || !deliveryPlaces.has(mark.label))
  const letter = /^[\p{L}\d]$/u.test(mark.label)
  const label = letter ? mark.label : tr('«{{0}}»', '“{{0}}”', mark.label)
  if (form === 'placeTitle' || form === 'ofPlace') {
    if (known && appLocale() === 'ru' && Object.hasOwn(places,mark.label)) return form === 'placeTitle'
      ? mark.label : places[mark.label][0].replace(/^(?:от|из|со) /u,'')
    if (known && appLocale() === 'en' && englishPlaces.has(mark.label))
      return (form === 'placeTitle' ? 'The ' : 'the ') + mark.label.toLowerCase()
    return (form === 'placeTitle' ? tr('Пункт ', 'Point ') : tr('пункта ', 'point ')) + label
  }
  if (known && appLocale() === 'ru' && Object.hasOwn(places,mark.label)) return places[mark.label][i]
  if (known && appLocale() === 'en' && englishPlaces.has(mark.label))
    return ['from the ', 'towards the ', 'at the '][i] + mark.label.toLowerCase()
  const preposition = appLocale() === 'en' ? ['from ', 'towards ', 'at '][i]
    : letter ? ['из ', 'в ', 'в '][i] : ['от пункта ', 'к пункту ', 'у пункта '][i]
  return preposition + label
}
