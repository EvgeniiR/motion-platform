import { actorProseName } from '../content/actorProseName'
import { minutesPerPeriod, riverCurrent } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { sceneUnits } from '../domain/units'
import { tr } from '../i18n/messages'
import type { ProofMoment } from './evidence'
import { format, reader, type Problem, type Solution, type Step, unitName } from './facts'
import { travelModel, type ModelTable } from './modelTable'
import { divisionText } from './notation'
import { riverModel } from './riverModel'

/** An outward trip to a named mark, then a return, possibly after a stop.
 * A return beyond the original departure mark is still a valid position question. */
export function simpleWaterTrip(problem:Problem,result:Extract<Solution,{status:'solved'}>): Step[] | undefined {
  const {scene,question} = problem
  if (scene.actors.length!==1 || (question.kind!=='arrival' && question.kind!=='position' && question.kind!=='distance')) return
  const [actor] = scene.actors
  const [out,turn,third,fourth] = actor.stages
  if (actor.id!==question.actorId || !turn || actor.stages.length>4 || actor.stages.some(s=>s.graph) ||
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
  const pause = turn.docked || read(turn.rate,units.rate).exact().add(current).cmp(0) === 0
  const resume = pause ? third : undefined
  const finish = pause ? fourth : third
  const outbound = read(out.rate,units.rate).exact(), back = pause ? resume : turn
  if (!back || back.docked || (!pause && fourth)) return
  const finishStart = finish?.start
  const home = finishStart?.kind === 'reaches' && finishStart.actorId === actor.id
    ? scene.landmarks.find(m => m.id === finishStart.markId) : undefined
  if (finish && (!home || read(home.at,units.quantity).exact().cmp(origin)!==0 ||
      (!finish.docked && read(finish.rate,units.rate).exact().add(current).cmp(0)!==0))) return
  const returning = read(back.rate,units.rate).exact()
  const speed = outbound.add(current).mul(direction), returnSpeed = returning.add(current).mul(-direction)
  if (outbound.mul(direction).cmp(0)<=0 || returning.mul(-direction).cmp(0)<=0 || speed.cmp(0)<=0 || returnSpeed.cmp(0)<=0) return
  const turnAt = distance.div(speed).mul(period)
  let departAt = turnAt
  if (resume) {
    if (turn.docked && read(turn.rate,units.rate).exact().cmp(0)!==0) return
    if (resume.start.kind==='time') departAt = read(resume.start.minutes,'min').exact()
    else if (resume.start.kind==='afterPrevious') departAt = turnAt.add(read(resume.start.minutes,'min').exact())
    else return
    if (departAt.cmp(turnAt)<0) return
  }
  const first = tr('Время до отметки «{{0}}»','Time to {{0}}',mark.label)
  function shoreFormula(own:Rational, sense:number, actual:Rational) {
    return current.cmp(0)===0 ? format(actual)
      : format(own.abs())+(current.cmp(0)===sense?' + ':' − ')+format(current.abs())+' = '+format(actual)
  }
  const shore = (own:Rational, sense:number, actual:Rational) => current.cmp(0)===0 ? '' :
    tr('Скорость относительно берега равна {{0}} {{1}}. ', 'The speed relative to shore is {{0}} {{1}}. ',
      shoreFormula(own,sense,actual),rateUnit)
  const minutes = (d:Rational,v:Rational) => divisionText(d,v)+(period===60?' × 60':'')
  const startMark = origin.cmp(0) === 0
    ? tr('До отметки «{{0}}» нужно пройти {{1}} {{2}}. ', 'The distance to {{0}} is {{1}} {{2}}. ',mark.label,format(distance),unit)
    : tr('Расстояние до отметки «{{0}}» равно разности показаний шкалы: {{1}} − {{2}} = {{3}} {{4}}. ',
      'The distance to {{0}} is the difference between the two scale readings: {{1}} − {{2}} = {{3}} {{4}}. ',
      mark.label,format(direction>0?destination:origin),
      (direction>0?origin:destination).cmp(0)<0 ? '('+format(direction>0?origin:destination)+')' : format(direction>0?origin:destination),format(distance),unit)
  const turnMoment = {minutes:turnAt.toString(),caption:first,markId:mark.id}
  const steps:Step[] = [{title:first,moment:turnMoment,
    body:shore(outbound,direction,speed)+startMark+tr('На это уйдёт {{0}} = {{1}} мин.',
      'This takes {{0}} = {{1}} min.',minutes(distance,speed),format(turnAt))}]
  const waitMinutes = departAt.sub(turnAt)
  const stop = tr('Стоянка у отметки «{{0}}»','Stop at {{0}}',mark.label)
  const stopMoment = {minutes:departAt.toString(),caption:stop}
  if (waitMinutes.cmp(0)>0) {
    const wait = format(waitMinutes)
    const body = resume?.start.kind === 'time'
      ? tr('До места разворота судно дошло за {{0}} мин, а обратно отправилось через {{1}} мин от старта. Значит, стоянка длилась {{1}} − {{0}} = {{2}} мин.',
        'The vessel reached the turning point {{0}} min after departure and set off again at {{1}} min. The stop therefore lasted {{1}} − {{0}} = {{2}} min.',
        format(turnAt),format(departAt),wait)
      : tr('На путь туда ушло {{0}} мин. Прибавим {{1}} мин стоянки. Обратный путь начался через {{0}} + {{1}} = {{2}} мин от отправления.',
        'The outward leg took {{0}} min. Add the {{1}} min stop. The return leg began {{0}} + {{1}} = {{2}} min after departure.',
        format(turnAt),wait,format(departAt))
    steps.push({title:stop,moment:stopMoment,body})
  }
  const framing = shore(returning,-direction,returnSpeed)
  const returnMinutes = distance.div(returnSpeed).mul(period)
  const returnAt = departAt.add(returnMinutes)
  function legsModel(returned:Rational, elapsed:Rational, moment:ProofMoment|undefined, partial = false) {
    const timeUnit = period===60?'h':'min', duration = elapsed.div(period)
    const rows:ModelTable['rows'] = [{label:tr('Туда','Outward'), moment:turnMoment,
      values:[shoreFormula(outbound,direction,speed),format(distance),divisionText(distance,speed)+' = '+format(turnAt.div(period))]}]
    if (waitMinutes.cmp(0)>0) rows.push({label:tr('Стоянка','Stop'),moment:stopMoment,values:['0','0',format(waitMinutes.div(period))]})
    const returnDistance = partial ? format(returnSpeed)+' × '+format(duration)+' = '+format(returned) : format(returned)
    const returnDuration = partial ? format(duration) : divisionText(returned,returnSpeed)+' = '+format(duration)
    const finishTime = departAt.add(elapsed)
    rows.push({label:partial ? tr('Обратно до {{0}} мин','Return up to {{0}} min',format(finishTime)) : tr('Обратно','Return'),moment,
      values:[shoreFormula(returning,-direction,returnSpeed),returnDistance,returnDuration]})
    if (question.kind !== 'position') {
      const totalTime = period===60 ? format(finishTime.div(period))+' '+unitName('h')+' = '+format(finishTime)+' '+unitName('min') : format(finishTime)
      rows.push({label:tr('Итого','Total'),total:true,values:['—',format(distance.add(returned)),totalTime]})
    }
    return scene.environment==='river' ? riverModel(units.rate,units.quantity,timeUnit,rows)
      : travelModel(rows,rateUnit,unit,unitName(timeUnit),tr('Этап','Leg'))
  }
  if (question.kind==='arrival') {
    if ((question.ordinal ?? 1)!==1 || read(question.afterMinutes,'min').exact().cmp(0)!==0) return
    const home = scene.landmarks.find(m=>m.id===question.markId)
    if (!home || read(home.at,units.quantity).exact().cmp(origin)!==0) return
    if (returnAt.cmp(result.answerKey)!==0) return
    steps.push({title:tr('Первое возвращение','First return'),moment:result.moment,model:legsModel(distance,returnMinutes,result.moment),body:framing+tr('Обратно до отметки «{{0}}» судно проходит те же {{5}} {{6}}. На это уйдёт {{1}} = {{2}} мин. Всего пройдёт {{3}} + {{2}} = {{4}} мин.',
      'The return to {{0}} covers the same {{5}} {{6}}. This takes {{1}} = {{2}} min. The first return is at {{3}} + {{2}} = {{4}} min.',home.label,minutes(distance,returnSpeed),format(returnMinutes),format(departAt),format(returnAt),format(distance),unit)})
  } else {
    const at = read(question.minutes,'min').exact(), elapsed = at.sub(departAt)
    if (elapsed.cmp(0)<=0) return
    const path = question.kind==='distance'
    if (home && at.cmp(returnAt)>=0) {
      const answer = path ? distance.mul(2) : origin
      if (answer.cmp(result.answerKey)!==0) return
      const title = tr('Возвращение к месту старта','Return to the starting point')
      const moment = {minutes:returnAt.toString(),caption:title,markId:home.id}
      steps.push({title,moment,model:legsModel(distance,returnMinutes,moment),body:framing+tr(
        'Обратный путь тоже составляет {{0}} {{1}}. Он занимает {{2}} = {{3}} мин. {{6}} возвращается через {{4}} + {{3}} = {{5}} мин от начала и останавливается.',
        'The return leg also covers {{0}} {{1}}. It takes {{2}} = {{3}} min. {{6}} returns and stops at {{4}} + {{3}} = {{5}} min.',
        format(distance),unit,minutes(distance,returnSpeed),format(returnMinutes),format(departAt),format(returnAt),actorProseName(actor,'start'))})
      const reading = path ? tr('Путь к заданному моменту','Distance by the stated time') : tr('Положение к заданному моменту','Position at the stated time')
      steps.push({title:reading, moment:result.moment, body:path
        ? tr('К моменту {{0}} мин путь больше не увеличивается. Общий путь равен {{1}} + {{1}} = {{2}}.',
          'By {{0}} min the distance has stopped increasing. The total distance is {{1}} + {{1}} = {{2}}.',format(at),format(distance),result.answer)
        : tr('В момент {{0}} мин координата совпадает с исходной и равна {{1}}.',
          'At {{0}} min the coordinate is back at its starting value of {{1}}.',format(at),result.answer)})
      return steps
    }
    const length = returnSpeed.mul(elapsed).div(period)
    const answer = path ? distance.add(length) : destination.sub(length.mul(direction))
    if (answer.cmp(result.answerKey)!==0) return
    const title = path ? tr('Путь за оба участка','Distance over both legs') : tr('Положение на обратном пути','Position on the return leg')
    const moment = {minutes:at.toString(),caption:title}
    const model = legsModel(length,elapsed,moment,true)
    const withinReturn = home ? ' '+tr('Возвращение к исходной отметке заняло бы {{0}} = {{1}} мин, поэтому в этот момент судно ещё в пути.',
      'Returning to the start would take {{0}} = {{1}} min, so the vessel is still on its way back.',minutes(distance,returnSpeed),format(returnMinutes)) : ''
    const conclusion = path ? tr('Складываем пути двух участков движения. Общий путь равен {{0}} + {{1}} = {{2}}.',
      'Add the distances of the two moving legs. The total distance is {{0}} + {{1}} = {{2}}.',format(distance),format(length),result.answer)
      : tr('Судно движется обратно от точки разворота. Координата равна {{0}} {{1}} {{2}} = {{3}}.',
        'The vessel is travelling back from the turn. Its position is {{0}} {{1}} {{2}} = {{3}}.',format(destination),direction>0?'−':'+',format(length),result.answer)
    steps.push({title,moment,model:model && {...model,followup:conclusion},body:framing+tr('От начала обратного пути прошло {{0}} − {{1}} = {{2}} мин{{3}}.',
      'The time since the return leg began is {{0}} − {{1}} = {{2}} min{{3}}.',format(at),format(departAt),format(elapsed),
      period===60 ? tr(', или {{0}} ч',', or {{0}} h',format(elapsed.div(period))) : '')+withinReturn})
  }
  return steps
}
