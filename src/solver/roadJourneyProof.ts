import { minutesPerPeriod, type Scalar } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { sceneUnits } from '../domain/units'
import { tr } from '../i18n/messages'
import { format as f, reader, type Problem, type Solution, type Step, unitName } from './facts'
import { divisionText } from './notation'

/** Use the given stages to identify the two walkers' combined path or the two passes of one checkpoint. */
export function roadJourneyProof(p:Problem, result:Solution): Step[] | undefined {
  const {scene,question} = p
  if (scene.environment !== 'road' || result.status !== 'solved' || scene.actors.some(a => a.stages.some(s => s.graph || s.docked))) return
  const read = reader(p), unit = unitName(scene.unit), period = minutesPerPeriod(scene.period)
  const length = (s:Scalar) => read(s,scene.unit).exact()
  const minutes = (s:Scalar) => read(s,'min').exact()
  const perMinute = (s:Scalar) => read(s,sceneUnits(scene).rate).exact().div(period)
  const cue = (t:Rational) => result.steps.find(s => s.moment?.minutes === t.toString())?.moment
  if (question.kind === 'arrival' && question.ordinal === 2 && minutes(question.afterMinutes).cmp(0) === 0) {
    const actor = scene.actors.find(a => a.id === question.actorId)
    const target = scene.landmarks.find(m => m.id === question.markId)
    if (!actor || !target || actor.stages.length !== 3) return
    const [out,rest,back] = actor.stages
    if (out.start.kind !== 'time' || minutes(out.start.minutes).cmp(0) !== 0 || rest.start.kind !== 'time' || back.start.kind !== 'time') return
    const a = perMinute(out.rate), b = perMinute(back.rate).mul(-1), start = length(actor.initial), mark = length(target.at)
    const stop = minutes(rest.start.minutes), resume = minutes(back.start.minutes)
    if (a.cmp(0) <= 0 || b.cmp(0) <= 0 || perMinute(rest.rate).cmp(0) !== 0 || start.cmp(mark) >= 0 || resume.cmp(stop) < 0) return
    const first = mark.sub(start).div(a), top = start.add(a.mul(stop)), remaining = top.sub(mark), last = resume.add(remaining.div(b))
    if (remaining.cmp(0) <= 0 || last.cmp(result.answerKey) !== 0) return
    const source = out.rate
    const given = typeof source === 'object' && 'param' in source ? p.parameters.find(x => x.id === source.param) : undefined
    const perMinUnit = unitName(scene.unit+'/min')
    const conversion = given?.value && given.unit !== scene.unit+'/min'
      ? given.unit === 'km/h' && scene.unit === 'm'
        ? f(given.value)+' '+unitName(given.unit)+' = '+f(given.value)+' × 1000 ÷ 60 = '+f(a)+' '+perMinUnit+'. '
        : f(given.value)+' '+unitName(given.unit)+' = '+f(a)+' '+perMinUnit+'. '
      : ''
    return [{title:tr('Первый проезд','First pass'),moment:cue(first),body:conversion+tr('От старта до пункта {{0}} − {{1}} = {{2}} {{3}}. До него нужно {{4}} = {{5}} мин, а остановка будет только через {{6}} мин.',
      'The checkpoint is {{0}} − {{1}} = {{2}} {{3}} from the start. Getting there takes {{4}} = {{5}} min. The stop comes later, at {{6}} min.',f(mark),f(start),f(mark.sub(start)),unit,divisionText(mark.sub(start),a),f(first),f(stop))},
      {title:tr('Место остановки','Where the rider stops'),body:tr('За {{0}} мин до остановки пройдено {{2}} × {{0}} = {{7}} {{4}}. Место остановки находится на отметке {{1}} + {{7}} = {{3}} {{4}}. От неё назад до пункта {{3}} − {{5}} = {{6}} {{4}}.',
        'In the {{0}} min before the stop the rider covers {{2}} × {{0}} = {{7}} {{4}}. The stop is at {{1}} + {{7}} = {{3}} {{4}}. The checkpoint is {{3}} − {{5}} = {{6}} {{4}} back along the road.',f(stop),f(start),f(a),f(top),unit,f(mark),f(remaining),f(a.mul(stop)))},
      {title:tr('Второй проезд','Second pass'),moment:cue(last),body:tr('Обратный путь начинается через {{0}} мин после выезда. При скорости {{1}} {{2}} до пункта нужно ещё {{3}} = {{4}} мин. От выезда до второго проезда проходит {{0}} + {{4}} = {{5}} мин.',
        'The return starts {{0}} min after departure. At {{1}} {{2}} it takes another {{3}} = {{4}} min to reach the checkpoint. The second pass is {{0}} + {{4}} = {{5}} min after departure.',f(resume),f(b),perMinUnit,divisionText(remaining,b),f(remaining.div(b)),f(last))}]
  }
  if (question.kind === 'separation' && scene.actors.length === 2 && scene.actors.every(a => a.stages.length === 1)) {
    const [first,second] = scene.actors, [a,b] = [first.stages[0],second.stages[0]]
    if (a.start.kind !== 'time' || b.start.kind !== 'time' || minutes(a.start.minutes).cmp(0) !== 0 || minutes(b.start.minutes).cmp(0) !== 0 || length(first.initial).cmp(length(second.initial)) !== 0) return
    const speeds = [perMinute(a.rate),perMinute(b.rate)]
    if (speeds[0].cmp(0)*speeds[1].cmp(0) <= 0) return
    const [fast,slow] = speeds.map(v => v.abs().mul(60)).sort((u,v) => v.cmp(u))
    const gain = fast.sub(slow), time = minutes(question.minutes), answer = gain.mul(time).div(60)
    if (answer.cmp(result.answerKey) !== 0) return
    return [{title:tr('Расстояние после обгона','Distance after drawing level'),moment:cue(time),
      body:tr('Вначале участники были рядом и затем ехали в одном направлении. За час расстояние между ними увеличивалось на {{0}} − {{1}} = {{2}} {{3}}. За {{4}} мин = {{5}} ч расстояние стало {{2}} × {{5}} = {{6}} {{3}}.',
        'They start side by side and travel in the same direction. In one hour the distance between them grows by {{0}} − {{1}} = {{2}} {{3}}. After {{4}} min = {{5}} h, they are {{2}} × {{5}} = {{6}} {{3}} apart.',f(fast),f(slow),f(gain),unit,f(time),f(time.div(60)),f(answer))}]
  }
  if (question.kind === 'firstCoincidence' && scene.actors.length === 2 && minutes(question.afterMinutes).cmp(0) === 0) {
    const first = scene.actors.find(a => a.stages.length === 2), other = scene.actors.find(a => a.stages.length === 1)
    if (!first || !other) return
    const [go,rest] = first.stages, [out] = other.stages
    if (go.start.kind !== 'time' || out.start.kind !== 'time' || rest.start.kind !== 'time' || minutes(go.start.minutes).cmp(0) !== 0 || perMinute(rest.rate).cmp(0) !== 0) return
    const delay = minutes(out.start.minutes), stop = minutes(rest.start.minutes), together = stop.sub(delay)
    const span = length(other.initial).sub(length(first.initial)), a = perMinute(go.rate).mul(60), b = perMinute(out.rate).mul(-60)
    if (delay.cmp(0) <= 0 || together.cmp(0) <= 0 || a.cmp(0) <= 0 || b.cmp(0) <= 0 || span.cmp(0) <= 0) return
    const firstLeg = a.mul(delay).div(60), gap = span.sub(firstLeg), rate = a.add(b), left = gap.sub(rate.mul(together).div(60))
    if (left.cmp(0) <= 0) return
    const extra = left.div(b), meeting = stop.add(extra.mul(60))
    if (meeting.cmp(result.answerKey) !== 0) return
    return [{title:tr('До второго выезда','Before the second departure'),moment:cue(q(0)),
      body:tr('Сначала двигался один участник. За {{0}} мин = {{1}} ч он проехал {{2}} × {{1}} = {{3}} {{4}}. Из начальных {{5}} {{4}} осталось {{5}} − {{3}} = {{6}} {{4}}.',
        'At first only one rider moves. In {{0}} min = {{1}} h this rider covers {{2}} × {{1}} = {{3}} {{4}}. The original {{5}} {{4}} gap shrinks to {{5}} − {{3}} = {{6}} {{4}}.',f(delay),f(delay.div(60)),f(a),f(firstLeg),unit,f(span),f(gap))},
      {title:tr('Пока оба ехали навстречу','While both approach'),moment:cue(delay),body:tr('От второго выезда до остановки прошло {{0}} − {{1}} = {{2}} мин = {{3}} ч. Скорость сближения равна {{4}} + {{5}} = {{6}} {{7}}. К остановке оставалось {{8}} − {{6}} × {{3}} = {{9}} {{10}}.',
        'From the second departure to the stop, {{0}} − {{1}} = {{2}} min = {{3}} h pass. The riders close the gap at {{4}} + {{5}} = {{6}} {{7}}. At the stop they are still {{8}} − {{6}} × {{3}} = {{9}} {{10}} apart.',f(stop),f(delay),f(together),f(together.div(60)),f(a),f(b),f(rate),unitName(scene.unit+'/h'),f(gap),f(left),unit)},
      {title:tr('После остановки','After the stop'),moment:cue(stop),body:tr('Дальше движется только второй участник. До встречи ему нужно {{0}} = {{1}} ч = {{2}} мин.',
        'Only the second rider keeps moving. Covering the remaining distance takes {{0}} = {{1}} h = {{2}} min.',divisionText(left,b),f(extra),f(extra.mul(60)))},
      {title:tr('Время от первого выезда','Time from the first departure'),moment:cue(meeting),body:tr('К моменту остановки прошло {{0}} мин. Встреча произошла через {{0}} + {{1}} = {{2}} мин после первого выезда.',
        'The stop was {{0}} min after the first departure, so the meeting is {{0}} + {{1}} = {{2}} min after that departure.',f(stop),f(extra.mul(60)),f(meeting))}]
  }
  if (question.kind !== 'catch' || question.answerQuantity !== 'position' || scene.actors.length !== 2) return
  const slow = scene.actors.find(a => a.stages.length === 2), fast = scene.actors.find(a => a !== slow)
  if (!slow || !fast || fast.stages.length < 3 || fast.stages.length > 4) return
  const [walk,stop] = slow.stages, [out,turn] = fast.stages, back = fast.stages.at(-2)!, end = fast.stages.at(-1)!
  if (walk.start.kind !== 'time' || out.start.kind !== 'time' ||
      minutes(walk.start.minutes).cmp(minutes(out.start.minutes)) !== 0 ||
      ![walk.id,out.id].includes(question.afterStageId) ||
      turn.start.kind !== 'reaches' || turn.start.actorId !== fast.id ||
      stop.start.kind !== 'reaches' || stop.start.actorId !== slow.id || stop.start.markId !== turn.start.markId ||
      end.start.kind !== 'reaches' || end.start.actorId !== fast.id || perMinute(end.rate).cmp(0) !== 0 || perMinute(stop.rate).cmp(0) !== 0) return
  const origin = length(slow.initial), turnId = turn.start.markId, endId = end.start.markId
  const top = scene.landmarks.find(m => m.id === turnId), home = scene.landmarks.find(m => m.id === endId)
  if (!home || !top || origin.cmp(0) !== 0 || length(fast.initial).cmp(origin) !== 0 || length(home.at).cmp(origin) !== 0) return
  const span = length(top.at).sub(origin), a = perMinute(walk.rate).mul(60), b = perMinute(out.rate).mul(60)
  if (span.cmp(0) <= 0 || a.cmp(0) <= 0 || a.cmp(b) >= 0 || perMinute(back.rate).mul(-60).cmp(b) !== 0) return
  let pause = q(0)
  if (turn !== back) {
    if (perMinute(turn.rate).cmp(0) !== 0 || back.start.kind !== 'afterPrevious') return
    pause = minutes(back.start.minutes).div(60)
  }
  const combined = span.mul(2), whileWaiting = a.mul(pause), both = combined.sub(whileWaiting), rate = a.add(b)
  const walking = both.div(rate), elapsed = walking.add(pause), position = a.mul(elapsed), turnTime = span.div(b)
  if (pause.cmp(0) < 0 || elapsed.cmp(turnTime.add(pause)) <= 0 || position.cmp(span) >= 0 || position.cmp(result.answerKey) !== 0) return
  const start = minutes(walk.start.minutes), su = unitName(scene.unit+'/h')
  if (pause.cmp(0) > 0) {
    const leave = turnTime.add(pause), slowAtReturn = a.mul(leave), gap = span.sub(slowAtReturn), remaining = gap.div(rate)
    return [{title:tr('Время до разворота','Time to the turnaround'),moment:cue(start),
      body:tr('Более быстрый участник пройдёт {{0}} {{1}} до места разворота за {{2}} = {{3}} ч.',
        'The faster traveller covers the {{0}} {{1}} to the turnaround in {{2}} = {{3}} h.',f(span),unit,divisionText(span,b),f(turnTime))},
      {title:tr('Когда закончится остановка','When the stop ends'),moment:cue(start.add(turnTime.mul(60))),
        body:tr('Остановка длится {{0}} мин = {{1}} ч. Обратный путь начнётся через {{2}} + {{1}} = {{3}} ч от старта. К этому времени другой участник пройдёт {{4}} × {{3}} = {{5}} {{6}}. Между ними останется {{7}} − {{5}} = {{8}} {{6}}.',
          'The stop lasts {{0}} min = {{1}} h. The return begins {{2}} + {{1}} = {{3}} h after departure. By then the other traveller has covered {{4}} × {{3}} = {{5}} {{6}}, leaving a gap of {{7}} − {{5}} = {{8}} {{6}}.',f(pause.mul(60)),f(pause),f(turnTime),f(leave),f(a),f(slowAtReturn),unit,f(span),f(gap))},
      {title:tr('Навстречу друг другу','Towards each other'),moment:cue(start.add(leave.mul(60))),
        body:tr('Теперь скорость сближения равна {{0}} + {{1}} = {{2}} {{3}}. До встречи остаётся {{4}} = {{5}} ч.',
          'The travellers now close the gap at {{0}} + {{1}} = {{2}} {{3}}. They meet in another {{4}} = {{5}} h.',f(a),f(b),f(rate),su,divisionText(gap,rate),f(remaining))},
      {title:tr('Расстояние от старта','Distance from the start'),moment:cue(start.add(elapsed.mul(60))),
        body:tr('Медленный участник прошёл ещё {{0}} × {{1}} = {{2}} {{3}}. Значит, место встречи находится в {{4}} + {{2}} = {{5}} {{3}} от старта.',
          'The slower traveller covers another {{0}} × {{1}} = {{2}} {{3}}. They meet {{4}} + {{2}} = {{5}} {{3}} from the start.',f(a),f(remaining),f(a.mul(remaining)),unit,f(slowAtReturn),f(position))}]
  }
  const steps:Step[] = [{title:tr('Пути до второй встречи','Distances to the next meeting'),moment:cue(start),
    body:tr('Более быстрый участник прошёл {{0}} {{1}} до разворота. Его обратный путь и путь медленного участника вместе составляют ещё {{0}} {{1}}: это две части дороги по разные стороны от места встречи. Всего пройдено 2 × {{0}} = {{2}} {{1}}.',
      'The faster traveller covers {{0}} {{1}} to the turnaround. The return leg and the slower traveller’s path together make another {{0}} {{1}}: they are the two parts of the road on either side of the meeting point. The distances therefore add to 2 × {{0}} = {{2}} {{1}}.',f(span),unit,f(combined))}]
  steps.push({title:tr('Время до встречи','Time to the meeting'),moment:cue(start.add(turnTime.add(pause).mul(60))),
    body:tr('Пока идут оба, за час они вместе проходят {{0}} + {{1}} = {{2}} {{3}}. Оба были в движении {{4}} = {{5}} ч.',
      'In an hour of walking together they cover a combined {{0}} + {{1}} = {{2}} {{3}}. They are both moving for {{4}} = {{5}} h.',f(a),f(b),f(rate),unit,divisionText(both,rate),f(walking))},
    {title:tr('Расстояние от старта','Distance from the start'),moment:cue(start.add(elapsed.mul(60))),
      body:tr('Медленный участник всё время шёл от старта со скоростью {{0}} {{1}}. Встреча произошла в {{0}} × {{2}} = {{3}} {{4}} от старта.',
        'The slower traveller walks away from the start at {{0}} {{1}} throughout. They meet {{0}} × {{2}} = {{3}} {{4}} from the start.',f(a),su,f(elapsed),f(position),unit)})
  return steps
}
