import type { DerivationModelTable, Entry, Model } from './model'

function completionModel(tank: boolean, trials: [label: [string, string], time: string, rate: string][]): DerivationModelTable {
  const rows = trials.map(([label, time, rate]): DerivationModelTable['rows'][number] => {
    const duration = '{' + time + '!}'
    const calculation = '{job!} ÷ ' + duration + ' = {' + rate + '!}'
    return {label, values:[['{job!}', '{job!}'], [duration, duration], [calculation, calculation]]}
  })
  return {
    title: tank ? ['Опыты наполнения', 'Filling trials'] : ['Объём, время и производительность', 'Amount, time and rate'],
    rowHeading: ['Кто работает', 'Who works'],
    columns: tank ? [['Доля бака', 'Fraction of tank'], ['Длительность, мин', 'Duration, min'], ['Доля бака за минуту', 'Fraction of tank per minute']]
      : [['Объём, ед. работы', 'Amount, jobs'], ['Длительность, ч', 'Duration, h'], ['Производительность, ед. работы/ч', 'Rate, jobs/h']],
    rows,
  }
}

export const workFamilies: {model: Model; entries: Entry[]}[] = [
  {
    model: {
      givens: {
        slow: ["item", "Объём медленного исполнителя", "Slower participant’s amount"],
        adv: ["item/h", "Разность производительностей", "Difference in output rates"],
        gap: ["h", "Разность времени", "Time difference"],
      },
      ask: ["item/h", "Производительность второго рабочего", "Output rate of the second worker"],
      statement: [
        "У обоих рабочих одинаковые заказы по {slow}. Первый рабочий работает быстрее на {adv} и заканчивает на {gap} раньше. {question}",
        "Both workers have orders of {slow} each. The first worker works faster by {adv} and finishes {gap} earlier. {question}",
      ],
      topics: ["math:rates", "math:comparison"],
      equations: [
        ["slow/slower-volume/faster", "gap", "h"],
      ],
      environment: "work",
      unit: "item",
      extent: "slow+volume",
      duration: "slow/slower",
      runs: [
        {"name": ["Второй рабочий", "Second worker"], "glyph": "worker", "start": "0", "stages": [["0", "slower"], ["slow/slower", "0"]]},
        {"name": ["Первый рабочий", "First worker"], "glyph": "worker", "start": "0", "stages": [["0", "faster"], ["volume/faster", "0"]]},
      ],
      period: "hour",
      separateStocks: true,
      definitions: {
        slower: "x",
        faster: "x+adv",
        volume: "slow",
      },
    },
    entries: [
      {
        id: "exercise-worker-equal-slow",
        title: ["Одинаковые заказы. Производительность того, кто закончил позже", "Equal orders. Work rate of the worker who finishes later"],
        category: ["Определение производительности", "Finding work rates"],
        level: "Профильный",
        setting: "work",
        values: {"slow": "110", "adv": "1", "gap": "1"},
        answer: "10",
      },
    ],
  },
  {
    model: {
      givens: {
        slow: ["item", "Объём медленного исполнителя", "Slower participant’s amount"],
        adv: ["item/h", "Разность производительностей", "Difference in output rates"],
        gap: ["h", "Разность времени", "Time difference"],
      },
      ask: ["item/h", "Производительность первого рабочего", "Output rate of the first worker"],
      statement: [
        "У обоих рабочих одинаковые заказы по {slow}. Первый рабочий работает быстрее на {adv} и заканчивает на {gap} раньше. {question}",
        "Both workers have orders of {slow} each. The first worker works faster by {adv} and finishes {gap} earlier. {question}",
      ],
      topics: ["math:rates", "math:comparison"],
      equations: [
        ["slow/slower-volume/faster", "gap", "h"],
      ],
      environment: "work",
      unit: "item",
      extent: "slow+volume",
      duration: "slow/slower",
      runs: [
        {"name": ["Второй рабочий", "Second worker"], "glyph": "worker", "start": "0", "stages": [["0", "slower"], ["slow/slower", "0"]]},
        {"name": ["Первый рабочий", "First worker"], "glyph": "worker", "start": "0", "stages": [["0", "faster"], ["volume/faster", "0"]]},
      ],
      period: "hour",
      separateStocks: true,
      definitions: {
        slower: "x-adv",
        faster: "x",
        volume: "slow",
      },
    },
    entries: [
      {
        id: "exercise-worker-equal-fast",
        title: ["Одинаковые заказы. Производительность того, кто закончил раньше", "Equal orders. Work rate of the worker who finishes earlier"],
        category: ["Определение производительности", "Finding work rates"],
        level: "Профильный",
        setting: "work",
        values: {"slow": "156", "adv": "1", "gap": "1"},
        answer: "13",
      },
    ],
  },
  {
    model: {
      givens: {
        slow: ["item", "Объём медленного исполнителя", "Slower participant’s amount"],
        fast: ["item", "Объём быстрого исполнителя", "Faster participant’s amount"],
        adv: ["item/h", "Разность производительностей", "Difference in output rates"],
        gap: ["h", "Разность времени", "Time difference"],
      },
      ask: ["item/h", "Производительность второго рабочего", "Output rate of the second worker"],
      statement: [
        "Второй рабочий изготавливает {slow}, а первый рабочий — {fast}. Первый рабочий работает быстрее на {adv} и заканчивает на {gap} раньше. {question}",
        "Second worker handles {slow} and the first worker handles {fast}. The first worker works faster by {adv} and finishes {gap} earlier. {question}",
      ],
      topics: ["math:rates", "math:comparison"],
      equations: [
        ["slow/slower-volume/faster", "gap", "h"],
      ],
      environment: "work",
      unit: "item",
      extent: "slow+volume",
      duration: "slow/slower",
      runs: [
        {"name": ["Второй рабочий", "Second worker"], "glyph": "worker", "start": "0", "stages": [["0", "slower"], ["slow/slower", "0"]]},
        {"name": ["Первый рабочий", "First worker"], "glyph": "worker", "start": "0", "stages": [["0", "faster"], ["volume/faster", "0"]]},
      ],
      period: "hour",
      separateStocks: true,
      definitions: {
        slower: "x",
        faster: "x+adv",
        volume: "fast",
      },
    },
    entries: [
      {
        id: "exercise-worker-different-slow",
        title: ["Разные партии. Производительность более медленного рабочего", "Different batch sizes. Work rate of the slower worker"],
        category: ["Сравнение заказов разного объёма", "Comparing orders of different sizes"],
        level: "Профильный",
        setting: "work",
        values: {"slow": "110", "fast": "99", "adv": "1", "gap": "2"},
        answer: "10",
      },
    ],
  },
  {
    model: {
      givens: {
        slow: ["item", "Объём медленного исполнителя", "Slower participant’s amount"],
        fast: ["item", "Объём быстрого исполнителя", "Faster participant’s amount"],
        adv: ["item/h", "Разность производительностей", "Difference in output rates"],
        gap: ["h", "Разность времени", "Time difference"],
      },
      ask: ["item/h", "Производительность первого рабочего", "Output rate of the first worker"],
      statement: [
        "Второй рабочий изготавливает {slow}, а первый рабочий — {fast}. Первый рабочий работает быстрее на {adv} и заканчивает на {gap} раньше. {question}",
        "Second worker handles {slow} and the first worker handles {fast}. The first worker works faster by {adv} and finishes {gap} earlier. {question}",
      ],
      topics: ["math:rates", "math:comparison"],
      equations: [
        ["slow/slower-volume/faster", "gap", "h"],
      ],
      environment: "work",
      unit: "item",
      extent: "slow+volume",
      duration: "slow/slower",
      runs: [
        {"name": ["Второй рабочий", "Second worker"], "glyph": "worker", "start": "0", "stages": [["0", "slower"], ["slow/slower", "0"]]},
        {"name": ["Первый рабочий", "First worker"], "glyph": "worker", "start": "0", "stages": [["0", "faster"], ["volume/faster", "0"]]},
      ],
      period: "hour",
      separateStocks: true,
      definitions: {
        slower: "x-adv",
        faster: "x",
        volume: "fast",
      },
    },
    entries: [
      {
        id: "exercise-worker-different-fast",
        title: ["Разные партии. Производительность более быстрого рабочего", "Different batch sizes. Work rate of the faster worker"],
        category: ["Сравнение заказов разного объёма", "Comparing orders of different sizes"],
        level: "Профильный",
        setting: "work",
        values: {"slow": "550", "fast": "475", "adv": "3", "gap": "6"},
        answer: "25",
      },
    ],
  },
  {
    model: {
      givens: {
        slow: ["L", "Объём для первой трубы", "Volume for the first pipe"],
        adv: ["L/min", "Разность расходов", "Flow difference"],
        gap: ["min", "Разность времени", "Time difference"],
      },
      ask: ["L/min", "Расход первой трубы", "Flow rate of the first pipe"],
      statement: [
        "В независимых опытах обе трубы подают по {slow}. Вторая труба подаёт воду быстрее на {adv} и заканчивает на {gap} раньше. {question}",
        "Each pipe delivers {slow} in separate trials. The second pipe works faster by {adv} and finishes {gap} earlier. {question}",
      ],
      topics: ["math:rates", "math:comparison"],
      equations: [
        ["slow/slower-volume/faster", "gap", "min"],
      ],
      environment: "tank",
      unit: "L",
      extent: "slow+volume",
      duration: "slow/slower",
      runs: [
        {"name": ["Первая труба", "First pipe"], "glyph": "inlet", "start": "0", "stages": [["0", "slower"], ["slow/slower", "0"]], "capacity": "slow"},
        {"name": ["Вторая труба", "Second pipe"], "glyph": "inlet", "start": "0", "stages": [["0", "faster"], ["volume/faster", "0"]], "capacity": "volume"},
      ],
      period: "minute",
      separateStocks: true,
      definitions: {
        slower: "x",
        faster: "x+adv",
        volume: "slow",
      },
    },
    entries: [
      {
        id: "exercise-pipe-equal-slow-1",
        title: ["Одинаковые ёмкости. Расход трубы, которая наполняет дольше", "Equal capacities. Flow rate of the pipe that takes longer"],
        category: ["Определение расхода воды в трубах", "Finding pipe flow rates"],
        level: "Профильный",
        setting: "tank",
        values: {"slow": "110", "adv": "1", "gap": "1"},
        answer: "10",
      },
      {
        id: "exercise-pipe-equal-slow-2",
        title: ["Расход первой трубы по разнице времени наполнения бака", "First pipe’s flow rate from the difference in filling times"],
        category: ["Определение расхода воды в трубах", "Finding pipe flow rates"],
        level: "Базовый",
        setting: "tank",
        values: {"slow": "108", "adv": "3", "gap": "3"},
        answer: "9",
      },
    ],
  },
  {
    model: {
      givens: {
        slow: ["L", "Объём для первой трубы", "Volume for the first pipe"],
        adv: ["L/min", "Разность расходов", "Flow difference"],
        gap: ["min", "Разность времени", "Time difference"],
      },
      ask: ["L/min", "Расход второй трубы", "Flow rate of the second pipe"],
      statement: [
        "В независимых опытах обе трубы подают по {slow}. Вторая труба подаёт воду быстрее на {adv} и заканчивает на {gap} раньше. {question}",
        "Each pipe delivers {slow} in separate trials. The second pipe works faster by {adv} and finishes {gap} earlier. {question}",
      ],
      topics: ["math:rates", "math:comparison"],
      equations: [
        ["slow/slower-volume/faster", "gap", "min"],
      ],
      environment: "tank",
      unit: "L",
      extent: "slow+volume",
      duration: "slow/slower",
      runs: [
        {"name": ["Первая труба", "First pipe"], "glyph": "inlet", "start": "0", "stages": [["0", "slower"], ["slow/slower", "0"]], "capacity": "slow"},
        {"name": ["Вторая труба", "Second pipe"], "glyph": "inlet", "start": "0", "stages": [["0", "faster"], ["volume/faster", "0"]], "capacity": "volume"},
      ],
      period: "minute",
      separateStocks: true,
      definitions: {
        slower: "x-adv",
        faster: "x",
        volume: "slow",
      },
    },
    entries: [
      {
        id: "exercise-pipe-equal-fast",
        title: ["Одинаковые ёмкости. Расход трубы, которая наполняет быстрее", "Equal capacities. Flow rate of the pipe that fills faster"],
        category: ["Определение расхода воды в трубах", "Finding pipe flow rates"],
        level: "Профильный",
        setting: "tank",
        values: {"slow": "110", "adv": "1", "gap": "1"},
        answer: "11",
      },
    ],
  },
  {
    model: {
      givens: {
        slow: ["L", "Объём для первой трубы", "Volume for the first pipe"],
        fast: ["L", "Объём для второй трубы", "Volume for the second pipe"],
        adv: ["L/min", "Разность расходов", "Flow difference"],
        gap: ["min", "Разность времени", "Time difference"],
      },
      ask: ["L/min", "Расход первой трубы", "Flow rate of the first pipe"],
      statement: [
        "Первая труба подаёт {slow}, а вторая труба — {fast}. Вторая труба подаёт воду быстрее на {adv} и заканчивает на {gap} раньше. {question}",
        "First pipe handles {slow} and the second pipe handles {fast}. The second pipe works faster by {adv} and finishes {gap} earlier. {question}",
      ],
      topics: ["math:rates", "math:comparison"],
      equations: [
        ["slow/slower-volume/faster", "gap", "min"],
      ],
      environment: "tank",
      unit: "L",
      extent: "slow+volume",
      duration: "slow/slower",
      runs: [
        {"name": ["Первая труба", "First pipe"], "glyph": "inlet", "start": "0", "stages": [["0", "slower"], ["slow/slower", "0"]], "capacity": "slow"},
        {"name": ["Вторая труба", "Second pipe"], "glyph": "inlet", "start": "0", "stages": [["0", "faster"], ["volume/faster", "0"]], "capacity": "volume"},
      ],
      period: "minute",
      separateStocks: true,
      definitions: {
        slower: "x",
        faster: "x+adv",
        volume: "fast",
      },
    },
    entries: [
      {
        id: "exercise-pipe-different-slow-1",
        title: ["Разные ёмкости. Расход трубы с меньшей подачей", "Different capacities. Flow rate of the pipe that supplies less per minute"],
        category: ["Определение расхода воды в трубах", "Finding pipe flow rates"],
        level: "Профильный",
        setting: "tank",
        values: {"slow": "110", "fast": "99", "adv": "1", "gap": "2"},
        answer: "10",
      },
      {
        id: "exercise-pipe-different-slow-2",
        title: ["Две трубы наполняют резервуары разного объёма", "Two pipes fill tanks of different capacities"],
        category: ["Определение расхода воды в трубах", "Finding pipe flow rates"],
        level: "Базовый",
        setting: "tank",
        values: {"slow": "660", "fast": "570", "adv": "8", "gap": "11"},
        answer: "22",
      },
    ],
  },
  {
    model: {
      givens: {
        slow: ["L", "Объём для первой трубы", "Volume for the first pipe"],
        fast: ["L", "Объём для второй трубы", "Volume for the second pipe"],
        adv: ["L/min", "Разность расходов", "Flow difference"],
        gap: ["min", "Разность времени", "Time difference"],
      },
      ask: ["L/min", "Расход второй трубы", "Flow rate of the second pipe"],
      statement: [
        "Первая труба подаёт {slow}, а вторая труба — {fast}. Вторая труба подаёт воду быстрее на {adv} и заканчивает на {gap} раньше. {question}",
        "First pipe handles {slow} and the second pipe handles {fast}. The second pipe works faster by {adv} and finishes {gap} earlier. {question}",
      ],
      topics: ["math:rates", "math:comparison"],
      equations: [
        ["slow/slower-volume/faster", "gap", "min"],
      ],
      environment: "tank",
      unit: "L",
      extent: "slow+volume",
      duration: "slow/slower",
      runs: [
        {"name": ["Первая труба", "First pipe"], "glyph": "inlet", "start": "0", "stages": [["0", "slower"], ["slow/slower", "0"]], "capacity": "slow"},
        {"name": ["Вторая труба", "Second pipe"], "glyph": "inlet", "start": "0", "stages": [["0", "faster"], ["volume/faster", "0"]], "capacity": "volume"},
      ],
      period: "minute",
      separateStocks: true,
      definitions: {
        slower: "x-adv",
        faster: "x",
        volume: "fast",
      },
    },
    entries: [
      {
        id: "exercise-pipe-different-fast",
        title: ["Разные ёмкости. Расход трубы с большей подачей", "Different capacities. Flow rate of the pipe that supplies more per minute"],
        category: ["Определение расхода воды в трубах", "Finding pipe flow rates"],
        level: "Профильный",
        setting: "tank",
        values: {"slow": "500", "fast": "375", "adv": "5", "gap": "10"},
        answer: "25",
      },
    ],
  },
  {
    model: {
      givens: {
        joint: ["d", "Время совместной работы", "Joint completion time"],
        one: ["d", "Время работы первого", "First work interval"],
        two: ["d", "Время работы второго", "Second work interval"],
        job: ["job", "Вся работа", "Whole job"],
      },
      ask: ["d", "Время работы первого по отдельности", "Time for the first worker alone"],
      statement: [
        "Вместе двое выполняют {job} за {joint}. Первый за {one} выполняет столько же, сколько второй за {two}. {question}",
        "Two workers finish {job} together in {joint}. The first does as much in {one} as the second in {two}. {question}",
      ],
      derivation: {
        calculations: {
          relative: ["one/two", "1"],
          factor: ["1+relative", "1"],
          jointRate: ["job/joint", "job/d"],
          firstRate: ["jointRate/factor", "job/d"],
          time: ["job/firstRate", "d"],
        },
        answer: "time",
        steps: [
          [["Сравниваем производительности", "Compare the two work rates"], [
            "Обозначим через A одинаковый объём, который первый и второй рабочие выполнили за указанные промежутки времени.",
            "Let A be the equal amount each worker completed in their measured interval.",
          ], {
            title: ["Равные объёмы работы", "Equal amounts of work"],
            rowHeading: ["Рабочий", "Worker"],
            columns: [["Объём, ед. работы", "Amount, jobs"], ["Длительность, сут", "Duration, d"], ["Производительность, ед. работы/сут", "Rate, jobs/day"]],
            rows: [
              {label:["Первый", "First"], values:[["A", "A"], ["{one!}", "{one!}"], ["A/{one!}", "A/{one!}"]]},
              {label:["Второй", "Second"], values:[["A", "A"], ["{two!}", "{two!}"], ["A/{two!}", "A/{two!}"]]},
            ],
            followup: [
              "Делим производительность второго на производительность первого. Объём A сокращается. Отношение равно {one!} ÷ {two!} = {relative!}.",
              "Divide the second worker’s rate by the first worker’s rate. A cancels, so the ratio is {one!} ÷ {two!} = {relative!}.",
            ],
          }],
          [["Находим производительность первого", "Find the first worker’s rate"], [
            "Вместе они выполняют {job!} ÷ {joint!} = {jointRate}. Если принять производительность первого за единицу, то совместная производительность равна 1 + {relative!} = {factor!}. Поэтому первый выполняет {jointRate!} ÷ {factor!} = {firstRate}.",
            "Together they complete {job!} ÷ {joint!} = {jointRate}. The combined rate is 1 + {relative!} = {factor!} times the first worker’s rate. Divide to find the first worker’s rate of {jointRate!} ÷ {factor!} = {firstRate}.",
          ]],
          [["Находим время работы в одиночку", "Find the first worker’s solo time"], [
            "Делим весь объём на производительность первого рабочего. Он справится за {job!} ÷ {firstRate!} = {time}.",
            "Divide the full amount by the first worker’s rate. Working alone takes {job!} ÷ {firstRate!} = {time}.",
          ]],
        ],
      },
      topics: ["math:rates", "math:comparison"],
      equations: [
        ["x", "joint*(1+one/two)", "d"],
      ],
      environment: "work",
      unit: "job",
      extent: "job",
      duration: "joint",
      runs: [
        {"name": ["Рабочий 1", "Worker 1"], "glyph": "worker", "start": "0", "stages": [["0", "job/x"]]},
        {"name": ["Рабочий 2", "Worker 2"], "glyph": "worker", "start": "0", "stages": [["0", "job/x*one/two"]]},
      ],
    },
    entries: [
      {
        id: "exercise-equal-contributions-1",
        title: ["Время работы по отдельности, если известны равные объёмы работы", "Working alone, given equal amounts of work"],
        category: ["Совместная работа", "Working together"],
        level: "Профильный",
        setting: "work",
        values: {"joint": "12", "one": "2", "two": "3", "job": "1"},
        answer: "20",
      },
      {
        id: "exercise-equal-contributions-2",
        title: ["Когда рабочий закончит задание, если будет работать один?", "When does the worker finish the job when working alone?"],
        category: ["Совместная работа", "Working together"],
        level: "Базовый",
        setting: "work",
        values: {"joint": "2", "one": "1", "two": "2", "job": "1"},
        answer: "3",
      },
    ],
  },
  {
    model: {
      givens: {
        solo: ["h", "Время работы в одиночку", "Solo completion time"],
        delay: ["h", "Интервал между стартами", "Departure interval"],
        job: ["job", "Вся работа", "Whole job"],
      },
      ask: ["h", "Время выполнения заказа от начала", "Elapsed time for the order"],
      statement: [
        "Каждому рабочему нужно {solo}, чтобы выполнить {job}. Второй присоединяется к первому через {delay} после начала работы. {question}",
        "Each worker takes {solo} to finish {job} alone. The second joins the first after {delay}. {question}",
      ],
      derivation: {
        calculations: {
          soloRemainder: ["solo-delay", "h"],
          together: ["soloRemainder/2", "h"],
          time: ["delay+together", "h"],
        },
        answer: "time",
        positive: ["soloRemainder"],
        steps: [
          [["Находим время на оставшуюся работу", "Find how long the remaining work would take alone"], [
            "К приходу второго первый рабочий уже отработал {delay}. Если бы он продолжил один, ему понадобилось бы ещё {solo!} − {delay!} = {soloRemainder}.",
            "By the time the second worker joins, the first has already worked for {delay}. Finishing alone would take another {solo!} − {delay!} = {soloRemainder}.",
          ]],
          [["Учитываем совместную работу", "Account for working together"], [
            "У рабочих одинаковая производительность. Вдвоём они работают вдвое быстрее, поэтому заканчивают оставшуюся часть за {soloRemainder!} ÷ 2 = {together}.",
            "The workers have the same rate. Together they work twice as fast, so they finish the rest in {soloRemainder!} ÷ 2 = {together}.",
          ]],
          [["Считаем время от начала заказа", "Count from the start of the order"], [
            "Складываем длительности двух последовательных этапов работы.",
            "Add the durations of the two consecutive stages.",
          ], {
            title: ["Время по этапам", "Time by stage"],
            rowHeading: ["Этап", "Stage"],
            columns: [["Число рабочих", "Number of workers"], ["Длительность, ч", "Duration, h"]],
            rows: [
              {label:["В одиночку", "Alone"], values:[["1", "1"], ["{delay!}", "{delay!}"]]},
              {label:["Вместе", "Together"], values:[["2", "2"], ["{soloRemainder!} ÷ 2 = {together!}", "{soloRemainder!} ÷ 2 = {together!}"]]},
              {label:["Итого", "Total"], values:[["—", "—"], ["{delay!} + {together!} = {time!}", "{delay!} + {together!} = {time!}"]], total:true},
            ],
          }],
        ],
      },
      topics: ["math:rates", "math:stages"],
      equations: [
        ["x", "(solo+delay)/2", "h"],
      ],
      environment: "work",
      unit: "job",
      extent: "job",
      duration: "x",
      runs: [
        {"name": ["Рабочий 1", "Worker 1"], "glyph": "worker", "start": "0", "stages": [["0", "job/solo"]]},
        {"name": ["Рабочий 2", "Worker 2"], "glyph": "worker", "start": "0", "stages": [["delay", "job/solo"]]},
      ],
    },
    entries: [
      {
        id: "exercise-staggered-workers",
        title: ["Второй рабочий приступает к заказу позже", "The second worker joins the job later"],
        category: ["Начало работы в разное время", "Starting work at different times"],
        level: "Профильный",
        setting: "work",
        values: {"solo": "15", "delay": "3", "job": "1"},
        answer: "9",
      },
    ],
  },
  {
    model: {
      givens: {
        A: ["h", "Первое время", "First completion time"],
        B: ["h", "Второе время", "Second completion time"],
        job: ["job", "Вся работа", "Whole job"],
      },
      ask: ["h", "Время совместной работы", "Time working all together"],
      statement: [
        "Два мастера выполняют один заказ ({job}). По отдельности им нужно {A}, {B} соответственно. {question}",
        "Two workers complete an order ({job}). Working separately, they take {A}, {B}, respectively. {question}",
      ],
      derivation: {
        calculations: {
          firstRate: ["job/A", "job/h"],
          secondRate: ["job/B", "job/h"],
          combined: ["firstRate+secondRate", "job/h"],
          time: ["job/combined", "h"],
        },
        answer: "time",
        steps: [
          [["Находим производительность каждого", "Find each worker’s rate"], [
            "Делим объём заказа на время работы каждого мастера.",
            "Divide the size of the order by each worker’s solo time.",
          ], completionModel(false, [
            [["Первый мастер", "First worker"], "A", "firstRate"],
            [["Второй мастер", "Second worker"], "B", "secondRate"],
          ])],
          [["Складываем производительности", "Add the work rates"], [
            "За один и тот же час оба мастера выполняют свою часть работы. Вместе это {firstRate!} + {secondRate!} = {combined}.",
            "In the same hour each worker contributes at their own rate. Together they complete {firstRate!} + {secondRate!} = {combined}.",
          ]],
          [["Находим время на весь заказ", "Find the time to finish the order"], [
            "Делим объём заказа на общую производительность. Вместе мастера справятся за {job!} ÷ {combined!} = {time}.",
            "Divide the size of the order by the combined rate. Working together takes {job!} ÷ {combined!} = {time}.",
          ]],
        ],
      },
      topics: ["math:rates", "math:comparison"],
      equations: [
        ["x", "job/total", "h"],
      ],
      environment: "work",
      unit: "job",
      extent: "job",
      duration: "x",
      runs: [
        {"name": ["Мастер 1", "Worker 1"], "glyph": "worker", "start": "0", "stages": [["0", "job/A"]]},
        {"name": ["Мастер 2", "Worker 2"], "glyph": "worker", "start": "0", "stages": [["0", "job/B"]]},
      ],
      period: "hour",
      definitions: {
        total: "job/A+job/B",
      },
    },
    entries: [
      {
        id: "exercise-worker-solo-times-1",
        title: ["За сколько времени два мастера выполнят заказ вместе?", "How long do two craftspeople take to finish an order together?"],
        category: ["Совместная работа", "Working together"],
        level: "Профильный",
        setting: "work",
        values: {"A": "12", "B": "6", "job": "1"},
        answer: "4",
      },
      {
        id: "exercise-worker-solo-times-2",
        title: ["За сколько времени двое выполнят заказ вместе?", "How long do two workers take to complete the order together?"],
        category: ["Совместная работа", "Working together"],
        level: "Базовый",
        setting: "work",
        values: {"A": "6", "B": "3", "job": "1"},
        answer: "2",
      },
    ],
  },
  {
    model: {
      givens: {
        A: ["min", "Первое время", "First completion time"],
        B: ["min", "Второе время", "Second completion time"],
        C: ["min", "Третье время", "Third completion time"],
        job: ["job", "Вся работа", "Whole job"],
      },
      ask: ["min", "Время совместной работы", "Time working all together"],
      statement: [
        "Три насоса наполняют один бак ({job}). По отдельности им нужно {A}, {B} и {C} соответственно. {question}",
        "Three pumps fill a tank ({job}). Working separately, they take {A}, {B} and {C}, respectively. {question}",
      ],
      derivation: {
        calculations: {
          firstRate: ["job/A", "job/min"],
          secondRate: ["job/B", "job/min"],
          thirdRate: ["job/C", "job/min"],
          combined: ["firstRate+secondRate+thirdRate", "job/min"],
          time: ["job/combined", "min"],
        },
        answer: "time",
        steps: [
          [["Сколько подаёт каждый насос за минуту?", "How much does each pump deliver in a minute?"], [
            "Делим объём бака на время работы каждого насоса.",
            "Divide the tank’s capacity by each pump’s solo time.",
          ], completionModel(true, [
            [["Насос 1", "Pump 1"], "A", "firstRate"],
            [["Насос 2", "Pump 2"], "B", "secondRate"],
            [["Насос 3", "Pump 3"], "C", "thirdRate"],
          ])],
          [["Складываем расходы", "Add the pump rates"], [
            "Вода поступает из всех трёх насосов одновременно. Общий расход равен {firstRate!} + {secondRate!} + {thirdRate!} = {combined}.",
            "All three pumps deliver water at the same time. The combined rate is {firstRate!} + {secondRate!} + {thirdRate!} = {combined}.",
          ]],
          [["Находим время наполнения", "Find the time to fill the tank"], [
            "Делим объём бака на общий расход. Бак наполнится за {job!} ÷ {combined!} = {time}.",
            "Divide the tank’s capacity by the combined rate. The tank fills in {job!} ÷ {combined!} = {time}.",
          ]],
        ],
      },
      topics: ["math:rates", "math:comparison"],
      equations: [
        ["x", "job/total", "min"],
      ],
      environment: "tank",
      unit: "job",
      extent: "job",
      duration: "x",
      runs: [
        {"name": ["Насос 1", "Pump 1"], "glyph": "inlet", "start": "0", "stages": [["0", "job/A"]]},
        {"name": ["Насос 2", "Pump 2"], "glyph": "inlet", "start": "0", "stages": [["0", "job/B"]]},
        {"name": ["Насос 3", "Pump 3"], "glyph": "inlet", "start": "0", "stages": [["0", "job/C"]]},
      ],
      period: "minute",
      definitions: {
        total: "job/A+job/B+job/C",
      },
    },
    entries: [
      {
        id: "exercise-pump-solo-times-1",
        title: ["Три насоса наполняют резервуар вместе", "Three pumps fill the tank together"],
        category: ["Трубы и насосы по отдельности и вместе", "Pipes and pumps alone and together"],
        level: "Профильный",
        setting: "tank",
        values: {"A": "20", "B": "30", "C": "60", "job": "1"},
        answer: "10",
      },
      {
        id: "exercise-pump-solo-times-2",
        title: ["Три трубы наполняют бак вместе", "Three pipes fill a tank together"],
        category: ["Трубы и насосы по отдельности и вместе", "Pipes and pumps alone and together"],
        level: "Базовый",
        setting: "tank",
        values: {"A": "19", "B": "57", "C": "76", "job": "1"},
        answer: "12",
      },
    ],
  },
  {
    model: {
      givens: {
        A: ["h", "Первое время", "First completion time"],
        B: ["h", "Второе время", "Second completion time"],
        C: ["h", "Третье время", "Third completion time"],
        job: ["job", "Вся работа", "Whole job"],
      },
      ask: ["h", "Время совместной работы", "Time working all together"],
      statement: [
        "Для покраски забора объём работы принят за {job}. Игорь и Паша справляются за {A}, Паша и Володя — за {B}, Игорь и Володя — за {C}. {question}",
        "Take the entire fence as {job}. Pairs 1–2, 2–3 and 1–3 finish in {A}, {B} and {C}, respectively. {question}",
      ],
      derivation: {
        calculations: {
          firstPair: ["job/A", "job/h"],
          secondPair: ["job/B", "job/h"],
          thirdPair: ["job/C", "job/h"],
          pairSum: ["firstPair+secondPair+thirdPair", "job/h"],
          combined: ["pairSum/2", "job/h"],
          time: ["job/combined", "h"],
        },
        answer: "time",
        steps: [
          [["Находим производительность каждой пары", "Find each pair’s work rate"], [
            "Для каждой пары делим объём работы на её время.",
            "For each pair, divide the whole job by its time.",
          ], completionModel(false, [
            [["Игорь и Паша", "Workers 1 and 2"], "A", "firstPair"],
            [["Паша и Володя", "Workers 2 and 3"], "B", "secondPair"],
            [["Игорь и Володя", "Workers 1 and 3"], "C", "thirdPair"],
          ])],
          [["Учитываем каждого один раз", "Count each worker once"], [
            "Каждый из троих входит ровно в две пары. Сумма производительностей пар {firstPair!} + {secondPair!} + {thirdPair!} = {pairSum} учитывает работу каждого дважды. Поэтому производительность троих равна {pairSum!} ÷ 2 = {combined}.",
            "Each worker appears in exactly two pairs. Adding the pair rates gives {firstPair!} + {secondPair!} + {thirdPair!} = {pairSum} and counts each worker twice. The rate for all three is {pairSum!} ÷ 2 = {combined}.",
          ]],
          [["Находим время работы втроём", "Find the time for all three together"], [
            "При общей производительности {combined} на всю работу уйдёт {job!} ÷ {combined!} = {time}.",
            "At the combined rate of {combined}, the whole job takes {job!} ÷ {combined!} = {time}.",
          ]],
        ],
      },
      topics: ["math:rates", "math:comparison"],
      equations: [
        ["x", "job/total", "h"],
      ],
      environment: "work",
      unit: "job",
      extent: "job",
      duration: "x",
      runs: [
        {"name": ["Мастер 1", "Worker 1"], "glyph": "worker", "start": "0", "stages": [["0", "total-job/B"]]},
        {"name": ["Мастер 2", "Worker 2"], "glyph": "worker", "start": "0", "stages": [["0", "total-job/C"]]},
        {"name": ["Мастер 3", "Worker 3"], "glyph": "worker", "start": "0", "stages": [["0", "total-job/A"]]},
      ],
      period: "hour",
      definitions: {
        total: "(job/A+job/B+job/C)/2",
      },
    },
    entries: [
      {
        id: "exercise-worker-pair-times-1",
        title: ["За сколько времени трое ребят покрасят забор вместе?", "How long will three boys take to paint a fence together?"],
        category: ["Совместная работа", "Working together"],
        level: "Профильный",
        setting: "work",
        values: {"A": "9", "B": "12", "C": "18", "job": "1"},
        answer: "8",
      },
      {
        id: "exercise-worker-pair-times-2",
        title: ["Трое работают вместе. Известно время работы каждой пары", "Three workers work together. The time for each pair is known"],
        category: ["Совместная работа", "Working together"],
        level: "Базовый",
        setting: "work",
        values: {"A": "24", "B": "28", "C": "56", "job": "1"},
        answer: "21",
      },
    ],
  },
  {
    model: {
      givens: {
        A: ["min", "Первое время", "First completion time"],
        B: ["min", "Второе время", "Second completion time"],
        C: ["min", "Третье время", "Third completion time"],
        job: ["job", "Вся работа", "Whole job"],
      },
      ask: ["min", "Время совместной работы", "Time working all together"],
      statement: [
        "Для заполнения бассейна объём работы принят за {job}. Первый и второй насосы справляются за {A}, второй и третий — за {B}, первый и третий — за {C}. {question}",
        "Take the entire pool as {job}. Pairs 1–2, 2–3 and 1–3 finish in {A}, {B} and {C}, respectively. {question}",
      ],
      derivation: {
        calculations: {
          firstPair: ["job/A", "job/min"],
          secondPair: ["job/B", "job/min"],
          thirdPair: ["job/C", "job/min"],
          pairSum: ["firstPair+secondPair+thirdPair", "job/min"],
          combined: ["pairSum/2", "job/min"],
          time: ["job/combined", "min"],
        },
        answer: "time",
        steps: [
          [["Находим расход каждой пары", "Find each pair’s flow rate"], [
            "Делим объём бассейна на время наполнения каждой парой.",
            "Divide the pool’s capacity by the time for each pair.",
          ], completionModel(true, [
            [["Насосы 1 и 2", "Pumps 1 and 2"], "A", "firstPair"],
            [["Насосы 2 и 3", "Pumps 2 and 3"], "B", "secondPair"],
            [["Насосы 1 и 3", "Pumps 1 and 3"], "C", "thirdPair"],
          ])],
          [["Учитываем каждый насос один раз", "Count each pump once"], [
            "Каждый насос входит ровно в две пары. Сумма расходов пар {firstPair!} + {secondPair!} + {thirdPair!} = {pairSum} учитывает каждый насос дважды. Поэтому расход трёх насосов равен {pairSum!} ÷ 2 = {combined}.",
            "Each pump appears in exactly two pairs. Adding the pair rates gives {firstPair!} + {secondPair!} + {thirdPair!} = {pairSum} and counts each pump twice. The flow rate for all three is {pairSum!} ÷ 2 = {combined}.",
          ]],
          [["Находим время наполнения", "Find the time to fill the pool"], [
            "Делим объём бассейна на расход трёх насосов. Вместе они наполнят бассейн за {job!} ÷ {combined!} = {time}.",
            "Divide the pool’s capacity by the combined rate. The three pumps fill the pool in {job!} ÷ {combined!} = {time}.",
          ]],
        ],
      },
      topics: ["math:rates", "math:comparison"],
      equations: [
        ["x", "job/total", "min"],
      ],
      environment: "tank",
      unit: "job",
      extent: "job",
      duration: "x",
      runs: [
        {"name": ["Насос 1", "Pump 1"], "glyph": "inlet", "start": "0", "stages": [["0", "total-job/B"]]},
        {"name": ["Насос 2", "Pump 2"], "glyph": "inlet", "start": "0", "stages": [["0", "total-job/C"]]},
        {"name": ["Насос 3", "Pump 3"], "glyph": "inlet", "start": "0", "stages": [["0", "total-job/A"]]},
      ],
      period: "minute",
      definitions: {
        total: "(job/A+job/B+job/C)/2",
      },
    },
    entries: [
      {
        id: "exercise-pump-pair-times-1",
        title: ["Три насоса наполняют бассейн. Известно время каждой пары", "Three pumps fill a pool. The time for each pair is known"],
        category: ["Трубы и насосы по отдельности и вместе", "Pipes and pumps alone and together"],
        level: "Профильный",
        setting: "tank",
        values: {"A": "9", "B": "14", "C": "18", "job": "1"},
        answer: "8.4",
      },
      {
        id: "exercise-pump-pair-times-2",
        title: ["Три насоса у бассейна", "Three pumps at a swimming pool"],
        category: ["Трубы и насосы по отдельности и вместе", "Pipes and pumps alone and together"],
        level: "Базовый",
        setting: "tank",
        values: {"A": "9", "B": "12", "C": "18", "job": "1"},
        answer: "8",
      },
    ],
  },
  {
    model: {
      givens: {
        joint: ["min", "Время вместе", "Joint time"],
        solo: ["min", "Время по отдельности", "Solo time"],
        job: ["job", "Вся работа", "Whole job"],
      },
      ask: ["min", "Время работы Даши по отдельности", "Time for dasha alone"],
      statement: [
        "Даша с Машей пропалывают грядку ({job}) за {joint}, а Маша одна за {solo}. {question}",
        "Dasha and Masha weed a garden bed ({job}) in {joint}. Masha alone takes {solo}. {question}",
      ],
      topics: ["math:comparison", "math:rates"],
      equations: [
        ["1/x", "1/joint-1/solo", "1/min"],
      ],
      environment: "work",
      unit: "job",
      extent: "job",
      duration: "joint",
      runs: [
        {"name": ["Даша", "Dasha"], "glyph": "worker", "start": "0", "stages": [["0", "job/x"]]},
        {"name": ["Маша", "Masha"], "glyph": "worker", "start": "0", "stages": [["0", "job/solo"]]},
      ],
    },
    entries: [
      {
        id: "exercise-garden-bed",
        title: ["За сколько времени Даша прополет грядку сама?", "How long does Dasha take to weed the garden bed alone?"],
        category: ["Совместная работа", "Working together"],
        level: "Профильный",
        setting: "work",
        values: {"joint": "12", "solo": "20", "job": "1"},
        answer: "30",
      },
    ],
  },
  {
    model: {
      givens: {
        joint: ["h", "Время вместе", "Joint time"],
        solo: ["h", "Время по отдельности", "Solo time"],
        job: ["job", "Вся работа", "Whole job"],
      },
      ask: ["h", "Время работы второй трубы по отдельности", "Time for second pipe alone"],
      statement: [
        "Две трубы вместе наполняют бассейн ({job}) за {joint}. Первой трубе одной требуется {solo}. {question}",
        "Two pipes fill a pool ({job}) together in {joint}. The first pipe alone takes {solo}. {question}",
      ],
      topics: ["math:comparison", "math:rates"],
      equations: [
        ["1/x", "1/joint-1/solo", "1/h"],
      ],
      environment: "tank",
      unit: "job",
      extent: "job",
      duration: "joint",
      runs: [
        {"name": ["Вторая труба", "Second pipe"], "glyph": "inlet", "start": "0", "stages": [["0", "job/x"]]},
        {"name": ["Первая труба", "First pipe"], "glyph": "inlet", "start": "0", "stages": [["0", "job/solo"]]},
      ],
    },
    entries: [
      {
        id: "exercise-pool-second-pipe",
        title: ["За сколько времени вторая труба наполнит бак одна?", "How long does the second pipe take to fill the tank on its own?"],
        category: ["Трубы и насосы по отдельности и вместе", "Pipes and pumps alone and together"],
        level: "Профильный",
        setting: "tank",
        values: {"joint": "18/5", "solo": "6", "job": "1"},
        answer: "9",
      },
    ],
  },
  {
    model: {
      givens: {
        joint: ["min", "Время вместе", "Joint time"],
        gap: ["min", "Разность времени", "Time difference"],
        job: ["job", "Вся работа", "Whole job"],
      },
      ask: ["min", "Время работы по отдельности — вторая труба", "Solo time for the second pipe"],
      statement: [
        "Две трубы вместе наполняют бак ({job}) за {joint}. Вторая труба справляется с этой задачей на {gap} быстрее, чем первая труба. {question}",
        "Together the two devices fill a tank ({job}) in {joint}. The second pipe alone takes {gap} less than the first pipe. {question}",
      ],
      topics: ["math:rates", "math:comparison"],
      equations: [
        ["1/x+1/(x+gap)", "1/joint", "1/min"],
      ],
      environment: "tank",
      unit: "job",
      extent: "job",
      duration: "joint",
      runs: [
        {"name": ["Вторая труба", "Second pipe"], "glyph": "inlet", "start": "0", "stages": [["0", "job/x"]]},
        {"name": ["Первая труба", "First pipe"], "glyph": "inlet", "start": "0", "stages": [["0", "job/(x+gap)"]]},
      ],
    },
    entries: [
      {
        id: "exercise-pool-solo",
        title: ["Две трубы наполняют бак по отдельности и вместе", "Two pipes fill a tank on their own and together"],
        category: ["Трубы и насосы по отдельности и вместе", "Pipes and pumps alone and together"],
        level: "Профильный",
        setting: "tank",
        values: {"joint": "4", "gap": "6", "job": "1"},
        answer: "6",
      },
    ],
  },
  {
    model: {
      givens: {
        joint: ["min", "Время вместе", "Joint time"],
        gap: ["min", "Разность времени", "Time difference"],
        job: ["job", "Вся работа", "Whole job"],
      },
      ask: ["min", "Время работы по отдельности — второй фильтр", "Solo time for the second filter"],
      statement: [
        "Два фильтра вместе очищают цистерну ({job}) за {joint}. Второй фильтр справляется с этой задачей на {gap} быстрее, чем первый фильтр. {question}",
        "Together the two devices clean a tank of water ({job}) in {joint}. The second filter alone takes {gap} less than the first filter. {question}",
      ],
      topics: ["math:rates", "math:comparison"],
      equations: [
        ["1/x+1/(x+gap)", "1/joint", "1/min"],
      ],
      environment: "tank",
      unit: "job",
      extent: "job",
      duration: "joint",
      runs: [
        {"name": ["Второй фильтр", "Second filter"], "glyph": "inlet", "start": "0", "stages": [["0", "job/x"]]},
        {"name": ["Первый фильтр", "First filter"], "glyph": "inlet", "start": "0", "stages": [["0", "job/(x+gap)"]]},
      ],
    },
    entries: [
      {
        id: "exercise-tank-filters",
        title: ["Сколько времени займёт очистка одним фильтром?", "How long does cleaning take with one filter?"],
        category: ["Совместная работа", "Working together"],
        level: "Профильный",
        setting: "work",
        values: {"joint": "30", "gap": "25", "job": "1"},
        answer: "50",
      },
    ],
  },
  {
    model: {
      givens: {
        joint: ["min", "Время вместе", "Joint time"],
        gap: ["min", "Разность времени", "Time difference"],
        job: ["job", "Вся работа", "Whole job"],
      },
      ask: ["min", "Время работы по отдельности — первый принтер", "Solo time for the first printer"],
      statement: [
        "Два принтера вместе расходуют пачку бумаги ({job}) за {joint}. Первый принтер справляется с этой задачей на {gap} быстрее, чем второй принтер. {question}",
        "Together the two devices use a pack of paper ({job}) in {joint}. The first printer alone takes {gap} less than the second printer. {question}",
      ],
      topics: ["math:rates", "math:comparison"],
      equations: [
        ["1/x+1/(x+gap)", "1/joint", "1/min"],
      ],
      environment: "work",
      unit: "job",
      extent: "job",
      duration: "joint",
      runs: [
        {"name": ["Первый принтер", "First printer"], "glyph": "worker", "start": "0", "stages": [["0", "job/x"]]},
        {"name": ["Второй принтер", "Second printer"], "glyph": "worker", "start": "0", "stages": [["0", "job/(x+gap)"]]},
      ],
    },
    entries: [
      {
        id: "exercise-printer-paper",
        title: ["Два принтера расходуют пачку бумаги", "Two printers use up a pack of paper"],
        category: ["Совместная работа", "Working together"],
        level: "Профильный",
        setting: "work",
        values: {"joint": "12", "gap": "10", "job": "1"},
        answer: "20",
      },
    ],
  },
  {
    model: {
      givens: {
        sample: ["L", "Объём пробы", "Sample volume"],
        one: ["min", "Время первого насоса", "First pump time"],
        two: ["min", "Время второго насоса", "Second pump time"],
        target: ["L", "Общий объём", "Target volume"],
      },
      ask: ["min", "Время перекачки вместе", "Joint pumping time"],
      statement: [
        "Первый насос перекачивает {sample} за {one}, второй — тот же объём за {two}. Вместе им нужно перекачать {target}. {question}",
        "One pump moves {sample} in {one}. The other moves the same volume in {two}. Together they must pump {target}. {question}",
      ],
      derivation: {
        calculations: {
          firstRate: ["sample/one", "L/min"],
          secondRate: ["sample/two", "L/min"],
          combined: ["firstRate+secondRate", "L/min"],
          time: ["target/combined", "min"],
        },
        answer: "time",
        steps: [
          [["Находим расход каждого насоса", "Find each pump’s flow rate"], [
            "Расход показывает, сколько воды насос перекачивает за минуту. Чтобы найти его, делим объём пробы на длительность опыта.",
            "The flow rate is the amount a pump moves in one minute. Divide the sample volume by the trial duration.",
          ], {
            title: ["Отдельные опыты", "Individual trials"],
            rowHeading: ["Насос", "Pump"],
            columns: [["Объём, л", "Volume, L"], ["Длительность, мин", "Duration, min"], ["Расход, л/мин", "Flow rate, L/min"]],
            rows: [
              {label: ["Первый", "First"], values: [["{sample!}", "{sample!}"], ["{one!}", "{one!}"], ["{sample!} ÷ ({one!}) = {firstRate!}", "{sample!} ÷ ({one!}) = {firstRate!}"]]},
              {label: ["Второй", "Second"], values: [["{sample!}", "{sample!}"], ["{two!}", "{two!}"], ["{sample!} ÷ ({two!}) = {secondRate!}", "{sample!} ÷ ({two!}) = {secondRate!}"]]},
            ],
          }],
          [["Складываем расходы", "Add the flow rates"], [
            "За каждую минуту оба насоса подают воду. Общий расход равен {firstRate!} + {secondRate!} = {combined}.",
            "Both pumps move water in the same minute. The combined flow rate is {firstRate!} + {secondRate!} = {combined}.",
          ]],
          [["Находим время перекачки", "Find how long pumping takes"], [
            "Делим нужный объём {target} на общий расход. Получаем {target!} ÷ {combined!} = {time}.",
            "Divide the required volume of {target} by the combined rate. Pumping takes {target!} ÷ {combined!} = {time}.",
          ]],
        ],
      },
      topics: ["math:rates"],
      equations: [
        ["x", "target/(sample/one+sample/two)", "min"],
      ],
      environment: "tank",
      unit: "L",
      extent: "target",
      duration: "x",
      runs: [
        {"name": ["Первый насос", "First pump"], "glyph": "inlet", "start": "0", "stages": [["0", "sample/one"]]},
        {"name": ["Второй насос", "Second pump"], "glyph": "inlet", "start": "0", "stages": [["0", "sample/two"]]},
      ],
      period: "minute",
    },
    entries: [
      {
        id: "exercise-garden-pumps",
        title: ["Два насоса перекачивают воду вместе", "Two pumps transfer a volume of water together"],
        category: ["Трубы и насосы по отдельности и вместе", "Pipes and pumps alone and together"],
        level: "Профильный",
        setting: "tank",
        values: {"sample": "5", "one": "2", "two": "3", "target": "25"},
        answer: "6",
      },
    ],
  },
  {
    model: {
      givens: {
        a: ["item/h", "Темп Пети", "Petya’s rate"],
        b: ["item/h", "Темп Вани", "Vanya’s rate"],
        mins: ["min", "Интервал времени", "Time interval"],
      },
      ask: ["item", "Число вопросов в тесте", "Number of questions"],
      statement: [
        "Петя и Ваня одновременно приступили к одинаковым тестам. Их темпы равны {a} и {b}. Петя завершил свой тест на {mins} позже. {question}",
        "Petya and Vanya start identical tests together, answering at {a} and {b}, respectively. Petya finishes {mins} later. {question}",
      ],
      derivation: {
        calculations: {
          oneQuestion: ["1", "item"],
          petyaTime: ["oneQuestion/a", "min"],
          vanyaTime: ["oneQuestion/b", "min"],
          difference: ["petyaTime-vanyaTime", "min"],
          count: ["oneQuestion*mins/difference", "item"],
        },
        answer: "count",
        steps: [
          [["Переходим от темпа ко времени на вопрос", "Convert each rate to time per question"], [
            "В часе 60 минут. Время на один вопрос получаем, разделив 60 минут на число вопросов за час.",
            "There are 60 minutes in an hour. Divide 60 minutes by the number of questions each boy answers in an hour.",
          ], {
            title: ["Один вопрос в каждом тесте", "One question in each test"],
            rowHeading: ["Ученик", "Student"],
            columns: [["Вопросов за час", "Questions per hour"], ["Время на вопрос, мин", "Time per question, min"]],
            rows: [
              {label: ["Петя", "Petya"], values: [["{a!}", "{a!}"], ["60 ÷ ({a!}) = {petyaTime!}", "60 ÷ ({a!}) = {petyaTime!}"]]},
              {label: ["Ваня", "Vanya"], values: [["{b!}", "{b!}"], ["60 ÷ ({b!}) = {vanyaTime!}", "60 ÷ ({b!}) = {vanyaTime!}"]]},
            ],
          }],
          [["Находим отставание на одном вопросе", "Find the difference for one question"], [
            "Петя тратит на каждый вопрос на {petyaTime!} − {vanyaTime!} = {difference} больше. Эта разница накапливается за весь тест.",
            "Petya takes {petyaTime!} − {vanyaTime!} = {difference} longer for each question. The difference adds up over the whole test.",
          ]],
          [["Находим число вопросов", "Find the number of questions"], [
            "К концу теста разница во времени составила {mins}. Делим её на разницу для одного вопроса. Число вопросов равно {mins!} ÷ {difference!} = {count!}.",
            "The total difference is {mins}. Divide that by the difference per question. The number of questions is {mins!} ÷ {difference!} = {count!}.",
          ]],
        ],
      },
      topics: ["math:rates"],
      equations: [
        ["x/a-x/b", "mins", "min"],
      ],
      environment: "work",
      unit: "item",
      extent: "x",
      duration: "x/a",
      runs: [
        {"name": ["Петя", "Petya"], "glyph": "worker", "start": "0", "stages": [["0", "a"], ["x/a", "0"]]},
        {"name": ["Ваня", "Vanya"], "glyph": "worker", "start": "0", "stages": [["0", "b"], ["x/b", "0"]]},
      ],
      separateStocks: true,
    },
    entries: [
      {
        id: "exercise-test-questions",
        title: ["Сколько вопросов было в тесте?", "How many questions were on the test?"],
        category: ["Объём работы по времени и производительности", "Amount of work from time and work rates"],
        level: "Профильный",
        setting: "work",
        values: {"a": "8", "b": "9", "mins": "20"},
        answer: "24",
      },
    ],
  },
  {
    model: {
      givens: {
        area: ["m²", "Площадь укладки", "Area to tile"],
        gain: ["m²/d", "Прибавка выработки", "Daily output increase"],
        days: ["d", "Выигрыш во времени", "Time saved"],
      },
      ask: ["m²/d", "Плановая выработка за сутки", "Planned daily output"],
      statement: [
        "Мастер планирует уложить {area} плитки. Если увеличить дневную выработку на {gain}, то укладка закончится на {days} раньше. {question}",
        "A tiler plans to lay {area}. Raising daily output by {gain} would finish the job {days} earlier. {question}",
      ],
      topics: ["math:rates"],
      equations: [
        ["area/x-area/(x+gain)", "days", "d"],
      ],
      environment: "work",
      unit: "m²",
      extent: "area",
      duration: "area/x",
      runs: [
        {"name": ["Рабочий 1", "Worker 1"], "glyph": "worker", "start": "0", "stages": [["0", "x"]]},
      ],
    },
    entries: [
      {
        id: "exercise-tiling",
        title: ["С какой скоростью планировали вести укладку?", "What was the planned installation rate?"],
        category: ["Определение производительности", "Finding work rates"],
        level: "Профильный",
        setting: "work",
        values: {"area": "175", "gain": "10", "days": "2"},
        answer: "25",
      },
    ],
  },
  {
    model: {
      givens: {
        one: ["person", "Первая бригада", "First team size"],
        two: ["person", "Вторая бригада", "Second team size"],
        move: ["person", "Перешедшие рабочие", "Workers transferred"],
        when: ["d", "Время до перехода", "Time before transfer"],
        job: ["job", "Вся работа", "Whole job"],
      },
      ask: ["d", "Полное время выполнения заказов", "Total time for the orders"],
      statement: [
        "Две бригады из {one} и {two} одновременно начинают одинаковые заказы по {job}. Работники одинаковой квалификации. Через {when} из второй бригады в первую переходят {move}. Обе заканчивают одновременно. {question}",
        "Two teams of {one} and {two} start identical orders of {job} together. Output per worker is the same. After {when}, {move} move from team two to team one. Both orders finish together. {question}",
      ],
      topics: ["math:rates", "math:stages"],
      equations: [
        ["one*x+move*(x-when)", "two*x-move*(x-when)", "person*d"],
      ],
      environment: "work",
      unit: "job",
      extent: "job",
      duration: "x",
      runs: [
        {"name": ["Рабочий 1", "Worker 1"], "glyph": "worker", "start": "0", "stages": [["0", "one*rate"], ["when", "(one+move)*rate"]]},
        {"name": ["Рабочий 2", "Worker 2"], "glyph": "worker", "start": "0", "stages": [["0", "two*rate"], ["when", "(two-move)*rate"]]},
      ],
      separateStocks: true,
      definitions: {
        rate: "job/(one*x+move*(x-when))",
      },
    },
    entries: [
      {
        id: "exercise-team-transfer",
        title: ["Часть рабочих переходит в другую бригаду", "Some workers switch teams"],
        category: ["Перераспределение работы", "Reassigning work"],
        level: "Профильный",
        setting: "work",
        values: {"one": "16", "two": "25", "move": "8", "when": "7", "job": "1"},
        answer: "16",
      },
    ],
  },
  {
    model: {
      givens: {
        count: ["item", "Число задач в наборе", "Set size"],
        target: ["item", "Индивидуальный набор", "Individual set size"],
        adv: ["item/h", "Разность темпов", "Rate difference"],
        gap: ["h", "Разность времени", "Time difference"],
      },
      ask: ["h", "Время Гоши на индивидуальный набор", "Time for Gosha’s individual set"],
      statement: [
        "Вова и Гоша решают целое число задач в час. Вова решает за час на {adv} больше. Вдвоём они решают набор из {count} на {gap} быстрее, чем один Вова. Сколько времени понадобится Гоше на {target}? {question}",
        "Vova and Gosha each solve a whole number of problems per hour. Vova’s rate exceeds Gosha’s by {adv}. Together they finish a set of {count} in {gap} less than Vova alone. Gosha’s individual set has {target}. {question}",
      ],
      topics: ["math:rates"],
      equations: [
        ["count/(r+adv)-count/(2*r+adv)", "gap", "h"],
        ["r*x", "target", "item"],
      ],
      environment: "work",
      unit: "item",
      extent: "target",
      duration: "x",
      runs: [
        {"name": ["Гоша", "Gosha"], "glyph": "worker", "start": "0", "stages": [["0", "r"]]},
      ],
      illustration: {
        r: [["item/h", "Число задач Гоши за час", "Gosha’s hourly output"], "10"],
      },
    },
    entries: [
      {
        id: "exercise-gosha-problems",
        title: ["За сколько времени Гоша решит задачи сам?", "How long will Gosha take to solve the problems on his own?"],
        category: ["Совместная работа", "Working together"],
        level: "Профильный",
        setting: "work",
        values: {"count": "33", "target": "20", "adv": "2", "gap": "5/4"},
        answer: "2",
      },
    ],
  },
  {
    model: {
      givens: {
        one: ["h", "Время ученика", "Apprentice’s solo time"],
        two: ["h", "Время токаря", "Turner’s solo time"],
        ratio: ["1", "Отношение объёмов", "Output ratio"],
        job: ["job", "Вся работа", "Whole job"],
      },
      ask: ["h", "Время до начала работы токаря", "Delay before the turner starts"],
      statement: [
        "Ученик выполняет {job} за {one}, токарь — за {two}. Ученик начинает первым, затем они заканчивают вместе. Ученик должен сделать в {ratio} раза больше деталей, чем токарь. {question}",
        "An apprentice takes {one} for {job}, a turner takes {two}. The apprentice starts first, then both finish together. The apprentice must produce {ratio} times the turner’s output. {question}",
      ],
      derivation: {
        calculations: {
          parts: ["ratio+1", "1"],
          apprenticeShare: ["ratio/parts", "1"],
          turnerShare: ["1/parts", "1"],
          apprenticeTime: ["one*apprenticeShare", "h"],
          turnerTime: ["two*turnerShare", "h"],
          delay: ["apprenticeTime-turnerTime", "h"],
        },
        answer: "delay",
        steps: [
          [["Делим общий заказ по условию", "Split the order in the stated ratio"], [
            "Они вместе выполняют {job}. Если объём работы токаря принять за одну долю, то на весь заказ приходится {ratio!} + 1 = {parts!}. Ученик выполняет {ratio!} ÷ {parts!} = {apprenticeShare!} всего заказа, токарь — 1 ÷ {parts!} = {turnerShare!}.",
            "Together they complete {job}. Count the turner’s contribution as one share. The whole order then contains {ratio!} + 1 = {parts!} shares. The apprentice does {ratio!} ÷ {parts!} = {apprenticeShare!} of the order, and the turner does 1 ÷ {parts!} = {turnerShare!}.",
          ]],
          [["Находим время работы каждого", "Find how long each person works"], [
            "Чтобы найти длительность работы каждого, умножаем его время на весь заказ на долю, которую он выполняет.",
            "Multiply each person’s solo time for the whole order by the fraction of the order they complete.",
          ], {
            title: ["Доли заказа и время работы", "Shares of the order and working times"],
            rowHeading: ["Исполнитель", "Contributor"],
            columns: [["Доля заказа", "Share of the order"], ["Время на весь заказ, ч", "Time for the whole order, h"], ["Длительность работы, ч", "Time worked, h"]],
            rows: [
              {label: ["Ученик", "Apprentice"], values: [
                ["{apprenticeShare!}", "{apprenticeShare!}"],
                ["{one!}", "{one!}"],
                ["{one!} × {apprenticeShare!} = {apprenticeTime!}", "{one!} × {apprenticeShare!} = {apprenticeTime!}"],
              ]},
              {label: ["Токарь", "Turner"], values: [
                ["{turnerShare!}", "{turnerShare!}"],
                ["{two!}", "{two!}"],
                ["{two!} × {turnerShare!} = {turnerTime!}", "{two!} × {turnerShare!} = {turnerTime!}"],
              ]},
            ],
          }],
          [["Сравниваем моменты начала", "Compare the starting times"], [
            "Оба заканчивают одновременно. Значит, токарь начинает через {apprenticeTime!} − {turnerTime!} = {delay} после ученика.",
            "They finish at the same time. The turner starts {apprenticeTime!} − {turnerTime!} = {delay} after the apprentice.",
          ]],
        ],
      },
      topics: ["math:rates", "math:stages"],
      equations: [
        ["x", "(one*ratio-two)/(ratio+1)", "h"],
      ],
      environment: "work",
      unit: "job",
      extent: "job",
      duration: "one*ratio/(ratio+1)",
      runs: [
        {"name": ["Ученик", "Apprentice"], "glyph": "worker", "start": "0", "stages": [["0", "job/one"]]},
        {"name": ["Токарь", "Turner"], "glyph": "worker", "start": "0", "stages": [["x", "job/two"]]},
      ],
    },
    entries: [
      {
        id: "exercise-apprentice",
        title: ["Когда второй рабочий должен присоединиться к первому?", "When should the second worker join the first?"],
        category: ["Начало работы в разное время", "Starting work at different times"],
        level: "Профильный",
        setting: "work",
        values: {"one": "18", "two": "12", "ratio": "2", "job": "1"},
        answer: "8",
      },
    ],
  },
  {
    model: {
      givens: {
        total: ["item", "Число печений", "Number of cookies"],
        ratio: ["1", "Отношение объёмов", "Output ratio"],
      },
      ask: ["item", "Число печений Медведя", "Cookies eaten by Bear"],
      statement: [
        "Маша и Медведь съели {total} печенья и банку варенья. Начали и закончили вместе. Сначала Маша ела варенье, Медведь — печенье, потом поменялись. Медведь ест каждый продукт в {ratio} раза быстрее Маши. Варенье разделилось поровну. {question}",
        "Masha and Bear eat {total} cookies and a jar of jam, starting and finishing together. Masha starts on jam, Bear on cookies, then they swap. Bear eats either food {ratio} times as fast as Masha. Each eats half the jam. {question}",
      ],
      derivation: {
        calculations: {
          cookieRatio: ["ratio*ratio", "1"],
          parts: ["cookieRatio+1", "1"],
          bearShare: ["cookieRatio/parts", "1"],
          cookies: ["total*bearShare", "item"],
        },
        answer: "cookies",
        steps: [
          [["Сравниваем длительность этапов по варенью", "Use the jam to compare the two stages"], [
            "На первом этапе варенье ест Маша, на втором — Медведь. Они съели поровну. Медведь ест быстрее, поэтому отношение времени Маши ко времени Медведя равно отношению скорости Медведя к скорости Маши, то есть {ratio!}.",
            "Masha eats jam in the first stage, and Bear eats jam in the second. They eat equal amounts, so the ratio of Masha’s time to Bear’s time equals the ratio of Bear’s eating rate to Masha’s, which is {ratio!}.",
          ]],
          [["Сравниваем число печений", "Compare how many cookies they eat"], [
            "Медведь ест печенье на первом этапе, а Маша — на втором. Примем темп и длительность Маши за 1 каждый. У Медведя обе величины в {ratio!} раза больше. Чтобы сравнить число печений, перемножаем эти отношения.",
            "Bear eats cookies in the first stage, and Masha eats them in the second. Set Masha’s rate and duration to 1 each. Bear’s rate and duration are both {ratio!} times as large. Multiply these ratios to compare their amounts.",
          ], {
            title: ["Печенье · сравнение с Машей", "Cookies · relative to Masha"],
            rowHeading: ["Кто и когда", "Who and when"],
            columns: [["Относительный темп", "Relative rate"], ["Относительная длительность", "Relative duration"], ["Относительный объём", "Relative amount"]],
            rows: [
              {label: ["Медведь · до обмена", "Bear · before the swap"], values: [
                ["{ratio!}", "{ratio!}"], ["{ratio!}", "{ratio!}"], ["{ratio!} × {ratio!} = {cookieRatio!}", "{ratio!} × {ratio!} = {cookieRatio!}"],
              ]},
              {label: ["Маша · после обмена", "Masha · after the swap"], values: [["1", "1"], ["1", "1"], ["1", "1"]]},
            ],
          }],
          [["Находим долю Медведя", "Find Bear’s share of the cookies"], [
            "На одну долю Маши приходится {cookieRatio!} долей Медведя. Всего долей {cookieRatio!} + 1 = {parts!}, поэтому доля Медведя равна {cookieRatio!} ÷ {parts!} = {bearShare!}. Число съеденных им печений равно {total!} × {bearShare!} = {cookies!}.",
            "For every share Masha eats, Bear eats {cookieRatio!} shares. Out of {cookieRatio!} + 1 = {parts!} shares, Bear’s fraction is {cookieRatio!} ÷ {parts!} = {bearShare!}. Bear ate {total!} × {bearShare!} = {cookies!} cookies.",
          ]],
        ],
      },
      topics: ["math:rates", "math:stages"],
      equations: [
        ["x", "(total-x)*ratio*ratio", "item"],
      ],
      environment: "work",
      unit: "item",
      extent: "total",
      duration: "elapsed+elapsed/ratio",
      runs: [
        {"name": ["Медведь", "Bear"], "glyph": "worker", "start": "0", "stages": [["0", "x/elapsed"], ["elapsed", "0"]]},
        {"name": ["Маша", "Masha"], "glyph": "worker", "start": "0", "stages": [["elapsed", "(total-x)/(elapsed/ratio)"]]},
      ],
      illustration: {
        elapsed: [["h", "Время для построения", "Illustrative duration"], "2"],
      },
    },
    entries: [
      {
        id: "exercise-bear-cookies",
        title: ["Сколько печений съел Медведь?", "How many cookies did Bear eat?"],
        category: ["Перераспределение работы", "Reassigning work"],
        level: "Базовый",
        setting: "work",
        values: {"total": "120", "ratio": "3"},
        answer: "108",
      },
    ],
  },
  {
    model: {
      givens: {
        AB: ["km", "Расстояние AB", "Distance AB"],
        AC: ["km", "Расстояние AC", "Distance AC"],
        CD: ["km", "Расстояние CD", "Distance CD"],
        DA: ["km", "Расстояние DA", "Distance DA"],
      },
      ask: ["km", "Кратчайший путь от B до C", "Shortest road distance from B to C"],
      statement: [
        "На кольцевой дороге четыре заправки. Кратчайшие расстояния между ними вдоль кольца равны AB — {AB}, AC — {AC}, CD — {CD}, DA — {DA}. {question}",
        "Four petrol stations lie on a ring road. The shortest distances along it are AB = {AB}, AC = {AC}, CD = {CD} and DA = {DA}. {question}",
      ],
      statementEvidence: {
        kind: 'shortest-ring-distances',
        fourthStation: {from:'A', to:'B', paramId:'AB'},
        loop: [
          {from:'A', to:'C', paramId:'AC'},
          {from:'C', to:'D', paramId:'CD'},
          {from:'D', to:'A', paramId:'DA'},
        ],
      },
      topics: ["math:cycle", "math:route"],
      derivation: {
        calculations: {
          circuit: ["AC+CD+DA", "km"],
          minCircuit: ["2*AB", "km"],
          gapA: ["AC+DA-CD", "km"],
          gapC: ["AC+CD-DA", "km"],
          gapD: ["CD+DA-AC", "km"],
          viaA: ["AC+DA", "km"],
          distance: ["AB-AC", "km"],
        },
        answer: "distance",
        positive: ["gapA", "gapC", "gapD"],
        steps: [
          [["Нижняя граница длины кольца", "Minimum possible lap length"], [
            "Кратчайшая дуга AB имеет длину {AB}. Она занимает не больше половины кольца, поэтому длина кольца не меньше 2 × {AB!} = {minCircuit}.",
            "The shortest arc from A to B is {AB}. It can take up at most half the ring, so the ring is at least 2 × {AB!} = {minCircuit} long.",
          ]],
          [["Где находится D", "Locating D"], [
            "Отложим от A кратчайшую дугу AC в одном направлении. Если отложить от A дугу AD в ту же сторону, расстояние между C и D окажется |{AC!} − {DA!}| км, меньше указанных в условии {CD}. Значит, кратчайшие дуги AC и AD идут от A в разные стороны.",
            "Choose a direction from A and mark off the shorter arc AC. If we mark off the shorter arc AD in the same direction, C and D will be |{AC!} − {DA!}| km apart, less than the given {CD}. So the shorter arcs AC and AD go from A in opposite directions.",
          ]],
          [["Длина кольца", "Length of the ring"], [
            "Дуга от C до D через A имеет длину {AC!} + {DA!} = {viaA}. Она длиннее кратчайшего пути CD, равного {CD}. Значит, {CD} — длина второй дуги от C до D. Складываем две дуги и получаем {viaA!} + {CD!} = {circuit}.",
            "The arc from C to D via A is {AC!} + {DA!} = {viaA}. This is longer than the given shorter distance of {CD}, so {CD} is the length of the other arc from C to D. Add the two arcs to get {viaA!} + {CD!} = {circuit}.",
          ]],
          [["Кратчайший путь от B до C", "Shortest distance from B to C"], [
            "Дуга AB длиной {AB} составляет половину кольца. На полукруге от A через C до B остаётся {AB!} − {AC!} = {distance}. Эта дуга короче половины кольца, поэтому она и есть кратчайший путь.",
            "The {AB} arc AB is half the ring. On the semicircle from A through C to B, the remaining length is {AB!} − {AC!} = {distance}. This arc is shorter than half the ring, so it gives the shortest distance.",
          ]],
        ],
      },
      equations: [
        ["2*AB", "AC+CD+DA", "km"],
        ["x", "AB-AC", "km"],
      ],
      environment: "ring",
      unit: "km",
      extent: "AC+CD+DA",
      duration: "60",
      runs: [
      ],
    },
    entries: [
      {
        id: "exercise-petrol-stations",
        title: ["Расстояние между заправками на кольцевой дороге", "Distance between petrol stations on a circular road"],
        category: ["Расстояния на кольцевой дороге", "Distances along a circular road"],
        level: "Базовый",
        setting: "ring",
        values: {"AB": "50", "AC": "40", "CD": "25", "DA": "35"},
        answer: "10",
      },
    ],
  },
  {
    model: {
      givens: {
        n: ["1", "Число прыжков", "Number of jumps"],
      },
      ask: ["1", "Число возможных конечных точек", "Number of possible endpoints"],
      statement: [
        "Кузнечик начинает в нуле. За один прыжок он перемещается ровно на один единичный отрезок влево или вправо. Всего прыжков {n}. {question}",
        "A grasshopper starts at zero and jumps one unit left or right each time. It makes exactly {n} jumps. {question}",
      ],
      topics: ["math:stages"],
      equations: [
        ["x", "n+1", "1"],
      ],
      environment: "road",
      unit: "unit",
      extent: "6",
      duration: "6",
      runs: [
      ],
    },
    entries: [
      {
        id: "exercise-grasshopper",
        title: ["В скольких точках может оказаться кузнечик за шесть прыжков?", "How many points can a grasshopper reach in six jumps?"],
        category: ["Движение по координатной прямой", "Moving on a number line"],
        level: "Базовый",
        values: {"n": "6"},
        answer: "7",
      },
    ],
  },
  {
    model: {
      givens: {
        height: ["m", "Высота дерева", "Tree height"],
        up: ["m", "Подъём за день", "Daytime climb"],
        down: ["m", "Спуск за ночь", "Nighttime descent"],
      },
      ask: ["1", "День достижения вершины", "Day of reaching the top"],
      statement: [
        "Улитка начинает у основания дерева высотой {height}. Днём она поднимается на {up}, за ночь опускается на {down}. Достигнув вершины, она останавливается. {question}",
        "A snail starts at the foot of a tree of height {height}. It climbs {up} each day and slips {down} each night. It stops on first reaching the top. {question}",
      ],
      topics: ["math:stages"],
      equations: [
      ],
      environment: "road",
      unit: "m",
      extent: "height",
      duration: "11520",
      runs: [
      ],
    },
    entries: [
      {
        id: "exercise-snail",
        title: ["Когда улитка доберётся до вершины дерева?", "When does the snail reach the top of the tree?"],
        category: ["Повторяющиеся этапы движения", "Repeating stages of motion"],
        level: "Базовый",
        values: {"height": "10", "up": "3", "down": "2"},
        answer: "8",
      },
    ],
  },
  {
    model: {
      givens: {
        acc: ["km/h/h", "Ускорение", "Acceleration"],
        v: ["km/h", "Известная скорость", "Known speed"],
      },
      ask: ["km", "Путь к моменту достижения указанной скорости", "Distance to reach the stated speed"],
      statement: [
        "Автомобиль разгоняется из состояния покоя с постоянным ускорением {acc}. Скорость связана с путём формулой v = √(2as). К концу разгона скорость достигла {v}. {question}",
        "A car accelerates from rest at {acc}. Speed and distance satisfy v = √(2as). Its final speed is {v}. {question}",
      ],
      topics: ["math:inference"],
      derivation: {
        calculations: {
          distance: ["v*v/(2*acc)", "km"],
          elapsed: ["v/acc", "min"],
          elapsedHours: ["elapsed", "h"],
          average: ["v/2", "km/h"],
        },
        answer: "distance",
        steps: [
          [["Выражаем путь из формулы", "Rearrange for distance"], [
            "Скорость v неотрицательна. Возводим обе части v = √(2as) в квадрат и получаем v² = 2as. Делим на 2a: s = v² ÷ (2a).",
            "The speed v is nonnegative. Square both sides of v = √(2as) to get v² = 2as. Divide by 2a to obtain s = v² ÷ (2a).",
          ]],
          [["Путь за время разгона", "Distance under acceleration"], [
            "Подставляем v = {v} и a = {acc!} км/ч². Получаем s = {v!}² ÷ (2 × {acc!}) = {distance}. При делении (км/ч)² на км/ч² остаются километры.",
            "Substitute v = {v} and a = {acc!} km/h². This gives s = {v!}² ÷ (2 × {acc!}) = {distance}. Dividing (km/h)² by km/h² leaves kilometres.",
          ]],
          [["Проверка по скорости и времени", "Check using speed and time"], [
            "При постоянном ускорении скорость растёт равномерно от нуля до {v}. Средняя скорость равна половине конечной, {average}, а длительность разгона v ÷ a равна {elapsed}, или {elapsedHours}. Умножаем среднюю скорость на время в часах и получаем тот же путь {average!} × ({elapsedHours!}) = {distance}.",
            "With constant acceleration, the speed rises steadily from zero to {v}. The average speed is half the final speed, {average}, and the acceleration takes v ÷ a = {elapsed}, or {elapsedHours}. Multiplying the average speed by the elapsed time in hours gives the same distance, {average!} × ({elapsedHours!}) = {distance}.",
          ]],
        ],
      },
      equations: [
        ["x", "v*v/(2*acc)", "km"],
      ],
      environment: "road",
      unit: "km/h",
      extent: "v",
      duration: "v/acc",
      runs: [
        {"name": ["Скорость автомобиля", "Car speed"], "glyph": "marker", "start": "0", "stages": [["0", "acc"]]},
      ],
    },
    entries: [
      {
        id: "exercise-acceleration-distance",
        title: ["Путь при разгоне по заданной формуле", "Distance travelled during acceleration"],
        category: ["Изменение скорости на дороге", "Changing speeds on a road"],
        level: "Профильный",
        setting: "road",
        values: {"acc": "9000", "v": "120"},
        answer: "0.8",
      },
    ],
  },
  {
    model: {
      givens: {
        initial: ["m/s", "Начальная скорость", "Initial speed"],
        brake: ["m/s/s", "Модуль ускорения", "Deceleration"],
        metres: ["m", "Тормозной путь", "Distance under braking"],
      },
      ask: ["s", "Время от начала торможения", "Elapsed braking time"],
      statement: [
        "С начальной скорости {initial} машина равномерно тормозит с ускорением по модулю {brake}. До остановки путь задаётся формулой s = v₀t − at²/2. К искомому моменту машина проехала {metres}. {question}",
        "A car brakes from {initial} with constant deceleration {brake}. Until it stops, s = v₀t − at²/2. At the requested instant it has travelled {metres}. {question}",
      ],
      topics: ["math:inference"],
      equations: [
        ["metres", "(initial+remaining)*x/2", "m"],
        ["remaining", "initial-brake*x", "m/s"],
      ],
      environment: "road",
      unit: "m/s",
      extent: "initial",
      duration: "initial/brake",
      runs: [
        {"name": ["Скорость автомобиля", "Car speed"], "glyph": "marker", "start": "initial", "stages": [["0", "-brake"]]},
      ],
      illustration: {
        remaining: [["m/s", "Скорость в искомый момент", "Speed at the requested instant"], "6"],
      },
    },
    entries: [
      {
        id: "exercise-braking-time",
        title: ["Время прохождения 90 м после начала торможения", "Time to travel 90 m after braking begins"],
        category: ["Изменение скорости на дороге", "Changing speeds on a road"],
        level: "Профильный",
        setting: "road",
        values: {"initial": "24", "brake": "3", "metres": "90"},
        answer: "6",
      },
    ],
  },
  {
    model: {
      givens: {
      },
      ask: ["1", "Последовательность цифр", "Sequence of digits"],
      statement: [
        "График показывает скорость машины в зависимости от времени. {question}",
        "The graph shows the car’s speed over time. {question}",
      ],
      statementEvidence: "speed-profile-graph",
      topics: ["math:stages"],
      equations: [
      ],
      environment: "road",
      unit: "km/h",
      extent: "100",
      duration: "300",
      runs: [
      ],
    },
    entries: [
      {
        id: "exercise-speed-chart",
        title: ["Движение автомобиля по графику скорости", "A car’s journey on a speed graph"],
        category: ["Чтение графика скорости", "Reading a speed graph"],
        level: "Базовый",
        setting: "road",
        values: {},
        answer: "1342",
      },
    ],
  },
]
