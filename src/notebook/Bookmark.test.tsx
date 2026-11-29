import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { catalog } from '../content/catalog'
import { compileScene } from '../domain/simulation'
import Bookmark from './Bookmark'
import type { NotebookStep } from './model'

it('resolves a renamed, renumbered stage independently of its event time and uses the recorded label for a removed stage', () => {
  const lesson = structuredClone(catalog.find(task => task.id === 'road-meeting-stop')!)
  const rider = lesson.scene.actors[0]
  const step: NotebookStep = {id:'note', text:'Моя запись', at:'20', stage:{actorId:rider.id, stageId:'nadya-stop', label:'Надя · этап 2'}}
  rider.name = 'Ольга'
  rider.stages.splice(1, 0,
    {id:'rest', start:{kind:'time', minutes:'10'}, rate:'0'},
    {id:'resume', start:{kind:'afterPrevious', minutes:'5'}, rate:{param:'first-speed'}})
  lesson.parameters.find(p => p.id === 'stop-time')!.value = '25'
  function render() {
    return renderToStaticMarkup(<Bookmark lesson={lesson} step={step} events={compileScene(lesson).events}
      currentTime="0" onChange={() => {}} onSeek={() => {}}/>)
  }
  const moved = render()
  expect(moved).toContain('<p class="notebook-hint">Ольга · этап 4</p>')
  expect(moved).toContain('Теперь этап начинается при t = 25 мин')
  expect(moved).toContain('value="20"')
  rider.stages.pop()
  const missing = render()
  expect(missing).toContain('<p class="notebook-hint">Надя · этап 2</p>')
  expect(missing).toContain('Этап недоступен')
  expect(step.at).toBe('20')
})
