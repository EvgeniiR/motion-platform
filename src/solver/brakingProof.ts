import type { Scalar } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { unitConversion } from '../domain/units'
import { velocitySceneUnits } from '../domain/velocityScene'
import { tr } from '../i18n/messages'
import { format, unitName, type Problem, type Solution, type Step } from './facts'
import { divisionText } from './notation'
import { factoredQuadratic, polynomialRoots } from './polynomial'
import { brakingModel } from './travelEquationSetup'

function operand(value: Rational) {
  const text = format(value)
  return text.includes('/') ? '(' + text + ')' : text
}

/** The other algebraic root can lie beyond the time at which braking stops. */
export function brakingProof(problem: Problem, result: Extract<Solution,{status:'solved'}>) {
  const {scene,question} = problem
  if (scene.environment !== 'road' || !velocitySceneUnits(scene) || question.kind !== 'parameter' ||
      problem.eventFacts?.length || problem.observations?.length || result.steps.some(step => step.provenCase || step.moment)) return
  const target = problem.parameters.find(p => p.id === question.paramId)
  if (!target || target.value !== undefined || unitConversion(target.unit,'s')?.cmp(1) !== 0) return
  const model = brakingModel(problem,target.id)
  if (!model || typeof model.endSpeed !== 'object' || !('param' in model.endSpeed)) return
  const endId = model.endSpeed.param
  const end = problem.parameters.find(p => p.id === endId)
  if (!end || end.value !== undefined || end.domain?.min === undefined || q(end.domain.min).cmp(0) !== 0 || !end.domain.minExclusive) return
  const {initialSpeed,acceleration,length} = model
  const time: Scalar = {param:target.id}
  const term = (op:Extract<Scalar,{op:string}>['op'],left:Scalar,right:Scalar):Scalar => ({op,left,right})
  const formula = term('sub',term('mul',initialSpeed.toString(),time),
    term('div',term('mul',acceleration.toString(),term('mul',time,time)),'2'))
  const numbered = {...problem,parameters:problem.parameters.map(p => p === target ? {...p,label:'t'} : p)}
  const roots = polynomialRoots(numbered,formula,length.toString())
  if (roots?.id !== target.id || roots.roots.length !== 2) return
  const [valid, afterStop] = [...roots.roots].sort((a,b) => a.cmp(b))
  const stop = initialSpeed.div(acceleration)
  if (valid.cmp(result.answerKey) !== 0 || valid.cmp(0) <= 0 || valid.cmp(stop) >= 0 || afterStop.cmp(stop) <= 0) return
  const speed = operand(initialSpeed), brake = operand(acceleration), measured = format(length)
  const seconds = unitName('s'), metres = unitName('m'), speedUnit = unitName('m/s')
  const chosen = operand(valid)
  const established = result.steps.find(step => step.role === 'requestedParameter')?.established
  const steps: Step[] = [
    {title:tr('Когда автомобиль остановится','When the car stops'), methodKey:'braking:stop-time',
      body:tr('Скорость {{0}} {{1}} равномерно уменьшается на {{2}} {{1}} за секунду. До нуля она упадёт за {{3}} = {{4}} {{5}}. Искомый момент наступает раньше.',
        'The initial speed of {{0}} {{1}} falls by {{2}} {{1}} every second. It reaches zero after {{3}} = {{4}} {{5}}. The requested instant comes earlier.',
        speed,speedUnit,brake,divisionText(initialSpeed,acceleration),format(stop),seconds)},
    {title:tr('Записываем путь до искомого момента','Write the distance to the requested instant'), methodKey:'braking:distance-equation',
      body:tr('Пусть t — время с начала торможения в секундах. Подставляем начальную скорость, модуль ускорения и путь {{0}} {{1}} в формулу s = v₀t − at²/2.',
        'Let t be the time since braking began, in seconds. Substitute the initial speed, deceleration, and given distance of {{0}} {{1}} into s = v₀t − at²/2.',
        measured,metres) + '\n' + speed + 't − ' + brake + 't²/2 = ' + measured + '.'},
    {title:tr('Выбираем время до остановки','Choose the time before the stop'), methodKey:'braking:feasible-root',
      body:tr('Умножаем на 2 и раскладываем квадратное уравнение на множители.\n{{0}}.\nИз корней {{1}} и {{2}} {{3}} подходит только {{1}} {{3}}. К моменту {{2}} {{3}} автомобиль уже остановился.',
        'Multiply by 2 and factor the quadratic.\n{{0}}.\nOf the roots {{1}} and {{2}} {{3}}, only {{1}} {{3}} fits. By {{2}} {{3}}, the car has already stopped.',
        factoredQuadratic(roots)!,format(valid),format(afterStop),seconds),
      ...(established && {established})},
    {title:tr('Проверяем пройденный путь','Check the distance travelled'), methodKey:'braking:path-check',
      body:tr('За {{0}} {{1}} автомобиль проезжает {{2}} × {{0}} − {{3}} × {{0}}²/2 = {{4}} {{5}}, как в условии.',
        'In {{0}} {{1}}, the car travels {{2}} × {{0}} − {{3}} × {{0}}²/2 = {{4}} {{5}}, as stated.',
        chosen,seconds,speed,brake,measured,metres)},
  ]
  const equationSteps: Step[] = [{title:tr('Решаем уравнение','Solve the equation'),
    body:tr('Умножаем обе части на 2 и собираем слагаемые слева. ', 'Multiply both sides by 2 and collect the terms on the left. ') + roots.explanation}]
  return {steps,equationSteps}
}
