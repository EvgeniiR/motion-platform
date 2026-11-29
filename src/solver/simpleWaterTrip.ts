import { minutesPerPeriod, riverCurrent } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { sceneUnits } from '../domain/units'
import { tr } from '../i18n/messages'
import { format, reader, type Problem, type Solution, type Step, unitName } from './facts'
import { divisionText } from './notation'

/** An outward trip to a named mark, then a return, possibly after a stop.
 * A return beyond the original departure mark is still a valid position question. */
export function simpleWaterTrip(problem:Problem,result:Extract<Solution,{status:'solved'}>): Step[] | undefined {
  const {scene,question} = problem
  if (scene.actors.length!==1 || (question.kind!=='arrival' && question.kind!=='position' && question.kind!=='distance')) return
  const [actor] = scene.actors
  const [out,turn,resume] = actor.stages
  if (actor.id!==question.actorId || !turn || actor.stages.length>3 || actor.stages.some(s=>s.graph) ||
      out.start.kind!=='time' || turn.start.kind!=='reaches' || turn.start.actorId!==actor.id || out.docked) return
  const read = reader(problem), units = sceneUnits(scene)
  if (read(out.start.minutes,'min').exact().cmp(0)!==0) return
  const turnMark = turn.start.markId
  const mark = scene.landmarks.find(m=>m.id===turnMark)
  if (!mark) return
  const origin = read(actor.initial,units.quantity).exact(), destination = read(mark.at,units.quantity).exact()
  const direction = destination.cmp(origin), distance = destination.sub(origin).abs()
  const period = minutesPerPeriod(scene.period), unit = unitName(units.quantity), rateUnit = unitName(units.rate)
  const current = scene.environment==='river' ? read(riverCurrent(scene,actor),units.rate).exact() : q(0)
  const outbound = read(out.rate,units.rate).exact(), back = resume ?? turn
  if (back.docked) return
  const returning = read(back.rate,units.rate).exact()
  const speed = outbound.add(current).mul(direction), returnSpeed = returning.add(current).mul(-direction)
  if (outbound.mul(direction).cmp(0)<=0 || returning.mul(-direction).cmp(0)<=0 || speed.cmp(0)<=0 || returnSpeed.cmp(0)<=0) return
  const turnAt = distance.div(speed).mul(period)
  let departAt = turnAt
  if (resume) {
    if (turn.docked ? read(turn.rate,units.rate).exact().cmp(0)!==0 : read(turn.rate,units.rate).exact().add(current).cmp(0)!==0) return
    if (resume.start.kind==='time') departAt = read(resume.start.minutes,'min').exact()
    else if (resume.start.kind==='afterPrevious') departAt = turnAt.add(read(resume.start.minutes,'min').exact())
    else return
    if (departAt.cmp(turnAt)<0) return
  }
  const first = tr('Время до отметки «{{0}}»','Time to {{0}}',mark.label)
  const shore = (own:Rational, sense:number, actual:Rational) => current.cmp(0)===0 ? '' :
    tr('Скорость относительно берега равна {{0}} {{1}} {{2}} = {{3}} {{4}}. ',
      'The speed relative to shore is {{0}} {{1}} {{2}} = {{3}} {{4}}. ',
      format(own.abs()),current.mul(sense).cmp(0)>0?'+':'−',format(current.abs()),format(actual),rateUnit)
  const minutes = (d:Rational,v:Rational) => divisionText(d,v)+(period===60?' × 60':'')
  const steps:Step[] = [{title:first,moment:{minutes:turnAt.toString(),caption:first,markId:mark.id},
    body:shore(outbound,direction,speed)+tr('До отметки «{{0}}» нужно пройти {{1}} {{2}}. На это уйдёт {{3}} = {{4}} мин.',
      'The distance to {{0}} is {{1}} {{2}}. This takes {{3}} = {{4}} min.',mark.label,format(distance),unit,minutes(distance,speed),format(turnAt))}]
  if (departAt.cmp(turnAt)>0) {
    const stop = tr('Стоянка у отметки «{{0}}»','Stop at {{0}}',mark.label)
    steps.push({title:stop,moment:{minutes:departAt.toString(),caption:stop},body:tr('Во время стоянки пройденный путь и положение не меняются. Обратный путь начинается через {{0}} + {{1}} = {{2}} мин от старта.',
      'During the stop the position and distance travelled stay the same. The return leg begins {{0}} + {{1}} = {{2}} min after departure.',
      format(turnAt),format(departAt.sub(turnAt)),format(departAt))})
  }
  const framing = shore(returning,-direction,returnSpeed)
  if (question.kind==='arrival') {
    if ((question.ordinal ?? 1)!==1 || read(question.afterMinutes,'min').exact().cmp(0)!==0) return
    const home = scene.landmarks.find(m=>m.id===question.markId)
    if (!home || read(home.at,units.quantity).exact().cmp(origin)!==0) return
    const elapsed = distance.div(returnSpeed).mul(period), total = departAt.add(elapsed)
    if (total.cmp(result.answerKey)!==0) return
    steps.push({title:tr('Первое возвращение','First return'),moment:result.moment,body:framing+tr('Старт у отметки «{{0}}» в момент 0 не считается возвращением. На обратный путь уйдёт {{1}} = {{2}} мин. Всего пройдёт {{3}} + {{2}} = {{4}} мин.',
      'Departing from {{0}} at time zero is excluded. The trip back takes {{1}} = {{2}} min. The first return is at {{3}} + {{2}} = {{4}} min.',home.label,minutes(distance,returnSpeed),format(elapsed),format(departAt),format(total))})
  } else {
    const at = read(question.minutes,'min').exact(), elapsed = at.sub(departAt)
    if (elapsed.cmp(0)<=0) return
    const length = returnSpeed.mul(elapsed).div(period)
    const path = question.kind==='distance'
    const answer = path ? distance.add(length) : destination.sub(length.mul(direction))
    if (answer.cmp(result.answerKey)!==0) return
    const title = path ? tr('Путь за оба участка','Distance over both legs') : tr('Положение на обратном пути','Position on the return leg')
    steps.push({title,moment:{minutes:at.toString(),caption:title},body:framing+tr('После разворота в движении прошло {{0}} − {{1}} = {{2}} мин. За это время пройдено {{3}} × {{4}} = {{5}} {{6}}. ',
      'Time under way on the return leg is {{0}} − {{1}} = {{2}} min. The distance covered is {{3}} × {{4}} = {{5}} {{6}}. ',
      format(at),format(departAt),format(elapsed),format(returnSpeed),format(elapsed.div(period)),format(length),unit) +
      (path ? tr('Общий путь равен {{0}} + {{1}} = {{2}}.', 'The total distance is {{0}} + {{1}} = {{2}}.',format(distance),format(length),result.answer)
        : tr('Координата равна {{0}} {{1}} {{2}} = {{3}}.', 'The position is {{0}} {{1}} {{2}} = {{3}}.',format(destination),direction>0?'−':'+',format(length),result.answer))})
  }
  return steps
}
