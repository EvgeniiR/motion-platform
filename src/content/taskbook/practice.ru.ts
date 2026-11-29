interface PracticeWording {
  title?: string
  statementTemplate?: string
}

function problem(statementTemplate: string, title?: string): PracticeWording {
  return {title, statementTemplate}
}

function timedDrive(start: string) {
  return `${start} Первые {minutes0} он ехал со скоростью {speeds0}. Затем он остановился на {stopMinutes}. После остановки он ехал {minutes1} со скоростью {speeds1}, а последние {minutes2} — со скоростью {speeds2}. {question}`
}

function measuredDrive(start: string) {
  return `${start} Первые {distances0} он проехал со скоростью {speeds0}. Затем он остановился на {stopMinutes}. После остановки он проехал {distances1} со скоростью {speeds1}, а последние {distances2} — со скоростью {speeds2}. {question}`
}

const distanceShares = 'На участке, составляющем {fractions0} всего пути, скорость была {speeds0}. На следующем участке, составляющем {fractions1} пути, скорость была {speeds1}, а на последнем, составляющем {fractions2} пути, — {speeds2}. {question}'

function catchUp(start: string, first: string, second: string, firstObject: string) {
  return `${start} Они ехали по прямой дороге в одном направлении с постоянными скоростями. ${first} ехал со скоростью {firstSpeed}. ${second} выехал на {delayMinutes} позже и через {catchAfterMinutes} после своего выезда догнал ${firstObject}. {question}`
}

function delayedMeeting(start: string, laterDeparture: string, laterMotion: string) {
  return `${start} Расстояние между местами выезда — {distance}. Скорости были постоянны. ${laterDeparture} на {delayMinutes} позже. ${laterMotion} со скоростью {secondSpeed}. Они встретились через {meetAfterMinutes} после второго выезда. {question}`
}

const travelTimeGap = ' Каждый двигался с постоянной скоростью. Скорость одного была на {speedDifference} больше скорости другого, и на тот же путь ему потребовалось на {timeDifferenceHours} меньше времени. {question}'

function recoverDelay(traveller: string, origin: string, destination: string) {
  return `По плану ${traveller} должен был проехать оставшиеся {remainingDistance} от ${origin} до ${destination} без остановок со скоростью {usualSpeed}. Он выехал на {delayMinutes} позже намеченного времени и проехал этот участок без остановок с постоянной скоростью, прибыв вовремя. {question}`
}

function equalArrival(travellers: string, destination: string) {
  return `${travellers} выехали в одно время из одной точки. Они ехали по одному прямому маршруту и одновременно добрались до ${destination}. Первый всю дорогу ехал с постоянной скоростью. Второй проехал первые {firstSegmentDistance} со скоростью {firstSegmentSpeed}, а следующие {secondSegmentDistance} — со скоростью, которая на {secondSpeedAdvantage} больше скорости первого. {question}`
}

function railPassage(section: string) {
  return `Поезд шёл с постоянной скоростью {speed} и проехал ${section} длиной {lengthObstruction}. С момента, когда передняя часть поезда достигла начала этого участка, до момента, когда последний вагон полностью его покинул, прошло {seconds}. {question}`
}

function twoRailSections(first: string, second: string) {
  return `Поезд двигался с постоянной скоростью. Он полностью прошёл ${first} длиной {firstObstruction} за {firstSeconds}, а ${second} длиной {secondObstruction} — за {secondSeconds}. В обоих случаях время отсчитывали от входа передней части поезда на участок до выхода последнего вагона с участка. {question}`
}

const trainSpeeds = ' Они двигались с постоянными скоростями {firstSpeed} и {secondSpeed} соответственно. Длина второго поезда — {secondLength}.'
const trainMeetingTime = ' От встречи передних частей поездов до полного разъезда прошло {seconds}. {question}'
const trainPassingTime = ' С момента, когда передняя часть первого поезда поравнялась с концом второго, до момента, когда последний вагон первого поезда полностью миновал второй поезд, прошло {seconds}. {question}'

function riverLegTimes(boat: string) {
  return `Расстояние по реке между двумя причалами равно {distance}. ${boat} проходит этот путь по течению за {downstreamMinutes}, а против течения — за {upstreamMinutes}. Собственная скорость в обоих направлениях одинакова, скорость течения постоянна. {question}`
}

function riverTimeDifference(boat: string) {
  return `Между двумя причалами {distance} по реке. ${boat} проходит этот путь туда и обратно с постоянной собственной скоростью {boatSpeed}. Скорость течения постоянна. Путь против течения занимает на {timeDifferenceMinutes} больше, чем путь по течению. {question}`
}

function riverReturn(departure: string, destination = 'нижнему причалу') {
  return `Два причала находятся на расстоянии {distance} друг от друга по реке. ${departure} от верхнего причала к ${destination}. Там судно простояло {stopMinutes} и вернулось к верхнему причалу через {elapsedMinutes} после отправления. Скорость течения постоянна и равна {current}. Собственная скорость судна на обоих участках одинакова и постоянна. {question}`
}

function driftAndReturn(float: string, boat: string, floatName: string) {
  return `У причала выше по течению в воду опустили ${float}. Он поплыл по течению со скоростью {current}. Через {delayMinutes} от того же причала отправился ${boat}. До второго причала {distance} вниз по реке. У второго причала судно сразу развернулось и вернулось обратно. К моменту возвращения судна ${floatName} проплыл {raftDistance}. Собственная скорость судна была постоянной. {question}`
}

function riverMeeting(boats: string) {
  return `${boats} одновременно вышли навстречу друг другу от двух причалов, расстояние между которыми по реке равно {distance}. Собственная скорость судна, идущего по течению, равна {boatSpeed}, а судна, идущего против течения, — {upstreamBoatSpeed}. Скорость течения постоянна и равна {current}. {question}`
}

function loopOpposite(participants: string, track: string) {
  return `${participants} одновременно начинают движение из одной точки ${track}. Длина круга — {lapLength}. Они движутся в противоположных направлениях. Их постоянные скорости равны {firstSpeed} у первого и {secondSpeed} у второго. {question}`
}

function loopPursuit(participants: string, track: string) {
  return `${participants} одновременно начинают движение в одном направлении по ${track}. Длина круга — {lapLength}. Первый движется с постоянной скоростью {firstSpeed}, второй — с постоянной скоростью {secondSpeed}. При старте от первого до второго {gap}, если измерять расстояние по дорожке в направлении движения. {question}`
}

function loopOvertakes(participants: string, track: string, role: string) {
  return `${participants} тренировались на ${track}. Длина круга — {lapLength}. Второй ${role} стартовал из той же точки на {delayMinutes} позже первого. К тому моменту первый ещё не завершил круг. Оба двигались в одном направлении с постоянными скоростями. Через {firstOvertakeMinutes} после своего старта второй впервые догнал первого, а ещё через {nextOvertakeMinutes} догнал его снова. {question}`
}

const workTogether = ' Теперь они начинают одновременно и работают вместе до конца с той же производительностью, что и по отдельности. {question}'
const twoSoloTimes = ' Работая по отдельности, первый справился бы со всей работой за {soloHours0}, а второй — за {soloHours1}.' + workTogether
const threeSoloTimes = ' Каждый мог бы выполнить эту работу самостоятельно. Им понадобилось бы {soloHours0}, {soloHours1} и {soloHours2} соответственно.' + workTogether
const workComparison = ' {setup} {fact-togetherHours} {fact-timeDifferenceHours} {question}'

function staggeredWork(job: string) {
  return `${job} Партию из {target} начинает обрабатывать первый работник с производительностью {firstRate}. Через {delayHours} после начала работы к нему присоединяется второй работник с производительностью {secondRate}. С этого момента они работают вместе до конца, каждый со своей постоянной производительностью. {question}`
}

function compareOrders(job: string, first: string, second: string) {
  return `${job} Производительность ${first} на {rateDifference} выше, чем у ${second}. На второй заказ объёмом {secondVolume} ушло на {timeDifferenceHours} больше времени, чем на обработку партии из {firstVolume} по первому заказу. {question}`
}

function fillTank(tank: string) {
  return `В ${tank} вместимостью {capacity} уже было {initialStock} воды. Одновременно открыли подающую и сливную трубы. Вода поступала с расходом {inlet} и вытекала с расходом {outlet}. Через {closeMinutes} сливную трубу закрыли, а подача воды продолжилась с прежним расходом. {question}`
}

function pairTimes(start: string, job: string, pairs: string, unit: string) {
  return `${start} На ${job} у ${pairs} 1 и 2 ушло {firstSecondHours}, у пары 1 и 3 — {firstThirdHours}, у пары 2 и 3 — {secondThirdHours}. Производительность каждого участника постоянна, при совместной работе производительности складываются. За единицу работы примем ${unit}. Теперь все приступают к работе одновременно. {question}`
}

/** Display wording for the original practice records and their unchanged fields in saved lessons. */
export const practiceRussian: Readonly<Partial<Record<string, PracticeWording>>> = {
  'ege-road-average-time-01': problem('Передвижная библиотека проехала маршрут книжной ярмарки без остановок. На первый участок ушло {fractions0} всего времени, скорость на нём была {speeds0}. На второй участок ушло {fractions1} всего времени, скорость на нём была {speeds1}. {question}', 'Рейс передвижной библиотеки'),
  'ege-road-average-time-02': problem('От станции до обсерватории микроавтобус ехал {minutes0} со скоростью {speeds0}, затем стоял {stopMinutes} и после остановки ехал ещё {minutes1} со скоростью {speeds1}. {question}'),
  'ege-road-average-time-03': problem(timedDrive('Электрофургон вёз почту из сортировочного центра в почтовое отделение.')),
  'ege-road-average-time-04': problem(timedDrive('Служебный автомобиль ехал от ангара до учебного полигона.')),
  'ege-road-average-time-05': problem(timedDrive('Велосипедист ехал от базы до летней сцены.'), 'На велосипеде к летней сцене'),
  'ege-road-average-distance-01': problem('Автобус, курсирующий между музеями, проехал первые {distances0} со скоростью {speeds0}, а следующие {distances1} — со скоростью {speeds1}. Автобус не останавливался. {question}', 'Автобус между музеями'),
  'ege-road-average-distance-02': problem('Экскурсионный автобус ехал к карьеру без остановок. ' + distanceShares, 'Экскурсия к карьеру'),
  'ege-road-average-distance-03': problem(measuredDrive('Внедорожник проехал по испытательному полигону.'), 'Внедорожник на испытаниях'),
  'ege-road-average-distance-04': problem(measuredDrive('Ремонтный фургон ехал к насосной станции.'), 'Дорога к насосной станции'),
  'ege-road-average-distance-05': problem('Микроавтобус ехал к заливу без остановок. ' + distanceShares, 'Дорога к заливу'),
  'ege-road-delayed-catch-01': problem('Велосипедист выехал с набережной по прямой дороге с постоянной скоростью {firstSpeed}. Через {delayMinutes} из той же точки в том же направлении выехал человек на электросамокате и ехал с постоянной скоростью {secondSpeed}. {question}', 'По набережной вдогонку'),
  'ege-road-delayed-catch-02': problem(catchUp('Два курьера выехали из сортировочного пункта.', 'Первый курьер', 'Второй курьер', 'первого')),
  'ege-road-delayed-catch-03': problem(catchUp('Два автобуса выехали из одного депо.', 'Первый автобус', 'Второй автобус', 'первый'), 'Два автобуса из одного депо'),
  'ege-road-delayed-catch-04': problem(catchUp('Два патруля выехали с одного контрольного пункта.', 'Первый патруль', 'Второй патруль', 'первый'), 'Два патруля на одной дороге'),
  'ege-road-delayed-catch-05': problem(catchUp('Два велосипедиста начали путь у въезда на просеку.', 'Первый велосипедист', 'Второй велосипедист', 'первого'), 'Велосипедисты на просеке'),
  'ege-road-opposite-delay-01': problem('Два туриста на велосипедах выехали навстречу друг другу с концов маршрута длиной {distance}. Первый ехал с постоянной скоростью {firstSpeed}. Второй выехал на {delayMinutes} позже и ехал с постоянной скоростью {secondSpeed}. {question}', 'Встреча туристов на веломаршруте'),
  'ege-road-opposite-delay-02': problem(delayedMeeting('Два техника выехали навстречу друг другу с противоположных концов прямой дороги.', 'Второй техник выехал', 'Он ехал'), 'Встреча техников'),
  'ege-road-opposite-delay-03': problem(delayedMeeting('Две группы велосипедистов выехали с противоположных концов велодорожки навстречу друг другу.', 'Вторая группа выехала', 'Она ехала')),
  'ege-road-opposite-delay-04': problem(delayedMeeting('Два автобуса выехали из разных депо по прямой дороге навстречу друг другу.', 'Второй автобус выехал', 'Он ехал'), 'Встреча автобусов из разных депо'),
  'ege-road-opposite-delay-05': problem(delayedMeeting('От двух баз навстречу друг другу выехали два снегохода.', 'Второй снегоход выехал', 'Он ехал'), 'Снегоходы между базами'),
  'ege-road-time-gap-01': problem('Два велосипедиста проехали зачётный участок веломарафона длиной {distance}.' + travelTimeGap, 'Зачётный участок веломарафона'),
  'ege-road-time-gap-02': problem('Два внедорожника проехали по одной дороге через перевал. Длина дороги — {distance}.' + travelTimeGap, 'Дорога через перевал'),
  'ege-road-time-gap-03': problem('Два электрофургона проехали по испытательной трассе длиной {distance}.' + travelTimeGap, 'Испытание электрофургонов'),
  'ege-road-time-gap-04': problem('Два автобуса по пути на фестиваль проехали один и тот же участок объездной дороги длиной {distance}.' + travelTimeGap, 'Дорога на фестиваль'),
  'ege-road-time-gap-05': problem('Два велогонщика проехали дистанцию длиной {distance}.' + travelTimeGap, 'Два результата велогонки'),
  'ege-road-recover-delay-01': problem(recoverDelay('автобус', 'курорта', 'вокзала'), 'Автобус к вокзалу'),
  'ege-road-recover-delay-02': problem(recoverDelay('фургон с кинооборудованием', 'склада', 'съёмочной площадки')),
  'ege-road-recover-delay-03': problem(recoverDelay('автомобиль техслужбы', 'мастерской', 'конечной точки маршрута')),
  'ege-road-recover-delay-04': problem(recoverDelay('снегоукладчик', 'нижней станции', 'верхней станции'), 'Снегоукладчик должен успеть'),
  'ege-road-recover-delay-05': problem(recoverDelay('велогонщик', 'контрольного пункта', 'финиша'), 'Велогонщик наверстал время'),
  'ege-road-equal-arrival-01': problem(equalArrival('Два автомобиля', 'конца испытательной трассы'), 'На испытательной трассе'),
  'ege-road-equal-arrival-02': problem(equalArrival('Два фургона', 'ворот порта'), 'Фургоны у ворот порта'),
  'ege-road-equal-arrival-03': problem(equalArrival('Два велосипедиста', 'городской пристани'), 'Велосипедисты на набережной'),
  'ege-road-equal-arrival-04': problem(equalArrival('Два автобуса', 'второго терминала'), 'Автобусы между терминалами'),
  'ege-road-equal-arrival-05': problem(equalArrival('Два гонщика', 'финиша в заказнике')),
  'ege-rail-passage-01': problem('Поезд проехал мимо сигнальной мачты с постоянной скоростью {speed}. С момента, когда передняя часть поезда поравнялась с мачтой, до момента, когда её миновал последний вагон, прошло {seconds}. {question}', 'Поезд и сигнальная мачта'),
  'ege-rail-passage-02': problem(railPassage('виадук'), 'Поезд на виадуке'),
  'ege-rail-passage-03': problem(railPassage('защитную галерею'), 'Служебный поезд в галерее'),
  'ege-rail-passage-04': problem(railPassage('вдоль грузовой платформы'), 'Вдоль грузовой платформы'),
  'ege-rail-passage-05': problem(railPassage('тоннель')),
  'ege-rail-two-crossings-01': problem(twoRailSections('первый путепровод', 'второй путепровод'), 'Поезд и два путепровода'),
  'ege-rail-two-crossings-02': problem(twoRailSections('короткий тоннель', 'длинный тоннель')),
  'ege-rail-two-crossings-03': problem(twoRailSections('первую измерительную зону', 'вторую измерительную зону'), 'Две измерительные зоны'),
  'ege-rail-two-crossings-04': problem(twoRailSections('нижнюю галерею', 'верхнюю галерею'), 'Поезд и две галереи'),
  'ege-rail-two-crossings-05': problem(twoRailSections('участок вдоль первой платформы', 'участок вдоль второй платформы'), 'Две платформы ночного маршрута'),
  'ege-rail-train-crossing-01': problem('По параллельным путям навстречу друг другу шли туристический и служебный поезда.' + trainSpeeds + trainMeetingTime, 'Встреча туристического и служебного поездов'),
  'ege-rail-train-crossing-02': problem('По параллельным путям в одном направлении шли экспресс и почтовый поезд. Экспресс обогнал почтовый поезд.' + trainSpeeds + trainPassingTime),
  'ege-rail-train-crossing-03': problem('По параллельным путям навстречу друг другу шли пригородный и грузовой поезда.' + trainSpeeds + trainMeetingTime, 'Пригородный и грузовой поезда'),
  'ege-rail-train-crossing-04': problem('По параллельным путям в одном направлении шли контейнерный и грузовой поезда. Контейнерный поезд обогнал грузовой.' + trainSpeeds + trainPassingTime, 'Обгон грузового поезда'),
  'ege-rail-train-crossing-05': problem('По параллельным путям навстречу друг другу шли пассажирский и товарный поезда.' + trainSpeeds + trainMeetingTime, 'Пассажирский и товарный поезда'),
  'ege-river-leg-times-01': problem(riverLegTimes('Вахтовый катер'), 'Рейс вахтового катера'),
  'ege-river-leg-times-02': problem(riverLegTimes('Лодка съёмочной группы')),
  'ege-river-leg-times-03': problem(riverLegTimes('Служебный катер'), 'Рейс к гидропосту'),
  'ege-river-leg-times-04': problem(riverLegTimes('Моторная баржа'), 'Рейс моторной баржи'),
  'ege-river-leg-times-05': problem(riverLegTimes('Патрульная лодка')),
  'ege-river-time-difference-01': problem(riverTimeDifference('Моторный понтон')),
  'ege-river-time-difference-02': problem(riverTimeDifference('Экскурсионный катер'), 'Рейс экскурсионного катера'),
  'ege-river-time-difference-03': problem(riverTimeDifference('Лодка егерей'), 'Рейс егерей в заказник'),
  'ege-river-time-difference-04': problem(riverTimeDifference('Служебный баркас')),
  'ege-river-time-difference-05': problem(riverTimeDifference('Спасательная лодка'), 'Рейс спасательной лодки'),
  'ege-river-return-dwell-01': problem(riverReturn('Транспортный катер отправился', 'причалу у острова'), 'Катер со стоянкой у острова'),
  'ege-river-return-dwell-02': problem(riverReturn('Дежурная моторная лодка отправилась')),
  'ege-river-return-dwell-03': problem(riverReturn('Спасательный катер отправился'), 'Катер у рыбацкой базы'),
  'ege-river-return-dwell-04': problem(riverReturn('Моторная лодка отправилась')),
  'ege-river-return-dwell-05': problem(riverReturn('Служебный теплоход отправился'), 'Рейс теплохода к маяку'),
  'ege-river-raft-return-01': problem(driftAndReturn('измерительный поплавок', 'катер', 'поплавок'), 'Катер и поплавок'),
  'ege-river-raft-return-02': problem(driftAndReturn('буй', 'патрульный катер', 'буй'), 'Патрульный катер и дрейфующий буй'),
  'ege-river-raft-return-03': problem(driftAndReturn('плавучий маячок', 'служебный катер', 'маячок'), 'Гидрологи и плавучий маячок'),
  'ege-river-raft-return-04': problem(driftAndReturn('исследовательский буй', 'моторный катер', 'буй'), 'Исследовательский буй'),
  'ege-river-raft-return-05': problem(driftAndReturn('поплавок с радиометкой', 'спасательный катер', 'поплавок'), 'Поплавок с радиометкой'),
  'ege-river-opposite-01': problem(riverMeeting('Две моторные лодки')),
  'ege-river-opposite-02': problem(riverMeeting('Два дежурных катера'), 'Дежурные катера'),
  'ege-river-opposite-03': problem(riverMeeting('Два почтовых катера'), 'Встреча почтовых катеров'),
  'ege-river-opposite-04': problem(riverMeeting('Две лодки съёмочных групп')),
  'ege-river-opposite-05': problem(riverMeeting('Два катера инспекции'), 'Встреча катеров инспекции'),
  'ege-ring-opposite-01': problem(loopOpposite('Два бегуна', 'круговой дорожки арены'), 'Встреча бегунов на арене'),
  'ege-ring-opposite-02': problem(loopOpposite('Два конькобежца', 'круговой дорожки катка'), 'Встречи на катке'),
  'ege-ring-opposite-03': problem(loopOpposite('Двое спортсменов', 'замкнутой дорожки в городском саду'), 'Встречный забег в городском саду'),
  'ege-ring-opposite-04': problem(loopOpposite('Два бегуна', 'круговой дорожки парка')),
  'ege-ring-opposite-05': problem(loopOpposite('Два роллера', 'круговой роллерной трассы')),
  'ege-ring-pursuit-01': problem(loopPursuit('Два бегуна', 'круговой дорожке стадиона'), 'Обгон на стадионе'),
  'ege-ring-pursuit-02': problem(loopPursuit('Два роллера', 'круговой дорожке парка у фонтана')),
  'ege-ring-pursuit-03': problem(loopPursuit('Два велосипедиста', 'круговой дорожке велодрома'), 'Обгоны на велодроме'),
  'ege-ring-pursuit-04': problem(loopPursuit('Два бегуна', 'круговой дорожке вокруг пруда')),
  'ege-ring-pursuit-05': problem(loopPursuit('Два конькобежца', 'круговой дорожке катка'), 'Обгоны на катке'),
  'ege-ring-observed-overtakes-01': problem(loopOvertakes('Два роллера', 'замкнутой трассе', 'роллер'), 'Два обгона на роллерной трассе'),
  'ege-ring-observed-overtakes-02': problem(loopOvertakes('Два велосипедиста', 'круговой дорожке велодрома', 'велосипедист'), 'Старт с опозданием на велодроме'),
  'ege-ring-observed-overtakes-03': problem(loopOvertakes('Два бегуна', 'круговой дорожке в парке', 'бегун'), 'Два обгона на парковой дорожке'),
  'ege-ring-observed-overtakes-04': problem(loopOvertakes('Два конькобежца', 'круговой ледовой дорожке', 'конькобежец'), 'Два обгона на льду'),
  'ege-ring-observed-overtakes-05': problem(loopOvertakes('Два бегуна', 'круговой дорожке спортивной площадки', 'бегун'), 'Два бегуна на круговой дорожке'),
  'ege-work-solo-to-together-01': problem('Двоим волонтёрам нужно убрать листья со всей площадки.' + twoSoloTimes),
  'ege-work-solo-to-together-02': problem('Трём оформителям нужно разметить места для всех экспонатов на выставке.' + threeSoloTimes, 'Разметка выставочного зала'),
  'ege-work-solo-to-together-03': problem('Трём техникам нужно осмотреть все теплицы комплекса.' + threeSoloTimes),
  'ege-work-solo-to-together-04': problem('Трём переплётчикам нужно собрать весь тираж буклетов.' + threeSoloTimes, 'Сборка тиража буклетов'),
  'ege-work-solo-to-together-05': problem('Двоим архивистам нужно оцифровать всю подборку документов.' + twoSoloTimes, 'Оцифровка архивных документов'),
  'ege-work-together-difference-01': problem('Двум бригадам поручили упаковать комплект стендов.' + workComparison),
  'ege-work-together-difference-02': problem('Двум мастерам поручили собрать набор для ярмарки.' + workComparison, 'Набор для ярмарки'),
  'ege-work-together-difference-03': problem('Двум бригадам поручили проверить все ячейки склада.' + workComparison),
  'ege-work-together-difference-04': problem('Двум бригадам поручили отремонтировать ограждение.' + workComparison),
  'ege-work-together-difference-05': problem('Двум мастерским поручили изготовить комплект выставочных рам.' + workComparison),
  'ege-work-stagger-01': problem(staggeredWork('В теплице готовят бирки для рассады.')),
  'ege-work-stagger-02': problem(staggeredWork('В мастерской собирают наборы деталей.'), 'Сборка наборов деталей'),
  'ege-work-stagger-03': problem(staggeredWork('В архиве фотографируют карточки каталога.')),
  'ege-work-stagger-04': problem(staggeredWork('В лаборатории маркируют образцы.'), 'Маркировка образцов'),
  'ege-work-stagger-05': problem(staggeredWork('Для выставки готовят экспонаты.'), 'Подготовка экспонатов'),
  'ege-work-rate-compare-01': problem(compareOrders('Два принтера печатали таблички, каждый по своему заказу.', 'первого принтера', 'второго принтера')),
  'ege-work-rate-compare-02': problem(compareOrders('На двух линиях упаковывали наборы, на каждой по своему заказу.', 'первой линии', 'второй линии')),
  'ege-work-rate-compare-03': problem(compareOrders('Две бригады сортировали конверты, каждая по своему заказу.', 'первой бригады', 'второй бригады')),
  'ege-work-rate-compare-04': problem(compareOrders('На двух стендах проверяли датчики, на каждом по своему заказу.', 'первого стенда', 'второго стенда')),
  'ege-work-rate-compare-05': problem(compareOrders('Два мастера изготавливали футляры, каждый по своему заказу.', 'первого мастера', 'второго мастера')),
  'ege-tank-fill-drain-01': problem(fillTank('учебном резервуаре'), 'Наполнение учебного резервуара'),
  'ege-tank-fill-drain-02': problem(fillTank('баке для полива теплицы')),
  'ege-tank-fill-drain-03': problem(fillTank('промывочном бассейне'), 'Наполнение промывочного бассейна'),
  'ege-tank-fill-drain-04': problem(fillTank('сборном баке'), 'Бак для сбора воды'),
  'ege-tank-fill-drain-05': problem(fillTank('испытательном резервуаре')),
  'ege-work-pairs-01': problem(pairTimes('Три бригады собирают одинаковые комплекты стоек для павильонов.', 'сборку одного комплекта', 'бригад', 'один комплект'), 'Стойки для павильонов'),
  'ege-work-pairs-02': problem(pairTimes('Три архивиста готовят одинаковые комплекты документов.', 'подготовку одного комплекта', 'архивистов', 'один комплект'), 'Комплекты архивных документов'),
  'ege-work-pairs-03': problem(pairTimes('Три монтажника устанавливают одинаковые комплекты стендов.', 'установку одного комплекта', 'монтажников', 'один комплект')),
  'ege-work-pairs-04': problem(pairTimes('Три сборщика проверяют одинаковые ряды стеллажей.', 'проверку одного ряда', 'сборщиков', 'один ряд стеллажей'), 'Проверка стеллажей'),
  'ege-work-pairs-05': problem(pairTimes('Три мастерские выпускают одинаковые партии изделий.', 'выпуск одной партии', 'мастерских', 'одну партию'), 'Совместный заказ мастерских'),
}

export const practiceLabelsRussian: Readonly<Partial<Record<string, string>>> = {
  'Головной велосипедист': 'Первый велосипедист',
  'Замыкающий велосипедист': 'Второй велосипедист',
}
