import type { DomainError } from '../domain/errors'
import type { Lesson } from '../domain/model'
import { routeTrialGroups } from '../domain/routeTrials'
import { isMeasuredTrain } from '../domain/train'
import { tr } from '../i18n/messages'
import { errorDestination, type Destination } from './authoringNavigation'

interface QuestionPrerequisite {
  focusPath: string
  fields: readonly string[]
  message: string
  action: string
  destination: Destination
}

export function questionPrerequisites({scene, question, parameters}: Lesson): QuestionPrerequisite[] {
  if (question.kind === 'trainPassage' && scene.environment !== 'rail') return [{
    focusPath:'question.setup.railway',
    fields:['question.actorId', 'question.entryMarkId', 'question.exitMarkId'],
    message:tr('Для вопроса о прохождении поезда выберите место действия «Железная дорога».',
      'Choose Railway as the setting for a train passage question.'),
    action:tr('К месту действия', 'Go to setting'),
    destination:{section:'Сцена', path:'environment'},
  }]

  const needed: QuestionPrerequisite[] = []
  if ('firstId' in question && !routeTrialGroups(scene).some(group => group.length > 1)) {
    needed.push({
      focusPath:'question.setup.pair',
      fields:['question.firstId', 'question.secondId', 'question.afterStageId'],
      message: scene.actors.length >= 2
        ? tr('Для этого вопроса нужны два участника одного заезда или опыта.', 'This question needs two participants in the same run or trial.')
        : tr('Для этого вопроса нужны два участника.', 'This question needs two participants.'),
      action:tr('К участникам', 'Go to participants'),
      destination:{section:'Участники', path:scene.actors.length < 2 ? 'actor.add' : undefined},
    })
  } else if (question.kind === 'trainPassage' && !scene.actors.some(actor => isMeasuredTrain(scene.environment, actor))) {
    const train = scene.actors.find(actor => actor.glyph === 'train')
    needed.push({
      focusPath:'question.setup.train',
      fields:['question.actorId'],
      message:train ? tr('Задайте длину поезда, который должен пройти участок.', 'Enter the length of the train passing through the section.')
        : tr('Добавьте поезд и задайте его длину.', 'Add a train and enter its length.'),
      action:tr('К участникам', 'Go to participants'),
      destination:{section:'Участники', actor:train?.id, path:train ? train.id + '.length' : 'actor.add'},
    })
  } else if ('actorId' in question && scene.actors.length === 0) {
    needed.push({
      focusPath:'question.setup.actor',
      fields:['question.actorId', 'question.stageId'],
      message:tr('Добавьте участника, о котором задан вопрос.', 'Add a participant for the question.'),
      action:tr('К участникам', 'Go to participants'),
      destination:{section:'Участники', path:'actor.add'},
    })
  }

  if ((question.kind === 'arrival' || question.kind === 'trainPassage') && scene.landmarks.length === 0) {
    needed.push({
      focusPath:'question.setup.landmark',
      fields:['question.markId', 'question.entryMarkId', 'question.exitMarkId'],
      message:question.kind === 'arrival'
        ? tr('Добавьте отметку, к которой участник должен прибыть или вернуться.', 'Add the landmark the participant should arrive at or return to.')
        : tr('Добавьте отметки въезда и выезда. Для прохода мимо столба достаточно одной отметки.',
          'Add entry and exit landmarks. To time passage past a post, add one landmark.'),
      action:tr('К отметкам', 'Go to landmarks'),
      destination:{section:'Отметки', path:'landmark.add'},
    })
  }
  if (question.kind === 'parameter' && parameters.length === 0) {
    needed.push({
      focusPath:'question.setup.quantity',
      fields:['question.paramId'],
      message:tr('Добавьте величину, значение которой нужно найти.', 'Add the quantity to be found.'),
      action:tr('К величинам', 'Go to quantities'),
      destination:{section:'Величины', path:'quantity.add'},
    })
  }
  return needed
}

export function questionPrerequisiteForError(draft: Lesson, error: DomainError) {
  if (!['reference', 'experiment', 'train'].includes(error.code)) return
  const path = errorDestination(error, draft)?.path
  if (path) return questionPrerequisites(draft).find(prerequisite => prerequisite.fields.includes(path))
}
