interface PracticeWording {
  title?: string
  statementTemplate?: string
  parameterLabels?: Readonly<Record<string,string>>
  actorNames?: Readonly<Record<string,string>>
}

function problem(statementTemplate: string, title?: string): PracticeWording {
  return title === undefined ? {statementTemplate} : {statementTemplate, title}
}


const ruTrainPassLabel = {seconds:'Время полного разъезда'}
const ruTrainOvertakeLabel = {seconds:'Время полного обгона'}
const enTrainPassLabel = {seconds:'Time to pass each other completely'}
const enTrainOvertakeLabel = {seconds:'Time to complete the overtake'}

function ruTimedDrive(start: string) {
  return `${start} Первые {minutes0} он ехал со скоростью {speeds0}, потом сделал остановку на {stopMinutes}. Дальше он ехал {minutes1} со скоростью {speeds1}, а последние {minutes2} — со скоростью {speeds2}. {question}`
}

function ruMeasuredDrive(start: string) {
  return `${start} Он проехал {distances0} со скоростью {speeds0} и сделал остановку на {stopMinutes}. После неё он проехал {distances1} со скоростью {speeds1}, а последние {distances2} — со скоростью {speeds2}. {question}`
}

const ruDistanceShares = 'Сначала он проехал {fractions0} пути со скоростью {speeds0}, затем {fractions1} пути со скоростью {speeds1} и оставшиеся {fractions2} пути со скоростью {speeds2}. {question}'

function ruCatchUp(start: string) {
  return `${start} Оба ехали в одном направлении по прямой дороге, каждый с постоянной скоростью. Первый ехал со скоростью {firstSpeed}. Второй выехал на {delayMinutes} позже первого и догнал его через {catchAfterMinutes} после своего выезда. {question}`
}

function ruDelayedMeeting(start: string, laterDeparture: string, laterMotion: string) {
  return `${start} Между пунктами отправления {distance}. Скорости были постоянны. ${laterDeparture} на {delayMinutes} позже. ${laterMotion} со скоростью {secondSpeed}. Через {meetAfterMinutes} после второго выезда они встретились. {question}`
}

const ruTravelTimeGap = ' Скорости были постоянны. Один ехал на {speedDifference} быстрее другого и затратил на тот же путь на {timeDifferenceHours} меньше времени. {question}'

function ruRecoverDelay(traveller: string, origin: string, destination: string) {
  return `По расписанию ${traveller} должен был проехать {remainingDistance} от ${origin} до ${destination} без остановок со скоростью {usualSpeed}. Он выехал на {delayMinutes} позже, но ехал с постоянной скоростью без остановок и прибыл вовремя. {question}`
}

function ruEqualArrival(travellers: string, destination: string) {
  return `${travellers} одновременно выехали из одной точки по прямой дороге и в один момент добрались до ${destination}. Первый всю дорогу ехал с постоянной скоростью. Второй проехал первые {firstSegmentDistance} со скоростью {firstSegmentSpeed}. На оставшихся {secondSegmentDistance} его скорость была на {secondSpeedAdvantage} больше, чем у первого. {question}`
}

function ruRailPassage(section: string) {
  return `Поезд шёл с постоянной скоростью {speed} и проехал ${section} длиной {lengthObstruction}. От въезда локомотива на участок до выхода последнего вагона прошло {seconds}. {question}`
}

function ruTwoRailSections(first: string, second: string) {
  return `Поезд двигался с постоянной скоростью. Он полностью прошёл ${first} длиной {firstObstruction} за {firstSeconds}, а ${second} длиной {secondObstruction} — за {secondSeconds}. В обоих случаях время считали от въезда локомотива на участок до выхода последнего вагона. {question}`
}

const ruTrainSpeeds = ' Они двигались с постоянными скоростями {firstSpeed} и {secondSpeed} соответственно. Длина второго поезда — {secondLength}.'

const ruTrainMeetingTime = ' От встречи передних концов поездов до того, как поравнялись задние концы, прошло {seconds}. {question}'

const ruTrainPassingTime = ' Отсчёт начали, когда передний конец первого поезда поравнялся с задним концом второго. Через {seconds} задний конец первого поезда поравнялся с передним концом второго. {question}'

function ruRiverLegTimes(boat: string) {
  return `Между двумя причалами {distance} по реке. ${boat} проходит это расстояние за {downstreamMinutes} по течению и за {upstreamMinutes} против течения. Собственная скорость судна и скорость течения постоянны. {question}`
}

function ruRiverTimeDifference(boat: string) {
  return `Между двумя причалами {distance} по реке. ${boat} проходит этот путь туда и обратно с постоянной собственной скоростью {boatSpeed}. Скорость течения постоянна. Против течения судно идёт на {timeDifferenceMinutes} дольше, чем по течению. {question}`
}

function ruRiverReturn(departure: string, destination = 'нижнему причалу') {
  return `Между двумя причалами {distance} по реке. ${departure} от верхнего причала к ${destination}. Судно постояло там {stopMinutes}, а затем вернулось к месту отправления. От отправления до возвращения прошло {elapsedMinutes}. Скорость течения постоянна и равна {current}. Собственная скорость судна на ходу не менялась. {question}`
}

function ruDriftAndReturn(float: string, boat: string, floatName: string) {
  return `У верхнего причала пустили по течению ${float}. Скорость течения постоянна и равна {current}. Через {delayMinutes} оттуда же отправился ${boat}. Судно прошло {distance} до нижнего причала, сразу развернулось и вернулось к верхнему причалу. К моменту возвращения судна ${floatName} проплыл {raftDistance}. Судно шло с постоянной собственной скоростью. {question}`
}

function ruRiverMeeting(boats: string) {
  return `${boats} одновременно вышли из двух причалов навстречу друг другу. Между причалами {distance} по реке. Собственная скорость судна, идущего по течению, — {boatSpeed}, а идущего против течения — {upstreamBoatSpeed}. Скорость течения постоянна и равна {current}. {question}`
}

function ruLoopOpposite(participants: string, track: string) {
  return `${participants} одновременно начинают движение из одной точки ${track}. Длина круга — {lapLength}. Они движутся в противоположных направлениях с постоянными скоростями. Первый движется со скоростью {firstSpeed}, второй — со скоростью {secondSpeed}. {question}`
}

function ruLoopPursuit(participants: string, track: string) {
  return `${participants} одновременно начинают движение в одном направлении по ${track}. Длина круга — {lapLength}. Первый движется с постоянной скоростью {firstSpeed}, второй — с постоянной скоростью {secondSpeed}. При старте второй находится на {gap} впереди первого по ходу движения вдоль дорожки. {question}`
}

function ruLoopOvertakes(participants: string, track: string, role: string) {
  return `${participants} тренировались на ${track}. Длина круга — {lapLength}. Второй ${role} стартовал из той же точки на {delayMinutes} позже первого. К тому моменту первый ещё не завершил круг. Оба двигались в одном направлении с постоянными скоростями. Второй впервые обогнал первого через {firstOvertakeMinutes} после своего старта. Следующий его обгон случился ещё через {nextOvertakeMinutes}. {question}`
}

const ruWorkTogether = ' Они начинают работу вместе. Производительность каждого остаётся такой же, как при работе в одиночку. {question}'

const ruTwoSoloTimes = ' Работая по отдельности, первый справился бы со всей работой за {soloHours0}, а второй — за {soloHours1}.' + ruWorkTogether

const ruThreeSoloTimes = ' Каждому по отдельности понадобилось бы на всю работу {soloHours0}, {soloHours1} и {soloHours2} соответственно.' + ruWorkTogether

const ruWorkComparison = ' {setup} {fact-togetherHours} {fact-timeDifferenceHours} {question}'

function ruStaggeredWork(job: string) {
  return `${job} Один работник берётся за партию из {target} и начинает работать с производительностью {firstRate}. Через {delayHours} к нему присоединяется второй работник с производительностью {secondRate}. Каждый работает с постоянной производительностью до готовности всей партии. {question}`
}

function ruCompareOrders(job: string, first: string, second: string) {
  return `${job} Их производительности постоянны. Производительность ${first} на {rateDifference} выше, чем у ${second}. В первом заказе было {firstVolume}, во втором — {secondVolume}, причём второй заказ выполняли на {timeDifferenceHours} дольше. {question}`
}

function ruPairTimes(start: string, job: string, pairs: string, unit: string) {
  return `${start} За единицу работы примем ${unit}. На ${job} у ${pairs} № 1 и № 2 ушло {firstSecondHours}, у пары № 1 и № 3 — {firstThirdHours}, у пары № 2 и № 3 — {secondThirdHours}. Производительность каждого постоянна. Работая вместе, они не мешают друг другу. Теперь все начинают работу одновременно. {question}`
}

export const pupilPracticeCopyRussian: Readonly<Record<string, PracticeWording>> = {
  'ege-road-average-time-03': problem(ruTimedDrive('Электрофургон вёз почту из сортировочного центра в отделение связи.')),
  'ege-road-average-time-04': problem(ruTimedDrive('Служебный автомобиль ехал от ангара до учебного полигона.')),
  'ege-road-average-time-05': problem(ruTimedDrive('Велосипедист ехал от базы до летней сцены.')),
  'ege-road-average-distance-01': problem('Автобус между музеями проехал первые {distances0} со скоростью {speeds0}, а оставшиеся {distances1} — со скоростью {speeds1}. Автобус не останавливался. {question}'),
  'ege-road-average-distance-02': problem('Экскурсионный автобус ехал к карьеру без остановок. ' + ruDistanceShares),
  'ege-road-average-distance-03': problem(ruMeasuredDrive('Внедорожник проехал по испытательному полигону.')),
  'ege-road-average-distance-04': problem(ruMeasuredDrive('Ремонтный фургон ехал к насосной станции.')),
  'ege-road-average-distance-05': problem('Микроавтобус ехал к заливу без остановок. ' + ruDistanceShares),
  'ege-road-delayed-catch-02': problem(ruCatchUp('Два курьера выехали из сортировочного пункта.')),
  'ege-road-delayed-catch-03': problem(ruCatchUp('Два автобуса выехали из одного депо.')),
  'ege-road-delayed-catch-04': problem(ruCatchUp('Два патруля выехали с одного контрольного пункта.')),
  'ege-road-delayed-catch-05': problem(ruCatchUp('Два велосипедиста выехали от въезда на просеку.')),
  'ege-road-opposite-delay-02': problem(ruDelayedMeeting('Два техника выехали навстречу друг другу с противоположных концов прямой дороги.', 'Второй техник выехал', 'Он ехал')),
  'ege-road-opposite-delay-03': problem(ruDelayedMeeting('Две группы велосипедистов выехали с противоположных концов велодорожки навстречу друг другу.', 'Вторая группа выехала', 'Она ехала')),
  'ege-road-opposite-delay-04': problem(ruDelayedMeeting('Два автобуса выехали из разных депо по прямой дороге навстречу друг другу.', 'Второй автобус выехал', 'Он ехал')),
  'ege-road-opposite-delay-05': problem(ruDelayedMeeting('От двух баз навстречу друг другу выехали два снегохода.', 'Второй снегоход выехал', 'Он ехал')),
  'ege-road-time-gap-01': problem('Два велосипедиста проехали зачётный участок веломарафона длиной {distance}.' + ruTravelTimeGap),
  'ege-road-time-gap-02': problem('Два внедорожника проехали по одной дороге через перевал. Длина дороги — {distance}.' + ruTravelTimeGap),
  'ege-road-time-gap-03': problem('Два электрофургона проехали по испытательной трассе длиной {distance}.' + ruTravelTimeGap),
  'ege-road-time-gap-04': problem('Два автобуса по пути на фестиваль проехали один и тот же участок объездной дороги длиной {distance}.' + ruTravelTimeGap),
  'ege-road-time-gap-05': problem('Два велогонщика проехали дистанцию длиной {distance}.' + ruTravelTimeGap),
  'ege-road-recover-delay-01': problem(ruRecoverDelay('автобус', 'курорта', 'вокзала')),
  'ege-road-recover-delay-02': problem(ruRecoverDelay('фургон с кинооборудованием', 'склада', 'съёмочной площадки')),
  'ege-road-recover-delay-03': problem(ruRecoverDelay('автомобиль техслужбы', 'мастерской', 'конечной точки маршрута')),
  'ege-road-recover-delay-04': problem(ruRecoverDelay('снегоукладчик', 'нижней станции', 'верхней станции'), 'Поздний выезд снегоукладчика'),
  'ege-road-recover-delay-05': problem(ruRecoverDelay('велогонщик', 'контрольного пункта', 'финиша')),
  'ege-road-equal-arrival-01': problem(ruEqualArrival('Два автомобиля', 'конца испытательной трассы')),
  'ege-road-equal-arrival-02': problem(ruEqualArrival('Два фургона', 'ворот порта')),
  'ege-road-equal-arrival-03': problem(ruEqualArrival('Два велосипедиста', 'городской пристани')),
  'ege-road-equal-arrival-04': problem(ruEqualArrival('Два автобуса', 'второго терминала')),
  'ege-road-equal-arrival-05': problem(ruEqualArrival('Два гонщика', 'финиша в заказнике')),
  'ege-rail-passage-02': problem(ruRailPassage('виадук')),
  'ege-rail-passage-03': problem(ruRailPassage('защитную галерею')),
  'ege-rail-passage-04': problem(ruRailPassage('участок вдоль грузовой платформы')),
  'ege-rail-passage-05': problem(ruRailPassage('тоннель')),
  'ege-rail-two-crossings-01': problem(ruTwoRailSections('первый путепровод', 'второй путепровод')),
  'ege-rail-two-crossings-02': problem(ruTwoRailSections('первый тоннель', 'второй тоннель')),
  'ege-rail-two-crossings-03': problem(ruTwoRailSections('первую измерительную зону', 'вторую измерительную зону')),
  'ege-rail-two-crossings-04': problem(ruTwoRailSections('нижнюю галерею', 'верхнюю галерею')),
  'ege-rail-two-crossings-05': problem(ruTwoRailSections('участок вдоль первой платформы', 'участок вдоль второй платформы')),
  'ege-rail-train-crossing-01': {...problem('По параллельным путям навстречу друг другу шли туристический и служебный поезда.' + ruTrainSpeeds + ruTrainMeetingTime), parameterLabels:ruTrainPassLabel},
  'ege-rail-train-crossing-02': {...problem('По параллельным путям в одном направлении шли экспресс и почтовый поезд. Экспресс обогнал почтовый поезд.' + ruTrainSpeeds + ruTrainPassingTime), parameterLabels:ruTrainOvertakeLabel},
  'ege-rail-train-crossing-03': {...problem('По параллельным путям навстречу друг другу шли пригородный и грузовой поезда.' + ruTrainSpeeds + ruTrainMeetingTime), parameterLabels:ruTrainPassLabel},
  'ege-rail-train-crossing-04': {...problem('По параллельным путям в одном направлении шли контейнерный и грузовой поезда. Контейнерный поезд обогнал грузовой.' + ruTrainSpeeds + ruTrainPassingTime), parameterLabels:ruTrainOvertakeLabel},
  'ege-rail-train-crossing-05': {...problem('По параллельным путям навстречу друг другу шли пассажирский и товарный поезда.' + ruTrainSpeeds + ruTrainMeetingTime), parameterLabels:ruTrainPassLabel},
  'ege-river-leg-times-01': problem(ruRiverLegTimes('Вахтовый катер')),
  'ege-river-leg-times-02': problem(ruRiverLegTimes('Лодка съёмочной группы')),
  'ege-river-leg-times-03': problem(ruRiverLegTimes('Служебный катер')),
  'ege-river-leg-times-04': problem(ruRiverLegTimes('Моторная баржа')),
  'ege-river-leg-times-05': problem(ruRiverLegTimes('Патрульная лодка')),
  'ege-river-time-difference-01': problem(ruRiverTimeDifference('Моторный понтон')),
  'ege-river-time-difference-02': problem(ruRiverTimeDifference('Экскурсионный катер')),
  'ege-river-time-difference-03': problem(ruRiverTimeDifference('Лодка егерей')),
  'ege-river-time-difference-04': problem(ruRiverTimeDifference('Служебный баркас')),
  'ege-river-time-difference-05': problem(ruRiverTimeDifference('Спасательная лодка')),
  'ege-river-return-dwell-01': {
    ...problem(ruRiverReturn('Пассажирский катер отправился', 'причалу у острова')),
    actorNames:{boat:'Пассажирский катер'},
    parameterLabels:{boatSpeed:'Собственная скорость пассажирского катера'},
  },
  'ege-river-return-dwell-02': problem(ruRiverReturn('Моторная лодка с аптечками отправилась')),
  'ege-river-return-dwell-03': problem(ruRiverReturn('Спасательный катер отправился', 'причалу у рыбацкой базы')),
  'ege-river-return-dwell-04': problem(ruRiverReturn('Моторная лодка отправилась', 'причалу у полевого лагеря')),
  'ege-river-return-dwell-05': problem(ruRiverReturn('Служебный теплоход отправился', 'причалу у маяка')),
  'ege-river-raft-return-01': problem(ruDriftAndReturn('измерительный поплавок', 'катер', 'поплавок')),
  'ege-river-raft-return-02': problem(ruDriftAndReturn('буй', 'патрульный катер', 'буй')),
  'ege-river-raft-return-03': problem(ruDriftAndReturn('плавучий маячок', 'служебный катер', 'маячок')),
  'ege-river-raft-return-04': problem(ruDriftAndReturn('исследовательский буй', 'моторный катер', 'буй')),
  'ege-river-raft-return-05': problem(ruDriftAndReturn('поплавок с радиометкой', 'спасательный катер', 'поплавок')),
  'ege-river-opposite-01': problem(ruRiverMeeting('Две моторные лодки')),
  'ege-river-opposite-02': problem(ruRiverMeeting('Два дежурных катера')),
  'ege-river-opposite-03': problem(ruRiverMeeting('Два почтовых катера')),
  'ege-river-opposite-04': problem(ruRiverMeeting('Две лодки съёмочных групп')),
  'ege-river-opposite-05': problem(ruRiverMeeting('Два катера инспекции')),
  'ege-ring-opposite-01': problem(ruLoopOpposite('Два бегуна', 'круговой дорожки арены')),
  'ege-ring-opposite-02': problem(ruLoopOpposite('Два конькобежца', 'круговой дорожки катка')),
  'ege-ring-opposite-03': problem(ruLoopOpposite('Двое спортсменов', 'замкнутой дорожки в городском саду')),
  'ege-ring-opposite-04': problem(ruLoopOpposite('Два бегуна', 'круговой дорожки парка')),
  'ege-ring-opposite-05': problem(ruLoopOpposite('Два роллера', 'круговой роллерной трассы')),
  'ege-ring-pursuit-01': problem(ruLoopPursuit('Два бегуна', 'круговой дорожке стадиона')),
  'ege-ring-pursuit-02': problem(ruLoopPursuit('Два роллера', 'круговой дорожке парка у фонтана')),
  'ege-ring-pursuit-03': problem(ruLoopPursuit('Два велосипедиста', 'круговой дорожке велодрома')),
  'ege-ring-pursuit-04': problem(ruLoopPursuit('Два бегуна', 'круговой дорожке вокруг пруда')),
  'ege-ring-pursuit-05': problem(ruLoopPursuit('Два конькобежца', 'круговой дорожке катка')),
  'ege-ring-observed-overtakes-01': problem(ruLoopOvertakes('Два роллера', 'замкнутой трассе', 'роллер')),
  'ege-ring-observed-overtakes-02': problem(ruLoopOvertakes('Два велосипедиста', 'круговой дорожке велодрома', 'велосипедист')),
  'ege-ring-observed-overtakes-03': problem(ruLoopOvertakes('Два бегуна', 'круговой дорожке в парке', 'бегун')),
  'ege-ring-observed-overtakes-04': problem(ruLoopOvertakes('Два конькобежца', 'круговой ледовой дорожке', 'конькобежец')),
  'ege-ring-observed-overtakes-05': problem(ruLoopOvertakes('Два бегуна', 'круговой дорожке спортивной площадки', 'бегун')),
  'ege-work-solo-to-together-01': problem('Двоим волонтёрам нужно убрать листья со всей площадки.' + ruTwoSoloTimes),
  'ege-work-solo-to-together-02': problem('Трём оформителям нужно разметить места для всех экспонатов на выставке.' + ruThreeSoloTimes),
  'ege-work-solo-to-together-03': problem('Трём техникам нужно осмотреть все теплицы комплекса.' + ruThreeSoloTimes),
  'ege-work-solo-to-together-04': problem('Трём переплётчикам нужно собрать весь тираж буклетов.' + ruThreeSoloTimes),
  'ege-work-solo-to-together-05': problem('Двоим архивистам нужно оцифровать всю подборку документов.' + ruTwoSoloTimes),
  'ege-work-together-difference-01': problem('Две бригады должны упаковать один комплект стендов.' + ruWorkComparison),
  'ege-work-together-difference-02': problem('Два мастера должны собрать один набор для ярмарки.' + ruWorkComparison),
  'ege-work-together-difference-03': problem('Две бригады должны проверить все ячейки одного склада.' + ruWorkComparison),
  'ege-work-together-difference-04': problem('Две бригады должны отремонтировать одно ограждение.' + ruWorkComparison),
  'ege-work-together-difference-05': problem('Две мастерские должны изготовить один комплект выставочных рам.' + ruWorkComparison),
  'ege-work-stagger-01': problem(ruStaggeredWork('В теплице готовят бирки для рассады.')),
  'ege-work-stagger-02': problem(ruStaggeredWork('В мастерской собирают наборы деталей.')),
  'ege-work-stagger-03': problem(ruStaggeredWork('В архиве фотографируют карточки каталога.')),
  'ege-work-stagger-04': problem(ruStaggeredWork('В лаборатории маркируют образцы.')),
  'ege-work-stagger-05': problem(ruStaggeredWork('Для выставки готовят экспонаты.')),
  'ege-work-rate-compare-01': problem(ruCompareOrders('Два принтера печатали таблички, каждый по своему заказу.', 'первого принтера', 'второго принтера')),
  'ege-work-rate-compare-02': problem(ruCompareOrders('На двух линиях упаковывали наборы, на каждой по своему заказу.', 'первой линии', 'второй линии')),
  'ege-work-rate-compare-03': problem(ruCompareOrders('Две бригады сортировали конверты, каждая по своему заказу.', 'первой бригады', 'второй бригады')),
  'ege-work-rate-compare-04': problem(ruCompareOrders('На двух стендах проверяли датчики, на каждом по своему заказу.', 'первого стенда', 'второго стенда')),
  'ege-work-rate-compare-05': problem(ruCompareOrders('Два мастера изготавливали футляры, каждый по своему заказу.', 'первого мастера', 'второго мастера')),
  'ege-work-pairs-01': problem(ruPairTimes('Три бригады собирают одинаковые комплекты стоек для павильонов.', 'сборку одного комплекта', 'бригад', 'один комплект')),
  'ege-work-pairs-02': problem(ruPairTimes('Три архивиста готовят одинаковые комплекты документов.', 'подготовку одного комплекта', 'архивистов', 'один комплект')),
  'ege-work-pairs-03': problem(ruPairTimes('Три монтажника устанавливают одинаковые комплекты стендов.', 'установку одного комплекта', 'монтажников', 'один комплект')),
  'ege-work-pairs-04': problem(ruPairTimes('Три сборщика проверяют одинаковые ряды стеллажей.', 'проверку одного ряда', 'сборщиков', 'один ряд стеллажей')),
  'ege-work-pairs-05': problem(ruPairTimes('Три мастерские выпускают одинаковые партии изделий.', 'выпуск одной партии', 'мастерских', 'одну партию')),
}

function enTimedDrive(start: string) {
  return `${start} It drives for {minutes0} at {speeds0} and then stops for {stopMinutes}. It resumes at {speeds1} for {minutes1} and drives at {speeds2} for the last {minutes2}. {question}`
}

function enMeasuredDrive(start: string) {
  return `${start} It covers the first {distances0} at {speeds0} and stops for {stopMinutes}. It then covers {distances1} at {speeds1} and the last {distances2} at {speeds2}. {question}`
}

function enCatchUp(travellers: string, origin: string) {
  return `${travellers} left ${origin} and followed the same straight road in the same direction at constant speeds. The first travelled at {firstSpeed}. The second left {delayMinutes} later and caught up {catchAfterMinutes} after setting off. {question}`
}

function enDelayedMeeting(start: string, traveller: string) {
  return `${start} Their starting points were {distance} apart, and both travelled at constant speeds. The second ${traveller} left {delayMinutes} later at {secondSpeed}. They met {meetAfterMinutes} after the second ${traveller} set off. {question}`
}

function enRecoverDelay(traveller: string, origin: string, destination: string) {
  return `${traveller} was due to travel {remainingDistance} from ${origin} to ${destination} at {usualSpeed}, without stopping. It left {delayMinutes} late but still arrived on time, travelling at a constant speed without stopping. {question}`
}

function enEqualArrival(travellers: string, destination: string) {
  return `${travellers} left the same point at the same time and followed a straight route to ${destination}. They arrived at the same time. The first kept a constant speed. The second covered the first {firstSegmentDistance} at {firstSegmentSpeed} and the final {secondSegmentDistance} at a speed {secondSpeedAdvantage} higher than the first traveller’s speed. {question}`
}

function enTwoRailSections(first: string, second: string) {
  return `A train travels at the same constant speed along two sections of railway. It takes {firstSeconds} to pass ${first}, which is {firstObstruction} long, and {secondSeconds} to pass ${second}, which is {secondObstruction} long. Each time is measured from when the front of the train reaches the start of the section until the rear clears the end. {question}`
}

const enTrainSpeeds = ' They travel at constant speeds of {firstSpeed} and {secondSpeed}, respectively. The second train is {secondLength} long.'

const enTrainMeetingTime = ' It takes {seconds} from the moment the fronts are level until the rears are level. {question}'

function enRiverLegTimes(boat: string) {
  return `The distance along the river between two docks is {distance}. ${boat} takes {downstreamMinutes} to travel from one dock to the other downstream and {upstreamMinutes} to cover the same distance upstream. The still-water speed and the current speed stay constant. {question}`
}

function enRiverTimeDifference(boat: string) {
  return `Two docks are {distance} apart along the river. ${boat} travels between them and back at a constant still-water speed of {boatSpeed}. The current flows at a constant speed. The upstream leg takes {timeDifferenceMinutes} longer than the downstream leg. {question}`
}

function enRiverReturn(boat: string, dock = 'the downstream dock') {
  return `The distance along the river between two docks is {distance}. ${boat} leaves the upstream dock, stops at ${dock} for {stopMinutes}, and returns to the upstream dock {elapsedMinutes} after setting off. The current flows at a constant speed of {current}. The vessel keeps the same still-water speed in both directions. {question}`
}

function enLoopOvertakes(participants: string, track: string, role: string) {
  return `${participants} train on ${track}, which is {lapLength} long. The second ${role} starts from the same point {delayMinutes} after the first, who has yet to complete a lap. Both travel in the same direction at constant speeds. The second overtakes the first for the first time {firstOvertakeMinutes} after their own start. The second’s next overtake of the first is {nextOvertakeMinutes} later. {question}`
}

const enWorkTogether = ' They start together. Each works at the same rate as when working alone. {question}'

const enTwoSoloTimes = ' On their own, the first would need {soloHours0} to finish the job and the second would need {soloHours1}.' + enWorkTogether

const enThreeSoloTimes = ' On their own, they could finish the job in {soloHours0}, {soloHours1}, and {soloHours2}, respectively.' + enWorkTogether

const enWorkComparison = ' {setup} {fact-togetherHours} {fact-timeDifferenceHours} {question}'

function enStaggeredWork(job: string) {
  return `${job} The first worker starts on the batch of {target} and works at {firstRate}. The second joins {delayHours} later and works at {secondRate}. Both work at constant rates until the batch is ready. {question}`
}

function enCompareOrders(job: string, role: string) {
  return `${job} The first order contains {firstVolume}, and the second contains {secondVolume}. Each works at a constant rate. The first ${role} works at a rate {rateDifference} higher than the second. The second order takes {timeDifferenceHours} longer than the first. {question}`
}

function enPairTimes(start: string, job: string, role: string) {
  return `${start} Working in pairs, ${role} 1 and 2 take {firstSecondHours} to complete ${job}, 1 and 3 take {firstThirdHours}, and 2 and 3 take {secondThirdHours}. Take ${job} as one unit of work. Each works at a constant rate, alone or together. All three now start work at the same time. {question}`
}

export const pupilPracticeCopyEnglish: Readonly<Record<string, PracticeWording>> = {
  'ege-road-average-time-03': problem(enTimedDrive('An electric van delivers mail from the sorting centre to the post office.')),
  'ege-road-average-time-04': problem(enTimedDrive('A service vehicle drives from the hangar to the training ground.')),
  'ege-road-average-distance-01': problem('A shuttle bus covers the first {distances0} between two museums at {speeds0} and the remaining {distances1} at {speeds1}. The bus does not stop. {question}'),
  'ege-road-average-distance-03': problem(enMeasuredDrive('An off-road vehicle follows a route through a test site.')),
  'ege-road-average-distance-04': problem(enMeasuredDrive('A maintenance van drives to the pumping station.')),
  'ege-road-delayed-catch-02': problem(enCatchUp('Two couriers', 'the sorting centre')),
  'ege-road-delayed-catch-03': problem(enCatchUp('Two buses', 'the same depot')),
  'ege-road-delayed-catch-04': problem(enCatchUp('Two patrols', 'the same checkpoint')),
  'ege-road-delayed-catch-05': problem(enCatchUp('Two cyclists', 'the entrance to a forest track')),
  'ege-road-opposite-delay-04': problem(enDelayedMeeting('Two buses set out from different depots and travelled towards each other on a straight road.', 'bus')),
  'ege-road-recover-delay-01': problem(enRecoverDelay('A shuttle bus', 'the resort', 'the train station')),
  'ege-road-recover-delay-02': problem(enRecoverDelay('A film equipment van', 'the warehouse', 'the set')),
  'ege-road-recover-delay-03': problem(enRecoverDelay('A maintenance vehicle', 'the workshop', 'the end of the route')),
  'ege-road-recover-delay-04': problem(enRecoverDelay('A snow groomer', 'the lower station', 'the upper station')),
  'ege-road-recover-delay-05': problem('A racing cyclist planned to ride {remainingDistance} from a checkpoint to the finish at {usualSpeed}, without stopping. The cyclist left the checkpoint {delayMinutes} late but rode at a constant speed without stopping and finished on schedule. {question}'),
  'ege-road-equal-arrival-01': problem(enEqualArrival('Two cars', 'the end of a test track')),
  'ege-road-equal-arrival-02': problem(enEqualArrival('Two vans', 'the port gates')),
  'ege-road-equal-arrival-03': problem(enEqualArrival('Two cyclists', 'the city dock')),
  'ege-road-equal-arrival-04': problem(enEqualArrival('Two buses', 'the second terminal')),
  'ege-road-equal-arrival-05': problem(enEqualArrival('Two racers', 'the finish line in a nature reserve')),
  'ege-rail-two-crossings-02': problem(enTwoRailSections('the first tunnel', 'the second tunnel')),
  'ege-rail-train-crossing-01': {...problem('A sightseeing train and a service train travel towards each other on parallel tracks.' + enTrainSpeeds + enTrainMeetingTime), parameterLabels:enTrainPassLabel},
  'ege-rail-train-crossing-02': {parameterLabels:enTrainOvertakeLabel},
  'ege-rail-train-crossing-03': {...problem('A commuter train and a freight train travel towards each other on parallel tracks.' + enTrainSpeeds + enTrainMeetingTime), parameterLabels:enTrainPassLabel},
  'ege-rail-train-crossing-04': {parameterLabels:enTrainOvertakeLabel},
  'ege-rail-train-crossing-05': {...problem('A passenger train and a freight train travel towards each other on parallel tracks.' + enTrainSpeeds + enTrainMeetingTime), parameterLabels:enTrainPassLabel},
  'ege-river-leg-times-01': problem(enRiverLegTimes('A crew boat')),
  'ege-river-leg-times-02': problem(enRiverLegTimes('A survey boat')),
  'ege-river-leg-times-03': problem(enRiverLegTimes('A service boat')),
  'ege-river-leg-times-04': problem(enRiverLegTimes('A motor barge')),
  'ege-river-leg-times-05': problem(enRiverLegTimes('A patrol boat')),
  'ege-river-time-difference-01': problem(enRiverTimeDifference('A motorised pontoon boat')),
  'ege-river-time-difference-02': problem(enRiverTimeDifference('A sightseeing boat')),
  'ege-river-time-difference-03': problem(enRiverTimeDifference('A ranger boat')),
  'ege-river-time-difference-04': problem(enRiverTimeDifference('A service boat')),
  'ege-river-time-difference-05': problem(enRiverTimeDifference('A rescue boat')),
  'ege-river-return-dwell-01': {
    ...problem(enRiverReturn('A passenger boat', 'the downstream dock by the island')),
    actorNames:{boat:'Passenger boat'},
  },
  'ege-river-return-dwell-02': problem(enRiverReturn('A motorboat delivering first-aid kits')),
  'ege-river-return-dwell-03': problem(enRiverReturn('A rescue boat', 'the downstream dock by a fishing camp')),
  'ege-river-return-dwell-04': problem(enRiverReturn('A motorboat', 'the downstream dock by a field camp')),
  'ege-river-return-dwell-05': problem(enRiverReturn('A service ship', 'the downstream dock by a lighthouse')),
  'ege-ring-observed-overtakes-01': problem(enLoopOvertakes('Two inline skaters', 'a closed track', 'skater')),
  'ege-ring-observed-overtakes-02': problem(enLoopOvertakes('Two cyclists', 'a velodrome track', 'cyclist')),
  'ege-ring-observed-overtakes-03': problem(enLoopOvertakes('Two runners', 'a circular path in a park', 'runner')),
  'ege-ring-observed-overtakes-04': problem(enLoopOvertakes('Two speed skaters', 'an oval ice track', 'skater')),
  'ege-ring-observed-overtakes-05': problem(enLoopOvertakes('Two runners', 'a circular track at a sports ground', 'runner')),
  'ege-work-solo-to-together-01': problem('Two volunteers are clearing leaves from a public square.' + enTwoSoloTimes),
  'ege-work-solo-to-together-02': problem('Three exhibition designers need to mark out the positions of all the exhibits.' + enThreeSoloTimes),
  'ege-work-solo-to-together-03': problem('Three technicians need to inspect every greenhouse in a complex.' + enThreeSoloTimes),
  'ege-work-solo-to-together-04': problem('Three bookbinders need to assemble a full print run of booklets.' + enThreeSoloTimes),
  'ege-work-solo-to-together-05': problem('Two archivists need to digitise a collection of documents.' + enTwoSoloTimes),
  'ege-work-together-difference-01': problem('Two crews need to pack one set of display stands.' + enWorkComparison),
  'ege-work-together-difference-02': problem('Two craftspeople need to put together one kit for a fair.' + enWorkComparison),
  'ege-work-together-difference-03': problem('Two crews need to check all the storage bays in one warehouse.' + enWorkComparison),
  'ege-work-together-difference-04': problem('Two crews need to repair one fence.' + enWorkComparison),
  'ege-work-together-difference-05': problem('Two workshops need to make one set of exhibition frames.' + enWorkComparison),
  'ege-work-stagger-01': problem(enStaggeredWork('Two workers at a greenhouse are preparing a batch of plant labels.')),
  'ege-work-stagger-02': problem(enStaggeredWork('In a workshop, two people are assembling a batch of kits.')),
  'ege-work-stagger-03': problem(enStaggeredWork('Two workers at an archive are photographing a batch of catalogue cards.')),
  'ege-work-stagger-04': problem(enStaggeredWork('Two laboratory workers are labelling a batch of samples.')),
  'ege-work-stagger-05': problem(enStaggeredWork('Two workers are preparing a batch of exhibits.')),
  'ege-work-rate-compare-01': problem(enCompareOrders('Two printers produce signs, each for a separate order.', 'printer')),
  'ege-work-rate-compare-02': problem(enCompareOrders('Two production lines pack kits, each for a separate order.', 'line')),
  'ege-work-rate-compare-03': problem(enCompareOrders('Two crews sort envelopes, each for a separate order.', 'crew')),
  'ege-work-rate-compare-04': problem(enCompareOrders('Two test benches are used to check sensors, each for a separate order.', 'bench')),
  'ege-work-rate-compare-05': problem(enCompareOrders('Two craftspeople make cases, each for a separate order.', 'craftsperson')),
  'ege-work-pairs-01': problem(enPairTimes('Three crews assemble identical sets of supports for pavilions.', 'one set', 'crews')),
  'ege-work-pairs-02': problem(enPairTimes('Three archivists prepare identical sets of documents.', 'one set', 'archivists')),
  'ege-work-pairs-03': problem(enPairTimes('Three installers put up identical sets of display stands.', 'one set', 'installers')),
  'ege-work-pairs-04': problem(enPairTimes('Three assemblers inspect identical rows of shelving.', 'one row', 'assemblers')),
  'ege-work-pairs-05': problem(enPairTimes('Three workshops produce identical batches of goods.', 'one batch', 'workshops')),
}
