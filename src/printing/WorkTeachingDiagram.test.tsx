import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { displayLesson } from '../content/builtinLocale'
import { catalog } from '../content/catalog'
import { resolveStatement, type StatementSource } from '../content/statementBindings'
import { resolveStatementQuantity } from '../content/statementNodes'
import { builtinDocument } from '../content/taskbookMetadata'
import { withAppLocale, type AppLocale } from '../i18n/locale'
import { openVariantDocument } from '../library/storage'
import { catalogVariantSource } from '../variants/catalogVariantStatement'
import { runVariants } from '../variants/engine'
import { readPrintPremises } from './printPremises'
import { WorkTeachingDiagram } from './WorkTeachingDiagram'

const workCatalog = catalog.filter(lesson => lesson.scene.environment === 'work')

function source(id: string) {
  return builtinDocument(structuredClone(workCatalog.find(lesson => lesson.id === id)!))
}

function render(doc: StatementSource, language: AppLocale, verifiedCatalogId?: string) {
  return withAppLocale(language, () => {
    const lesson = displayLesson(doc.lesson)
    const condition = resolveStatement(doc).text
    const premises = readPrintPremises(lesson,condition,doc.statement,verifiedCatalogId)
    return premises ? renderToStaticMarkup(<WorkTeachingDiagram {...{lesson,language,premises}}/>) : ''
  })
}

describe('print teaching diagrams for work', () => {
  it.each(workCatalog.map(({id}) => id))('uses only the disclosed work model for %s in both languages', id => {
    const doc = source(id)
    for (const language of ['ru','en'] as const) {
      const before = render(doc,language)
      expect(before, language).toContain('data-work-diagram=')
      expect(before, language).toContain('figcaption')
    }
    for (const parameter of doc.lesson.parameters) if (!parameter.given) {
      Object.defineProperty(parameter,'value',{get() { throw new Error('Work card reads a private sample') }})
    }
    for (const language of ['ru','en'] as const) {
      expect(render(doc,language),language).toContain('data-work-diagram=')
    }
  })

  it.each(['fipi-mr2025-profile-10.1','exercise-garden-bed'])(
    'leaves one per-minute garden share blank beside each whole-bed time in %s', async id => {
      const result = await runVariants(source(id),{kind:'search',count:4})
      expect(result.added,result.message).toHaveLength(4)
      for (const entry of result.added) {
        for (const language of ['ru','en'] as const) {
          const html = render({lesson:entry.lesson,statement:entry.verifiedStatement},language,entry.verifiedCatalogId)
          expect(html).toContain(language === 'ru' ? 'Время на всю грядку' : 'Time for the whole bed')
          expect(html).toContain(language === 'ru' ? 'Доля грядки за 1\u00a0мин' : 'Share of the bed in 1\u00a0min')
          expect(html.match(/<td><span class="work-teaching__trials-rate"><\/span><\/td>/gu)).toHaveLength(3)
          expect(html).toContain('<td>?</td>')
          const timeUnit = language === 'ru' ? 'мин' : 'min'
          expect(html.match(new RegExp('<td>\\d+ ' + timeUnit + '</td>', 'gu'))).toHaveLength(2)
        }
      }
    },
  )

  it('keeps a hypothetical full solo order separate from the actual work phases and updates it for a checked variant', async () => {
    const original = source('exercise-staggered-workers')
    const result = await runVariants(original,{kind:'teacher',values:{'parameter:delay':'6','parameter:solo':'30'}})
    const entry = result.added[0]
    expect(entry,result.message).toBeDefined()
    const html = render({lesson:entry.lesson,statement:entry.verifiedStatement},'ru',entry.verifiedCatalogId)
    expect(html).toContain('Через 6 ч')
    expect(html).toContain('Если бы один рабочий делал весь заказ')
    expect(html).toContain('за 30 ч')
    expect(html).not.toContain(entry.answer)
    const detached = openVariantDocument(original,entry.lesson)
    const copy = render(detached,'en',catalogVariantSource(detached))
    // An independently opened card retains the authored language even when
    // the surrounding app changes language.
    expect(copy).toContain('If one worker did the entire job')
  })

  it('links the two individual trials to the common time and whole output in the three equal-output lessons', async () => {
    for (const id of ['work-equal-contributions','exercise-equal-contributions-1','exercise-equal-contributions-2']) {
      const original = source(id)
      const result = await runVariants(original,{kind:'search',count:4})
      expect(result.added,result.message).toHaveLength(4)
      for (const entry of result.added) {
        for (const language of ['ru','en'] as const) {
          const doc = {lesson:entry.lesson,statement:entry.verifiedStatement}
          const html = render(doc,language,entry.verifiedCatalogId)
          const expected = withAppLocale(language,() => {
            const lesson = displayLesson(doc.lesson)
            const condition = resolveStatement(doc).text
            const premises = readPrintPremises(lesson,condition,doc.statement,entry.verifiedCatalogId)!
            const number = (paramId:string) => premises.valueOf({kind:'parameter',paramId,field:'value'})
            const isBatch = id === 'work-equal-contributions'
            return {first:number(isBatch ? 'firstTime' : 'one'),second:number(isBatch ? 'secondTime' : 'two'),
              joint:number('joint'),total:number(isBatch ? 'batch' : 'job')}
          })
          expect(html).toContain(language === 'ru' ? 'В каждой пробе выполнен одинаковый объём' : 'Equal output in both trials')
          expect(html).toContain(language === 'ru' ? 'Множитель' : 'Multiplier')
          for (const time of [expected.first,expected.second]) {
            expect(html).toContain('work-teaching__scaling-time">' + time + ' → ' + expected.joint + '</td>')
          }
          expect(html.match(/× <span class="work-teaching__scaling-blank"><\/span> →/gu)).toHaveLength(2)
          expect(html.match(/work-teaching__scaling-blank/gu)).toHaveLength(4)
          expect(html).toContain('<strong>' + expected.total + '</strong>')
        }
      }
    }
  })

  it('shows each print run continuing to its own finish, with its duration gap below the tracks', async () => {
    const original = source('work-unknown-print-run')
    const result = await runVariants(original,{kind:'search',count:4})
    expect(result.added,result.message).toHaveLength(4)
    for (const entry of result.added) {
      for (const language of ['ru','en'] as const) {
        const html = render({lesson:entry.lesson,statement:entry.verifiedStatement},language,entry.verifiedCatalogId)
        const gap = withAppLocale(language,() => resolveStatementQuantity(entry.lesson,{param:'gap'},'min').text)
        expect(html).toContain(language === 'ru' ? 'Время работы от общего старта' : 'Working time from the common start')
        expect(html.match(/work-teaching__duration-finish/gu)).toHaveLength(2)
        expect(html.match(/work-teaching__bar--full/gu)).toHaveLength(1)
        expect(html).toContain('aria-label="' + (language === 'ru' ? 'Разница времён ' : 'Time difference ') + gap + '">' + gap)
        expect(html.indexOf('work-teaching__duration-interval')).toBeGreaterThan(html.lastIndexOf('work-teaching__duration-finish'))
        expect(html).toContain(language === 'ru' ? 'Одинаковые тиражи' : 'Identical print runs')
      }
    }
  })

  it('distinguishes a stated common start from independent trial origins', () => {
    expect(render(source('exercise-test-questions'),'en')).toContain('Common start')
    expect(render(source('exercise-worker-different-fast'),'ru')).toContain('Общий старт')
    for (const id of ['ege-work-rate-compare-01','fipi-mr2026-profile-10.1','work-solo-joint-time-gap','exercise-tiling']) {
      expect(render(source(id),'en')).toContain('From each start')
    }
  })

  it('joins both workers in the stated duration of each inverse shared-order variant', async () => {
    const original = source('inverse-shared-order')
    const result = await runVariants(original,{kind:'search',count:4})
    expect(result.added,result.message).toHaveLength(4)
    for (const entry of result.added) {
      for (const language of ['ru','en'] as const) {
        const html = render({lesson:entry.lesson},language,entry.verifiedCatalogId)
        expect(html).toMatch(/work-teaching__matching-merge" aria-hidden="true"><span>\?<\/span><span>\?<\/span>/u)
        const time = withAppLocale(language,() => resolveStatementQuantity(entry.lesson,{param:'together-time'},'h').text)
        expect(html).toContain((language === 'ru' ? 'Доли заказа за ' : 'Shares of the job in ') + time)
        expect(html).toContain(language === 'ru' ? 'Один заказ' : 'One job')
      }
    }
  })

  it('links the workshop shares to the stated joint time without evaluating them', async () => {
    const original = source('ege-work-together-difference-05')
    const result = await runVariants(original,{kind:'search',count:4})
    expect(result.added,result.message).toHaveLength(4)
    for (const entry of result.added) {
      const joint = entry.lesson.workComparison?.facts.find(fact => fact.kind === 'completion' && fact.run === 'together')
      expect(joint).toBeDefined()
      for (const language of ['ru','en'] as const) {
        const html = render({lesson:entry.lesson,statement:entry.verifiedStatement},language,entry.verifiedCatalogId)
        const time = withAppLocale(language,() => resolveStatementQuantity(entry.lesson,joint!.value,joint!.unit).text)
        expect(html).toContain((language === 'ru' ? 'Доля мастерской = ' : 'Each workshop’s share = ') + time +
          (language === 'ru' ? ' ÷ её время на весь комплект' : ' ÷ its time for the full set'))
        expect(html).toContain(language === 'ru' ? 'Один комплект' : 'One set')
        expect(html).toMatch(/work-teaching__matching-merge" aria-hidden="true"><span>\?<\/span><span>\?<\/span>/u)
      }
    }
    expect(render(source('ege-work-together-difference-01'),'ru')).not.toContain(' ÷ ')
  })

  it('keeps early and exactly-at-join checked variants off the post-join timeline', async () => {
    const original = source('shared-order')
    for (const size of ['6','12']) {
      const result = await runVariants(original,{kind:'teacher',values:{'parameter:order-size':size}})
      const entry = result.added[0]
      expect(entry?.verifiedCatalogId,result.message).toBe('shared-order')
      expect(render({lesson:entry.lesson},'ru',entry.verifiedCatalogId)).toBe('')
    }
  })

  it.each(['exercise-bear-cookies','work-simultaneous-swap'])(
    'shows the two stages of %s as separate assignment tables', async id => {
      const result = await runVariants(source(id),{kind:'search',count:4})
      expect(result.added,result.message).toHaveLength(4)
      for (const entry of result.added) {
        for (const language of ['ru','en'] as const) {
          const doc = {lesson:entry.lesson,statement:entry.verifiedStatement}
          const html = render(doc,language,entry.verifiedCatalogId)
          const words = language === 'ru'
            ? {before:'До обмена',after:'После обмена',masha:'Маша',bear:'Медведь',jam:'½ банки варенья',cookies:'Печенье',lena:'Лена',ira:'Ира',ribbon:'½ ленты',cards:'Карточки'}
            : {before:'Before the swap',after:'After the swap',masha:'Masha',bear:'Bear',jam:'½ jar of jam',cookies:'Cookies',lena:'Lena',ira:'Ira',ribbon:'½ the ribbon',cards:'Cards'}
          const cookies = id === 'exercise-bear-cookies'
          const [first,second,half,total] = cookies
            ? [words.masha,words.bear,words.jam,words.cookies]
            : [words.lena,words.ira,words.ribbon,words.cards]
          const row = (actor:string,task:string) => '<tr><th scope="row">' + actor + '</th><td>' + task + '</td></tr>'
          expect(html).toContain('<caption>' + words.before + '</caption><tbody>' + row(first,half) + row(second,total))
          expect(html).toContain('<caption>' + words.after + '</caption><tbody>' + row(first,total) + row(second,half))
          expect(html).not.toContain('work-teaching__timeline')
          if (cookies) withAppLocale(language,() => {
            const ratio = resolveStatementQuantity(entry.lesson,{param:'ratio'},'1').text
            expect(resolveStatement(doc).text).toContain(ratio + ' : 1')
          })
        }
      }
    },
  )

  it('identifies the team that receives workers and the remaining work before the trials', () => {
    const transfer = render(source('exercise-team-transfer'),'ru')
    expect(transfer).toContain('Бригада 2 → бригада 1')
    expect(transfer).toContain('+ 8 чел.')
    expect(transfer).toContain('− 8 чел.')
    const remaining = render(source('work-compared-machinists'),'ru')
    expect(remaining).toContain('Готово 12 шт. + остаток = партия 96 шт.')
    expect(remaining).toContain('Вклад за 20 мин')
    expect(remaining).toContain('Остаток партии')
    expect(remaining).not.toContain('84 шт.')
  })

  it('keeps condition-derived work for edited generated lessons and declines unsupported authored roles', () => {
    const edited = source('shared-order')
    edited.lesson.id = 'my-workshop'
    edited.lesson.scene.actors[0].name = 'Леонид'
    expect(render(edited,'ru')).toContain('Леонид')
    edited.lesson.scene.initialStock = '10'
    edited.lesson.question = {kind:'stockTarget',target:'6'}
    expect(render(edited,'ru')).toBe('')
    edited.lesson.question = {kind:'stockTarget',target:'12'}
    expect(render(edited,'ru')).toBe('')
    edited.lesson.scene.extent = '12'
    expect(render(edited,'ru')).toBe('')
    edited.lesson.scene.initialStock = '12'
    expect(render(edited,'ru')).toBe('')
    const authored = source('exercise-bear-cookies')
    authored.statement!.nodes[0] = {id:'teacher-note',kind:'text',text:'Другая работа на печатной карточке. '}
    expect(render(authored,'ru')).toBe('')
  })
})
