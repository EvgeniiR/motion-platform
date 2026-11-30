import type { DerivationModelTable, Entry, Model } from './model'

function averageTripModel(legs: [speed: string, distance: string, duration: string][],
  total: [distance: string, duration: string]): DerivationModelTable {
  return {
    title: ["Величины движения", "Motion quantities"],
    rowHeading: ["Участок", "Leg"],
    columns: [["Скорость, км/ч", "Speed, km/h"], ["Путь, км", "Distance, km"], ["Длительность, ч", "Duration, h"]],
    rows: [
      ...legs.map((values, i): DerivationModelTable["rows"][number] => ({
        label: ["Участок " + (i + 1), "Leg " + (i + 1)],
        values: values.map(value => [value, value]),
      })),
      {label: ["Итого", "Total"], values: [["—", "—"], [total[0], total[0]], [total[1], total[1]]], total: true},
    ],
  }
}

const stopBeforeArrival: Model["derivation"] = {
  calculations: {
    elapsed: ["d/v", "min"],
    moving: ["elapsed-p", "min"],
    speed: ["e/moving", "km/h"],
  },
  answer: "speed",
  steps: [
    [["Время до финиша", "Time to the destination"], [
      "Оба прибывают одновременно. На первом маршруте путь делим на скорость и переводим результат в минуты. Столько же времени есть на второй маршрут вместе с остановкой.",
      "They arrive at the same time. Divide the first route’s distance by its speed and convert to minutes. The second route takes the same total time including the stop.",
    ], {
      title: ["Величины движения", "Motion quantities"],
      rowHeading: ["Часть поездки", "Part of the trip"],
      columns: [["Скорость, км/ч", "Speed, km/h"], ["Путь, км", "Distance, km"], ["Длительность, мин", "Duration, min"]],
      rows: [
        {label:["Первый маршрут", "First route"], values:[["{v!}", "{v!}"], ["{d!}", "{d!}"], ["60 × ({d!} ÷ {v!}) = {elapsed!}", "60 × ({d!} ÷ {v!}) = {elapsed!}"]]},
        {label:["Движение по второму маршруту", "Moving on the second route"], values:[["?", "?"], ["{e!}", "{e!}"], ["{elapsed!} − {p!} = {moving!}", "{elapsed!} − {p!} = {moving!}"]]},
        {label:["Остановка на втором маршруте", "Stop on the second route"], values:[["0", "0"], ["0", "0"], ["{p!}", "{p!}"]]},
      ],
      followup: ["Из общего времени вычитаем остановку. Весь второй маршрут надо проехать за оставшиеся {moving}.", "Subtract the stop from the total time. The second traveller covers the whole route in the remaining {moving}."],
    }],
    [["Скорость на втором маршруте", "Speed on the second route"], [
      "За это время нужно проехать весь второй маршрут. Делим путь {e} на время движения {moving} и переводим в км/ч: 60 × ({e!} ÷ {moving!}) = {speed}.",
      "The second traveller has to cover the whole route in the moving time. Divide {e} by {moving} and convert to km/h: 60 × ({e!} ÷ {moving!}) = {speed}.",
    ]],
  ],
}

export const motionFamilies: {model: Model; entries: Entry[]}[] = [
  {
    model: {
      givens: {
        v: ["km/h", "Известная скорость", "Known speed"],
        g: ["km/h", "Разность скоростей", "Speed difference"],
      },
      ask: ["km/h", "Скорость первого автомобиля", "Speed of the first car"],
      statement: [
        "Две машины стартовали вместе и одновременно закончили поездку. Первая ехала равномерно. Вторая прошла половину пути со скоростью {v}, а затем ехала на {g} быстрее первой. {question}",
        "Two cars start and finish together. The first keeps a constant speed. The second covers half the route at {v}, then moves faster than the first by {g}. {question}",
      ],
      topics: ["math:route"],
      equations: [
        ["2/x", "1/v+1/(x+g)", "h/km"],
      ],
      environment: "road",
      unit: "km",
      extent: "span",
      duration: "span/x",
      runs: [
        {"name": ["Автомобиль 1", "Car 1"], "glyph": "car", "start": "0", "stages": [["0", "x"]]},
        {"name": ["Автомобиль 2", "Car 2"], "glyph": "car", "start": "0", "stages": [["0", "v"], ["span/(2*v)", "x+g"]]},
      ],
      illustration: {
        span: [["km", "Длина пути для построения", "Illustrative route length"], "60"],
      },
    },
    entries: [
      {
        id: "exercise-split-speed",
        title: ["Две машины прибывают одновременно", "Two cars split the route differently"],
        category: ["Одновременное прибытие", "Arriving together"],
        level: "Профильный",
        setting: "road",
        values: {"v": "24", "g": "16"},
        answer: "32",
      },
    ],
  },
  {
    model: {
      givens: {
        g: ["km/h", "Разность скоростей", "Speed difference"],
        v: ["km/h", "Известная скорость", "Known speed"],
        low: ["km/h", "Нижняя граница скорости", "Speed threshold"],
      },
      ask: ["km/h", "Скорость первого автомобиля", "Speed of the first car"],
      statement: [
        "Две машины проходят один маршрут за одинаковое время. Скорость первой постоянна и выше {low}. На первой половине дороги вторая едет медленнее первой на {g}, на второй — со скоростью {v}. {question}",
        "Two cars cover the same route in equal time. The first maintains a speed above {low}. The second drives the first half slower by {g}, then drives at {v}. {question}",
      ],
      topics: ["math:route"],
      equations: [
        ["2/x", "1/(x-g)+1/v", "h/km"],
        ["x", "low+excess", "km/h"],
      ],
      environment: "road",
      unit: "km",
      extent: "span",
      duration: "span/x",
      runs: [
        {"name": ["Автомобиль 1", "Car 1"], "glyph": "car", "start": "0", "stages": [["0", "x"]]},
        {"name": ["Автомобиль 2", "Car 2"], "glyph": "car", "start": "0", "stages": [["0", "x-g"], ["span/(2*(x-g))", "v"]]},
      ],
      illustration: {
        span: [["km", "Длина пути для построения", "Illustrative route length"], "60"],
        excess: [["km/h", "Превышение порога", "Excess above threshold"], "4"],
      },
    },
    entries: [
      {
        id: "exercise-split-speed-threshold",
        title: ["Скорость первой машины при одновременном прибытии", "First car’s speed when both cars arrive together"],
        category: ["Одновременное прибытие", "Arriving together"],
        level: "Профильный",
        setting: "road",
        values: {"g": "13", "v": "78", "low": "48"},
        answer: "52",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        g: ["km/h", "Разность скоростей", "Speed difference"],
        gap: ["h", "Разность времени", "Time difference"],
      },
      ask: ["km/h", "Скорость более медленного участника", "Speed of the slower participant"],
      statement: [
        "Автомобиль и велосипедист проходят маршрут длиной {d}. Автомобиль движется быстрее на {g} и тратит на дорогу на {gap} меньше. {question}",
        "A car and a cyclist cover {d}. The car is faster by {g} and takes {gap} less time. {question}",
      ],
      topics: ["math:route"],
      equations: [
        ["d/slow-d/fast", "gap", "h"],
      ],
      environment: "road",
      unit: "km",
      extent: "d",
      duration: "d/slow",
      runs: [
        {"name": ["Велосипедист", "Cyclist"], "glyph": "cyclist", "start": "0", "stages": [["0", "slow"], ["d/slow", "0"]]},
        {"name": ["Автомобиль", "Car"], "glyph": "car", "start": "0", "stages": [["0", "fast"], ["d/fast", "0"]]},
      ],
      definitions: {
        slow: "x",
        fast: "x+g",
      },
    },
    entries: [
      {
        id: "exercise-driver-cyclist",
        title: ["Автомобилист и велосипедист на одном маршруте", "A driver and a cyclist on the same route"],
        category: ["Разное время в пути по одному маршруту", "Different travel times on the same route"],
        level: "Профильный",
        setting: "road",
        values: {"d": "75", "g": "40", "gap": "6"},
        answer: "10",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        g: ["km/h", "Разность скоростей", "Speed difference"],
        gap: ["h", "Разность времени", "Time difference"],
      },
      ask: ["km/h", "Скорость более быстрого участника", "Speed of the faster participant"],
      statement: [
        "Два велосипедиста проходят маршрут длиной {d}. Первый велосипедист движется быстрее на {g} и тратит на дорогу на {gap} меньше. {question}",
        "Two cyclists cover {d}. The first cyclist is faster by {g} and takes {gap} less time. {question}",
      ],
      topics: ["math:route"],
      equations: [
        ["d/slow-d/fast", "gap", "h"],
      ],
      environment: "road",
      unit: "km",
      extent: "d",
      duration: "d/slow",
      runs: [
        {"name": ["Второй велосипедист", "Second cyclist"], "glyph": "cyclist", "start": "0", "stages": [["0", "slow"], ["d/slow", "0"]]},
        {"name": ["Первый велосипедист", "First cyclist"], "glyph": "cyclist", "start": "0", "stages": [["0", "fast"], ["d/fast", "0"]]},
      ],
      definitions: {
        slow: "x-g",
        fast: "x",
      },
    },
    entries: [
      {
        id: "exercise-race-winner",
        title: ["Скорость победителя велогонки на 240 км", "Winner of a 240 km cycle race"],
        category: ["Разное время в пути по одному маршруту", "Different travel times on the same route"],
        level: "Профильный",
        setting: "road",
        values: {"d": "240", "g": "1", "gap": "1"},
        answer: "16",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        g: ["km/h", "Разность скоростей", "Speed difference"],
        gap: ["h", "Разность времени", "Time difference"],
      },
      ask: ["km/h", "Скорость более медленного участника", "Speed of the slower participant"],
      statement: [
        "Два велосипедиста проходят маршрут длиной {d}. Первый велосипедист движется быстрее на {g} и тратит на дорогу на {gap} меньше. {question}",
        "Two cyclists cover {d}. The first cyclist is faster by {g} and takes {gap} less time. {question}",
      ],
      topics: ["math:route"],
      equations: [
        ["d/slow-d/fast", "gap", "h"],
      ],
      environment: "road",
      unit: "km",
      extent: "d",
      duration: "d/slow",
      runs: [
        {"name": ["Второй велосипедист", "Second cyclist"], "glyph": "cyclist", "start": "0", "stages": [["0", "slow"], ["d/slow", "0"]]},
        {"name": ["Первый велосипедист", "First cyclist"], "glyph": "cyclist", "start": "0", "stages": [["0", "fast"], ["d/fast", "0"]]},
      ],
      definitions: {
        slow: "x",
        fast: "x+g",
      },
    },
    entries: [
      {
        id: "exercise-race-runner-up",
        title: ["Скорость велосипедиста, финишировавшего вторым", "Speed of the cyclist who finishes second"],
        category: ["Разное время в пути по одному маршруту", "Different travel times on the same route"],
        level: "Профильный",
        setting: "road",
        values: {"d": "88", "g": "3", "gap": "3"},
        answer: "8",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        g: ["m/min", "Разность скоростей", "Speed difference"],
        gap: ["h", "Разность времени", "Time difference"],
      },
      ask: ["km/h", "Скорость товарного поезда", "Freight train speed"],
      statement: [
        "Скорый и товарный поезда проходят маршрут длиной {d}. Скорый поезд движется быстрее на {g} и тратит на дорогу на {gap} меньше. {question}",
        "An express and a freight train cover {d}. The express train is faster by {g} and takes {gap} less time. {question}",
      ],
      topics: ["math:route"],
      equations: [
        ["d/slow-d/fast", "gap", "h"],
      ],
      environment: "rail",
      unit: "km",
      extent: "d",
      duration: "d/slow",
      runs: [
        {"name": ["Товарный поезд", "Freight train"], "glyph": "train", "start": "0", "stages": [["0", "slow"], ["d/slow", "0"]]},
        {"name": ["Скорый поезд", "Express train"], "glyph": "train", "start": "0", "stages": [["0", "fast"], ["d/fast", "0"]]},
      ],
      definitions: {
        slow: "x",
        fast: "x+g",
      },
    },
    entries: [
      {
        id: "exercise-train-times",
        title: ["Товарный поезд едет дольше", "Freight train takes longer"],
        category: ["Разное время в пути по одному маршруту", "Different travel times on the same route"],
        level: "Профильный",
        setting: "rail",
        values: {"d": "180", "g": "750", "gap": "2"},
        answer: "45",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        g: ["km/h", "Разность скоростей", "Speed difference"],
        gap: ["min", "Разность времени", "Time difference"],
      },
      ask: ["km/h", "Скорость более медленного участника", "Speed of the slower participant"],
      statement: [
        "Старый и новый катера проходят маршрут длиной {d}. Новый катер движется быстрее на {g} и тратит на дорогу на {gap} меньше. {question}",
        "An old boat and its faster replacement cover {d}. The new boat is faster by {g} and takes {gap} less time. {question}",
      ],
      topics: ["math:route"],
      equations: [
        ["d/slow-d/fast", "gap", "h"],
      ],
      environment: "lake",
      unit: "km",
      extent: "d",
      duration: "d/slow",
      runs: [
        {"name": ["Старый катер", "Old boat"], "glyph": "boat", "start": "0", "stages": [["0", "slow"], ["d/slow", "0"]]},
        {"name": ["Новый катер", "New boat"], "glyph": "boat", "start": "0", "stages": [["0", "fast"], ["d/fast", "0"]], "separate": true},
      ],
      definitions: {
        slow: "x",
        fast: "x+g",
      },
    },
    entries: [
      {
        id: "exercise-hydrofoil",
        title: ["Новый катер тратит на рейс меньше времени", "The new boat takes less time to complete the trip"],
        category: ["Разное время в пути по одному маршруту", "Different travel times on the same route"],
        level: "Профильный",
        setting: "lake",
        values: {"d": "40", "g": "15", "gap": "36"},
        answer: "25",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        g: ["km/h", "Разность скоростей", "Speed difference"],
        gap: ["h", "Разность времени", "Time difference"],
      },
      ask: ["km/h", "Скорость более медленного участника", "Speed of the slower participant"],
      statement: [
        "Два теплохода проходят маршрут длиной {d}. Второй теплоход движется быстрее на {g} и отправляется на {gap} позже. Оба прибывают вместе. {question}",
        "Two ships cover {d}. The second ship is faster by {g} and leaves {gap} later. They arrive together. {question}",
      ],
      topics: ["math:route"],
      equations: [
        ["d/slow-d/fast", "gap", "h"],
      ],
      environment: "lake",
      unit: "km",
      extent: "d",
      duration: "d/slow",
      runs: [
        {"name": ["Первый теплоход", "First ship"], "glyph": "boat", "start": "0", "stages": [["0", "slow"], ["d/slow", "0"]]},
        {"name": ["Второй теплоход", "Second ship"], "glyph": "boat", "start": "0", "stages": [["gap", "fast"], ["gap+d/fast", "0"]]},
      ],
      definitions: {
        slow: "x",
        fast: "x+g",
      },
    },
    entries: [
      {
        id: "exercise-ships-arrive-first-1",
        title: ["Теплоходы прибывают одновременно. Скорость первого", "Two ships arrive together. Speed of the first ship"],
        category: ["Одновременное прибытие", "Arriving together"],
        level: "Профильный",
        setting: "river",
        values: {"d": "420", "g": "1", "gap": "1"},
        answer: "20",
      },
      {
        id: "exercise-ships-arrive-first-2",
        title: ["Теплоходы выходят в разное время, а прибывают одновременно", "Two ships leave at different times and arrive together"],
        category: ["Одновременное прибытие", "Arriving together"],
        level: "Базовый",
        setting: "river",
        values: {"d": "323", "g": "2", "gap": "2"},
        answer: "17",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        g: ["km/h", "Разность скоростей", "Speed difference"],
        gap: ["h", "Разность времени", "Time difference"],
      },
      ask: ["km/h", "Скорость более быстрого участника", "Speed of the faster participant"],
      statement: [
        "Два теплохода проходят маршрут длиной {d}. Второй теплоход движется быстрее на {g} и отправляется на {gap} позже. Оба прибывают вместе. {question}",
        "Two ships cover {d}. The second ship is faster by {g} and leaves {gap} later. They arrive together. {question}",
      ],
      topics: ["math:route"],
      equations: [
        ["d/slow-d/fast", "gap", "h"],
      ],
      environment: "lake",
      unit: "km",
      extent: "d",
      duration: "d/slow",
      runs: [
        {"name": ["Первый теплоход", "First ship"], "glyph": "boat", "start": "0", "stages": [["0", "slow"], ["d/slow", "0"]]},
        {"name": ["Второй теплоход", "Second ship"], "glyph": "boat", "start": "0", "stages": [["gap", "fast"], ["gap+d/fast", "0"]]},
      ],
      definitions: {
        slow: "x-g",
        fast: "x",
      },
    },
    entries: [
      {
        id: "exercise-ships-arrive-second-1",
        title: ["Теплоходы прибывают одновременно. Скорость второго", "Two ships arrive together. Speed of the second ship"],
        category: ["Одновременное прибытие", "Arriving together"],
        level: "Профильный",
        setting: "river",
        values: {"d": "110", "g": "1", "gap": "1"},
        answer: "11",
      },
      {
        id: "exercise-ships-arrive-second-2",
        title: ["Скорость теплохода, который догнал другой", "Speed of the ship that catches up with the other"],
        category: ["Одновременное прибытие", "Arriving together"],
        level: "Базовый",
        setting: "river",
        values: {"d": "342", "g": "1", "gap": "1"},
        answer: "19",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        g: ["km/h", "Разность скоростей", "Speed difference"],
        p: ["h", "Остановка", "Stop duration"],
      },
      ask: ["km/h", "Скорость на обратном пути", "Speed on the return journey"],
      statement: [
        "Велосипедист проходит {d} от А до Б. На обратном пути скорость выше на {g}, но из-за остановки на {p} оба рейса занимают одинаковое время. {question}",
        "The route from A to B is {d} long. A cyclist moves faster by {g} on the return trip. A stop lasting {p} makes the two trips equally long in time. {question}",
      ],
      topics: ["math:route"],
      equations: [
        ["d/out", "d/back+p", "h"],
      ],
      environment: "road",
      unit: "km",
      extent: "d",
      duration: "d/out",
      runs: [
        {"name": ["Туда", "Outward"], "glyph": "cyclist", "start": "0", "stages": [["0", "out"]], "separate": true},
        {"name": ["Обратно", "Return"], "glyph": "cyclist", "start": "d", "stages": [["0", "-back"], ["fraction*d/back", "0"], ["fraction*d/back+p", "-back"]], "separate": true},
      ],
      definitions: {
        out: "x-g",
        back: "x",
      },
      illustration: {
        fraction: [["1", "Место остановки в долях пути", "Illustrative stop fraction"], "1/2"],
      },
    },
    entries: [
      {
        id: "exercise-bike-return",
        title: ["Скорость на обратном пути с остановкой", "Speed on a return trip with a stop"],
        category: ["Сравнение пути туда и обратно", "Comparing outward and return trips"],
        level: "Профильный",
        setting: "road",
        values: {"d": "70", "g": "3", "p": "3"},
        answer: "10",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        g: ["km/h", "Разность скоростей", "Speed difference"],
        p: ["h", "Остановка", "Stop duration"],
      },
      ask: ["km/h", "Скорость на пути туда", "Speed on the outward journey"],
      statement: [
        "Велосипедист проходит {d} от А до Б. На обратном пути скорость выше на {g}, но из-за остановки на {p} оба рейса занимают одинаковое время. {question}",
        "The route from A to B is {d} long. A cyclist moves faster by {g} on the return trip. A stop lasting {p} makes the two trips equally long in time. {question}",
      ],
      topics: ["math:route"],
      equations: [
        ["d/out", "d/back+p", "h"],
      ],
      environment: "road",
      unit: "km",
      extent: "d",
      duration: "d/out",
      runs: [
        {"name": ["Туда", "Outward"], "glyph": "cyclist", "start": "0", "stages": [["0", "out"]], "separate": true},
        {"name": ["Обратно", "Return"], "glyph": "cyclist", "start": "d", "stages": [["0", "-back"], ["fraction*d/back", "0"], ["fraction*d/back+p", "-back"]], "separate": true},
      ],
      definitions: {
        out: "x",
        back: "x+g",
      },
      illustration: {
        fraction: [["1", "Место остановки в долях пути", "Illustrative stop fraction"], "1/2"],
      },
    },
    entries: [
      {
        id: "exercise-bike-outward",
        title: ["Велосипедист едет обратно быстрее", "The cyclist rides faster on the way back"],
        category: ["Сравнение пути туда и обратно", "Comparing outward and return trips"],
        level: "Профильный",
        setting: "road",
        values: {"d": "98", "g": "7", "p": "7"},
        answer: "7",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        g: ["km/h", "Разность скоростей", "Speed difference"],
        p: ["h", "Остановка", "Stop duration"],
      },
      ask: ["km/h", "Скорость на пути туда", "Speed on the outward journey"],
      statement: [
        "Баржа проходит {d} от А до Б. На обратном пути скорость выше на {g}, но из-за остановки на {p} оба рейса занимают одинаковое время. {question}",
        "The route from A to B is {d} long. A barge moves faster by {g} on the return trip. A stop lasting {p} makes the two trips equally long in time. {question}",
      ],
      topics: ["math:route"],
      equations: [
        ["d/out", "d/back+p", "h"],
      ],
      environment: "lake",
      unit: "km",
      extent: "d",
      duration: "d/out",
      runs: [
        {"name": ["Туда", "Outward"], "glyph": "boat", "start": "0", "stages": [["0", "out"]], "separate": true},
        {"name": ["Обратно", "Return"], "glyph": "boat", "start": "d", "stages": [["0", "-back"], ["fraction*d/back", "0"], ["fraction*d/back+p", "-back"]], "separate": true},
      ],
      definitions: {
        out: "x",
        back: "x+g",
      },
      illustration: {
        fraction: [["1", "Место остановки в долях пути", "Illustrative stop fraction"], "1/2"],
      },
    },
    entries: [
      {
        id: "exercise-barge-return-1",
        title: ["Два рейса по озеру занимают одинаковое время", "Two journeys across the lake take the same time"],
        category: ["Сравнение пути туда и обратно", "Comparing outward and return trips"],
        level: "Профильный",
        setting: "lake",
        values: {"d": "390", "g": "3", "p": "9"},
        answer: "10",
      },
      {
        id: "exercise-barge-return-2",
        title: ["Баржа тратит одинаковое время на путь туда и обратно", "The barge takes as long to travel back as it did going out"],
        category: ["Сравнение пути туда и обратно", "Comparing outward and return trips"],
        level: "Базовый",
        setting: "lake",
        values: {"d": "270", "g": "1", "p": "3"},
        answer: "9",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        a: ["km/h", "Первая скорость", "First speed"],
        b: ["km/h", "Вторая скорость", "Second speed"],
      },
      ask: ["h", "Время до встречи", "Time until the cars meet"],
      statement: [
        "Две машины выехали одновременно из противоположных концов дороги длиной {d}. Их скорости равны {a} и {b}. {question}",
        "Two cars start towards each other from opposite ends of a {d} road at {a} and {b}. {question}",
      ],
      topics: ["math:opposite"],
      derivation: {
        calculations: {
          closing: ["a+b", "km/h"],
          time: ["d/closing", "h"],
          first: ["a*time", "km"],
          second: ["b*time", "km"],
        },
        answer: "time",
        steps: [
          [["Скорость сближения", "Closing speed"], [
            "Машины едут навстречу. За час расстояние между ними уменьшается на сумму их путей: {a!} + {b!} = {closing}.",
            "The cars drive towards each other. Each hour they close the gap by the sum of their distances, so the closing speed is {a!} + {b!} = {closing}.",
          ]],
          [["Время до встречи", "Time to meet"], [
            "Чтобы закрыть расстояние {d}, потребуется {d!} ÷ {closing!} = {time}. За это время машины проедут {first} и {second}. В сумме это весь путь {d}.",
            "The time to close the {d} gap is {d!} ÷ {closing!} = {time}. In that time the cars cover {first} and {second}, adding up to the full {d}.",
          ]],
        ],
      },
      equations: [
        ["x", "d/(a+b)", "h"],
      ],
      environment: "road",
      unit: "km",
      extent: "d",
      duration: "x",
      runs: [
        {"name": ["Автомобиль 1", "Car 1"], "glyph": "car", "start": "0", "stages": [["0", "a"]]},
        {"name": ["Автомобиль 2", "Car 2"], "glyph": "car", "start": "d", "stages": [["0", "-b"]]},
      ],
    },
    entries: [
      {
        id: "exercise-opposing-cars",
        title: ["Одновременный выезд навстречу. Время встречи", "Two cars leave at the same time. Time until they meet"],
        category: ["Встречное движение при одновременном старте", "Meeting after simultaneous starts"],
        level: "Профильный",
        setting: "road",
        values: {"d": "560", "a": "65", "b": "75"},
        answer: "4",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        t: ["h", "Время в пути", "Travel time"],
        s: ["km", "Пройденный путь", "Distance travelled"],
      },
      ask: ["km/h", "Скорость первого автомобиля", "Speed of the first car"],
      statement: [
        "Машины одновременно выехали навстречу друг другу из А и Б. Между городами {d}. Через {t} они встретились в {s} от Б. Первая машина выехала из А. {question}",
        "Cars leave A and B together and drive towards each other. The cities are {d} apart. After {t} they meet {s} from B. The first car started at A. {question}",
      ],
      topics: ["math:opposite"],
      derivation: {
        calculations: {
          fromA: ["d-s", "km"],
          speed: ["fromA/t", "km/h"],
        },
        answer: "speed",
        steps: [
          [["Сколько проехала машина из А", "Distance travelled from A"], [
            "Место встречи находится в {s} от Б. Путь машины из А — оставшаяся часть дороги: {d!} − {s!} = {fromA}.",
            "The meeting point is {s} from B. The car from A covers the rest of the road, which is {d!} − {s!} = {fromA}.",
          ]],
          [["Скорость первой машины", "Speed of the first car"], [
            "Первая машина проехала {fromA} за {t}. Делим её путь на время: {fromA!} ÷ {t!} = {speed}.",
            "The first car travelled {fromA} in {t}. Divide its distance by its travel time to get {fromA!} ÷ {t!} = {speed}.",
          ]],
        ],
      },
      equations: [
        ["x", "(d-s)/t", "km/h"],
      ],
      environment: "road",
      unit: "km",
      extent: "d",
      duration: "t",
      runs: [
        {"name": ["Автомобиль 1", "Car 1"], "glyph": "car", "start": "0", "stages": [["0", "x"]]},
        {"name": ["Автомобиль 2", "Car 2"], "glyph": "car", "start": "d", "stages": [["0", "-s/t"]]},
      ],
    },
    entries: [
      {
        id: "exercise-meeting-speed-1",
        title: ["Скорость автомобиля по месту и времени встречи", "Car speed from the meeting point and time"],
        category: ["Встречное движение при одновременном старте", "Meeting after simultaneous starts"],
        level: "Профильный",
        setting: "road",
        values: {"d": "330", "t": "3", "s": "180"},
        answer: "50",
      },
      {
        id: "exercise-meeting-speed-2",
        title: ["Скорость машины по расстоянию до места встречи", "Car speed from the distance to the meeting point"],
        category: ["Встречное движение", "Driving towards one another"],
        level: "Базовый",
        setting: "road",
        values: {"d": "260", "t": "2", "s": "160"},
        answer: "50",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        a: ["km/h", "Первая скорость", "First speed"],
        b: ["km/h", "Вторая скорость", "Second speed"],
        delay: ["h", "Интервал между стартами", "Departure interval"],
      },
      ask: ["km", "Расстояние от А до встречи", "Distance from A to the meeting point"],
      statement: [
        "Между А и Б {d}. Машина из А движется со скоростью {a}. Через {delay} ей навстречу из Б выехала машина со скоростью {b}. {question}",
        "A and B are {d} apart. The car from A drives at {a}. After {delay}, a car from B sets off towards it at {b}. {question}",
      ],
      topics: ["math:opposite"],
      equations: [
        ["x/a", "delay+(d-x)/b", "h"],
      ],
      environment: "road",
      unit: "km",
      extent: "d",
      duration: "x/a",
      runs: [
        {"name": ["Автомобиль 1", "Car 1"], "glyph": "car", "start": "0", "stages": [["0", "a"]]},
        {"name": ["Автомобиль 2", "Car 2"], "glyph": "car", "start": "d", "stages": [["delay", "-b"]]},
      ],
    },
    entries: [
      {
        id: "exercise-meeting-position-1",
        title: ["Где встретятся машины, если вторая выехала позже?", "Where do the cars meet if the second leaves later?"],
        category: ["Встречное движение при разном времени старта", "Meeting after staggered starts"],
        level: "Профильный",
        setting: "road",
        values: {"d": "435", "a": "60", "b": "65", "delay": "1"},
        answer: "240",
      },
      {
        id: "exercise-meeting-position-2",
        title: ["Расстояние до места встречи, если одна машина выехала позже", "Distance to the meeting point when one car leaves later"],
        category: ["Встречное движение при разном времени старта", "Meeting after staggered starts"],
        level: "Базовый",
        setting: "road",
        values: {"d": "310", "a": "60", "b": "65", "delay": "1"},
        answer: "180",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        s: ["km", "Пройденный путь", "Distance travelled"],
        delay: ["h", "Интервал между стартами", "Departure interval"],
        b: ["km/h", "Вторая скорость", "Second speed"],
      },
      ask: ["km/h", "Скорость первого автомобиля", "Speed of the first car"],
      statement: [
        "Из А выехала первая машина. Через {delay} навстречу ей выехала машина из Б со скоростью {b}. Между городами {d}, а от А до места встречи {s}. {question}",
        "The first car leaves A. After {delay}, a car from B drives towards it at {b}. The cities are {d} apart and the meeting point is {s} from A. {question}",
      ],
      topics: ["math:opposite"],
      derivation: {
        calculations: {
          fromB: ["d-s", "km"],
          secondTime: ["fromB/b", "h"],
          firstTime: ["delay+secondTime", "h"],
          speed: ["s/firstTime", "km/h"],
        },
        answer: "speed",
        steps: [
          [["Путь и время каждой машины", "Distance and time of each car"], [
            "Машины ехали навстречу, поэтому их пути до встречи в сумме дают расстояние между городами. Машина из А выехала на {delay} раньше и ехала до той же встречи.",
            "The two cars drove towards one another, so their distances to the meeting add to the distance between the cities. The car from A left {delay} earlier and drove to the same meeting.",
          ], {
            title: ["Величины движения", "Motion quantities"],
            rowHeading: ["Участник", "Traveller"],
            columns: [["Скорость, км/ч", "Speed, km/h"], ["Путь до встречи, км", "Distance to meeting, km"], ["Длительность движения, ч", "Driving time, h"]],
            rows: [
              {label:["Машина из Б", "Car from B"], values:[["{b!}", "{b!}"], ["{d!} − {s!} = {fromB!}", "{d!} − {s!} = {fromB!}"], ["{fromB!} ÷ {b!} = {secondTime!}", "{fromB!} ÷ {b!} = {secondTime!}"]]},
              {label:["Машина из А", "Car from A"], values:[["?", "?"], ["{s!}", "{s!}"], ["{delay!} + {secondTime!} = {firstTime!}", "{delay!} + {secondTime!} = {firstTime!}"]]},
            ],
            followup: ["К времени машины из Б прибавляем задержку, чтобы получить время машины из А.", "Add the departure delay to the time of the car from B to get the time of the car from A."],
          }],
          [["Скорость машины из А", "Speed of the car from A"], [
            "За это время первая машина проехала {s}. Её скорость равна {s!} ÷ {firstTime!} = {speed}.",
            "The first car covered {s} in that time. Its speed was {s!} ÷ {firstTime!} = {speed}.",
          ]],
        ],
      },
      equations: [
        ["x", "s/(delay+(d-s)/b)", "km/h"],
      ],
      environment: "road",
      unit: "km",
      extent: "d",
      duration: "s/x",
      runs: [
        {"name": ["Автомобиль 1", "Car 1"], "glyph": "car", "start": "0", "stages": [["0", "x"]]},
        {"name": ["Автомобиль 2", "Car 2"], "glyph": "car", "start": "d", "stages": [["delay", "-b"]]},
      ],
    },
    entries: [
      {
        id: "exercise-delayed-meeting-speed-1",
        title: ["Скорость первой машины при встречном движении", "First car’s speed when the cars drive towards one another"],
        category: ["Встречное движение при разном времени старта", "Meeting after staggered starts"],
        level: "Профильный",
        setting: "road",
        values: {"d": "470", "s": "350", "delay": "3", "b": "60"},
        answer: "70",
      },
      {
        id: "exercise-delayed-meeting-speed-2",
        title: ["Вторая машина выехала на два часа позже", "The oncoming car leaves two hours later"],
        category: ["Встречное движение при разном времени старта", "Meeting after staggered starts"],
        level: "Базовый",
        setting: "road",
        values: {"d": "390", "s": "220", "delay": "2", "b": "85"},
        answer: "55",
      },
      {
        id: "exercise-delayed-meeting-speed-3",
        title: ["Вторая машина выехала на три часа позже", "The oncoming car leaves three hours later"],
        category: ["Встречное движение при разном времени старта", "Meeting after staggered starts"],
        level: "Базовый",
        setting: "road",
        values: {"d": "790", "s": "490", "delay": "3", "b": "75"},
        answer: "70",
      },
    ],
  },
  {
    model: {
      givens: {
        gap: ["h", "Разность времени", "Time difference"],
        t: ["min", "Время в пути", "Travel time"],
      },
      ask: ["h", "Время поездки велосипедиста", "Cyclist’s journey time"],
      statement: [
        "Мотоциклист и велосипедист стартуют с разных концов дороги навстречу друг другу. Они встречаются через {t}. Весь путь мотоциклист проезжает на {gap} быстрее. {question}",
        "A motorcyclist and a cyclist start at opposite ends and meet after {t}. The motorcyclist completes the whole road in {gap} less time. {question}",
      ],
      topics: ["math:opposite"],
      equations: [
        ["t/x+t/fastTime", "1", "1"],
        ["x", "gap+fastTime", "h"],
      ],
      environment: "road",
      unit: "km",
      extent: "span",
      duration: "x",
      runs: [
        {"name": ["Мотоциклист", "Motorcyclist"], "glyph": "marker", "start": "0", "stages": [["0", "span/(x-gap)"], ["x-gap", "0"]]},
        {"name": ["Велосипедист 2", "Cyclist 2"], "glyph": "cyclist", "start": "span", "stages": [["0", "-span/x"]]},
      ],
      illustration: {
        fastTime: [["h","Время мотоциклиста","Motorcyclist’s travel time"],"1"],
        span: [["km", "Длина пути для построения", "Illustrative route length"], "60"],
      },
    },
    entries: [
      {
        id: "exercise-cycle-duration",
        title: ["Сколько времени велосипедист был в пути?", "How long was the cyclist on the road?"],
        category: ["Встречное движение при одновременном старте", "Meeting after simultaneous starts"],
        level: "Профильный",
        setting: "road",
        values: {"gap": "3", "t": "48"},
        answer: "4",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        delay: ["min", "Интервал между стартами", "Departure interval"],
        v: ["km/h", "Известная скорость", "Known speed"],
      },
      ask: ["km", "Расстояние до места обгона", "Distance to the overtaking point"],
      statement: [
        "Автомобиль отправился из А в Б, расстояние между ними {d}. Через {delay} из А за ним выехал мотоциклист со скоростью {v}. Догнав автомобиль, он сразу повернул и вернулся в А в момент прибытия автомобиля в Б. {question}",
        "A car sets out from A towards B, {d} away. A motorcyclist follows from A after {delay} at {v}, turns immediately on catching the car, and returns to A as the car reaches B. {question}",
      ],
      topics: ["math:pursuit"],
      equations: [
        ["d*(delay+x/v)", "x*(delay+2*x/v)", "km*h"],
      ],
      environment: "road",
      unit: "km",
      extent: "d",
      duration: "delay+2*x/v",
      runs: [
        {"name": ["Автомобиль 1", "Car 1"], "glyph": "car", "start": "0", "stages": [["0", "x/(delay+x/v)"]]},
        {"name": ["Мотоциклист", "Motorcyclist"], "glyph": "marker", "start": "0", "stages": [["delay", "v"], ["delay+x/v", "-v"]]},
      ],
    },
    entries: [
      {
        id: "exercise-motorcycle-turn",
        title: ["Мотоциклист догоняет автомобиль и поворачивает обратно", "A motorcyclist catches up with a car and turns back"],
        category: ["Движение вдогонку", "Catching up"],
        level: "Профильный",
        setting: "road",
        values: {"d": "150", "delay": "30", "v": "90"},
        answer: "90",
      },
    ],
  },
  {
    model: {
      givens: {
        g: ["km/h", "Разность скоростей", "Speed difference"],
        metres: ["m", "Расстояние между пешеходами", "Separation between walkers"],
      },
      ask: ["min", "Время до указанного расстояния", "Time to the stated separation"],
      statement: [
        "Два пешехода одновременно пошли в одну сторону из одной точки. Первый идёт на {g} быстрее второго. Когда между ними будет {metres}? {question}",
        "Two walkers set off together in the same direction. The first is faster by {g}. When will they be {metres} apart? {question}",
      ],
      topics: ["math:gap"],
      derivation: {
        calculations: {
          perMinute: ["g", "m/min"],
          time: ["metres/perMinute", "min"],
        },
        answer: "time",
        steps: [
          [["Как растёт расстояние", "How the gap grows"], [
            "В начале пешеходы были в одной точке. Переведём разность скоростей: {g} = {perMinute}. За каждую минуту первый проходит на {perMinute!} м больше второго, поэтому на столько же растёт разрыв.",
            "The walkers start together. Convert the speed advantage of {g} to {perMinute}. The first walker gains that much distance every minute.",
          ]],
          [["Время до указанного расстояния", "Time to reach the given gap"], [
            "Чтобы разрыв достиг {metres}, нужно {metres!} ÷ {perMinute!} = {time}.",
            "To build up a gap of {metres} takes {metres!} ÷ {perMinute!} = {time}.",
          ]],
        ],
      },
      equations: [
        ["x", "metres/g", "min"],
      ],
      environment: "road",
      unit: "km",
      extent: "(pace+g)*x",
      duration: "x",
      runs: [
        {"name": ["Первый пешеход", "First walker"], "glyph": "runner", "start": "0", "stages": [["0", "pace+g"]]},
        {"name": ["Второй пешеход", "Second walker"], "glyph": "runner", "start": "0", "stages": [["0", "pace"]]},
      ],
      illustration: {
        pace: [["km/h", "Пробная скорость второго", "Illustrative second speed"], "4"],
      },
    },
    entries: [
      {
        id: "exercise-walking-gap",
        title: ["Когда между пешеходами будет 300 м?", "When will the walkers be 300 m apart?"],
        category: ["Расстояние между участниками", "Distance between travellers"],
        level: "Профильный",
        setting: "road",
        values: {"g": "1.5", "metres": "300"},
        answer: "12",
      },
    ],
  },
  {
    model: {
      illustration: {lead:[["km/h","Превышение скорости первого","Speed advantage over the first"],"10"]},
      givens: {
        a: ["km/h", "Первая скорость", "First speed"],
        b: ["km/h", "Вторая скорость", "Second speed"],
        h: ["h", "Первый интервал", "First interval"],
        j: ["h", "Второй интервал", "Second interval"],
        k: ["min", "Третий интервал", "Third interval"],
      },
      ask: ["km/h", "Скорость третьего велосипедиста", "Speed of the third cyclist"],
      statement: [
        "Первый велосипедист стартовал со скоростью {a}. Через {h} за ним выехал второй со скоростью {b}. Ещё через {j} из того же места выехал третий. Он обогнал второго, а спустя {k} — первого. {question}",
        "A cyclist sets off at {a}. A second follows {h} later at {b}, and a third leaves the same point another {j} later. The third passes the second, then passes the first {k} later. {question}",
      ],
      topics: ["math:pursuit"],
      equations: [
        ["a*(h+j)/(x-a)-b*j/(x-b)", "k", "h"],
        ["x", "a+lead", "km/h"],
      ],
      environment: "road",
      unit: "km",
      extent: "x*a*(h+j)/(x-a)",
      duration: "h+j+a*(h+j)/(x-a)",
      runs: [
        {"name": ["Велосипедист 1", "Cyclist 1"], "glyph": "cyclist", "start": "0", "stages": [["0", "a"]]},
        {"name": ["Велосипедист 2", "Cyclist 2"], "glyph": "cyclist", "start": "0", "stages": [["h", "b"]]},
        {"name": ["Велосипедист 3", "Cyclist 3"], "glyph": "cyclist", "start": "0", "stages": [["h+j", "x"]]},
      ],

    },
    entries: [
      {
        id: "exercise-three-cyclists",
        title: ["Третий велосипедист догоняет первых двух", "The third cyclist catches up with the first two"],
        category: ["Движение вдогонку", "Catching up"],
        level: "Профильный",
        setting: "road",
        values: {"a": "15", "b": "10", "h": "1", "j": "1", "k": "140"},
        answer: "25",
      },
    ],
  },
  {
    model: {
      givens: {
        a: ["km/h", "Первая скорость", "First speed"],
        b: ["km/h", "Вторая скорость", "Second speed"],
      },
      ask: ["km/h", "Средняя скорость за весь путь", "Average speed over the whole trip"],
      statement: [
        "Половину времени автомобиль ехал со скоростью {a}, остальное время — со скоростью {b}. {question}",
        "A car spends half its travel time at {a} and the other half at {b}. {question}",
      ],
      topics: ["math:average"],
      derivation: {
        calculations: {
          speed: ["(a+b)/2", "km/h"],
        },
        answer: "speed",
        steps: [
          [["Путь за две равные половины", "Distance over equal periods"], [
            "Пусть каждая половина поездки длилась t часов. Путь на каждом участке равен его скорости, умноженной на t.",
            "Let each half of the trip last t hours. On each leg, multiply its speed by t to find the distance.",
          ], averageTripModel([
            ["{a!}", "{a!}·t", "t"], ["{b!}", "{b!}·t", "t"],
          ], ["{a!}·t + {b!}·t", "2t"])],
          [["Средняя скорость", "Average speed"], [
            "Делим весь путь на всё время. Общий множитель t сокращается, и остаётся ({a!} + {b!}) ÷ 2 = {speed}.",
            "Divide total distance by total time. The common factor t cancels, giving ({a!} + {b!}) ÷ 2 = {speed}.",
          ]],
        ],
      },
      equations: [
        ["x", "(a+b)/2", "km/h"],
      ],
      environment: "road",
      unit: "km",
      extent: "elapsed*x",
      duration: "elapsed",
      runs: [
        {"name": ["Автомобиль 1", "Car 1"], "glyph": "car", "start": "0", "stages": [["0", "a"], ["elapsed/2", "b"]]},
      ],
      illustration: {
        elapsed: [["h", "Время для построения", "Illustrative duration"], "2"],
      },
    },
    entries: [
      {
        id: "exercise-equal-driving-times",
        title: ["Средняя скорость на двух этапах одинаковой длительности", "Average speed over two stages of equal duration"],
        category: ["Средняя скорость по времени движения", "Average speed from travel times"],
        level: "Профильный",
        setting: "road",
        values: {"a": "74", "b": "66"},
        answer: "70",
      },
    ],
  },
  {
    model: {
      givens: {
        a: ["km/h", "Первая скорость", "First speed"],
        b: ["km/h", "Вторая скорость", "Second speed"],
        c: ["km/h", "Третья скорость", "Third speed"],
      },
      ask: ["km/h", "Средняя скорость за весь путь", "Average speed over the whole trip"],
      statement: [
        "Дорога состоит из трёх равных частей. Автомобиль проходит их со скоростями {a}, {b} и {c} по порядку. {question}",
        "A car travels three equal sections of road at {a}, {b} and {c}, in that order. {question}",
      ],
      topics: ["math:average"],
      equations: [
        ["3/x", "1/a+1/b+1/c", "h/km"],
      ],
      environment: "road",
      unit: "km",
      extent: "span",
      duration: "span/x",
      runs: [
        {"name": ["Автомобиль 1", "Car 1"], "glyph": "car", "start": "0", "stages": [["0", "a"], ["span/(3*a)", "b"], ["span/(3*a)+span/(3*b)", "c"]]},
      ],
      illustration: {
        span: [["km", "Длина пути для построения", "Illustrative route length"], "60"],
      },
    },
    entries: [
      {
        id: "exercise-equal-road-sections-1",
        title: ["Средняя скорость на трёх равных участках", "Average speed over three equal distances"],
        category: ["Средняя скорость по длинам участков", "Average speed from segment lengths"],
        level: "Профильный",
        setting: "road",
        values: {"a": "60", "b": "120", "c": "110"},
        answer: "88",
      },
      {
        id: "exercise-equal-road-sections-2",
        title: ["Средняя скорость на трёх отрезках трассы", "Average speed over three equal stretches of road"],
        category: ["Средняя скорость по длинам участков", "Average speed from segment lengths"],
        level: "Базовый",
        setting: "road",
        values: {"a": "60", "b": "100", "c": "30"},
        answer: "50",
      },
    ],
  },
  {
    model: {
      givens: {
        a: ["km/h", "Первая скорость", "First speed"],
        h: ["h", "Первый интервал", "First interval"],
        b: ["km/h", "Вторая скорость", "Second speed"],
        j: ["h", "Второй интервал", "Second interval"],
        c: ["km/h", "Третья скорость", "Third speed"],
        k: ["h", "Третий интервал", "Third interval"],
      },
      ask: ["km/h", "Средняя скорость за весь путь", "Average speed over the whole trip"],
      statement: [
        "Автомобиль ехал {h} со скоростью {a}, следующие {j} — со скоростью {b}, а последние {k} — со скоростью {c}. {question}",
        "A car drives at {a} for {h}, at {b} for {j}, then at {c} for {k}. {question}",
      ],
      topics: ["math:average"],
      derivation: {
        calculations: {
          first: ["a*h", "km"],
          second: ["b*j", "km"],
          third: ["c*k", "km"],
          distance: ["first+second+third", "km"],
          time: ["h+j+k", "h"],
          speed: ["distance/time", "km/h"],
        },
        answer: "speed",
        steps: [
          [["Путь на каждом этапе", "Distance on each stage"], [
            "Умножаем скорость каждого этапа на его длительность.",
            "Multiply each stage’s speed by its duration.",
          ], averageTripModel([
            ["{a!}", "{a!} × {h!} = {first!}", "{h!}"],
            ["{b!}", "{b!} × {j!} = {second!}", "{j!}"],
            ["{c!}", "{c!} × {k!} = {third!}", "{k!}"],
          ], ["{distance!}", "{time!}"])],
          [["Весь путь и всё время", "Total distance and time"], [
            "Складываем пути: {first!} + {second!} + {third!} = {distance}. Складываем длительности: {h!} + {j!} + {k!} = {time}.",
            "Add the distances to get {first!} + {second!} + {third!} = {distance}. Add the durations to get {h!} + {j!} + {k!} = {time}.",
          ]],
          [["Средняя скорость", "Average speed"], [
            "Делим весь путь на всё время: {distance!} ÷ {time!} = {speed}.",
            "Divide total distance by total time: {distance!} ÷ {time!} = {speed}.",
          ]],
        ],
      },
      equations: [
        ["x", "(a*h+b*j+c*k)/(h+j+k)", "km/h"],
      ],
      environment: "road",
      unit: "km",
      extent: "x*(h+j+k)",
      duration: "h+j+k",
      runs: [
        {"name": ["Автомобиль 1", "Car 1"], "glyph": "car", "start": "0", "stages": [["0", "a"], ["h", "b"], ["h+j", "c"]]},
      ],
    },
    entries: [
      {
        id: "exercise-timed-road-sections-1",
        title: ["Средняя скорость, если известно время каждого этапа", "Average speed when the duration of each stage is known"],
        category: ["Средняя скорость по времени движения", "Average speed from travel times"],
        level: "Профильный",
        setting: "road",
        values: {"a": "50", "h": "2", "b": "100", "j": "1", "c": "75", "k": "2"},
        answer: "70",
      },
      {
        id: "exercise-timed-road-sections-2",
        title: ["Средняя скорость на трёх этапах разной длительности", "Average speed over three stages of different durations"],
        category: ["Средняя скорость по времени движения", "Average speed from travel times"],
        level: "Базовый",
        setting: "road",
        values: {"a": "115", "h": "1", "b": "45", "j": "3", "c": "40", "k": "2"},
        answer: "55",
      },
      {
        id: "exercise-timed-road-sections-3",
        title: ["Средняя скорость, если известны время и скорость на каждом этапе", "Average speed from the time and speed on each stage"],
        category: ["Средняя скорость по времени движения", "Average speed from travel times"],
        level: "Базовый",
        setting: "road",
        values: {"a": "100", "h": "3", "b": "55", "j": "2", "c": "50", "k": "3"},
        answer: "70",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        a: ["km/h", "Первая скорость", "First speed"],
        e: ["km", "Второй участок", "Second distance"],
        b: ["km/h", "Вторая скорость", "Second speed"],
        f: ["km", "Третий участок", "Third distance"],
        c: ["km/h", "Третья скорость", "Third speed"],
      },
      ask: ["km/h", "Средняя скорость за весь путь", "Average speed over the whole trip"],
      statement: [
        "Автомобиль прошёл {d} со скоростью {a}, ещё {e} со скоростью {b} и последние {f} со скоростью {c}. {question}",
        "A car covers {d} at {a}, then {e} at {b}, and the final {f} at {c}. {question}",
      ],
      topics: ["math:average"],
      derivation: {
        calculations: {
          first: ["d/a", "h"],
          second: ["e/b", "h"],
          third: ["f/c", "h"],
          distance: ["d+e+f", "km"],
          time: ["first+second+third", "h"],
          speed: ["distance/time", "km/h"],
        },
        answer: "speed",
        steps: [
          [["Время на каждом участке", "Time on each section"], [
            "Делим длину каждого участка на его скорость.",
            "Divide each section’s length by its speed.",
          ], averageTripModel([
            ["{a!}", "{d!}", "{d!} ÷ {a!} = {first!}"],
            ["{b!}", "{e!}", "{e!} ÷ {b!} = {second!}"],
            ["{c!}", "{f!}", "{f!} ÷ {c!} = {third!}"],
          ], ["{distance!}", "{time!}"])],
          [["Средняя скорость", "Average speed"], [
            "За всё время {first!} + {second!} + {third!} = {time} машина прошла {d!} + {e!} + {f!} = {distance}. Делим весь путь на всё время: {distance!} ÷ {time!} = {speed}.",
            "Over {first!} + {second!} + {third!} = {time}, the car covered {d!} + {e!} + {f!} = {distance}. Divide total distance by total time: {distance!} ÷ {time!} = {speed}.",
          ]],
        ],
      },
      equations: [
        ["x", "(d+e+f)/(d/a+e/b+f/c)", "km/h"],
      ],
      environment: "road",
      unit: "km",
      extent: "d+e+f",
      duration: "(d+e+f)/x",
      runs: [
        {"name": ["Автомобиль 1", "Car 1"], "glyph": "car", "start": "0", "stages": [["0", "a"], ["d/a", "b"], ["d/a+e/b", "c"]]},
      ],
    },
    entries: [
      {
        id: "exercise-unequal-road-sections",
        title: ["Средняя скорость на трёх участках разной длины", "Average speed over three sections of different lengths"],
        category: ["Средняя скорость по длинам участков", "Average speed from segment lengths"],
        level: "Профильный",
        setting: "road",
        values: {"d": "190", "a": "50", "e": "180", "b": "90", "f": "170", "c": "100"},
        answer: "72",
      },
    ],
  },
  {
    model: {
      givens: {
        v: ["km/h", "Известная скорость", "Known speed"],
        sec: ["s", "Время проезда", "Passing time"],
      },
      ask: ["m", "Длина поезда", "Train length"],
      statement: [
        "Поезд со скоростью {v} полностью проходит мимо столба за {sec}. {question}",
        "A train passes a pole in {sec} at {v}. {question}",
      ],
      topics: ["math:passage"],
      equations: [
        ["x", "v*sec", "m"],
      ],
      environment: "rail",
      unit: "m",
      extent: "x+v*sec",
      duration: "sec",
      landmarks: [{id:"pole", name:["Столб", "Pole"], at:"x", appearance:"sign"}],
      runs: [
        {"name": ["Поезд 1", "Train 1"], "glyph": "train", "start": "x", "stages": [["0", "v"]], "length": "x"},
      ],
    },
    entries: [
      {
        id: "exercise-train-pole",
        title: ["Как узнать длину поезда по времени проезда мимо столба?", "Train length from the time it takes to pass a pole"],
        category: ["Поезд проезжает мимо объекта", "A train passes an object"],
        level: "Профильный",
        setting: "rail",
        values: {"v": "80", "sec": "36"},
        answer: "800",
      },
    ],
  },
  {
    model: {
      givens: {
        v: ["km/h", "Известная скорость", "Known speed"],
        sec: ["s", "Время проезда", "Passing time"],
        length: ["m", "Длина объекта", "Object length"],
      },
      ask: ["m", "Длина поезда", "Train length"],
      statement: [
        "Поезд движется со скоростью {v}. От входа его головы в лесополосу длиной {length} до выхода хвоста проходит {sec}. {question}",
        "A train travels at {v}. It takes {sec} from its nose entering a wooded stretch of length {length} until its tail leaves. {question}",
      ],
      topics: ["math:passage"],
      equations: [
        ["x", "v*sec-length", "m"],
      ],
      environment: "rail",
      unit: "m",
      extent: "x+v*sec",
      duration: "sec",
      landmarks: [
        {id:"wood-entry", name:["Начало лесополосы", "Start of wooded stretch"], at:"x", appearance:"sign"},
        {id:"wood-exit", name:["Конец лесополосы", "End of wooded stretch"], at:"x+length", appearance:"sign"},
      ],
      runs: [
        {"name": ["Поезд 1", "Train 1"], "glyph": "train", "start": "x", "stages": [["0", "v"]], "length": "x"},
      ],
    },
    entries: [
      {
        id: "exercise-train-wood",
        title: ["Поезд проезжает вдоль лесополосы", "A train passes a strip of trees"],
        category: ["Поезд проезжает мимо объекта", "A train passes an object"],
        level: "Профильный",
        setting: "rail",
        values: {"v": "60", "sec": "60", "length": "400"},
        answer: "600",
      },
    ],
  },
  {
    model: {
      givens: {
        a: ["km/h", "Первая скорость", "First speed"],
        b: ["km/h", "Вторая скорость", "Second speed"],
        sec: ["s", "Время проезда", "Passing time"],
        length: ["m", "Длина второго поезда", "Length of the second train"],
      },
      ask: ["m", "Длина первого поезда", "Length of the first train"],
      statement: [
        "Два поезда движутся в одну сторону со скоростями {a} и {b}. Второй имеет длину {length}. Первый целиком проходит мимо второго за {sec}. {question}",
        "Two trains move in the same direction at {a} and {b}. The second is {length} long. The first takes {sec} to pass it completely. {question}",
      ],
      topics: ["math:passage"],
      equations: [
        ["x", "(a-b)*sec-length", "m"],
      ],
      environment: "rail",
      unit: "m",
      extent: "x+a*sec",
      duration: "sec",
      runs: [
        {"name": ["Поезд 1", "Train 1"], "glyph": "train", "start": "x", "stages": [["0", "a"]], "length": "x"},
        {"name": ["Поезд 2", "Train 2"], "glyph": "train", "start": "x+length", "stages": [["0", "b"]], "length": "length"},
      ],
    },
    entries: [
      {
        id: "exercise-train-overtake",
        title: ["Пассажирский поезд обгоняет другой поезд", "A passenger train overtakes another train"],
        category: ["Разъезд и обгон с учётом длины", "Passing and overtaking with lengths"],
        level: "Профильный",
        setting: "rail",
        values: {"a": "90", "b": "30", "sec": "60", "length": "600"},
        answer: "400",
      },
    ],
  },
  {
    model: {
      givens: {
        a: ["km/h", "Первая скорость", "First speed"],
        b: ["km/h", "Вторая скорость", "Second speed"],
        sec: ["s", "Время проезда", "Passing time"],
        length: ["m", "Длина второго поезда", "Length of the second train"],
      },
      ask: ["m", "Длина первого поезда", "Length of the first train"],
      statement: [
        "Два поезда движутся навстречу друг другу со скоростями {a} и {b}. Второй имеет длину {length}. От встречи передних концов до разъезда хвостов проходит {sec}. {question}",
        "Two oncoming trains travel at {a} and {b}. The second is {length} long. From the meeting of their noses to the passing of their tails takes {sec}. {question}",
      ],
      topics: ["math:passage"],
      equations: [
        ["x", "(a+b)*sec-length", "m"],
      ],
      environment: "rail",
      unit: "m",
      extent: "x+length",
      duration: "sec",
      runs: [
        {"name": ["Поезд 1", "Train 1"], "glyph": "train", "start": "x", "stages": [["0", "a"]], "length": "x"},
        {"name": ["Поезд 2", "Train 2"], "glyph": "train", "start": "x+length", "stages": [["0", "-b"]], "length": "length"},
      ],
    },
    entries: [
      {
        id: "exercise-train-crossing",
        title: ["Два поезда разъезжаются на встречных путях", "Two trains pass in opposite directions"],
        category: ["Разъезд и обгон с учётом длины", "Passing and overtaking with lengths"],
        level: "Профильный",
        setting: "rail",
        values: {"a": "65", "b": "35", "sec": "36", "length": "700"},
        answer: "300",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        a: ["km/h", "Первая скорость", "First speed"],
        b: ["km/h", "Вторая скорость", "Second speed"],
      },
      ask: ["km", "Расстояние от дома до места встречи", "Distance from home to the meeting point"],
      statement: [
        "Два пешехода идут от дома до опушки, до которой {d}. Их скорости {a} и {b}. Второй доходит до опушки и сразу идёт назад с прежней скоростью. {question}",
        "Two walkers leave home for the edge of the woods, {d} away, at {a} and {b}. The second turns at the woods and walks back at the same speed. {question}",
      ],
      topics: ["math:opposite", "math:stages"],
      derivation: {
        calculations: {
          gain: ["b-a", "km/h"],
          doubled: ["2*d", "km"],
          speedSum: ["a+b", "km/h"],
          time: ["doubled/speedSum", "h"],
          distance: ["a*time", "km"],
        },
        answer: "distance",
        positive: ["gain"],
        steps: [
          [["Сумма путей", "The two distances add up"], [
            "Пусть s — расстояние от дома до встречи в километрах. Второй прошёл до опушки {d}, затем вернулся к месту встречи. На обратном отрезке он прошёл {d!} − s км.",
            "Let s be the distance from home to the meeting in kilometres. The second walker travelled {d} to the woods and then walked back to the meeting point. That return segment is {d!} − s km.",
          ], {
            title: ["Движение до встречи", "Travel before the meeting"],
            rowHeading: ["Пешеход", "Walker"],
            columns: [["Скорость, км/ч", "Speed, km/h"], ["Путь до встречи, км", "Distance to meeting, km"]],
            rows: [
              {label:["Первый", "First"], values:[["{a!}", "{a!}"], ["s", "s"]]},
              {label:["Второй", "Second"], values:[["{b!}", "{b!}"], ["{d!} + ({d!} − s)", "{d!} + ({d!} − s)"]]},
              {label:["Оба", "Both"], values:[["{a!} + {b!} = {speedSum!}", "{a!} + {b!} = {speedSum!}"], ["2 × {d!} = {doubled!}", "2 × {d!} = {doubled!}"]], total: true},
            ],
            followup: ["Сумма путей равна двум длинам тропы. В сумме s сокращается.", "Their distances add up to twice the trail length, with s cancelling in the sum."],
          }],
          [["Общее время от старта", "Time since both left"], [
            "Оба шли одинаковое время с момента одновременного старта. За час они вместе проходят {speedSum}, поэтому встречаются через {doubled!} ÷ {speedSum!} = {time}.",
            "Both walked for the same time after setting off together. They cover {speedSum} between them per hour, so they meet after {doubled!} ÷ {speedSum!} = {time}.",
          ]],
          [["Расстояние от дома", "Distance from home"], [
            "Путь первого равен расстоянию от дома до встречи: {a!} × {time!} = {distance}.",
            "The first walker’s distance gives the meeting point’s distance from home: {a!} × {time!} = {distance}.",
          ]],
        ],
      },
      equations: [
        ["x", "2*d*a/(a+b)", "km"],
      ],
      environment: "road",
      unit: "km",
      extent: "d",
      duration: "x/a",
      runs: [
        {"name": ["Первый пешеход", "First walker"], "glyph": "runner", "start": "0", "stages": [["0", "a"]]},
        {"name": ["Второй пешеход", "Second walker"], "glyph": "runner", "start": "0", "stages": [["0", "b"], ["d/b", "-b"]]},
      ],
    },
    entries: [
      {
        id: "exercise-walk-to-woods-1",
        title: ["Встреча на обратном пути", "Meeting on the way back"],
        category: ["Движение с разворотом", "Turning back along the same route"],
        level: "Профильный",
        setting: "road",
        values: {"d": "4.4", "a": "2.5", "b": "3"},
        answer: "4",
      },
      {
        id: "exercise-walk-to-woods-2",
        title: ["Пешеходы встречаются после разворота у опушки", "Walkers meet after one turns back at the edge of the woods"],
        category: ["Движение с разворотом", "Turning back along the same route"],
        level: "Базовый",
        setting: "road",
        values: {"d": "3.5", "a": "2.7", "b": "3.6"},
        answer: "3",
      },
      {
        id: "exercise-walk-to-woods-3",
        title: ["Встреча на тропе длиной 1,1 км", "Where do the hikers meet on the trail to the woods?"],
        category: ["Движение с разворотом", "Turning back along the same route"],
        level: "Базовый",
        setting: "road",
        values: {"d": "1.1", "a": "3.5", "b": "4.2"},
        answer: "1",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        t: ["h", "Время в пути", "Travel time"],
        h: ["h", "Первый интервал", "First interval"],
        g: ["km/h", "Разность скоростей", "Speed difference"],
      },
      ask: ["km/h", "Скорость туриста на спуске", "Downhill walking speed"],
      statement: [
        "Маршрут туриста длиной {d} состоит из подъёма и спуска. Из общих {t} на спуск пришлось {h}. Вниз турист шёл на {g} быстрее, чем вверх. {question}",
        "A hiker covers {d} uphill and downhill in {t}, spending {h} downhill. Downhill speed exceeds uphill speed by {g}. {question}",
      ],
      topics: ["math:stages"],
      equations: [
        ["d", "(t-h)*(x-g)+h*x", "km"],
      ],
      environment: "road",
      unit: "km",
      extent: "d",
      duration: "t",
      runs: [
        {"name": ["Турист", "Hiker"], "glyph": "runner", "start": "0", "stages": [["0", "x-g"], ["t-h", "x"]]},
      ],
    },
    entries: [
      {
        id: "exercise-hillside-1",
        title: ["Скорость туриста на спуске", "The hiker’s downhill speed"],
        category: ["Движение на подъёме и спуске", "Uphill and downhill motion"],
        level: "Профильный",
        setting: "road",
        values: {"d": "8", "t": "5", "h": "1", "g": "3"},
        answer: "4",
      },
      {
        id: "exercise-hillside-2",
        title: ["Спуск на пути длиной 17 км", "Downhill speed on a 17 km hike"],
        category: ["Движение на подъёме и спуске", "Uphill and downhill motion"],
        level: "Базовый",
        setting: "road",
        values: {"d": "17", "t": "11", "h": "3", "g": "2"},
        answer: "3",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        v: ["km/h", "Известная скорость", "Known speed"],
        e: ["km", "Второй участок", "Second distance"],
        p: ["min", "Остановка", "Stop duration"],
      },
      ask: ["km/h", "Скорость в движении на втором маршруте", "Driving speed on the second route"],
      statement: [
        "Автомобиль проходит {d} со скоростью {v}. Мотоциклист в то же время отправляется по другой дороге длиной {e} к тому же финишу. Он делает остановку на {p} и прибывает одновременно с автомобилем. {question}",
        "A car covers {d} at {v}. A motorcyclist starts at the same time on a different road of length {e}, stops for {p}, and arrives together with the car. {question}",
      ],
      topics: ["math:route"],
      derivation: stopBeforeArrival,
      equations: [
        ["x", "e/(d/v-p)", "km/h"],
      ],
      environment: "road",
      unit: "km",
      extent: "d+e",
      duration: "d/v",
      runs: [
        {"name": ["Автомобиль 1", "Car 1"], "glyph": "car", "start": "0", "stages": [["0", "v"]], "separate": true},
        {"name": ["Второй маршрут", "Second route"], "glyph": "marker", "start": "0", "stages": [["0", "x"], ["e*fraction/x", "0"], ["e*fraction/x+p", "x"]], "separate": true},
      ],
      illustration: {
        fraction: [["1", "Место остановки в долях пути", "Illustrative stop fraction"], "1/2"],
      },
    },
    entries: [
      {
        id: "exercise-motorcycle-stop",
        title: ["К одному пункту по разным дорогам", "Two roads to one destination"],
        category: ["Одновременное прибытие", "Arriving together"],
        level: "Профильный",
        setting: "road",
        values: {"d": "275", "v": "75", "e": "255", "p": "50"},
        answer: "90",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        v: ["km/h", "Известная скорость", "Known speed"],
        e: ["km", "Второй участок", "Second distance"],
        p: ["min", "Остановка", "Stop duration"],
      },
      ask: ["km/h", "Скорость в движении на втором маршруте", "Driving speed on the second route"],
      statement: [
        "В момент звонка Алексею остаётся {d} до города, а Ивану — {e}. Алексей едет со скоростью {v}. Ивану предстоит остановка на {p}. Они хотят приехать одновременно. {question}",
        "At the time of a call, Alex has {d} left to town and Ivan has {e}. Alex drives at {v}. Ivan must stop for {p}. They want to arrive together. {question}",
      ],
      topics: ["math:route"],
      derivation: stopBeforeArrival,
      equations: [
        ["x", "e/(d/v-p)", "km/h"],
      ],
      environment: "road",
      unit: "km",
      extent: "d+e",
      duration: "d/v",
      runs: [
        {"name": ["Автомобиль 1", "Car 1"], "glyph": "car", "start": "0", "stages": [["0", "v"]], "separate": true},
        {"name": ["Второй маршрут", "Second route"], "glyph": "marker", "start": "0", "stages": [["0", "x"], ["e*fraction/x", "0"], ["e*fraction/x+p", "x"]], "separate": true},
      ],
      illustration: {
        fraction: [["1", "Место остановки в долях пути", "Illustrative stop fraction"], "1/2"],
      },
    },
    entries: [
      {
        id: "exercise-meeting-appointment",
        title: ["Остановка в пути и одновременное прибытие", "A stop on the way and a simultaneous arrival"],
        category: ["Одновременное прибытие", "Arriving together"],
        level: "Профильный",
        setting: "road",
        values: {"d": "168", "v": "72", "e": "165", "p": "30"},
        answer: "90",
      },
    ],
  },
  {
    model: {
      givens: {
        a: ["km/h", "Первая скорость", "First speed"],
        b: ["km/h", "Вторая скорость", "Second speed"],
        mins: ["min", "Интервал времени", "Time interval"],
      },
      ask: ["km", "Расстояние между машинами", "Distance between the cars"],
      statement: [
        "Одна машина обгоняет другую. С момента обгона они продолжают движение со скоростями {a} и {b} в одну сторону. Каково расстояние между ними спустя {mins}? {question}",
        "After an overtake, two cars continue in the same direction at {a} and {b}. How far apart are they after {mins}? {question}",
      ],
      topics: ["math:gap"],
      derivation: {
        calculations: {
          opening: ["a-b", "km/h"],
          elapsed: ["mins", "h"],
          separation: ["opening*elapsed", "km"],
        },
        answer: "separation",
        steps: [
          [["Скорость удаления", "Rate at which the gap grows"], [
            "В момент обгона машины поравнялись. После обгона они едут в одну сторону, и разрыв растёт со скоростью {a!} − {b!} = {opening}.",
            "The cars are side by side at the start of the interval. As they continue in the same direction the gap grows at {a!} − {b!} = {opening}.",
          ]],
          [["Расстояние между машинами", "Distance between the cars"], [
            "Переводим {mins} в часы: {elapsed}. За это время разрыв увеличился с нуля до {opening!} × {elapsed!} = {separation}.",
            "Convert {mins} to hours to get {elapsed}. In that time the gap grew from zero to {opening!} × {elapsed!} = {separation}.",
          ]],
        ],
      },
      equations: [
        ["x", "(a-b)*mins", "km"],
      ],
      environment: "road",
      unit: "km",
      extent: "a*mins",
      duration: "mins",
      runs: [
        {"name": ["Автомобиль 1", "Car 1"], "glyph": "car", "start": "0", "stages": [["0", "a"]]},
        {"name": ["Автомобиль 2", "Car 2"], "glyph": "car", "start": "0", "stages": [["0", "b"]]},
      ],
    },
    entries: [
      {
        id: "exercise-cars-after-passing",
        title: ["Расстояние между машинами после обгона", "Distance between two cars after one overtakes the other"],
        category: ["Расстояние между участниками", "Distance between travellers"],
        level: "Профильный",
        setting: "road",
        values: {"a": "70", "b": "40", "mins": "15"},
        answer: "7.5",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        delay: ["h", "Интервал между стартами", "Departure interval"],
        g: ["km/h", "Разность скоростей", "Speed difference"],
      },
      ask: ["km/h", "Скорость второго поезда", "Speed of the second train"],
      statement: [
        "Поезда отправились навстречу друг другу из городов в {d} друг от друга. Второй вышел позже на {delay} и движется быстрее первого на {g}. Они встретились на середине пути. {question}",
        "Trains start from opposite ends of a route of length {d}. The second leaves {delay} later and travels faster by {g}. They meet halfway. {question}",
      ],
      topics: ["math:opposite"],
      equations: [
        ["d/(2*(x-g))-d/(2*x)", "delay", "h"],
      ],
      environment: "rail",
      unit: "km",
      extent: "d",
      duration: "d/(2*(x-g))",
      runs: [
        {"name": ["Поезд 1", "Train 1"], "glyph": "train", "start": "0", "stages": [["0", "x-g"]]},
        {"name": ["Поезд 2", "Train 2"], "glyph": "train", "start": "d", "stages": [["delay", "-x"]]},
      ],
    },
    entries: [
      {
        id: "exercise-midpoint-trains",
        title: ["Встреча поездов на середине пути", "A later train meets the first halfway"],
        category: ["Встречное движение при разном времени старта", "Meeting after staggered starts"],
        level: "Профильный",
        setting: "rail",
        values: {"d": "720", "delay": "1", "g": "4"},
        answer: "40",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        g: ["km/h", "Разность скоростей", "Speed difference"],
      },
      ask: ["min", "Время до первой встречи", "Time until the first meeting"],
      statement: [
        "Мотоциклисты отправились одновременно из диаметрально противоположных точек кольца длиной {d}. Они едут в одну сторону, разность скоростей {g}. {question}",
        "Motorcyclists start together at opposite points on a {d} circuit, going in the same direction with a speed difference of {g}. {question}",
      ],
      topics: ["math:cycle", "math:pursuit"],
      equations: [
        ["x", "d/(2*g)", "min"],
      ],
      derivation: {
        calculations: {
          gap: ["d/2", "km"],
          waitHours: ["gap/g", "h"],
          waitMinutes: ["waitHours", "min"],
        },
        answer: "waitMinutes",
        steps: [
          [
            ["Начальный промежуток", "Starting gap"],
            [
              "Возьмём старт более быстрого за ноль и обозначим скорость второго через v. Точки старта противоположны, поэтому начальный отрыв равен половине круга: {d} ÷ 2 = {gap}.",
              "Take the faster rider’s starting point as zero and let v be the second rider’s speed. The riders start at opposite points, so the starting gap is half a lap: {d} ÷ 2 = {gap}.",
            ],
            {
              title: ["Движение мотоциклистов по кругу", "Motorcyclists on the circular track"],
              rowHeading: ["Участник", "Rider"],
              columns: [["Стартовая отметка, км", "Starting position, km"], ["Скорость, км/ч", "Speed, km/h"]],
              rows: [
                {label: ["Более быстрый", "Faster rider"], values: [["0", "0"], ["v + {g!}", "v + {g!}"]]},
                {label: ["Второй", "Second rider"], values: [["{gap!}", "{gap!}"], ["v", "v"]]},
              ],
              followup: ["В разности скоростей v сокращается: (v + {g!}) − v = {g}.", "In the speed difference, v cancels: (v + {g!}) − v = {g}."],
            },
          ],
          [
            ["Время до встречи", "Time to catch up"],
            [
              "Промежуток уменьшается со скоростью {g}. Делим {gap} на {g} и получаем {waitHours}, или {waitMinutes}.",
              "The faster rider closes the gap at {g}. Dividing {gap} by {g} gives {waitHours}, or {waitMinutes}.",
            ],
          ],
        ],
      },
      environment: "ring",
      unit: "km",
      extent: "d",
      duration: "x",
      runs: [
        {"name": ["Первый мотоциклист", "First motorcyclist"], "glyph": "marker", "start": "0", "stages": [["0", "pace+g"]]},
        {"name": ["Второй мотоциклист", "Second motorcyclist"], "glyph": "marker", "start": "d/2", "stages": [["0", "pace"]]},
      ],
      illustration: {
        pace: [["km/h", "Пробная скорость второго", "Illustrative second speed"], "42"],
      },
    },
    entries: [
      {
        id: "exercise-relative-lap",
        title: ["Когда мотоциклисты поравняются на кольцевой трассе?", "When do the motorcyclists draw level on the circular track?"],
        category: ["Движение вдогонку по кругу", "Catching up on a circular track"],
        level: "Профильный",
        setting: "ring",
        values: {"d": "14", "g": "21"},
        answer: "20",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        a: ["km/h", "Первая скорость", "First speed"],
        mins: ["min", "Интервал времени", "Time interval"],
      },
      ask: ["km/h", "Скорость второй машины", "Speed of the second car"],
      statement: [
        "Две машины стартовали из одной точки кольца длиной {d} в одном направлении. Первая едет со скоростью {a} и за {mins} выигрывает у второй ровно круг. {question}",
        "Two cars start together from one point on a {d} circuit in the same direction. The first drives at {a} and gains one lap in {mins}. {question}",
      ],
      topics: ["math:cycle", "math:pursuit"],
      equations: [
        ["x", "a-d/mins", "km/h"],
      ],
      derivation: {
        calculations: {
          elapsedHours: ["mins", "h"],
          difference: ["d/elapsedHours", "km/h"],
          secondSpeed: ["a-difference", "km/h"],
        },
        answer: "secondSpeed",
        steps: [
          [
            ["Разность скоростей", "Find the speed difference"],
            [
              "За {mins}, или {elapsedHours}, первая машина проехала на один круг больше второй. Значит, разность скоростей равна {d} ÷ {elapsedHours} = {difference}.",
              "In {mins}, or {elapsedHours}, the first car covers one more lap than the second. The speed difference is {d} ÷ {elapsedHours} = {difference}.",
            ],
          ],
          [
            ["Скорость второй машины", "Find the second car’s speed"],
            [
              "Первая машина быстрее. Искомую скорость второй машины найдём по скорости первой и разности скоростей.",
              "The first car is faster. Use its speed and the difference to find the second car’s speed.",
            ],
            {
              title: ["Скорости при обгоне на круг", "Speeds when one car gains a lap"],
              rowHeading: ["Участник", "Racer"],
              columns: [["Скорость, км/ч", "Speed, km/h"]],
              rows: [
                {label: ["Первая машина", "First car"], values: [["{a!}", "{a!}"]]},
                {label: ["Вторая машина", "Second car"], values: [["{a!} − {difference!}", "{a!} − {difference!}"]]},
              ],
              followup: ["Скорость второй машины равна {a} − {difference} = {secondSpeed}.", "The second car travels at {a} − {difference} = {secondSpeed}."],
            },
          ],
        ],
      },
      environment: "ring",
      unit: "km",
      extent: "d",
      duration: "mins",
      runs: [
        {"name": ["Автомобиль 1", "Car 1"], "glyph": "car", "start": "0", "stages": [["0", "a"]]},
        {"name": ["Автомобиль 2", "Car 2"], "glyph": "car", "start": "0", "stages": [["0", "x"]]},
      ],
    },
    entries: [
      {
        id: "exercise-lap-speed-1",
        title: ["Скорость второй машины при обгоне на круг", "Speed of the second car when one gains a lap"],
        category: ["Движение вдогонку по кругу", "Catching up on a circular track"],
        level: "Профильный",
        setting: "ring",
        values: {"d": "14", "a": "80", "mins": "40"},
        answer: "59",
      },
      {
        id: "exercise-lap-speed-2",
        title: ["Скорость второго участника, если первый обогнал его на круг", "Second racer’s speed when the first gains a lap"],
        category: ["Движение вдогонку по кругу", "Catching up on a circular track"],
        level: "Базовый",
        setting: "ring",
        values: {"d": "10", "a": "78", "mins": "40"},
        answer: "63",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        late: ["min", "Задержка старта", "Start delay"],
        first: ["min", "Время до первого обгона", "Time to first pass"],
        lap: ["min", "Интервал между обгонами", "Interval between passes"],
      },
      ask: ["km/h", "Скорость мотоциклиста", "Motorcyclist’s speed"],
      statement: [
        "На кольце длиной {d} велосипедист уехал от старта. Через {late} следом отправился мотоциклист. Первый обгон произошёл через {first} после второго старта, следующий — ещё через {lap}. К моменту старта мотоциклиста велосипедист не закончил круг. {question}",
        "A cyclist starts on a circuit of length {d}. A motorcyclist follows after {late}, before the cyclist completes a lap. The first pass is {first} after the second start, and the next is another {lap} later. {question}",
      ],
      topics: ["math:cycle", "math:pursuit"],
      equations: [
        ["x", "diff*(1+first/late)", "km/h"],
      ],
      derivation: {
        calculations: {
          firstHours: ["first", "h"],
          betweenHours: ["lap", "h"],
          lateHours: ["late", "h"],
          relativeSpeed: ["d/betweenHours", "km/h"],
          headStart: ["relativeSpeed*firstHours", "km"],
          cyclistSpeed: ["headStart/late", "km/h"],
          motorcyclistSpeed: ["cyclistSpeed+relativeSpeed", "km/h"],
        },
        answer: "motorcyclistSpeed",
        steps: [
          [
            ["От одного обгона до следующего", "From one pass to the next"],
            [
              "Между двумя обгонами мотоциклист выигрывает ровно круг за {lap} = {betweenHours}. Разность скоростей постоянна и равна {d!} ÷ ({betweenHours!}) = {relativeSpeed}.",
              "Between consecutive passes, the motorcyclist gains exactly one lap in {lap} = {betweenHours}. The constant difference in speed is {d!} ÷ ({betweenHours!}) = {relativeSpeed}.",
            ],
          ],
          [
            ["Фора велосипедиста", "Find the cyclist’s head start"],
            [
              "Ко второму старту велосипедист ещё не закончил круг. До первого обгона мотоциклист отыгрывает начальный отрыв с той же скоростью сближения.",
              "The cyclist is still on the first lap when the motorcyclist sets off. The motorcyclist closes the starting gap at the same rate before the first pass.",
            ],
            {
              title: ["Как мотоциклист отыгрывает расстояние", "How the motorcyclist gains distance"],
              rowHeading: ["Промежуток", "Interval"],
              columns: [["Длительность, ч", "Duration, h"], ["Выигрыш в пути, км", "Distance gained, km"]],
              rows: [
                {label: ["От второго старта до первого обгона", "Second start to first pass"], values: [["{firstHours!}", "{firstHours!}"], ["{relativeSpeed!} × ({firstHours!}) = {headStart!}", "{relativeSpeed!} × ({firstHours!}) = {headStart!}"]]},
                {label: ["Между обгонами", "Between passes"], values: [["{betweenHours!}", "{betweenHours!}"], ["{d!}", "{d!}"]]},
              ],
              followup: ["Значит, до второго старта велосипедист проехал {headStart}.", "The cyclist therefore covered {headStart} before the second start."],
            },
          ],
          [
            ["Скорости велосипедиста и мотоциклиста", "Find both speeds"],
            [
              "Велосипедист проехал {headStart} за {late} = {lateHours}. Его скорость равна ({headStart!}) ÷ ({lateHours!}) = {cyclistSpeed}. Прибавляем {relativeSpeed} и получаем скорость мотоциклиста {cyclistSpeed!} + {relativeSpeed!} = {motorcyclistSpeed}.",
              "The cyclist covered {headStart} in {late} = {lateHours}, at a speed of ({headStart!}) ÷ ({lateHours!}) = {cyclistSpeed}. Add {relativeSpeed} to find the motorcyclist’s speed, {cyclistSpeed!} + {relativeSpeed!} = {motorcyclistSpeed}.",
            ],
          ],
        ],
      },
      environment: "ring",
      unit: "km",
      extent: "d",
      duration: "late+first+lap",
      runs: [
        {"name": ["Велосипедист 1", "Cyclist 1"], "glyph": "cyclist", "start": "0", "stages": [["0", "x-diff"]]},
        {"name": ["Мотоциклист", "Motorcyclist"], "glyph": "marker", "start": "0", "stages": [["late", "x"]]},
      ],
      definitions: {
        diff: "d/lap",
      },
    },
    entries: [
      {
        id: "exercise-two-passes-1",
        title: ["Поздний старт и два обгона на круговой трассе", "A late start and two passes on a circular track"],
        category: ["Движение вдогонку по кругу", "Catching up on a circular track"],
        level: "Профильный",
        setting: "ring",
        values: {"d": "30", "late": "30", "first": "10", "lap": "30"},
        answer: "80",
      },
      {
        id: "exercise-two-passes-2",
        title: ["Мотоциклист дважды обгоняет велосипедиста", "A motorcyclist passes a cyclist twice"],
        category: ["Движение вдогонку по кругу", "Catching up on a circular track"],
        level: "Базовый",
        setting: "ring",
        values: {"d": "5", "late": "10", "first": "2", "lap": "3"},
        answer: "120",
      },
    ],
  },
  {
    model: {
      givens: {
        count: ["1", "Число кругов", "Number of laps"],
        d: ["km", "Расстояние", "Distance"],
        lap: ["min", "Интервал между обгонами", "Interval between passes"],
        mins: ["min", "Интервал времени", "Time interval"],
      },
      ask: ["km/h", "Скорость второго гонщика", "Speed of the second racer"],
      statement: [
        "Два гонщика стартуют вместе и проезжают {count} кругов длиной {d}. Первый впервые обходит второго на круг через {lap} и завершает гонку на {mins} раньше. {question}",
        "Two racers start together and complete {count} laps of {d}. The first gains one lap after {lap} and finishes {mins} earlier. {question}",
      ],
      topics: ["math:cycle", "math:pursuit"],
      equations: [
        ["path/x-path/fast", "mins", "h"],
      ],
      environment: "ring",
      unit: "km",
      extent: "d",
      duration: "path/x",
      runs: [
        {"name": ["Автомобиль 1", "Car 1"], "glyph": "car", "start": "0", "stages": [["0", "fast"], ["path/fast", "0"]]},
        {"name": ["Автомобиль 2", "Car 2"], "glyph": "car", "start": "0", "stages": [["0", "x"]]},
      ],
      definitions: {
        path: "count*d",
        fast: "x+d/lap",
      },
    },
    entries: [
      {
        id: "exercise-race-finishes-1",
        title: ["Одинаковое число кругов, разное время финиша", "Same number of laps, different finishing times"],
        category: ["Обгон на круг и время финиша", "Gaining a lap and finishing times"],
        level: "Профильный",
        setting: "ring",
        values: {"count": "60", "d": "3", "lap": "15", "mins": "10"},
        answer: "108",
      },
      {
        id: "exercise-race-finishes-2",
        title: ["Скорость гонщика по времени обгона и разнице на финише", "Racer’s speed from the time of an overtake and the gap at the finish"],
        category: ["Обгон на круг и время финиша", "Gaining a lap and finishing times"],
        level: "Базовый",
        setting: "ring",
        values: {"count": "99", "d": "4", "lap": "20", "mins": "22"},
        answer: "108",
      },
    ],
  },
  {
    model: {
      givens: {
        start: ["h", "Начальное время на часах", "Initial clock time"],
        n: ["1", "Номер совпадения", "Meeting number"],
        minuteRate: ["turn/h", "Скорость минутной стрелки", "Minute hand speed"],
        hourRate: ["turn/h", "Скорость часовой стрелки", "Hour hand speed"],
        turn: ["turn", "Полный оборот", "Full turn"],
      },
      ask: ["min", "Время до указанного совпадения", "Time to the requested coincidence"],
      statement: [
        "В начале часы показывают ровно {start}. Как долго придётся ждать совпадения стрелок под номером {n}? {question}",
        "The clock starts at exactly {start} on its twelve-hour dial. Count forward to coincidence number {n}. {question}",
      ],
      topics: ["math:cycle"],
      equations: [
        ["x", "(start*hourRate+(n-1)*turn)/(minuteRate-hourRate)", "min"],
      ],
      derivation: {
        calculations: {
          initialLead: ["start*hourRate", "turn"],
          dialDivisions: ["12*initialLead/turn", "1"],
          turnRemainder: ["turn-initialLead", "turn"],
          relativeRate: ["minuteRate-hourRate", "turn/h"],
          extraTurns: ["n-1", "1"],
          angleToGain: ["initialLead+extraTurns*turn", "turn"],
          waitHours: ["angleToGain/relativeRate", "h"],
          waitMinutes: ["waitHours", "min"],
        },
        answer: "waitMinutes",
        positive: ["initialLead", "turnRemainder", "relativeRate", "n"],
        integers: ["n"],
        steps: [
          [
            ["Начальное положение стрелок", "Starting positions of the hands"],
            [
              "Минутная стрелка у отметки 12. Часовая опережает её на {dialDivisions!} из 12 делений циферблата по ходу вращения. До первого совпадения нужно отыграть ({dialDivisions!} ÷ 12) × {turn} = {initialLead}.",
              "The minute hand is at 12. The hour hand is {dialDivisions!} of the 12 dial divisions ahead clockwise. To line up for the first time, the minute hand must gain ({dialDivisions!} ÷ 12) × {turn} = {initialLead}.",
            ],
          ],
          [
            ["Обороты между совпадениями", "Turns between coincidences"],
            [
              "Между соседними совпадениями минутная стрелка выигрывает у часовой один полный оборот.",
              "Between consecutive coincidences, the minute hand gains one full turn on the hour hand.",
            ],
            {
              title: ["Относительный поворот до нужного совпадения", "Relative rotation to the requested coincidence"],
              rowHeading: ["Промежуток", "Interval"],
              columns: [["Число совпадений", "Coincidences"], ["Поворот, об.", "Rotation, turns"]],
              rows: [
                {label: ["До первого совпадения", "Before the first coincidence"], values: [["1", "1"], ["{initialLead!}", "{initialLead!}"]]},
                {label: ["После первого совпадения", "After the first coincidence"], values: [["{n!} − 1 = {extraTurns!}", "{n!} − 1 = {extraTurns!}"], ["{extraTurns!} × {turn!}", "{extraTurns!} × {turn!}"]]},
                {label: ["Итого", "Total"], values: [["{n!}", "{n!}"], ["{initialLead!} + {extraTurns!} × {turn!} = {angleToGain!}", "{initialLead!} + {extraTurns!} × {turn!} = {angleToGain!}"]], total: true},
              ],
            },
          ],
          [
            ["Время ожидания", "Find the waiting time"],
            [
              "Минутная стрелка выигрывает угол со скоростью {minuteRate} − {hourRate} = {relativeRate}. Делим нужный угол на эту скорость. Получаем {angleToGain!} ÷ ({relativeRate!}) = {waitHours}, или {waitHours!} × 60 = {waitMinutes}.",
              "The minute hand gains on the hour hand at {minuteRate} − {hourRate} = {relativeRate}. Divide the angle to gain by this rate to get {angleToGain!} ÷ ({relativeRate!}) = {waitHours}, or {waitHours!} × 60 = {waitMinutes}.",
            ],
          ],
        ],
      },
      environment: "clock",
      unit: "turn",
      extent: "turn",
      duration: "x",
      runs: [
        {"name": ["Часовая стрелка", "Hour hand"], "glyph": "hourHand", "start": "start*hourRate", "stages": [["0", "hourRate"]]},
        {"name": ["Минутная стрелка", "Minute hand"], "glyph": "minuteHand", "start": "0", "stages": [["0", "minuteRate"]]},
      ],
    },
    entries: [
      {
        id: "exercise-clock-coincidences-1",
        title: ["Когда стрелки часов совпадут в четвёртый раз?", "When do the clock hands coincide for the fourth time?"],
        category: ["Движение стрелок часов", "Clock hand motion"],
        level: "Профильный",
        setting: "clock",
        values: {"start": "8", "n": "4", "minuteRate": "1", "hourRate": "1/12", "turn": "1"},
        answer: "240",
      },
      {
        id: "exercise-clock-coincidences-2",
        title: ["Когда стрелки часов совпадут в девятый раз?", "When do the clock hands coincide for the ninth time?"],
        category: ["Движение стрелок часов", "Clock hand motion"],
        level: "Базовый",
        setting: "clock",
        values: {"start": "3", "n": "9", "minuteRate": "1", "hourRate": "1/12", "turn": "1"},
        answer: "540",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        h: ["h", "Первый интервал", "First interval"],
        j: ["h", "Второй интервал", "Second interval"],
        g: ["km/h", "Разность скоростей", "Speed difference"],
      },
      ask: ["km/h", "Скорость второго велосипедиста", "Speed of the second cyclist"],
      statement: [
        "Два велосипедиста стартуют навстречу из пунктов, удалённых на {d}, и встречаются через {h}. Если первый прибавит {g}, а второй удвоит скорость, встреча произойдёт через {j}. {question}",
        "Two cyclists start {d} apart and meet after {h}. If the first increases speed by {g} and the second doubles speed, they meet after {j}. {question}",
      ],
      topics: ["math:opposite", "math:inference"],
      derivation: {
        calculations: {
          firstSum: ["d/h", "km/h"],
          secondSum: ["d/j", "km/h"],
          increase: ["secondSum-firstSum", "km/h"],
          speed: ["increase-g", "km/h"],
          firstSpeed: ["firstSum-speed", "km/h"],
        },
        answer: "speed",
        positive: ["firstSpeed"],
        steps: [
          [["Скорости сближения", "Closing speed in each ride"], [
            "До встречи велосипедисты вместе проезжают всё расстояние между стартами. В каждом заезде делим этот общий путь на время до встречи и получаем сумму скоростей.",
            "Together the cyclists cover the gap between their starting points by the meeting. In each ride, divide the gap by the time before the meeting to get their combined speed.",
          ], {
            title: ["Две встречи", "Two meetings"],
            rowHeading: ["Заезд", "Ride"],
            columns: [["Общий путь, км", "Combined distance, km"], ["Время до встречи, ч", "Time to meeting, h"], ["Скорость сближения, км/ч", "Closing speed, km/h"]],
            rows: [
              {label:["Исходные скорости", "Original speeds"], values:[["{d!}", "{d!}"], ["{h!}", "{h!}"], ["{d!} ÷ {h!} = {firstSum!}", "{d!} ÷ {h!} = {firstSum!}"]]},
              {label:["Изменённые скорости", "Changed speeds"], values:[["{d!}", "{d!}"], ["{j!}", "{j!}"], ["{d!} ÷ {j!} = {secondSum!}", "{d!} ÷ {j!} = {secondSum!}"]]},
            ],
          }],
          [["Откуда взялась прибавка", "What makes up the increase"], [
            "Сумма скоростей выросла на {secondSum!} − {firstSum!} = {increase}. Первый прибавил {g}. Второй удвоил свою скорость, то есть прибавил ещё одну свою исходную скорость.",
            "The closing speed increases by {secondSum!} − {firstSum!} = {increase}. The first rider adds {g}. The second doubles his speed, adding his original speed once more.",
          ]],
          [["Исходная скорость второго", "Original speed of the second rider"], [
            "Вычитаем прибавку первого из общего прироста. Получаем исходную скорость второго велосипедиста: {increase!} − {g!} = {speed}. На первом заезде скорости {firstSpeed} и {speed} дают в сумме {firstSum}.",
            "Subtract the first rider’s increase from the total increase: {increase!} − {g!} = {speed}. On the first ride the speeds {firstSpeed} and {speed} add up to {firstSum}.",
          ]],
        ],
      },
      equations: [
        ["x", "d/j-d/h-g", "km/h"],
      ],
      environment: "road",
      unit: "km",
      extent: "d",
      duration: "h",
      runs: [
        {"name": ["Велосипедист 1", "Cyclist 1"], "glyph": "cyclist", "start": "0", "stages": [["0", "d/h-x"]]},
        {"name": ["Велосипедист 2", "Cyclist 2"], "glyph": "cyclist", "start": "d", "stages": [["0", "-x"]]},
      ],
    },
    entries: [
      {
        id: "exercise-alternative-meeting",
        title: ["Две пары скоростей и два времени встречи", "Two sets of speeds and two meeting times"],
        category: ["Встречное движение при одновременном старте", "Meeting after simultaneous starts"],
        level: "Базовый",
        setting: "road",
        values: {"d": "120", "h": "3", "j": "2", "g": "4"},
        answer: "16",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        gap: ["h", "Разность времени", "Time difference"],
        v: ["km/h", "Известная скорость", "Known speed"],
      },
      ask: ["km/h", "Скорость течения", "Current speed"],
      statement: [
        "Лодка проходит {d} против течения и возвращается к старту. На возвращение уходит на {gap} меньше. В стоячей воде скорость лодки {v}. {question}",
        "A boat travels {d} upstream and returns, taking {gap} less time on the way back. The still-water speed is {v}. {question}",
      ],
      topics: ["math:current"],
      equations: [
        ["d/up-d/down", "gap", "h"],
      ],
      environment: "river",
      unit: "km",
      extent: "d",
      duration: "d/up+d/down",
      runs: [
        {"name": ["Судно 1", "Vessel 1"], "glyph": "boat", "start": "d", "stages": [["0", "-own"], ["d/up", "own"]]},
      ],
      current: "flow",
      definitions: {
        own: "v",
        flow: "x",
        up: "own-flow",
        down: "own+flow",
      },
    },
    entries: [
      {
        id: "exercise-river-time-current",
        title: ["Скорость течения по разнице времени в пути", "Current speed from the difference in travel times"],
        category: ["Скорость на реке по времени в пути", "River travel speeds from travel times"],
        level: "Профильный",
        setting: "river",
        values: {"d": "112", "gap": "6", "v": "11"},
        answer: "3",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        gap: ["h", "Разность времени", "Time difference"],
        u: ["km/h", "Скорость течения", "Current speed"],
      },
      ask: ["km/h", "Собственная скорость лодки", "Still-water speed"],
      statement: [
        "Лодка проходит {d} против течения и возвращается к старту. На возвращение уходит на {gap} меньше. Скорость течения {u}. {question}",
        "A boat travels {d} upstream and returns, taking {gap} less time on the way back. The current flows at {u}. {question}",
      ],
      topics: ["math:current"],
      equations: [
        ["d/up-d/down", "gap", "h"],
      ],
      environment: "river",
      unit: "km",
      extent: "d",
      duration: "d/up+d/down",
      runs: [
        {"name": ["Судно 1", "Vessel 1"], "glyph": "boat", "start": "d", "stages": [["0", "-own"], ["d/up", "own"]]},
      ],
      current: "flow",
      definitions: {
        own: "x",
        flow: "u",
        up: "own-flow",
        down: "own+flow",
      },
    },
    entries: [
      {
        id: "exercise-river-time-boat-1",
        title: ["Собственная скорость лодки по разнице времени в пути", "Boat speed in still water from the difference in travel times"],
        category: ["Скорость на реке по времени в пути", "River travel speeds from travel times"],
        level: "Профильный",
        setting: "river",
        values: {"d": "255", "gap": "2", "u": "1"},
        answer: "16",
      },
      {
        id: "exercise-river-time-boat-2",
        title: ["Скорость лодки на маршруте длиной 224 км", "Still-water speed on a 224 km river leg"],
        category: ["Скорость на реке по времени в пути", "River travel speeds from travel times"],
        level: "Базовый",
        setting: "river",
        values: {"d": "224", "gap": "2", "u": "1"},
        answer: "15",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        v: ["km/h", "Известная скорость", "Known speed"],
        p: ["h", "Остановка", "Stop duration"],
        t: ["h", "Время в пути", "Travel time"],
      },
      ask: ["km/h", "Скорость течения", "Current speed"],
      statement: [
        "Судно проходит {d} по реке до пристани, стоит там {p} и возвращается тем же путём. Весь рейс со стоянкой занимает {t}. Собственная скорость судна {v}. {question}",
        "A vessel travels {d} to a dock, stays for {p}, and returns by the same river. The round trip including the stop takes {t}. Its still-water speed is {v}. {question}",
      ],
      topics: ["math:current", "math:stages"],
      equations: [
        ["d/down+d/up", "t-p", "h"],
      ],
      environment: "river",
      unit: "km",
      extent: "d",
      duration: "t",
      runs: [
        {"name": ["Судно 1", "Vessel 1"], "glyph": "boat", "start": "0", "stages": [["0", "own"], ["d/down", "0", "docked"], ["d/down+p", "-own"]]},
      ],
      current: "flow",
      definitions: {
        own: "v",
        flow: "x",
        down: "own+flow",
        up: "own-flow",
      },
    },
    entries: [
      {
        id: "exercise-ship-current-1",
        title: ["Скорость течения по времени поездки со стоянкой", "Current speed from the duration of a boat trip with a stop"],
        category: ["Рейс по реке со стоянкой", "River trip with a stop"],
        level: "Профильный",
        setting: "river",
        values: {"d": "200", "v": "15", "p": "10", "t": "40"},
        answer: "5",
      },

      {
        id: "exercise-ship-current-3",
        title: ["Скорость течения на рейсе длиной 247 км в одну сторону", "Current speed on a 247 km downstream leg"],
        category: ["Рейс по реке со стоянкой", "River trip with a stop"],
        level: "Базовый",
        setting: "river",
        values: {"d": "247", "v": "16", "p": "7", "t": "39"},
        answer: "3",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        v: ["km/h", "Известная скорость", "Known speed"],
        p: ["min", "Остановка", "Stop duration"],
        dep: ["h", "Время выхода", "Departure time"],
        arrival: ["h", "Время возвращения", "Return time"],
      },
      ask: ["km/h", "Скорость течения", "Current speed"],
      statement: [
        "Судно проходит {d} по реке до пристани, стоит там {p} и возвращается тем же путём. Вышло судно в {dep}, а вернулось в {arrival} того же дня. Собственная скорость судна {v}. {question}",
        "A vessel travels {d} to a dock, stays for {p}, and returns by the same river. It sets off at {dep} and returns at {arrival} on the same day. Its still-water speed is {v}. {question}",
      ],
      topics: ["math:current", "math:stages"],
      equations: [
        ["d/down+d/up", "t-p", "h"],
      ],
      environment: "river",
      unit: "km",
      extent: "d",
      duration: "t",
      runs: [
        {"name": ["Судно 1", "Vessel 1"], "glyph": "boat", "start": "0", "stages": [["0", "own"], ["d/down", "0", "docked"], ["d/down+p", "-own"]]},
      ],
      current: "flow",
      definitions: {
        t: "arrival-dep",
        own: "v",
        flow: "x",
        down: "own+flow",
        up: "own-flow",
      },
    },
    entries: [
      {
        id: "exercise-ship-current-2",
        title: ["Скорость течения по времени рейса и стоянки", "Current speed from trip and stop durations"],
        category: ["Рейс по реке со стоянкой", "River trip with a stop"],
        level: "Профильный",
        setting: "river",
        values: {"d": "15", "v": "7", "p": "80", "dep": "10", "arrival": "16"},
        answer: "2",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        u: ["km/h", "Скорость течения", "Current speed"],
        p: ["h", "Остановка", "Stop duration"],
        t: ["h", "Время в пути", "Travel time"],
      },
      ask: ["km/h", "Собственная скорость судна", "Still-water speed"],
      statement: [
        "Судно проходит {d} по реке до пристани, стоит там {p} и возвращается тем же путём. Весь рейс со стоянкой занимает {t}. Скорость течения {u}. {question}",
        "A vessel travels {d} to a dock, stays for {p}, and returns by the same river. The round trip including the stop takes {t}. The current flows at {u}. {question}",
      ],
      topics: ["math:current", "math:stages"],
      equations: [
        ["d/down+d/up", "t-p", "h"],
      ],
      environment: "river",
      unit: "km",
      extent: "d",
      duration: "t",
      runs: [
        {"name": ["Судно 1", "Vessel 1"], "glyph": "boat", "start": "0", "stages": [["0", "own"], ["d/down", "0", "docked"], ["d/down+p", "-own"]]},
      ],
      current: "flow",
      definitions: {
        own: "x",
        flow: "u",
        down: "own+flow",
        up: "own-flow",
      },
    },
    entries: [

      {
        id: "exercise-ship-still-water-2",
        title: ["Скорость теплохода по времени поездки со стоянкой", "Ship speed from the duration of a trip with a stop"],
        category: ["Рейс по реке со стоянкой", "River trip with a stop"],
        level: "Профильный",
        setting: "river",
        values: {"d": "255", "u": "1", "p": "2", "t": "34"},
        answer: "16",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        u: ["km/h", "Скорость течения", "Current speed"],
        p: ["min", "Остановка", "Stop duration"],
        dep: ["h", "Время выхода", "Departure time"],
        arrival: ["h", "Время возвращения", "Return time"],
      },
      ask: ["km/h", "Собственная скорость судна", "Still-water speed"],
      statement: [
        "Судно проходит {d} по реке до пристани, стоит там {p} и возвращается тем же путём. Вышло судно в {dep}, а вернулось в {arrival} того же дня. Скорость течения {u}. {question}",
        "A vessel travels {d} to a dock, stays for {p}, and returns by the same river. It sets off at {dep} and returns at {arrival} on the same day. The current flows at {u}. {question}",
      ],
      topics: ["math:current", "math:stages"],
      equations: [
        ["d/down+d/up", "t-p", "h"],
      ],
      environment: "river",
      unit: "km",
      extent: "d",
      duration: "t",
      runs: [
        {"name": ["Судно 1", "Vessel 1"], "glyph": "boat", "start": "0", "stages": [["0", "own"], ["d/down", "0", "docked"], ["d/down+p", "-own"]]},
      ],
      current: "flow",
      definitions: {
        t: "arrival-dep",
        own: "x",
        flow: "u",
        down: "own+flow",
        up: "own-flow",
      },
    },
    entries: [
      {
        id: "exercise-ship-still-water-1",
        title: ["Скорость лодки по времени отправления и возвращения", "Boat speed from departure and return times"],
        category: ["Рейс по реке со стоянкой", "River trip with a stop"],
        level: "Профильный",
        setting: "river",
        values: {"d": "30", "u": "1", "p": "150", "dep": "10", "arrival": "18"},
        answer: "11",
      },
    ],
  },
  {
    model: {
      givens: {
        v: ["km/h", "Известная скорость", "Known speed"],
        u: ["km/h", "Скорость течения", "Current speed"],
        p: ["h", "Остановка", "Stop duration"],
        t: ["h", "Время в пути", "Travel time"],
      },
      ask: ["km", "Длина всего пути", "Total distance travelled"],
      statement: [
        "Судно с собственной скоростью {v} идёт вниз по реке, делает остановку на {p} и возвращается к месту отправления. Течение имеет скорость {u}, весь рейс занимает {t}. {question}",
        "A ship with still-water speed {v} travels downstream, stops for {p} and returns. The current flows at {u} and the whole trip takes {t}. {question}",
      ],
      topics: ["math:current", "math:stages"],
      equations: [
        ["x", "2*(t-p)/(1/(v+u)+1/(v-u))", "km"],
      ],
      derivation: {
        calculations: {
          movingTime: ["t-p", "h"],
          downstream: ["v+u", "km/h"],
          upstream: ["v-u", "km/h"],
          downstreamShare: ["upstream/(downstream+upstream)", "1"],
          downstreamTime: ["movingTime*downstreamShare", "h"],
          upstreamTime: ["movingTime-downstreamTime", "h"],
          oneWayDistance: ["downstream*downstreamTime", "km"],
          totalDistance: ["2*oneWayDistance", "km"],
        },
        answer: "totalDistance",
        steps: [
          [
            ["Время движения и скорости", "Moving time and speeds"],
            [
              "В движении судно провело {t} − {p} = {movingTime}. Относительно берега его скорость по течению равна {v} + {u} = {downstream}, а против течения равна {v} − {u} = {upstream}.",
              "The ship spends {t} − {p} = {movingTime} moving. Its speed relative to the shore is {v} + {u} = {downstream} downstream and {v} − {u} = {upstream} upstream.",
            ],
          ],
          [
            ["Доля времени на ход по течению", "Share of time spent downstream"],
            [
              "Пути туда и обратно равны, поэтому времена движения обратно пропорциональны скоростям. На ход по течению приходится доля {upstream!}/({downstream!} + {upstream!}) = {downstreamShare!} всего времени движения. Это {movingTime} × {downstreamShare!} = {downstreamTime}.",
              "The two legs cover the same distance, so their times are inversely proportional to their speeds. The downstream leg takes {upstream!}/({downstream!} + {upstream!}) = {downstreamShare!} of the moving time, which is {movingTime} × {downstreamShare!} = {downstreamTime}.",
            ],
          ],
          [
            ["Путь за весь рейс", "Find the round-trip distance"],
            [
              "Умножаем скорость по течению на время этого перехода. Длина обратного перехода такая же.",
              "Multiply the downstream speed by the time on that leg. The return leg covers the same distance.",
            ],
            {
              title: ["Величины по этапам рейса", "Quantities for each leg"],
              rowHeading: ["Этап рейса", "Leg of the voyage"],
              columns: [
                ["Скорость относительно берега, км/ч", "Shore speed, km/h"],
                ["Путь, км", "Distance, km"],
                ["Длительность, ч", "Duration, h"],
              ],
              rows: [
                {label: ["По течению", "Downstream"], values: [["{downstream!}", "{downstream!}"], ["{downstream!} × {downstreamTime!} = {oneWayDistance!}", "{downstream!} × {downstreamTime!} = {oneWayDistance!}"], ["{downstreamTime!}", "{downstreamTime!}"]]},
                {label: ["Стоянка", "Stop"], values: [["0", "0"], ["0", "0"], ["{p!}", "{p!}"]]},
                {label: ["Против течения", "Upstream"], values: [["{upstream!}", "{upstream!}"], ["{oneWayDistance!}", "{oneWayDistance!}"], ["{movingTime!} − {downstreamTime!} = {upstreamTime!}", "{movingTime!} − {downstreamTime!} = {upstreamTime!}"]]},
              ],
              followup: ["Складываем пути двух переходов. Весь рейс составляет 2 × {oneWayDistance!} = {totalDistance}.", "Add the two moving legs. The round-trip distance is 2 × {oneWayDistance!} = {totalDistance}."],
            },
          ],
        ],
      },
      environment: "river",
      unit: "km",
      extent: "x/2",
      duration: "t",
      runs: [
        {"name": ["Судно 1", "Vessel 1"], "glyph": "boat", "start": "0", "stages": [["0", "v"], ["x/(2*(v+u))", "0", "docked"], ["x/(2*(v+u))+p", "-v"]]},
      ],
      current: "u",
    },
    entries: [
      {
        id: "exercise-voyage-distance",
        title: ["Какой путь пройдёт судно за рейс туда и обратно?", "How far does the boat travel in the whole round trip?"],
        category: ["Рейс по реке со стоянкой", "River trip with a stop"],
        level: "Профильный",
        setting: "river",
        values: {"v": "25", "u": "3", "p": "5", "t": "30"},
        answer: "616",
      },
    ],
  },
  {
    model: {
      givens: {
        d: ["km", "Расстояние", "Distance"],
        delay: ["h", "Интервал между стартами", "Departure interval"],
        s: ["km", "Пройденный путь", "Distance travelled"],
        u: ["km/h", "Скорость течения", "Current speed"],
      },
      ask: ["km/h", "Собственная скорость яхты", "Yacht speed in still water"],
      statement: [
        "Плот сплавляется по течению со скоростью {u}. Через {delay} оттуда же отправляется яхта. Она проходит {d} вниз по реке и сразу возвращается. К её возвращению плот проплыл {s}. {question}",
        "A raft drifts with the {u} current. After {delay} a yacht leaves the same dock, travels {d} downstream and immediately returns. By then the raft has travelled {s}. {question}",
      ],
      topics: ["math:current"],
      equations: [
        ["d/(x+u)+d/(x-u)", "s/u-delay", "h"],
      ],
      environment: "river",
      unit: "km",
      extent: "d",
      duration: "s/u",
      runs: [
        {"name": ["Судно 1", "Vessel 1"], "glyph": "boat", "start": "0", "stages": [["delay", "x"], ["delay+d/(x+u)", "-x"]]},
        {"name": ["Плот", "Raft"], "glyph": "raft", "start": "0", "stages": [["0", "0"]]},
      ],
      current: "u",
    },
    entries: [
      {
        id: "exercise-yacht-raft",
        title: ["Скорость яхты по пройденному пути плота", "Yacht speed from the distance travelled by a raft"],
        category: ["Движение плота и судна по реке", "A raft and a boat on the river"],
        level: "Профильный",
        setting: "river",
        values: {"d": "120", "delay": "1", "s": "24", "u": "2"},
        answer: "22",
      },
    ],
  },
  {
    model: {
      givens: {
        a: ["km/h", "Первая скорость", "First speed"],
        b: ["km/h", "Вторая скорость", "Second speed"],
      },
      ask: ["km/h", "Средняя скорость за весь путь", "Average speed over the whole trip"],
      statement: [
        "Путешественник пересёк море на яхте со скоростью {a}. Обратно он летел на самолёте со скоростью {b}. Расстояния равны. {question}",
        "A traveller crosses the sea by yacht at {a} and returns the same distance by plane at {b}. {question}",
      ],
      statementEvidence: {kind: 'mixed-transport-return', outward: 'yacht', return: 'airplane'},
      topics: ["math:average"],
      equations: [
        ["2/x", "1/a+1/b", "h/km"],
      ],
      environment: "lake",
      unit: "km",
      extent: "span",
      duration: "span/a+span/b",
      runs: [
        {"name": ["Путешественник", "Traveller"], "glyph": "marker", "start": "0", "stages": [["0", "a"], ["span/a", "-b"]]},
      ],
      illustration: {
        span: [["km", "Длина пути для построения", "Illustrative route length"], "60"],
      },
    },
    entries: [
      {
        id: "exercise-sea-flight",
        title: ["Путешествие через море на яхте и самолёте", "Crossing the sea by yacht and flying back"],
        category: ["Средняя скорость по длинам участков", "Average speed from segment lengths"],
        level: "Профильный",
        setting: "sea-air",
        values: {"a": "20", "b": "480"},
        answer: "38.4",
      },
    ],
  },
  {
    model: {
      givens: {
        left: ["m", "Длина первого судна", "First ship length"],
        right: ["m", "Длина второго судна", "Second ship length"],
        before: ["m", "Просвет до обгона", "Gap before the pass"],
        after: ["m", "Просвет после обгона", "Gap after the pass"],
        mins: ["min", "Интервал времени", "Time interval"],
      },
      ask: ["km/h", "Разность скоростей судов", "Difference in ship speeds"],
      statement: [
        "Сухогрузы длиной {left} и {right} идут в одном направлении. Вначале от носа второго до кормы первого {before}. Через {mins} второй уже впереди, и между его кормой и носом первого {after}. {question}",
        "Two freighters, of lengths {left} and {right}, travel in the same direction. The gap from the second bow to the first stern is {before}. After {mins} the second leads, with {after} between its stern and the first bow. {question}",
      ],
      topics: ["math:passage"],
      equations: [
        ["x", "(left+right+before+after)/mins", "km/h"],
      ],
      derivation: {
        calculations: {
          gapBehind: ["before+left", "m"],
          gapAhead: ["after+right", "m"],
          gain: ["gapBehind+gapAhead", "m"],
          gainPerMinute: ["gain/mins", "m/min"],
          difference: ["gainPerMinute", "km/h"],
        },
        answer: "difference",
        steps: [
          [
            ["Расстояния между носами", "Distances between the bows"],
            [
              "До обгона к просвету добавляем длину первого судна, потому что оно впереди. После обгона впереди второе судно, поэтому теперь добавляем его длину.",
              "Before the pass, add the first ship’s length to the gap because it is ahead. The second ship leads after the pass, so then add its length instead.",
            ],
            {
              title: ["Положения в начале и конце обгона", "Starting and final positions in the overtake"],
              rowHeading: ["Замер", "Reading"],
              columns: [["Просвет, м", "Clearance, m"], ["Длина судна впереди, м", "Length of ship ahead, m"], ["Расстояние между носами, м", "Distance between bows, m"]],
              rows: [
                {label: ["До обгона", "Before the pass"], values: [["{before!}", "{before!}"], ["{left!}", "{left!}"], ["{before!} + {left!} = {gapBehind!}", "{before!} + {left!} = {gapBehind!}"]]},
                {label: ["После обгона", "After the pass"], values: [["{after!}", "{after!}"], ["{right!}", "{right!}"], ["{after!} + {right!} = {gapAhead!}", "{after!} + {right!} = {gapAhead!}"]]},
              ],
            },
          ],
          [
            ["Выигранное расстояние и разность скоростей", "Distance gained and speed difference"],
            [
              "Второе судно сокращает отставание до нуля и затем выходит вперёд. Всего оно выигрывает {gapBehind} + {gapAhead} = {gain}. За {mins} это даёт разность скоростей {gain} ÷ {mins} = {gainPerMinute}, или {difference}.",
              "The second ship closes the starting gap between the bows and then pulls ahead. In all it gains {gapBehind} + {gapAhead} = {gain}. Over {mins}, the speed difference is {gain} ÷ {mins} = {gainPerMinute}, or {difference}.",
            ],
          ],
        ],
      },
      environment: "lake",
      unit: "m",
      extent: "pace*mins+left+before+right+after",
      duration: "mins",
      runs: [
        {"name": ["Судно 1", "Vessel 1"], "glyph": "boat", "start": "right+before+left", "stages": [["0", "pace"]], "length": "left"},
        {"name": ["Судно 2", "Vessel 2"], "glyph": "boat", "start": "right", "stages": [["0", "pace+x"]], "length": "right"},
      ],
      illustration: {
        pace: [["km/h", "Пробная скорость первого судна", "Illustrative first ship speed"], "12"],
      },
    },
    entries: [
      {
        id: "exercise-freighters",
        title: ["Разность скоростей сухогрузов при обгоне", "Difference in cargo ship speeds during an overtake"],
        category: ["Разъезд и обгон с учётом длины", "Passing and overtaking with lengths"],
        level: "Профильный",
        setting: "sea",
        values: {"left": "120", "right": "80", "before": "400", "after": "600", "mins": "12"},
        answer: "6",
      },
    ],
  },
  {
    model: {
      givens: {
        spring: ["1", "Отношение скоростей весной", "Spring speed ratio"],
        summer: ["1", "Отношение скоростей летом", "Summer speed ratio"],
        g: ["km/h", "Разность скоростей", "Speed difference"],
      },
      ask: ["km/h", "Скорость течения весной", "Spring current speed"],
      statement: [
        "Весной скорость катера вниз по реке в {spring} раза больше скорости вверх. Летом течение замедляется на {g}, и это отношение становится равным {summer}. Собственная скорость катера постоянна. {question}",
        "In spring the downstream speed is {spring} times the upstream speed. In summer the current slows by {g} and the ratio becomes {summer}. The still-water speed stays the same. {question}",
      ],
      topics: ["math:current"],
      equations: [
        ["x*(spring+1)/(spring-1)", "(x-g)*(summer+1)/(summer-1)", "km/h"],
      ],
      derivation: {
        calculations: {
          springFactor: ["(spring+1)/(spring-1)", "1"],
          summerFactor: ["(summer+1)/(summer-1)", "1"],
          springCurrent: ["summerFactor*g/(summerFactor-springFactor)", "km/h"],
        },
        answer: "springCurrent",
        steps: [
          [
            ["Скорости весной и летом", "Spring and summer speeds"],
            [
              "Пусть v — собственная скорость катера, а c — скорость течения весной. Обе величины измеряем в км/ч. Летом течение слабее на {g}, а собственная скорость катера та же.",
              "Let v be the still-water speed and c the spring current speed, both in km/h. The summer current slows by {g}, and the still-water speed stays the same.",
            ],
            {
              title: ["Сравнение двух сезонов", "Compare the two seasons"],
              rowHeading: ["Сезон", "Season"],
              columns: [["По течению, км/ч", "Downstream speed, km/h"], ["Против течения, км/ч", "Upstream speed, km/h"], ["Отношение скоростей", "Speed ratio"]],
              rows: [
                {label: ["Весна", "Spring"], values: [["v + c", "v + c"], ["v − c", "v − c"], ["{spring!}", "{spring!}"]]},
                {label: ["Лето", "Summer"], values: [["v + (c − {g!})", "v + (c − {g!})"], ["v − (c − {g!})", "v − (c − {g!})"], ["{summer!}", "{summer!}"]]},
              ],
              followup: [
                "Из весеннего отношения получаем v + c = ({spring!}) × (v − c). Собираем слагаемые с v слева. Получаем ({spring!} − 1)v = ({spring!} + 1)c, откуда v = {springFactor!}c.",
                "The spring ratio gives v + c = ({spring!}) × (v − c). Collect the v terms on the left to get ({spring!} − 1)v = ({spring!} + 1)c, so v = {springFactor!}c.",
              ],
            },
          ],
          [
            ["Скорости летом", "Summer speeds"],
            [
              "Летом течение слабее на {g}, поэтому его скорость равна c − {g!}. Подставляем эту величину в скорости по течению и против него. Из v + (c − {g!}) = ({summer!}) × [v − (c − {g!})] получаем v = {summerFactor!} × (c − {g!}).",
              "The summer current is slower by {g}, so its speed is c − {g!}. Use that value for the current in the summer speed ratio. From v + (c − {g!}) = ({summer!}) × [v − (c − {g!})], we get v = {summerFactor!} × (c − {g!}).",
            ],
          ],
          [
            ["Скорость течения весной", "Find the spring current speed"],
            [
              "Собственная скорость катера одинакова в оба сезона, поэтому {springFactor!}c = {summerFactor!} × (c − {g!}). Раскрываем скобки и получаем ({summerFactor!} − {springFactor!})c = {summerFactor!} × {g!}. Деление даёт скорость течения весной {springCurrent}.",
              "The still-water speed is the same in both seasons, so {springFactor!}c = {summerFactor!} × (c − {g!}). Expanding and collecting terms gives ({summerFactor!} − {springFactor!})c = {summerFactor!} × {g!}. Dividing gives a spring current speed of {springCurrent}.",
            ],
          ],
        ],
      },
      environment: "river",
      unit: "km",
      extent: "span",
      duration: "span/(own+x)",
      runs: [
        {"name": ["Судно 1", "Vessel 1"], "glyph": "boat", "start": "0", "stages": [["0", "own"]]},
      ],
      current: "x",
      definitions: {
        own: "x*(spring+1)/(spring-1)",
      },
      illustration: {
        span: [["km", "Длина пути для построения", "Illustrative route length"], "60"],
      },
    },
    entries: [
      {
        id: "exercise-seasonal-current",
        title: ["Скорость речного течения весной", "Spring river current speed"],
        category: ["Скорости по течению и против течения", "Downstream and upstream speeds"],
        level: "Профильный",
        setting: "river",
        values: {"spring": "5/3", "summer": "3/2", "g": "1"},
        answer: "5",
      },
    ],
  },
]
