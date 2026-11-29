import { q } from '../../domain/rational'
import { actor, after, div, neg, stage, time } from '../taskbook/builder'
import type { Exercise } from './model'
import type { Scalar } from '../../domain/model'

const ref = (param: string): Scalar => ({param})

export function completeScene(exercise: Exercise) {
  const {lesson,labels} = exercise
  const {scene} = lesson
  switch (lesson.id) {
    case 'exercise-gosha-problems':
      lesson.parameters.find(p => p.id === 'r')!.domain!.integer = true
      break
    case 'exercise-petrol-stations':
      scene.landmarks = ['A','B','C','D'].map((label,i) =>
        ({id:label,label,at:['0',ref('AB'),ref('AC'),{op:'add' as const,left:ref('AC'),right:ref('CD')}][i]}))
      break
    case 'exercise-grasshopper': {
      lesson.parameters.find(p => p.id === 'n')!.domain = {min:'1',integer:true}
      scene.period = 'minute'
      scene.unit = '1'
      scene.extent = ref('n')
      // One minute represents one jump. Replacing a left jump by a right
      // jump changes the endpoint by two units. Show both extreme paths.
      const jump = {id:'interval',label:'Время одного прыжка для показа',unit:'min',value:'1',given:true}
      lesson.parameters.push(jump)
      labels[jump.label] = 'Playback time for one jump'
      const finish = {op:'mul' as const,left:ref('n'),right:ref('interval')}
      for (const [id,caption,english,rate] of [
        ['left','Прыжки влево','Leftward jumps','-1'],['right','Прыжки вправо','Rightward jumps','1'],
      ]) {
        labels[caption] = english
        const path = actor(id,caption,'marker','0',[stage(id+'-jump',time(),div(rate,ref('interval'))),
          stage(id+'-end',time(finish),'0')])
        path.trialId = caption
        scene.actors.push(path)
      }
      break
    }
    case 'exercise-snail': {
      lesson.parameters = lesson.parameters.filter(p => p.id !== 'x')
      const halfDay = {id:'daylight',label:'Длительность дня для показа',unit:'min',given:true,value:'720'}
      labels[halfDay.label] = 'Illustrative daylight duration'
      lesson.parameters.push(halfDay)
      const duration = ref(halfDay.id)
      scene.landmarks = [{id:'top',label:'Вершина',at:ref('height')}]
      labels['Вершина'] = 'Top'
      labels['Улитка'] = 'Snail'
      scene.repeatRoute = {stopMarkId:'top',returnMinutes:duration}
      scene.actors = [actor('snail','Улитка','marker','0',[
        stage('climb',time(),div(ref('up'),duration)),
        stage('slide',after(duration),neg(div(ref('down'),duration))),
      ])]
      lesson.question = {kind:'arrival',actorId:'snail',markId:'top',afterMinutes:'0',answerQuantity:'cycle'}
      break
    }
    case 'exercise-speed-chart': {
      lesson.parameters = []
      scene.period = 'minute'
      const vertices = [[0,0],[30,40],[60,40],[75,20],[105,20],[120,0],[150,0],[180,60],[210,80],[240,40],[270,20],[300,0]]
      const stages = vertices.slice(1).map(([end,to],i) => {
        const [start,from] = vertices[i]
        return {...stage('leg-'+i,time(String(start)),q(to-from).div(end-start).toString()),
          graph:{quantity:'position' as const,from:String(from),to:String(to),endMinutes:String(end)}}
      })
      labels['Скорость автомобиля'] = 'Car speed'
      scene.actors = [actor('speed','Скорость автомобиля','marker','0',[...stages,stage('end',time('300'),'0')])]
      lesson.question = {kind:'speedProfile',actorId:'speed'}
      break
    }
  }
  return exercise
}
