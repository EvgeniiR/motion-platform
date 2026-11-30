import { exercisePupilWording } from '../exercises/pupilCopy'

// The pupil handout projects these catalogue edits onto the unchanged source templates.
type PupilWording = Readonly<Partial<Record<string, {
  title?: string
  statementTemplate?: string
  parameterLabels?: Readonly<Record<string, string>>
  actorNames?: Readonly<Record<string, string>>
}>>>

const walkToWoods = {
  russian: "Два пешехода одновременно выходят из дома к опушке, до которой {d}. Первый идёт со скоростью {a}, второй — со скоростью {b}. Второй доходит до опушки и сразу идёт назад с прежней скоростью. {question}",
  english: "Two walkers leave home at the same time for the edge of the woods, {d} away. The first walks at {a} and the second at {b}. The second turns at the woods and walks back at the same speed. {question}",
}

export const curatedPupilCopyRussian: PupilWording = {
  ...exercisePupilWording('ru'),
  "road-courier-rider-duration": {
    "statementTemplate": "Курьер выехал на машине от станции к мельнице. Одновременно с ним от мельницы к станции выехала велосипедистка. Они ехали без остановок с постоянными скоростями и встретились через {meeting} после выезда. Курьер добрался до мельницы на {lead} раньше, чем велосипедистка до станции. {question}"
  },
  "road-gap-after-pass": {
    "statementTemplate": "Фургон поравнялся с автобусом у дорожного знака. С этого момента отсчитывают время. Оба продолжают ехать по прямому шоссе в одном направлении с постоянными скоростями. Фургон едет со скоростью {van}, а автобус — со скоростью {bus}. {question}"
  },
  "road-training-two-meetings": {
    "statementTemplate": "Между садом и причалом {distance}. Оля выехала из сада, а Тимур — с причала. Они выехали одновременно навстречу друг другу и встретились через {actualTime}. В другой раз они могли бы выехать из тех же мест одновременно. Если бы Оля увеличила скорость на {increase}, а Тимур умножил свою скорость на {factor}, то они встретились бы через {alternateTime}. В каждом случае велосипедисты едут с постоянными скоростями. {question}"
  },
  "practice-encounter-ridge": {
    "statementTemplate": "Два пешехода одновременно выходят из лагеря к перевалу. До перевала {span}. Первый идёт со скоростью {firstSpeed}, а второй — со скоростью {secondSpeed}. Дойдя до перевала, второй сразу поворачивает обратно и идёт с той же скоростью. {question}"
  },
  "practice-encounter-lighthouse": {
    "statementTemplate": "Два пешехода одновременно выходят от пристани к маяку. До маяка {span}. Первый идёт со скоростью {firstSpeed}, а второй — со скоростью {secondSpeed}. Дойдя до маяка, второй сразу поворачивает обратно и идёт с той же скоростью. {question}"
  },
  "practice-encounter-lookout-stop": {
    "statementTemplate": "Два пешехода одновременно выходят от станции к смотровой площадке. До неё {span}. Первый идёт со скоростью {firstSpeed}, а второй — со скоростью {secondSpeed}. Второй останавливается на площадке на {pause}, а затем идёт обратно по той же дороге с прежней скоростью. {question}"
  },
  "practice-encounter-returning-courier": {
    "statementTemplate": "Фургон выезжает со склада в пункт выдачи по прямой дороге длиной {span} и едет с постоянной скоростью. Через {delay} со склада следом отправляется курьер на мотоцикле со скоростью {riderSpeed}. Догнав фургон, он сразу поворачивает обратно и сохраняет прежнюю скорость. Курьер возвращается на склад в тот же момент, когда фургон прибывает в пункт выдачи. {question}"
  },
  "practice-encounter-three-riders": {
    "statementTemplate": "Три велосипедиста выезжают от одного дорожного указателя в одном направлении. Каждый едет с постоянной скоростью. Первый едет со скоростью {firstSpeed}. Через {secondDelay} после первого выезжает второй со скоростью {secondSpeed}. Третий отправляется через {thirdDelay} после второго. Он обгоняет второго велосипедиста, а ещё через {interval} — первого. {question}"
  },
  "practice-route-river-first": {
    "title": "Два теплохода у «Маяка». Скорость первого",
    "statementTemplate": "Между пристанями «Сосны» и «Маяк» {distance}. Два теплохода шли по течению от «Сосен» до «Маяка», каждый с постоянной скоростью. Они прибыли одновременно. Второй вышел на {delay} позже первого. Относительно берега он шёл на {difference} быстрее первого. Скорость течения — {current}. {question}"
  },
  "practice-route-river-second": {
    "title": "Два теплохода у «Маяка». Скорость второго",
    "statementTemplate": "Между пристанями «Сосны» и «Маяк» {distance}. Два теплохода шли по течению от «Сосен» до «Маяка», каждый с постоянной скоростью. Они прибыли одновременно. Второй вышел на {delay} позже первого. Относительно берега он шёл на {difference} быстрее первого. Скорость течения — {current}. {question}"
  },
  "practice-route-barge-return": {
    "statementTemplate": "Баржа прошла по озеру {distance} от Верфи до Мельницы с постоянной скоростью. На обратном пути баржа шла с постоянной скоростью, которая была на {difference} выше прежней. На полпути к Верфи баржа остановилась у острова на {stop}, чтобы разгрузиться. Обратный путь со стоянкой занял столько же времени, сколько путь до Мельницы. {question}"
  },
  "practice-route-lake-service": {
    "statementTemplate": "Старый и новый катера прошли один озёрный маршрут длиной {distance}, каждый с постоянной скоростью. Новый катер шёл на {difference} быстрее и потратил на рейс на {saving} меньше времени. {question}"
  },
  "practice-route-rail-midpoint": {
    "statementTemplate": "Между станциями Луговая и Еловая {distance}. Два поезда ехали навстречу друг другу по параллельным путям. Каждый ехал с постоянной скоростью. Поезд со станции Еловая отправился на {delay} позже, но шёл на {difference} быстрее. Поезда встретились ровно на середине перегона. {question}"
  },
  "practice-route-road-transfer": {
    "statementTemplate": "От западного посёлка до вокзала {westRoad}, от восточного — {eastRoad}. Автобус и фургон выехали к вокзалу одновременно: автобус с запада, фургон с востока. Автобус ехал с постоянной скоростью {busSpeed}. На полпути к вокзалу фургон остановился у склада на {stop}, а затем продолжил путь с прежней скоростью. В движении скорость фургона не менялась. Оба прибыли к вокзалу одновременно. {question}"
  },
  "work-equal-contributions": {
    "statementTemplate": "Работая вместе, Анна и Вера собирают партию деталей ({batch}) за {joint}. За {firstTime} Анна собирает столько же деталей, сколько Вера за {secondTime}. Теперь Анне предстоит собрать такую же партию одной. {question}"
  },
  "work-unknown-print-run": {
    "statementTemplate": "Две машины одновременно начинают печатать одинаковые тиражи. Первая печатает со скоростью {fast}, а вторая — со скоростью {slow}. Вторая машина заканчивает печать на {gap} позже первой. {question}"
  },
  "work-solo-joint-time-gap": {
    "statementTemplate": "Юра и Лада делают детали. {integer-slow} Производительность Юры на {difference} выше, чем у Лады. Пробный заказ из {batch} они выполняют вместе на {gap} быстрее, чем его выполнил бы Юра один. Теперь Ладе предстоит одной изготовить {target} по новому заказу. {question}"
  },
  "work-transfer-between-teams": {
    "statementTemplate": "Две бригады переплётчиков из одной мастерской получили одинаковые заказы. Первый заказ начала выполнять первая бригада ({first}), второй — вторая ({second}). У всех переплётчиков одинаковая постоянная производительность. Через {before} из второй бригады в первую перевели {moved} для продолжения работы. Обе бригады приступили к своим заказам одновременно и закончили в один момент. {question}"
  },
  "work-simultaneous-swap": {
    "statementTemplate": "Для выставки нужно оформить карточки ({sheets}) и разметить ленту. Ира начала с карточек, а Лена — с ленты. Они начали одновременно, один раз поменялись заданиями и закончили в один момент. Каждая разметила половину ленты. Отношение производительности Иры к производительности Лены на каждом задании равно {factor}. {question}"
  },
  "practice-flow-matching-cisterns": {
    "statementTemplate": "У каждой из двух одинаковых пустых цистерн вместимостью {firstVolume} есть своя труба. В каждой трубе расход постоянный. Расход воды во второй трубе на {rateGap} больше, чем в первой. Вторая труба наполняет свою цистерну на {timeGap} быстрее. {question}"
  },
  "practice-flow-greenhouse-lines": {
    "statementTemplate": "При проверке полива первая труба наполнила ёмкость объёмом {firstVolume}, а вторая — другую ёмкость объёмом {secondVolume}. В каждой трубе расход постоянный. Расход воды во второй трубе на {rateGap} больше, чем в первой. Вторая наполнила свою ёмкость на {timeGap} быстрее. {question}"
  },
  "practice-flow-paired-pump-tests": {
    "statementTemplate": "У каждой из трёх труб постоянный расход. В каждом опыте нужно набрать {volume} воды. Когда открыты первая и вторая трубы, на это уходит {timeAB}. С первой и третьей трубами требуется {timeAC}, а со второй и третьей — {timeBC}. Теперь открывают все три трубы. {question}"
  },
  "practice-flow-cistern-time-gap": {
    "statementTemplate": "На водонапорной башне проверяют работу труб. {setup} {fact-joint} {fact-gap} {question}"
  },
  "ring-finish-gap": {
    "statementTemplate": "Две команды одновременно стартовали с одной линии велодрома. Они ехали в одном направлении с постоянными скоростями. Длина круга — {lap}. Каждая команда проехала {laps} кругов. Через {overtake} после старта синяя команда впервые опередила зелёную на целый круг. Зелёная команда финишировала на {gap} позже синей. {question}"
  },
  "road-repeated-inspection": {
    "statementTemplate": "Тележка проверяет прямой шов. Координату отсчитывают от начала шва в направлении движения вперёд. Координата сигнальной метки — {target}. В каждом цикле тележка едет вперёд {forwardTime} со скоростью {forwardRate}, затем назад {returnTime} со скоростью {returnRate}. Достигнув метки, тележка сразу останавливается. {question}"
  },
  "sea-cargo-overtaking": {
    "statementTemplate": "Сухогрузы «Маяк» и «Волна» идут параллельными курсами в одном направлении с постоянными скоростями. Длина «Маяка» — {leadLength}, длина «Волны» — {fastLength}. Сначала нос «Волны» находится на {before} позади кормы «Маяка». Через {elapsed} корма «Волны» уже на {after} впереди носа «Маяка». {question}"
  },
  "fipi-mr2026-basic-20.3": {
    "statementTemplate": "Между городами А и Б {distance}. Из этих городов одновременно выехали навстречу друг другу два автомобиля. Оба ехали с постоянными скоростями и встретились через {elapsed} после выезда. От места встречи до города Б {fromB}. {question}"
  },
  "fipi-mr2026-profile-10.1": {
    "statementTemplate": "Два рабочих по отдельности сделали одинаковые партии деталей, по {amount} в каждой партии. Производительность первого рабочего на {difference} выше, чем у второго. Первый потратил на свой заказ на {gap} меньше времени, чем второй. {question}"
  },
  "fipi-mr2026-profile-10.2": {
    "statementTemplate": "Два автомобиля выехали из пункта А в одно время и одновременно прибыли в пункт Б. Скорость первого автомобиля постоянна и превышает {lower}. В начале пути второй автомобиль ехал на {difference} медленнее первого. Так он проехал {fraction} всего пути, а оставшуюся часть — со скоростью {lastSpeed}. {question}"
  },
  "fipi-mr2026-profile-10.3": {
    "statementTemplate": "В первый день велосипедист проехал {distance} из А в Б с постоянной скоростью. На следующий день он вернулся той же дорогой, сделав остановку на {stop}. Во время движения на обратном пути он ехал с постоянной скоростью, на {extra} быстрее, чем в первый день. С учётом остановки обратная поездка заняла столько же времени, сколько поездка из А в Б. {question}",
    "parameterLabels": {
      "returnSpeed": "Скорость велосипедиста во время движения на обратном пути"
    }
  },
  "fipi-mr2026-profile-10.4": {
    "statementTemplate": "Две трубы по отдельности наполняют один и тот же пустой резервуар вместимостью {amount}. Расход воды в первой трубе на {difference} меньше, чем во второй. Поэтому первая труба наполняет резервуар на {gap} дольше. {question}"
  },
  "fipi-mr2026-profile-10.8": {
    "statementTemplate": "От верхней пристани вниз по реке поплыл плот. Скорость течения — {current}. Через {delay} с той же пристани отправилась яхта. Она прошла {distance} до нижней пристани и сразу повернула обратно. На обоих участках собственная скорость яхты одинакова. Когда яхта вернулась к верхней пристани, плот находился в {raftDistance} от неё. {question}"
  },
  "practice-flow-orchard-pumps": {
    "actorNames": {
      "pipe-1": "Первый насос",
      "pipe-2": "Второй насос",
      "pipe-3": "Третий насос"
    },
    "parameterLabels": {
      "timeA": "Время работы первого насоса отдельно",
      "timeB": "Время работы второго насоса отдельно",
      "timeC": "Время работы третьего насоса отдельно"
    }
  },
  "practice-flow-rock-pool": {
    "actorNames": {
      "pipe-1": "Первый насос",
      "pipe-2": "Второй насос",
      "pipe-3": "Третий насос"
    },
    "parameterLabels": {
      "timeA": "Время работы первого насоса отдельно",
      "timeB": "Время работы второго насоса отдельно",
      "timeC": "Время работы третьего насоса отдельно"
    }
  },
  "practice-flow-calibrated-pumps": {
    "actorNames": {
      "pipe-1": "Первый насос",
      "pipe-2": "Второй насос"
    },
    "parameterLabels": {
      "timeA": "Время работы первого насоса отдельно",
      "timeB": "Время работы второго насоса отдельно"
    }
  },
  "exercise-apprentice": {
    "statementTemplate": "Ученик выполняет заказ объёмом {job} за {one}, а токарь — за {two}. Им нужно вместе выполнить заказ такого же объёма. Ученик начинает первым, и оба заканчивают одновременно. Ученик должен сделать в {ratio} раза больше деталей, чем токарь. {question}"
  },
  "exercise-alternative-meeting": {
    "parameterLabels": {"g": "Прибавка к скорости первого велосипедиста"},
    "statementTemplate": "Два велосипедиста одновременно стартуют навстречу друг другу из пунктов, удалённых на {d}, и встречаются через {h}. При втором заезде они одновременно стартуют из тех же пунктов. Первый увеличивает скорость на {g}, а второй удваивает её. Теперь они встречаются через {j}. {question}"
  },
  "exercise-split-speed": {
    "statementTemplate": "Две машины одновременно выехали на один и тот же маршрут и одновременно его закончили. Первая ехала равномерно. Вторая прошла половину пути со скоростью {v}, а затем ехала на {g} быстрее первой. {question}"
  },
  "exercise-walk-to-woods-1": {
    "statementTemplate": walkToWoods.russian
  },
  "exercise-walk-to-woods-2": {
    "statementTemplate": walkToWoods.russian
  },
  "exercise-walk-to-woods-3": {
    "statementTemplate": walkToWoods.russian
  },
}

export const curatedPupilCopyEnglish: PupilWording = {
  ...exercisePupilWording('en'),
  "road-courier-rider-duration": {
    "statementTemplate": "A delivery driver set out from the station for the mill. At the same time a cyclist set out from the mill for the station. They travelled at constant speeds without stopping and met after {meeting}. The driver reached the mill {lead} before the cyclist reached the station. {question}"
  },
  "road-gap-after-pass": {
    "statementTemplate": "A van draws level with a bus at a road sign. Time is measured from that moment. They continue in the same direction along a straight road at constant speeds. The van travels at {van} and the bus at {bus}. {question}"
  },
  "road-training-two-meetings": {
    "statementTemplate": "The garden and the pier are {distance} apart. Olya left the garden and Timur left the pier at the same time. They rode towards each other and met after {actualTime}. Suppose they set out from the same places again at the same time. If Olya increased her speed by {increase} and Timur multiplied his by {factor}, they would meet after {alternateTime}. Each cyclist keeps a constant speed on each ride. {question}"
  },
  "practice-encounter-ridge": {
    "statementTemplate": "Two walkers set out together from camp towards a mountain pass {span} away along the trail. The first walks at {firstSpeed} and the second at {secondSpeed}. On reaching the pass, the second turns back immediately and keeps the same speed. {question}"
  },
  "practice-encounter-lighthouse": {
    "statementTemplate": "Two walkers set out from the pier at the same time and head towards a lighthouse {span} away. The first walks at {firstSpeed} and the second at {secondSpeed}. On reaching the lighthouse, the second immediately turns back and keeps the same speed. {question}"
  },
  "practice-encounter-lookout-stop": {
    "statementTemplate": "Two walkers set out together from the station towards a lookout {span} away. The first walks at {firstSpeed} and the second at {secondSpeed}. The second stops at the lookout for {pause}, then turns back and walks at the same speed as before. {question}"
  },
  "practice-encounter-returning-courier": {
    "statementTemplate": "A van leaves a warehouse for a pickup point on a straight road {span} long and travels at a constant speed. After {delay}, a motorcycle courier leaves the warehouse and follows the van at {riderSpeed}. As soon as the courier catches up, the courier turns back and keeps the same speed. The courier gets back to the warehouse just as the van reaches the pickup point. {question}"
  },
  "practice-encounter-three-riders": {
    "statementTemplate": "Three cyclists set out from the same road sign and ride in the same direction at constant speeds. The first rides at {firstSpeed}. The second sets off {secondDelay} after the first and rides at {secondSpeed}. The third leaves {thirdDelay} after the second. The third overtakes the second and then, {interval} later, the first. {question}"
  },
  "practice-route-river-first": {
    "title": "Two ships at Beacon Pier. Speed of the first ship",
    "statementTemplate": "Pines and Beacon piers are {distance} apart. Two passenger ships travelled downstream from Pines to Beacon, each at a constant speed. They arrived together. The second left {delay} after the first. Its speed relative to the shore was {difference} higher than the first ship’s. The current speed was {current}. {question}"
  },
  "practice-route-river-second": {
    "title": "Two ships at Beacon Pier. Speed of the second ship",
    "statementTemplate": "Pines and Beacon piers are {distance} apart. Two passenger ships travelled downstream from Pines to Beacon, each at a constant speed. They arrived together. The second left {delay} after the first. Its speed relative to the shore was {difference} higher than the first ship’s. The current speed was {current}. {question}"
  },
  "practice-route-barge-return": {
    "statementTemplate": "A barge travelled {distance} across a lake from the Shipyard to the Mill at a constant speed. It returned at a constant speed {difference} higher than before but stopped for {stop} at an island halfway back to unload. Including that stop, the return trip took as long as the outward trip. {question}"
  },
  "practice-route-lake-service": {
    "statementTemplate": "An old motorboat and a new one made separate trips along the same lake route, a distance of {distance}. Each travelled at a constant speed. The new boat travelled {difference} faster and took {saving} less time. {question}"
  },
  "practice-route-rail-freight": {
    "statementTemplate": "An express and a freight train travelled along the same {distance} stretch of track on separate trips. Each travelled at a constant speed. The express went {difference} faster, and the freight train took {saving} longer. {question}"
  },
  "practice-route-rail-midpoint": {
    "statementTemplate": "Meadow and Fir stations are {distance} apart. Two trains travelled towards each other on parallel tracks. Each travelled at a constant speed. The train from Fir left {delay} later and travelled {difference} faster. They drew level exactly halfway between the stations. {question}"
  },
  "practice-route-road-transfer": {
    "statementTemplate": "The station is {westRoad} from the western village and {eastRoad} from the eastern village. A bus and a van leave for the station at the same time, the bus from the west and the van from the east. The bus keeps a constant speed of {busSpeed}. The van also keeps a constant speed while moving, but stops at a warehouse halfway to the station for {stop}. They arrive at the station together. {question}"
  },
  "work-equal-contributions": {
    "statementTemplate": "Anna and Vera assemble a batch of parts together in {joint}. The batch contains {batch}. In {firstTime} Anna assembles as many parts as Vera does in {secondTime}. Now Anna has an identical batch to assemble on her own. {question}"
  },
  "work-unknown-print-run": {
    "statementTemplate": "Two printers start printing identical runs at the same time. The first prints at {fast} and the second at {slow}. The second finishes {gap} after the first. {question}"
  },
  "work-solo-joint-time-gap": {
    "statementTemplate": "Yura and Lada make parts. {integer-slow} Yura’s work rate is {difference} higher than Lada’s. Together they finish a trial order of {batch} in {gap} less time than Yura would need alone. Lada has a new order of {target} to complete on her own. {question}"
  },
  "work-transfer-between-teams": {
    "statementTemplate": "Two teams of bookbinders in the same workshop received identical orders. The first team started with {first} and the second with {second}. Every bookbinder works at the same constant rate. After {before}, {moved} moved from the second team to the first. The teams began together and finished together. {question}"
  },
  "work-simultaneous-swap": {
    "statementTemplate": "For an exhibition, there are cards to prepare ({sheets} in all) and a length of ribbon to mark out. Ira starts on the cards and Lena on the ribbon. They start together, swap jobs once and finish together. Each marks half the ribbon. The ratio of Ira’s work rate to Lena’s is {factor} for each task. {question}"
  },
  "practice-flow-matching-cisterns": {
    "statementTemplate": "Two identical empty cisterns each hold {firstVolume}. Each has its own inlet pipe, and both flow rates are constant. The second pipe’s flow rate is {rateGap} higher than the first’s. The second pipe takes {timeGap} less time to fill its cistern. {question}"
  },
  "practice-flow-greenhouse-lines": {
    "statementTemplate": "In a test of irrigation pipes, the first pipe filled a container of {firstVolume} and the second filled another container of {secondVolume}. Each supplied water at a constant rate. The second pipe’s flow rate was {rateGap} higher, and it took {timeGap} less time to fill its container. {question}"
  },
  "practice-flow-wash-station": {
    "statementTemplate": "A wash station compares two pipes that supply water at constant rates. The first fills an empty tank of {firstVolume}. The second fills its own empty tank of {secondVolume}. The second pipe’s flow rate is {rateGap} higher and it takes {timeGap} less time to fill its tank. {question}"
  },
  "practice-flow-orchard-pumps": {
    "statementTemplate": "A cistern needs {volume} of water for irrigation. Tested separately, the first pump supplies that volume in {timeA}, the second in {timeB} and the third in {timeC}. Each pump supplies water at a constant rate. All three now start together. {question}",
    "actorNames": {
      "pipe-1": "Pump 1",
      "pipe-2": "Pump 2",
      "pipe-3": "Pump 3"
    },
    "parameterLabels": {
      "timeA": "Time for the first pump alone",
      "timeB": "Time for the second pump alone",
      "timeC": "Time for the third pump alone"
    }
  },
  "practice-flow-paired-pump-tests": {
    "statementTemplate": "Each of three pipes has a constant flow rate. Every trial uses the same volume of water, {volume}. The first and second pipes take {timeAB} to supply this volume together. The first and third take {timeAC}, and the second and third take {timeBC}. Now all three pipes are opened together. {question}"
  },
  "practice-flow-aquarium-tests": {
    "statementTemplate": "An aquarium needs another {volume} of water. With the first and second pipes open, this takes {timeAB}. With the first and third it takes {timeAC}, and with the second and third it takes {timeBC}. Each pipe has a constant flow rate. Now all three pipes are opened together. {question}"
  },
  "practice-flow-cistern-time-gap": {
    "statementTemplate": "The pipes at a water tower are being tested. {setup} {fact-joint} {fact-gap} {question}"
  },
  "road-repeated-inspection": {
    "statementTemplate": "A trolley inspects a straight seam. Positions are measured from the start of the seam, increasing in the direction of forward motion. The signal marker is at {target}. In each cycle the trolley moves forward for {forwardTime} at {forwardRate}, then back for {returnTime} at {returnRate}. It stops as soon as it reaches the marker. {question}"
  },
  "sea-cargo-overtaking": {
    "statementTemplate": "The cargo ships Beacon and Wave travel in the same direction on parallel courses at constant speeds. Beacon is {leadLength} long and Wave is {fastLength} long. At first Wave’s bow is {before} behind Beacon’s stern. After {elapsed}, Wave’s stern is {after} ahead of Beacon’s bow. {question}"
  },
  "fipi-mr2026-basic-20.3": {
    "statementTemplate": "Towns A and B are {distance} apart along a road. One car leaves each town at the same time and drives towards the other. Both cars keep constant speeds and meet after {elapsed}. The meeting point is {fromB} from town B. {question}"
  },
  "fipi-mr2026-profile-10.1": {
    "statementTemplate": "Two workers separately completed identical batches of parts. Each batch contained {amount}. The first worker’s rate was {difference} higher, and the first worker took {gap} less time to complete the order. {question}"
  },
  "fipi-mr2026-profile-10.2": {
    "statementTemplate": "Two cars left A together and reached B at the same time. The first kept a constant speed above {lower}. Over an initial stretch that accounts for {fraction} of the total distance, the second car was {difference} slower than the first. It then travelled at {lastSpeed}. {question}"
  },
  "fipi-mr2026-profile-10.3": {
    "statementTemplate": "On the first day, a cyclist travels {distance} from A to B at a constant speed. The next day, the cyclist returns along the same road, stopping for {stop}. While riding back, the cyclist keeps a constant speed {extra} higher than on the first day. The return trip, including the stop, takes the same time as the trip from A to B. {question}",
    "parameterLabels": {
      "returnSpeed": "Cyclist’s speed while riding back"
    }
  },
  "fipi-mr2026-profile-10.4": {
    "statementTemplate": "Two pipes fill the same empty tank of capacity {amount} separately. The first pipe’s flow rate is {difference} lower than the second’s, so it takes {gap} longer to fill the tank. {question}"
  },
  "fipi-mr2026-profile-10.8": {
    "statementTemplate": "A raft leaves the upstream dock and drifts downstream. The current speed is {current}. A yacht leaves the same dock {delay} later, travels {distance} to the downstream dock and turns back immediately. Its speed in still water is the same on both legs. When the yacht returns to the upstream dock, the raft is {raftDistance} from that dock. {question}"
  },
  "practice-flow-rock-pool": {
    "actorNames": {
      "pipe-1": "Pump 1",
      "pipe-2": "Pump 2",
      "pipe-3": "Pump 3"
    },
    "parameterLabels": {
      "timeA": "Time for the first pump alone",
      "timeB": "Time for the second pump alone",
      "timeC": "Time for the third pump alone"
    }
  },
  "practice-flow-calibrated-pumps": {
    "actorNames": {
      "pipe-1": "Pump 1",
      "pipe-2": "Pump 2"
    },
    "parameterLabels": {
      "timeA": "Time for the first pump alone",
      "timeB": "Time for the second pump alone"
    }
  },
  "exercise-apprentice": {
    "statementTemplate": "Working alone, the apprentice can do {job} in {one}, and the turner can do the same amount in {two}. They must complete an order of that same size together. The apprentice starts first and they finish at the same time. The apprentice must produce {ratio} times the turner’s output. {question}"
  },
  "exercise-alternative-meeting": {
    "parameterLabels": {"g": "Increase in the first cyclist’s speed"},
    "statementTemplate": "Two cyclists start at the same time, riding towards each other from points {d} apart. They meet after {h}. They start at the same time again from those points. If the first increases speed by {g} and the second doubles speed, they meet after {j}. {question}"
  },
  "exercise-split-speed": {
    "statementTemplate": "Two cars start along the same route at the same time and finish together. The first keeps a constant speed. The second covers half the route at {v} and then travels faster than the first by {g}. {question}"
  },
  "exercise-walk-to-woods-1": {
    "statementTemplate": walkToWoods.english
  },
  "exercise-walk-to-woods-2": {
    "statementTemplate": walkToWoods.english
  },
  "exercise-walk-to-woods-3": {
    "statementTemplate": walkToWoods.english
  },
}
