import { illustrateCatalogLesson } from './catalogArtwork'
import { practiceLessons, sourceLessons } from './taskbook'
import type { Lesson, Parameter, Scalar, Scene, Trigger } from '../domain/model'

export { generateStatement } from './statement'

function parameter(id: string, label: string, value: string, unit: string, given = true): Parameter {
  return { id, label, value, unit, given }
}

function ref(param: string): Scalar {
  return { param }
}

function negative(value: Scalar): Scalar {
  return { op: 'sub', left: '0', right: value }
}

function time(minutes: Scalar = '0'): Trigger {
  return { kind: 'time', minutes }
}

const teal = '#116b64'
const terra = '#b7583b'

const wholeOrder = ref('whole-order')
const soloTime = ref('solo-time')
const slowerTime: Scalar = { op: 'add', left: soloTime, right: ref('extra-time') }
const firstRate: Scalar = { op: 'div', left: wholeOrder, right: soloTime }
const secondRate: Scalar = { op: 'div', left: wholeOrder, right: slowerTime }
const combinedRate: Scalar = { op: 'add', left: firstRate, right: secondRate }

function clockAtThree(): Scene {
  return {
    environment: 'clock', unit: 'deg', period: 'minute', extent: '360', duration: '90',
    landmarks: [],
    actors: [
      {
        id: 'hour-hand', name: 'Часовая стрелка', glyph: 'hourHand', color: teal, initial: '90',
        stages: [{ id: 'hour-motion', start: time(), rate: '1/2' }],
      },
      {
        id: 'minute-hand', name: 'Минутная стрелка', glyph: 'minuteHand', color: terra, initial: '0',
        stages: [{ id: 'minute-motion', start: time(), rate: '6' }],
      },
    ],
  }
}

const lessons: readonly Lesson[] = [
  {
    id: 'cyclist-pursuit',
    title: 'Погоня велосипедистов',
    parameters: [
      parameter('marker-m', 'Координата отметки М', '6', 'km'),
      parameter('first-speed', 'Скорость первого велосипедиста', '12', 'km/h'),
      parameter('second-speed', 'Скорость второго велосипедиста', '18', 'km/h'),
    ],
    scene: {
      environment: 'road', unit: 'km', period: 'hour', extent: '30', duration: '150',
      landmarks: [{ id: 'a', label: 'А', at: '0' }, { id: 'm', label: 'М', at: ref('marker-m') }],
      actors: [
        {
          id: 'first', name: 'Первый велосипедист', glyph: 'cyclist', color: teal, initial: '0',
          stages: [{ id: 'first-departure', start: time(), rate: ref('first-speed') }],
        },
        {
          id: 'second', name: 'Второй велосипедист', glyph: 'cyclist', color: terra, initial: '0',
          stages: [{
            id: 'second-departure', start: { kind: 'reaches', actorId: 'first', markId: 'm' }, rate: ref('second-speed'),
          }],
        },
      ],
    },
    question: { kind: 'catch', firstId: 'first', secondId: 'second', afterStageId: 'second-departure' },
  },
  {
    id: 'tank-valves',
    title: 'Наполнение бака',
    parameters: [
      parameter('tank-volume', 'Вместимость бака', '60', 'L'),
      parameter('initial-water', 'Начальный объём воды', '12', 'L'),
      parameter('inflow', 'Расход подачи', '8', 'L/min'),
      parameter('outflow', 'Расход через слив', '-3', 'L/min'),
      parameter('close-drain', 'Время закрытия слива', '4', 'min'),
    ],
    scene: {
      environment: 'tank', unit: 'L', period: 'minute', extent: ref('tank-volume'), initialStock: ref('initial-water'),
      duration: '10', landmarks: [],
      actors: [
        {
          id: 'inlet', name: 'Подающая труба', glyph: 'inlet', color: teal, initial: '0',
          stages: [{ id: 'inlet-open', start: time(), rate: ref('inflow') }],
        },
        {
          id: 'outlet', name: 'Слив', glyph: 'outlet', color: terra, initial: '0',
          stages: [
            { id: 'outlet-open', start: time(), rate: ref('outflow') },
            { id: 'outlet-close', start: time(ref('close-drain')), rate: '0' },
          ],
        },
      ],
    },
    question: { kind: 'stockTarget', target: ref('tank-volume') },
  },
  {
    id: 'shared-order',
    title: 'Заказ в мастерской',
    parameters: [
      parameter('order-size', 'Размер заказа', '48', 'item'),
      parameter('alex-rate', 'Темп Алексея', '6', 'item/h'),
      parameter('nina-rate', 'Темп Нины', '4', 'item/h'),
      parameter('join-time', 'Время подключения Нины', '2', 'h'),
    ],
    scene: {
      environment: 'work', finiteWork:true, unit: 'item', period: 'hour', extent: ref('order-size'), duration: '360',
      initialStock: '0', landmarks: [],
      actors: [
        {
          id: 'alex', name: 'Алексей', glyph: 'worker', color: teal, initial: '0',
          stages: [{ id: 'alex-start', start: time(), rate: ref('alex-rate') }],
        },
        {
          id: 'nina', name: 'Нина', glyph: 'worker', color: terra, initial: '0',
          stages: [{ id: 'nina-start', start: time(ref('join-time')), rate: ref('nina-rate') }],
        },
      ],
    },
    question: { kind: 'stockTarget', target: ref('order-size') },
  },
  {
    id: 'river-turn',
    title: 'Катер на реке',
    parameters: [
      parameter('pier-b', 'Координата причала Б', '9', 'km'),
      parameter('boat-speed', 'Собственная скорость катера', '15', 'km/h'),
      parameter('flow', 'Скорость течения', '3', 'km/h'),
      parameter('observation-time', 'Время наблюдения', '55', 'min'),
    ],
    scene: {
      environment: 'river', unit: 'km', period: 'hour', extent: '12', duration: '75', current: ref('flow'),
      landmarks: [{ id: 'a', label: 'А', at: '0' }, { id: 'b', label: 'Б', at: ref('pier-b'), appearance: 'pier' }],
      actors: [{
        id: 'boat', name: 'Катер', glyph: 'boat', color: teal, initial: '0',
        stages: [
          { id: 'boat-departure', start: time(), rate: ref('boat-speed') },
          { id: 'boat-turn', start: { kind: 'reaches', actorId: 'boat', markId: 'b' }, rate: { op: 'sub', left: '0', right: ref('boat-speed') } },
        ],
      }],
    },
    question: { kind: 'position', actorId: 'boat', minutes: ref('observation-time') },
  },
  {
    id: 'lake-crossing',
    title: 'Лодка на озере',
    parameters: [
      parameter('initial-position', 'x₀', '1', 'km', false),
      parameter('boat-speed', 'v', '12', 'km/h', false),
    ],
    scene: {
      environment: 'lake', unit: 'km', period: 'hour', extent: '14', duration: '60',
      landmarks: [],
      actors: [{
        id: 'boat', name: 'Лодка', glyph: 'boat', color: teal, initial: ref('initial-position'),
        stages: [{ id: 'boat-steady', start: time(), rate: ref('boat-speed') }],
      }],
    },
    observations: [
      { id: 'first-sighting', quantity: { kind: 'position', actorId: 'boat' }, minutes: '10', value: '3' },
      { id: 'second-sighting', quantity: { kind: 'position', actorId: 'boat' }, minutes: '30', value: '7' },
    ],
    question: { kind: 'position', actorId: 'boat', minutes: '50' },
  },
  {
    id: 'track-lap',
    title: 'Встреча на круге',
    parameters: [
      parameter('lap-length', 'Длина круга', '14', 'km'),
      parameter('pace', 'v', '42', 'km/h', false),
      parameter('advantage', 'Разность скоростей', '21', 'km/h'),
      parameter('half-lap', 'Начальная координата второго гонщика', '7', 'km'),
    ],
    scene: {
      environment: 'ring', unit: 'km', period: 'hour', extent: ref('lap-length'), duration: '100',
      landmarks: [{ id: 'a', label: 'А', at: '0' }, { id: 'b', label: 'Б', at: ref('half-lap') }],
      actors: [
        {
          id: 'first', name: 'Первый гонщик', glyph: 'car', color: teal, initial: '0',
          stages: [{ id: 'first-start', start: time(), rate: ref('pace') }],
        },
        {
          id: 'second', name: 'Второй гонщик', glyph: 'car', color: terra, initial: ref('half-lap'),
          stages: [{ id: 'second-start', start: time(), rate: { op: 'add', left: ref('pace'), right: ref('advantage') } }],
        },
      ],
    },
    question: { kind: 'firstCoincidence', firstId: 'first', secondId: 'second', afterMinutes: '0' },
  },
  {
    id: 'ring-repeated-meetings',
    title: 'Повторные встречи бегунов',
    parameters: [],
    scene: {
      environment: 'ring', unit: 'm', period: 'minute', extent: '750', duration: '15',
      landmarks: [{ id: 'start', label: 'Старт', at: '0' }],
      actors: [
        {
          id: 'first', name: 'Первый бегун', glyph: 'runner', color: teal, initial: '0',
          stages: [{ id: 'first-start', start: time(), rate: '150' }],
        },
        {
          id: 'second', name: 'Второй бегун', glyph: 'runner', color: terra, initial: '0',
          stages: [{ id: 'second-start', start: time(), rate: '-100' }],
        },
      ],
    },
    question: { kind: 'firstCoincidence', firstId: 'first', secondId: 'second', afterMinutes: '3', ordinal: 3 },
  },
  {
    id: 'clock-hands',
    title: 'Совпадение стрелок',
    parameters: [],
    scene: clockAtThree(),
    question: { kind: 'firstCoincidence', firstId: 'hour-hand', secondId: 'minute-hand', afterMinutes: '0' },
  },
  {
    id: 'clock-right-angle',
    title: 'Прямой угол между стрелками',
    parameters: [],
    scene: clockAtThree(),
    question: {
      kind: 'firstCoincidence', firstId: 'hour-hand', secondId: 'minute-hand',
      afterMinutes: '0', ordinal: 2, separation: '90',
    },
  },
  {
    id: 'train-bridge',
    title: 'Поезд на мосту',
    parameters: [
      parameter('train-length', 'Длина поезда', '180', 'm'),
      parameter('train-speed', 'Скорость поезда', '36', 'km/h'),
      parameter('bridge-end', 'Дальний край моста', '540', 'm'),
    ],
    scene: {
      environment: 'rail', unit: 'm', period: 'minute', extent: '920', duration: '3/2',
      landmarks: [
        { id: 'entry', label: 'Начало моста', at: '0', role: 'bridgeStart' },
        { id: 'exit', label: 'Конец моста', at: ref('bridge-end'), role: 'bridgeEnd' },
      ],
      actors: [{
        id: 'train', name: 'Поезд', glyph: 'train', color: teal, initial: '0', length: ref('train-length'),
        stages: [{ id: 'train-motion', start: time(), rate: ref('train-speed') }],
      }],
    },
    question: { kind: 'trainPassage', actorId: 'train', entryMarkId: 'entry', exitMarkId: 'exit' },
  },
  {
    id: 'train-length-observation',
    title: 'Длина поезда по последнему вагону',
    parameters: [
      parameter('train-length', 'L', '180', 'm', false),
      parameter('train-speed', 'Скорость поезда', '54', 'km/h'),
    ],
    scene: {
      environment: 'rail', unit: 'm', period: 'minute', extent: '1000', duration: '1',
      landmarks: [
        { id: 'entry', label: 'Начало моста', at: '0', role: 'bridgeStart' },
        { id: 'exit', label: 'Конец моста', at: '450', role: 'bridgeEnd' },
      ],
      actors: [{
        id: 'train', name: 'Поезд', glyph: 'train', color: teal, initial: '0', length: ref('train-length'),
        stages: [{ id: 'train-motion', start: time(), rate: ref('train-speed') }],
      }],
    },
    observations: [
      { id: 'left-end-at-exit', quantity: { kind: 'leftEnd', actorId: 'train' }, minutes: '3/4', value: '450' },
    ],
    question: { kind: 'parameter', paramId: 'train-length' },
  },
  {
    id: 'inverse-shared-order',
    title: 'Время самостоятельной работы',
    parameters: [
      parameter('whole-order', 'Весь заказ', '1', 'job'),
      { ...parameter('solo-time', 't', '10', 'h', false), role: 'duration', domain: { min: '0', minExclusive: true } },
      parameter('extra-time', 'Разница во времени', '5', 'h'),
      parameter('together-time', 'Время совместной работы', '6', 'h'),
    ],
    scene: {
      environment: 'work', finiteWork:true, unit: 'job', period: 'hour', extent: wholeOrder, duration: '360',
      initialStock: '0', landmarks: [],
      actors: [
        {
          id: 'alex', name: 'Алексей', glyph: 'worker', color: teal, initial: '0',
          stages: [{ id: 'alex-start', start: time(), rate: firstRate }],
        },
        {
          id: 'nina', name: 'Нина', glyph: 'worker', color: terra, initial: '0',
          stages: [{ id: 'nina-start', start: time(), rate: secondRate }],
        },
      ],
    },
    relations: [{
      id: 'shared-duration', unit: 'job',
      left: { op: 'mul', left: combinedRate, right: ref('together-time') },
      right: wholeOrder,
    }],
    question: { kind: 'parameter', paramId: 'solo-time' },
  },
  {
    id: 'road-meeting-stop',
    title: 'Встреча после остановки',
    parameters: [
      parameter('first-speed', 'Скорость Нади', '12', 'km/h'),
      parameter('second-speed', 'Скорость Ильи', '18', 'km/h'),
      parameter('stop-time', 'Время остановки Нади', '20', 'min'),
      parameter('delayed-start', 'Время выезда Ильи', '10', 'min'),
    ],
    scene: {
      environment: 'road', unit: 'km', period: 'hour', extent: '10', duration: '40',
      landmarks: [{ id: 'a', label: 'А', at: '0' }, { id: 'b', label: 'Б', at: '10' }],
      actors: [
        {
          id: 'nadya', name: 'Надя', glyph: 'cyclist', color: teal, initial: '0',
          stages: [
            { id: 'nadya-departure', start: time(), rate: ref('first-speed') },
            { id: 'nadya-stop', start: time(ref('stop-time')), rate: '0' },
          ],
        },
        {
          id: 'ilya', name: 'Илья', glyph: 'cyclist', color: terra, initial: '10',
          stages: [{ id: 'ilya-departure', start: time(ref('delayed-start')), rate: negative(ref('second-speed')) }],
        },
      ],
    },
    question: { kind: 'firstCoincidence', firstId: 'nadya', secondId: 'ilya', afterMinutes: '0' },
  },
  {
    id: 'river-raft-meeting',
    title: 'Встреча катера с плотом',
    parameters: [
      parameter('flow', 'Скорость течения', '3', 'km/h'),
      parameter('boat-speed', 'Собственная скорость катера', '12', 'km/h'),
      parameter('boat-start', 'Время выезда катера', '20', 'min'),
    ],
    scene: {
      environment: 'river', unit: 'km', period: 'hour', extent: '12', duration: '90', current: ref('flow'),
      landmarks: [{ id: 'a', label: 'А', at: '0' }, { id: 'b', label: 'Б', at: '12' }],
      actors: [
        {
          id: 'raft', name: 'Плот', glyph: 'raft', color: teal, initial: '0',
          stages: [{ id: 'raft-departure', start: time(), rate: '0' }],
        },
        {
          id: 'boat', name: 'Катер', glyph: 'boat', color: terra, initial: '12',
          stages: [{ id: 'boat-departure', start: time(ref('boat-start')), rate: negative(ref('boat-speed')) }],
        },
      ],
    },
    question: { kind: 'firstCoincidence', firstId: 'raft', secondId: 'boat', afterMinutes: '0' },
  },
  {
    id: 'lake-return-stop',
    title: 'Возвращение лодки после стоянки',
    parameters: [
      parameter('outward-speed', 'Скорость туда', '12', 'km/h'),
      parameter('return-speed', 'Скорость на обратном пути', '18', 'km/h'),
      parameter('return-start', 'Начало обратного пути', '55', 'min'),
    ],
    scene: {
      environment: 'lake', unit: 'km', period: 'hour', extent: '8', duration: '90',
      landmarks: [{ id: 'a', label: 'А', at: '0' }, { id: 'b', label: 'Б', at: '8' }],
      actors: [{
        id: 'boat', name: 'Лодка', glyph: 'boat', color: teal, initial: '0',
        stages: [
          { id: 'boat-outward', start: time(), rate: ref('outward-speed') },
          { id: 'boat-stop', start: { kind: 'reaches', actorId: 'boat', markId: 'b' }, rate: '0' },
          { id: 'boat-return', start: time(ref('return-start')), rate: negative(ref('return-speed')) },
          { id: 'boat-finish', start: { kind: 'reaches', actorId: 'boat', markId: 'a' }, rate: '0' },
        ],
      }],
    },
    question: { kind: 'position', actorId: 'boat', minutes: '70' },
  },
  {
    id: 'tank-fill-and-drain',
    title: 'Опустошение бака после перелива',
    parameters: [
      parameter('tank-volume', 'Вместимость бака', '40', 'L'),
      parameter('initial-stock', 'Начальный объём воды', '16', 'L'),
      parameter('fill-rate', 'Расход подачи', '8', 'L/min'),
      parameter('drain-rate', 'Расход слива', '5', 'L/min'),
      parameter('switch-time', 'Момент переключения', '5', 'min'),
    ],
    scene: {
      environment: 'tank', unit: 'L', period: 'minute', extent: ref('tank-volume'), duration: '18',
      initialStock: ref('initial-stock'), landmarks: [],
      actors: [
        {
          id: 'inlet', name: 'Подающая труба', glyph: 'inlet', color: teal, initial: '0',
          stages: [
            { id: 'inlet-open', start: time(), rate: ref('fill-rate') },
            { id: 'inlet-close', start: time(ref('switch-time')), rate: '0' },
          ],
        },
        {
          id: 'outlet', name: 'Слив', glyph: 'outlet', color: terra, initial: '0',
          stages: [{ id: 'outlet-open', start: time(ref('switch-time')), rate: negative(ref('drain-rate')) }],
        },
      ],
    },
    question: { kind: 'stockTarget', target: '0' },
  },
  {
    id: 'train-pole-slowdown',
    title: 'Поезд у столба',
    parameters: [
      parameter('train-length', 'Длина поезда', '120', 'm'),
      parameter('initial-speed', 'Начальная скорость поезда', '24', 'km/h'),
      parameter('reduced-speed', 'Скорость после замедления', '12', 'km/h'),
      parameter('slowdown-time', 'Время замедления', '30', 's'),
    ],
    scene: {
      environment: 'rail', unit: 'm', period: 'minute', extent: '600', duration: '2',
      landmarks: [{ id: 'pole', label: 'Столб', at: '180', appearance: 'sign' }],
      actors: [{
        id: 'train', name: 'Поезд', glyph: 'train', color: teal, initial: '0', length: ref('train-length'),
        stages: [
          { id: 'train-approach', start: time(), rate: ref('initial-speed') },
          { id: 'train-slowdown', start: time(ref('slowdown-time')), rate: ref('reduced-speed') },
        ],
      }],
    },
    question: { kind: 'trainPassage', actorId: 'train', entryMarkId: 'pole', exitMarkId: 'pole' },
  },
  {
    id: 'road-second-checkpoint', title: 'Второй проезд у контрольного пункта',
    parameters: [
      parameter('outbound', 'Скорость до привала', '12', 'km/h'),
      parameter('inbound', 'Скорость после привала', '15', 'km/h'),
      parameter('rest', 'Начало привала', '25', 'min'),
      parameter('restart', 'Выезд обратно', '40', 'min'),
    ],
    scene: {
      environment: 'road', unit: 'm', period: 'minute', extent: '6500', duration: '60',
      landmarks: [{ id: 'camp', label: 'Лагерь', at: '1000' }, { id: 'checkpoint', label: 'Контрольный пункт', at: '4000', appearance: 'sign' }],
      actors: [{
        id: 'rider', name: 'Велосипедист', glyph: 'cyclist', color: teal, initial: '1000',
        stages: [
          { id: 'depart', start: time(), rate: ref('outbound') },
          { id: 'rest', start: time(ref('rest')), rate: '0' },
          { id: 'return', start: time(ref('restart')), rate: negative(ref('inbound')) },
        ],
      }],
    },
    question: { kind: 'arrival', actorId: 'rider', markId: 'checkpoint', afterMinutes: '0', ordinal: 2 },
  },
  {
    id: 'river-pier-return', title: 'Когда катер вернётся к причалу?',
    parameters: [
      parameter('still-water', 'Собственная скорость катера', '9', 'km/h'),
      parameter('current', 'Скорость течения', '3', 'km/h'),
      {...parameter('dwell', 'Стоянка у острова', '15', 'min'), role:'duration'},
    ],
    scene: {
      environment: 'river', unit: 'km', period: 'hour', extent: '12', duration: '195', current: ref('current'),
      landmarks: [{ id: 'home', label: 'Причал', at: '0', appearance: 'pier' }, { id: 'island', label: 'Остров', at: '12' }],
      actors: [{
        id: 'boat', name: 'Катер', glyph: 'boat', color: teal, initial: '0',
        stages: [
          { id: 'outward', start: time(), rate: ref('still-water') },
          { id: 'moored', start: {kind: 'reaches', actorId: 'boat', markId: 'island'}, rate: '0', docked: true },
          { id: 'inward', start: {kind:'afterPrevious', minutes:ref('dwell')}, rate: negative(ref('still-water')) },
        ],
      }],
    },
    question: { kind: 'arrival', actorId: 'boat', markId: 'home', afterMinutes: '0' },
  },
  {
    id: 'lake-paddling-distance', title: 'Путь байдарки с остановкой у буя',
    parameters: [
      parameter('outbound', 'Скорость до буя', '9', 'km/h'),
      parameter('inbound', 'Скорость на обратном пути', '12', 'km/h'),
      parameter('restart', 'Начало обратного пути', '75', 'min'),
      parameter('reading', 'Время измерения пути', '95', 'min'),
    ],
    scene: {
      environment: 'lake', unit: 'km', period: 'hour', extent: '12', duration: '120',
      landmarks: [{ id: 'base', label: 'Лодочная станция', at: '2', appearance: 'pier' }, { id: 'buoy', label: 'Буй', at: '11' }],
      actors: [{
        id: 'kayak', name: 'Байдарка', glyph: 'boat', color: teal, initial: '2',
        stages: [
          { id: 'paddle', start: time(), rate: ref('outbound') },
          { id: 'pause', start: {kind: 'reaches', actorId: 'kayak', markId: 'buoy'}, rate: '0' },
          { id: 'back', start: time(ref('restart')), rate: negative(ref('inbound')) },
          { id: 'kayak-finish', start: {kind: 'reaches', actorId: 'kayak', markId: 'base'}, rate: '0', docked: true },
        ],
      }],
    },
    question: { kind: 'distance', actorId: 'kayak', minutes: ref('reading') },
  },
  {
    id: 'road-walking-gap', title: 'Разрыв между пешеходами',
    parameters: [
      { ...parameter('pace', 'v', '4', 'km/h', false), domain: { min: '0', minExclusive: true } },
      parameter('advantage', 'Разность скоростей', '9/4', 'km/h'),
      parameter('gap', 'Заданное расстояние', '450', 'm'),
    ],
    scene: {
      environment: 'road', unit: 'km', period: 'hour', extent: '3', duration: '24',
      landmarks: [{ id: 'station', label: 'Станция', at: '0', appearance: 'station' }],
      actors: [
        { id: 'sasha', name: 'Саша', glyph: 'runner', color: teal, initial: '0',
          stages: [{ id: 'sasha-start', start: time(), rate: ref('pace') }] },
        { id: 'zhenya', name: 'Женя', glyph: 'runner', color: terra, initial: '0',
          stages: [{ id: 'zhenya-start', start: time(), rate: {op: 'add', left: ref('pace'), right: ref('advantage')} }] },
      ],
    },
    question: { kind: 'firstCoincidence', firstId: 'sasha', secondId: 'zhenya', afterMinutes: '0', separation: ref('gap') },
  },
  {
    id: 'river-raft-gap', title: 'Расстояние от катера до плота',
    parameters: [
      parameter('current', 'Скорость течения', '2', 'km/h'),
      parameter('boat-speed', 'Собственная скорость катера', '7', 'km/h'),
      parameter('delay', 'Время выхода катера', '30', 'min'),
      parameter('reading', 'Время наблюдения', '1', 'h'),
    ],
    scene: {
      environment: 'river', unit: 'km', period: 'hour', extent: '12', duration: '100', current: ref('current'),
      landmarks: [{ id: 'upper', label: 'Верхняя пристань', at: '0', appearance: 'pier' }, { id: 'lower', label: 'Нижняя пристань', at: '12', appearance: 'pier' }],
      actors: [
        { id: 'raft', name: 'Плот', glyph: 'raft', color: teal, initial: '0',
          stages: [{ id: 'float', start: time(), rate: '0' }] },
        { id: 'boat', name: 'Катер', glyph: 'boat', color: terra, initial: '12',
          stages: [{ id: 'upstream', start: time(ref('delay')), rate: negative(ref('boat-speed')) }] },
      ],
    },
    question: { kind: 'separation', firstId: 'raft', secondId: 'boat', minutes: ref('reading') },
  },
  {
    id: 'road-graph-cyclist', title: 'Скорость велосипедиста по графику', parameters: [],
    scene: {
      environment: 'road', unit: 'km', period: 'hour', extent: '7', duration: '30', landmarks: [],
      actors: [{
        id: 'rider', name: 'Велосипедист', glyph: 'cyclist', color: teal, initial: '2',
        stages: [
          {id:'out', start:time(), rate:'18', graph:{quantity:'position',from:'2',to:'5',endMinutes:'10'}},
          {id:'rest', start:time('10'), rate:'0', graph:{quantity:'position',from:'5',to:'5',endMinutes:'20'}},
          {id:'back', start:time('20'), rate:'-36', graph:{quantity:'position',from:'5',to:'-1',endMinutes:'30'}},
          {id:'finish', start:time('30'), rate:'0'},
        ],
      }],
    },
    question: {kind:'graphSpeed', actorId:'rider', stageId:'out'},
  },
  {
    id: 'river-current-from-return', title: 'Скорость течения по времени рейса',
    parameters: [
      { ...parameter('current', 'c', '2', 'km/h', false), domain: {min: '0'} },
      parameter('engine', 'Собственная скорость катера', '15', 'km/h'),
      parameter('span', 'Расстояние между пристанями', '36', 'km'),
      parameter('dwell', 'Стоянка у мельницы', '40', 'min'),
      parameter('voyage', 'Время рейса со стоянкой', '340', 'min'),
    ],
    scene: {
      environment: 'river', unit: 'km', period: 'hour', extent: ref('span'), duration: '380', current: ref('current'),
      landmarks: [{id: 'home', label: 'Набережная', at: '0'}, {id: 'mill', label: 'Мельница', at: ref('span')}],
      actors: [{
        id: 'boat', name: 'Катер', glyph: 'boat', color: terra, initial: '0',
        stages: [
          {id: 'depart', start: time(), rate: ref('engine')},
          {id: 'arrive-mill', start: {kind: 'reaches', actorId: 'boat', markId: 'mill'}, rate: '0', docked: true},
          {id: 'depart-mill', start: {kind: 'afterPrevious', minutes: ref('dwell')}, rate: negative(ref('engine'))},
          {id: 'arrive-home', start: {kind: 'reaches', actorId: 'boat', markId: 'home'}, rate: '0', docked: true},
        ],
      }],
    },
    eventFacts: [{id: 'round-trip', kind: 'elapsed', fromStageId: 'depart', toStageId: 'arrive-home', minutes: ref('voyage')}],
    question: {kind: 'parameter', paramId: 'current'},
  },
  {
    id: 'river-boat-from-raft', title: 'Скорость катера по пути плота',
    parameters: [
      parameter('current', 'Скорость течения', '2', 'km/h'),
      { ...parameter('engine', 'v', '8', 'km/h', false), domain: {min: '0', minExclusive: true} },
      parameter('span', 'Расстояние между пристанями', '24', 'km'),
      parameter('delay', 'Отправление катера после плота', '30', 'min'),
      parameter('path', 'Измеренный путь плота', '11', 'km'),
    ],
    scene: {
      environment: 'river', unit: 'km', period: 'hour', extent: ref('span'), duration: '350', current: ref('current'),
      landmarks: [{id: 'home', label: 'Лесная пристань', at: '0', appearance: 'pier'}, {id: 'mill', label: 'Паром', at: ref('span')}],
      actors: [
        {id: 'boat', name: 'Катер', glyph: 'boat', color: terra, initial: '0', stages: [
          {id: 'depart', start: time(ref('delay')), rate: ref('engine')},
          {id: 'turn', start: {kind: 'reaches', actorId: 'boat', markId: 'mill'}, rate: negative(ref('engine'))},
          {id: 'arrive-home', start: {kind: 'reaches', actorId: 'boat', markId: 'home'}, rate: '0', docked: true},
        ]},
        {id: 'raft', name: 'Плот', glyph: 'raft', color: teal, initial: '0', stages: [
          {id: 'launch-raft', start: time(), rate: '0'},
        ]},
      ],
    },
    eventFacts: [{id: 'raft-at-return', kind: 'distanceAtStage', stageId: 'arrive-home', actorId: 'raft', distance: ref('path')}],
    question: {kind: 'parameter', paramId: 'engine'},
  },
  {
    id: 'tank-compared-inlets', title: 'Две трубы по отдельности и вместе',
    parameters: [],
    scene: {environment:'tank', unit:'L', period:'minute', extent:'120', duration:'90', initialStock:'0', landmarks:[],
      actors:[
        {id:'north', name:'Северная', glyph:'inlet', color:teal, initial:'0', stages:[]},
        {id:'east', name:'Восточная', glyph:'inlet', color:terra, initial:'0', stages:[]},
      ]},
    workComparison:{actorIds:['north','east'], questionRun:'second', facts:[
      {id:'north-alone', kind:'completion', run:'first', value:'4/5', unit:'h'},
      {id:'both-inlets', kind:'completion', run:'together', value:'30', unit:'min'},
    ]},
    question:{kind:'stockTarget', target:'120'},
  },
  {
    id: 'work-compared-machinists', title: 'Два мастера и разница во времени',
    parameters: [],
    scene: {environment:'work', unit:'item', period:'minute', extent:'96', duration:'80', initialStock:'12', landmarks:[],
      actors:[
        {id:'anna', name:'Анна', glyph:'worker', color:teal, initial:'0', stages:[]},
        {id:'boris', name:'Борис', glyph:'worker', color:terra, initial:'0', stages:[]},
      ]},
    workComparison:{actorIds:['anna','boris'], questionRun:'second', facts:[
      {id:'joint-order', kind:'completion', run:'together', value:'20', unit:'min'},
      {id:'solo-gap', kind:'difference', longer:'second', value:'42', unit:'min'},
    ]},
    question:{kind:'stockTarget', target:'96'},
  },
  ...practiceLessons,
  ...sourceLessons,
]

export const catalog = lessons.map(illustrateCatalogLesson)
