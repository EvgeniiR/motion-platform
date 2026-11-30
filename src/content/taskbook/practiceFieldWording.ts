import type { AppLocale } from '../../i18n/locale'

type Bilingual = readonly [russian: string, english: string]
type Roles = readonly [first: Bilingual, second: Bilingual]

/** These role descriptions belong to the story, even when the same scene adapter builds several exercises. */
const firstSpeed: Readonly<Record<string, Bilingual>> = {
  'ege-road-opposite-delay-02': ['Скорость первого техника', 'Speed of the first technician'],
  'ege-road-opposite-delay-03': ['Скорость первой группы велосипедистов', 'Speed of the first group of cyclists'],
  'ege-road-opposite-delay-04': ['Скорость первого автобуса', 'Speed of the first bus'],
  'ege-road-opposite-delay-05': ['Скорость первого снегохода', 'Speed of the first snowmobile'],
}

const secondSpeed: Readonly<Record<string, Bilingual>> = {
  'ege-road-delayed-catch-02': ['Скорость второго курьера', 'Speed of the second courier'],
  'ege-road-delayed-catch-03': ['Скорость второго автобуса', 'Speed of the second bus'],
  'ege-road-delayed-catch-04': ['Скорость второго патруля', 'Speed of the second patrol'],
  'ege-road-delayed-catch-05': ['Скорость второго велосипедиста', 'Speed of the second cyclist'],
  'ege-ring-observed-overtakes-01': ['Скорость второго роллера', 'Speed of the second skater'],
  'ege-ring-observed-overtakes-02': ['Скорость второго велосипедиста', 'Speed of the second cyclist'],
  'ege-ring-observed-overtakes-03': ['Скорость второго бегуна', 'Speed of the second runner'],
  'ege-ring-observed-overtakes-04': ['Скорость второго конькобежца', 'Speed of the second skater'],
  'ege-ring-observed-overtakes-05': ['Скорость второго бегуна', 'Speed of the second runner'],
}

const comparedSpeeds: Readonly<Record<string, Bilingual>> = {
  'ege-road-time-gap-01': ['Скорость более быстрого велосипедиста', 'Speed of the faster cyclist'],
  'ege-road-time-gap-02': ['Скорость более медленного внедорожника', 'Speed of the slower off-road vehicle'],
  'ege-road-time-gap-03': ['Скорость более быстрого электрофургона', 'Speed of the faster electric van'],
  'ege-road-time-gap-04': ['Скорость более медленного автобуса', 'Speed of the slower bus'],
  'ege-road-time-gap-05': ['Скорость более быстрого велогонщика', 'Speed of the faster cyclist'],
}

const constantSpeed: Readonly<Record<string, Bilingual>> = {
  'ege-road-equal-arrival-01': ['Скорость первого автомобиля', 'Speed of the first car'],
  'ege-road-equal-arrival-02': ['Скорость первого фургона', 'Speed of the first van'],
  'ege-road-equal-arrival-03': ['Скорость первого велосипедиста', 'Speed of the first cyclist'],
  'ege-road-equal-arrival-04': ['Скорость первого автобуса', 'Speed of the first bus'],
  'ege-road-equal-arrival-05': ['Скорость первого гонщика', 'Speed of the first racer'],
}

const boatSpeed: Readonly<Record<string, Bilingual>> = {
  'ege-river-leg-times-02': ['Собственная скорость лодки съёмочной группы', 'Still-water speed of the survey boat'],
  'ege-river-leg-times-04': ['Собственная скорость моторной баржи', 'Still-water speed of the motor barge'],
  'ege-river-return-dwell-01': ['Собственная скорость транспортного катера', 'Still-water speed of the passenger boat'],
  'ege-river-return-dwell-02': ['Собственная скорость моторной лодки', 'Still-water speed of the motorboat'],
  'ege-river-return-dwell-03': ['Собственная скорость спасательного катера', 'Still-water speed of the rescue boat'],
  'ege-river-return-dwell-04': ['Собственная скорость моторной лодки', 'Still-water speed of the motorboat'],
  'ege-river-return-dwell-05': ['Собственная скорость теплохода', 'Still-water speed of the ship'],
  'ege-river-raft-return-01': ['Собственная скорость катера', 'Still-water speed of the motorboat'],
  'ege-river-raft-return-02': ['Собственная скорость патрульного катера', 'Still-water speed of the patrol boat'],
  'ege-river-raft-return-03': ['Собственная скорость служебного катера', 'Still-water speed of the service boat'],
  'ege-river-raft-return-04': ['Собственная скорость катера', 'Still-water speed of the motorboat'],
  'ege-river-raft-return-05': ['Собственная скорость спасательного катера', 'Still-water speed of the rescue boat'],
}

const openBoat: Bilingual = ['Лодка', 'Boat']
const riverVessels: Readonly<Record<string, Bilingual>> = {
  'ege-river-leg-times-02': openBoat,
  'ege-river-leg-times-04': ['Баржа', 'Barge'],
  'ege-river-leg-times-05': openBoat,
  'ege-river-time-difference-01': ['Понтон', 'Pontoon boat'],
  'ege-river-time-difference-03': openBoat,
  'ege-river-time-difference-04': ['Баркас', 'Launch'],
  'ege-river-time-difference-05': openBoat,
  'ege-river-return-dwell-02': ['Лодка', 'Motorboat'],
  'ege-river-return-dwell-04': ['Лодка', 'Motorboat'],
  'ege-river-return-dwell-05': ['Теплоход', 'Ship'],
}

const driftingObjects: Readonly<Record<string, Bilingual>> = {
  'ege-river-raft-return-01': ['Измерительный поплавок', 'Measuring float'],
  'ege-river-raft-return-02': ['Буй', 'Buoy'],
  'ege-river-raft-return-03': ['Плавучий маячок', 'Floating beacon'],
  'ege-river-raft-return-04': ['Исследовательский буй', 'Research buoy'],
  'ege-river-raft-return-05': ['Поплавок с радиометкой', 'Radio-tagged float'],
}

type RussianRole = readonly [nominative: string, genitive: string]

function comparedOrders(first: RussianRole, second: RussianRole, english: string): {actors: Roles; rates: Roles} {
  const name = english[0].toUpperCase() + english.slice(1)
  return {
    actors:[[first[0],`${name} 1`],[second[0],`${name} 2`]],
    rates:[[`Производительность ${first[1]}`,`Work rate of the first ${english}`],
      [`Производительность ${second[1]}`,`Work rate of the second ${english}`]],
  }
}

const workComparisons: Readonly<Record<string, ReturnType<typeof comparedOrders>>> = {
  'ege-work-rate-compare-01': comparedOrders(['Первый принтер','первого принтера'], ['Второй принтер','второго принтера'], 'printer'),
  'ege-work-rate-compare-02': comparedOrders(['Первая линия','первой линии'], ['Вторая линия','второй линии'], 'line'),
  'ege-work-rate-compare-03': comparedOrders(['Первая бригада','первой бригады'], ['Вторая бригада','второй бригады'], 'crew'),
  'ege-work-rate-compare-04': comparedOrders(['Первый стенд','первого стенда'], ['Второй стенд','второго стенда'], 'test bench'),
  'ege-work-rate-compare-05': comparedOrders(['Первый мастер','первого мастера'], ['Второй мастер','второго мастера'], 'craftsperson'),
}

const crews: Roles = [['Первая бригада', 'First crew'], ['Вторая бригада', 'Second crew']]
const comparisonRoles: Readonly<Record<string, Roles>> = {
  'ege-work-together-difference-01': crews,
  'ege-work-together-difference-02': [['Первый мастер', 'First craftsperson'], ['Второй мастер', 'Second craftsperson']],
  'ege-work-together-difference-03': crews,
  'ege-work-together-difference-04': crews,
  'ege-work-together-difference-05': [['Первая мастерская', 'First workshop'], ['Вторая мастерская', 'Second workshop']],
}

const wholeRiverTrip: Bilingual = ['Время рейса со стоянкой', 'Trip duration including the stop']
const riverTripTime: Readonly<Record<string, Bilingual>> = {
  'exercise-ship-current-1': wholeRiverTrip,
  'exercise-ship-current-3': wholeRiverTrip,
  'exercise-ship-still-water-2': wholeRiverTrip,
  'exercise-voyage-distance': wholeRiverTrip,
}

const fillVolume: Readonly<Record<string, Bilingual>> = {
  'practice-flow-aquarium-tests': ['Объём воды для долива', 'Water to add'],
  'practice-flow-orchard-pumps': ['Объём воды для полива', 'Volume of water needed for irrigation'],
  'practice-flow-paired-pump-tests': ['Объём воды в каждом опыте', 'Volume of water in each trial'],
  'practice-flow-rock-pool': ['Целевой объём воды', 'Target water volume'],
}

const driftPath: Readonly<Record<string, Bilingual>> = {
  'ege-river-raft-return-01': ['Путь поплавка к возвращению катера', 'Distance travelled by the float before the boat returns'],
  'ege-river-raft-return-02': ['Путь буя к возвращению катера', 'Distance travelled by the buoy before the boat returns'],
  'ege-river-raft-return-03': ['Путь плавучего маячка к возвращению катера', 'Distance travelled by the beacon before the boat returns'],
  'ege-river-raft-return-04': ['Путь исследовательского буя к возвращению катера', 'Distance travelled by the research buoy before the boat returns'],
  'ege-river-raft-return-05': ['Путь поплавка к возвращению катера', 'Distance travelled by the float before the boat returns'],
}

const firstSectionSpeed: Bilingual = ['Скорость второго участника на первом участке', 'Second traveller’s speed on the first leg']
const secondSectionGain: Bilingual = ['На сколько второй участник быстрее первого на втором участке', 'Second traveller’s speed advantage over the first on the second leg']
const equalArrivalFields: Readonly<Record<string, Bilingual>> = {
  firstSegmentSpeed:firstSectionSpeed,
  secondSpeedAdvantage:secondSectionGain,
}
const exercisePremises: Readonly<Record<string, Readonly<Record<string, Bilingual>>>> = {
  'ege-road-equal-arrival-01': equalArrivalFields,
  'ege-road-equal-arrival-02': equalArrivalFields,
  'ege-road-equal-arrival-03': equalArrivalFields,
  'ege-road-equal-arrival-04': equalArrivalFields,
  'ege-road-equal-arrival-05': equalArrivalFields,
  'ege-road-recover-delay-01': {remainingDistance:['Расстояние до вокзала', 'Distance to the station']},
  'exercise-split-speed': {
    v:['Скорость второй машины на первой половине пути', 'Second car’s speed on the first half'],
    g:['Преимущество второй машины в скорости на второй половине пути', 'Second car’s speed advantage on the second half'],
  },
  'exercise-split-speed-threshold': {
    v:['Скорость второй машины на второй половине пути', 'Second car’s speed on the second half'],
    g:['На сколько вторая машина медленнее первой на первой половине пути', 'How much slower the second car is on the first half'],
    low:['Нижняя граница скорости первой машины', 'Lower bound on the first car’s speed'],
  },
  'exercise-acceleration-distance': {v:['Скорость к концу разгона','Speed at the end of acceleration']},
  'exercise-braking-time': {metres:['Путь к искомому моменту','Distance travelled up to the requested time']},
  'exercise-team-transfer': {job:['Объём каждого заказа','Amount of work in each order']},
  'exercise-bear-cookies': {
    total:['Всего печений','Total cookies'],
    ratio:['Отношение скоростей Медведя и Маши','Ratio of Bear’s eating rate to Masha’s'],
  },
  'exercise-tank-filters': {job:['Вся работа по очистке','Whole cleaning job']},
  'exercise-garden-pumps': {
    sample:['Объём воды в отдельной пробе','Volume pumped in each individual test'],
    target:['Общий объём перекачки','Total volume to pump'],
  },
  'exercise-pump-pair-times-1': {
    A:['Время насосов 1 и 2','Time for pumps 1 and 2'],
    B:['Время насосов 2 и 3','Time for pumps 2 and 3'],
    C:['Время насосов 1 и 3','Time for pumps 1 and 3'],
  },
  'exercise-yacht-raft': {
    d:['Путь яхты в одну сторону','One-way distance of the yacht'],
    s:['Путь плота к возвращению яхты','Distance travelled by the raft before the yacht returns'],
  },
}

const quantityWording: Readonly<Record<string, Readonly<Record<string, Bilingual>>>> = {
  firstSpeed, secondSpeed, fasterSpeed:comparedSpeeds, slowerSpeed:comparedSpeeds, constantSpeed, boatSpeed,
}

export function practiceFieldWording(id: string, path: string, locale: AppLocale, edition: 'edited' | 'pupil' | 'current'): string | undefined {
  const language = locale === 'ru' ? 0 : 1
  const pupil = edition !== 'edited'
  if (pupil && path === 'actor/raft') return driftingObjects[id]?.[language]
  if (path === 'actor/boat') return riverVessels[id]?.[language]
  const roles = comparisonRoles[id]
  if (path === 'actor/faster') return roles?.[0][language]
  if (path === 'actor/slower') return roles?.[1][language]
  const compared = workComparisons[id]
  if (path === 'parameter/firstRate') return compared?.rates[0][language]
  if (path === 'parameter/secondRate') return compared?.rates[1][language]
  if (edition === 'current' && path === 'actor/worker-1') return compared?.actors[0][language]
  if (edition === 'current' && path === 'actor/worker-2') return compared?.actors[1][language]
  if (edition === 'current' && id === 'exercise-team-transfer') {
    if (path === 'actor/actor-1') return locale === 'ru' ? 'Первая бригада' : 'First team'
    if (path === 'actor/actor-2') return locale === 'ru' ? 'Вторая бригада' : 'Second team'
  }
  if (!path.startsWith('parameter/')) return
  const parameter = path.slice('parameter/'.length)
  if (pupil) {
    if (parameter === 't' && riverTripTime[id]) return riverTripTime[id][language]
    if (parameter === 'volume' && fillVolume[id]) return fillVolume[id][language]
    if (parameter === 'raftDistance' && driftPath[id]) return driftPath[id][language]
    const declared = exercisePremises[id]?.[parameter]
    if (declared) return declared[language]
  }
  return quantityWording[parameter]?.[id]?.[language]
}
