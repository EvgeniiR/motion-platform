import { expect, test } from '@playwright/test'
import { catalog } from '../src/content/catalog'
import { DRAFT_STORAGE_KEY } from '../src/library/storage'

test('the workbench follows the first start, a pause and negative production at the exact switch', async ({page}) => {
  const lesson = structuredClone(catalog.find(item => item.id === 'shared-order')!)
  // The legacy continuous-work lesson allows completed work to be removed.
  delete lesson.scene.finiteWork
  const nina = lesson.scene.actors[1]
  nina.stages.push(
    {id:'rest',start:{kind:'time',minutes:'130'},rate:'0'},
    {id:'remove',start:{kind:'time',minutes:'140'},rate:'-2'},
  )
  await page.addInitScript(({key,lesson}) => {
    localStorage.setItem(key,JSON.stringify({version:2,lesson,notes:[]}))
  },{key:DRAFT_STORAGE_KEY,lesson})
  await page.goto('/motion/')
  const workspace = page.getByTestId('scene-view')
  const worker = workspace.locator('[data-scene-actor="nina"]')
  const ruler = page.getByRole('region',{name:'Управление временем'})
  await ruler.getByRole('button',{name:'Настройки времени'}).click()
  for (const [time,phase,caption] of [
    ['119,99','waiting','Ждёт начала'], ['120','adding','Работает'],
    ['130','paused','Не работает'], ['140','removing','Объём работы уменьшается'],
  ]) {
    await ruler.getByRole('textbox',{name:'Точное время, мин'}).fill(time)
    await ruler.getByRole('button',{name:'Перейти',exact:true}).click()
    for (const mode of ['Иллюстрация','Схема']) {
      await page.getByRole('button',{name:mode,exact:true}).click()
      await expect(worker).toHaveAttribute('data-work-activity',phase)
      await expect(worker).toContainText(caption)
    }
  }
})
