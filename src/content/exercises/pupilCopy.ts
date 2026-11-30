import type { AppLocale } from '../../i18n/locale'

// Exercises built from the same model share their classroom wording. The saved
// source templates remain available for recognizing previously opened variants.
const conditions = [
  {
    ids: ["exercise-pipe-equal-slow-1", "exercise-pipe-equal-slow-2", "exercise-pipe-equal-fast"],
    ru: "В двух независимых опытах каждая труба подаёт по {slow} воды. Расход каждой трубы постоянный. У второй трубы расход выше на {adv}, и её опыт занимает на {gap} меньше времени. {question}",
    en: "In separate trials each pipe delivers {slow} of water. Each pipe has a constant flow rate. The second pipe’s flow rate is {adv} higher, and its trial takes {gap} less time. {question}",
  },
  {
    ids: ["exercise-pipe-different-slow-1", "exercise-pipe-different-slow-2", "exercise-pipe-different-fast"],
    ru: "В двух независимых опытах первая труба подаёт {slow} воды, а вторая — {fast}. Расход каждой трубы постоянный. У второй трубы расход выше на {adv}, и её опыт занимает на {gap} меньше времени. {question}",
    en: "In separate trials the first pipe delivers {slow} of water and the second delivers {fast}. Each pipe has a constant flow rate. The second pipe’s flow rate is {adv} higher, and its trial takes {gap} less time. {question}",
  },
  {
    ids: ["exercise-cycle-duration"],
    ru: "Мотоциклист и велосипедист одновременно выезжают с разных концов дороги навстречу друг другу. Каждый едет с постоянной скоростью. Они встречаются через {t}. На весь путь мотоциклист тратит на {gap} меньше времени, чем велосипедист. {question}",
    en: "A motorcyclist and a cyclist set off at the same time from opposite ends of a road and travel towards each other. Each travels at a constant speed. They meet after {t}. The motorcyclist takes {gap} less than the cyclist to travel the full length of the road. {question}",
  },
  {
    ids: ["exercise-worker-equal-slow", "exercise-worker-equal-fast"],
    ru: "Два рабочих одновременно начинают одинаковые заказы (по {slow} в каждом). Производительность первого выше на {adv}, и он тратит на свой заказ на {gap} меньше времени. Оба работают с постоянной производительностью. {question}",
    en: "Two workers start identical orders at the same time, with {slow} in each order. The first worker’s rate is {adv} higher, and the first worker takes {gap} less time to finish the order. Both work at constant rates. {question}",
  },
  {
    ids: ["exercise-worker-different-slow", "exercise-worker-different-fast"],
    ru: "Два рабочих одновременно начинают выполнять свои заказы. В заказе первого рабочего {fast}, в заказе второго — {slow}, темп работы каждого постоянный. Производительность первого выше на {adv}, и он тратит на свой заказ на {gap} меньше времени. {question}",
    en: "Two workers start their orders at the same time. The first order has {fast}, and the second has {slow}. The first worker’s rate is {adv} higher, and the first worker takes {gap} less time to finish the order. Both work at constant rates. {question}",
  },
  {
    ids: ["exercise-walking-gap"],
    ru: "Два пешехода одновременно пошли в одну сторону из одной точки. Первый идёт на {g} быстрее второго. В некоторый момент расстояние между ними составило {metres}. {question}",
    en: "Two walkers set off together from the same point and walk in the same direction. The first is faster by {g}. At some point the walkers are {metres} apart. {question}",
  },
  {
    ids: ["exercise-cars-after-passing"],
    ru: "Одна машина обгоняет другую. Обе продолжают ехать в одном направлении с постоянными скоростями {a} и {b}. С момента обгона проходит {mins}. {question}",
    en: "One car overtakes another. Both continue in the same direction at constant speeds of {a} and {b}. An interval of {mins} passes after the overtake. {question}",
  },
  {
    ids: ["exercise-midpoint-trains"],
    ru: "Два поезда выехали из двух городов навстречу друг другу. Расстояние между городами — {d}. Каждый поезд ехал с постоянной скоростью. Второй отправился на {delay} позже первого и шёл на {g} быстрее. Поезда встретились на середине пути. {question}",
    en: "Two trains set off towards each other from towns {d} apart. Each train travelled at a constant speed. The second left {delay} after the first and travelled {g} faster. They met halfway. {question}",
  },
  {
    ids: ["exercise-two-passes-1", "exercise-two-passes-2"],
    ru: "Длина круговой трассы — {d}. Велосипедист выехал от линии старта. Через {late} оттуда же в том же направлении выехал мотоциклист. Оба ехали с постоянными скоростями. К старту мотоциклиста велосипедист ещё не завершил круг. Через {first} после своего старта мотоциклист впервые обогнал велосипедиста, а ещё через {lap} — снова. {question}",
    en: "A cyclist sets off on a circular track of length {d}. After {late}, a motorcyclist sets off from the same point in the same direction. Both travel at constant speeds. The cyclist has yet to complete a lap when the motorcyclist starts. The motorcyclist first passes the cyclist {first} after setting off, then passes the cyclist again another {lap} later. {question}",
  },
  {
    ids: ["exercise-race-finishes-1", "exercise-race-finishes-2"],
    ru: "Два гонщика стартуют одновременно с одной линии и едут в одном направлении с постоянными скоростями. Длина круга — {d}. Число кругов у каждого гонщика — {count}. Через {lap} после общего старта первый гонщик впервые опережает второго на целый круг. Второй финиширует на {mins} позже первого. {question}",
    en: "Two racers start together at the same line and travel in the same direction at constant speeds. Each completes {count} laps of {d}. The first racer gains a full lap on the second {lap} after the start. The second finishes {mins} after the first. {question}",
  },
  {
    ids: ["exercise-clock-coincidences-1", "exercise-clock-coincidences-2"],
    ru: "В начале отсчёта часы показывают ровно {start}. Считайте совпадения часовой и минутной стрелок от этого момента. Рассмотрите совпадение под номером {n}. {question}",
    en: "At the start, the clock reads exactly {start} on its twelve-hour dial. Count meetings of the hour and minute hands from that instant. Consider meeting number {n}. {question}",
  },
  {
    ids: ["exercise-team-transfer"],
    ru: "Две бригады одновременно начинают одинаковые заказы по {job}. Численность бригад — {one} и {two} соответственно. Все рабочие трудятся с одинаковой постоянной производительностью. Через {when} из второй бригады в первую переходят рабочие ({move}). Обе бригады заканчивают одновременно. {question}",
    en: "Two teams start identical orders of {job} at the same time. The first team has {one} and the second has {two}. All workers have the same constant rate. After {when}, {move} move from the second team to the first. The teams finish at the same time. {question}",
  },
  {
    ids: ["exercise-gosha-problems"],
    ru: "Вова и Гоша решают целое число задач в час. Производительность Вовы выше на {adv}. Вдвоём они решают один набор ({count}) на {gap} быстрее, чем один Вова. Гоше предстоит решить отдельный набор ({target}). {question}",
    en: "Vova and Gosha each solve a whole number of problems per hour. Vova’s rate exceeds Gosha’s by {adv}. Working together, they finish a set of {count} in {gap} less time than Vova alone. Gosha’s individual set has {target}. {question}",
  },
  {
    ids: ["exercise-bear-cookies"],
    ru: "Маша и Медведь съели печенье ({total}) и банку варенья. Начали и закончили вместе. Сначала Маша ела варенье, Медведь — печенье, потом поменялись. Для обоих продуктов отношение скорости Медведя к скорости Маши равно {ratio} : 1. Варенье разделилось поровну. {question}",
    en: "Masha and Bear eat a batch of cookies ({total}) and a jar of jam, starting and finishing together. Masha starts on jam and Bear on cookies, then they swap. For both foods, the ratio of Bear’s eating rate to Masha’s is {ratio} : 1. Each eats half the jam. {question}",
  },
]

export function exercisePupilWording(locale:AppLocale): Record<string,{statementTemplate:string}> {
  return Object.fromEntries(conditions.flatMap(condition => condition.ids.map(id => [id, {statementTemplate:condition[locale]}])))
}
