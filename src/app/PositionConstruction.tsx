import { q, type Rational } from '../domain/rational'
import { tr } from '../i18n/messages'
import type { RouteEvidence } from '../solver/evidence'
import { exact } from '../timeline/labels'
import { constructionInterval } from './proofGraphLabels'

const n = (value:string) => exact(q(value))
const operand = (value:Rational) => value.cmp(0) < 0 ? '(' + exact(value) + ')' : exact(value)

export function PositionConstruction({evidence,law,method,finalSegment}: {
  evidence:RouteEvidence; law:NonNullable<RouteEvidence['positionLaw']>; method:'table'|'graph'; finalSegment:boolean
}) {
  const {rows,unit} = evidence
  const last = rows[rows.length-1]
  const graph = method === 'graph'
  const stages = finalSegment ? law.stages.slice(-1) : law.stages
  return <section className="mf-construction"><h3>{graph ? tr('Построение графика', 'Draw the position graph') : tr('Как заполнить таблицу', 'Fill in the positions')}</h3>
    {stages.map((stage,index) => {
      const start = q(stage.minutes)
      const end = q(stages[index+1]?.minutes ?? last.minutes)
      const within = rows.filter(row => q(row.minutes).cmp(start)>=0 && q(row.minutes).cmp(end)<=0)
      const givens = within.filter(row => row.givenPosition)
      if (givens.length>=2) {
        const [a,b] = givens
        const elapsed = q(b.minutes).sub(a.minutes), change = q(b.value).sub(a.value)
        const slope = change.div(elapsed)
        const calculatedStart = within.find(row => row.calculatedStart)
        return <div key={stage.minutes}>
          <p>{tr('Из условия известны две точки: ({{0}}; {{1}}) и ({{2}}; {{3}}).', 'The problem gives two points, ({{0}}, {{1}}) and ({{2}}, {{3}}).',n(a.minutes),n(a.value),n(b.minutes),n(b.value))}{' '}
            {tr('За {{0}} − {{1}} = {{2}} мин координата изменилась на {{3}} − {{4}} = {{5}} {{6}}. Движение равномерное, поэтому за каждую минуту координата меняется на {{5}} ÷ {{2}} = {{7}} {{6}}.', 'In {{0}} − {{1}} = {{2}} min the change in position is {{3}} − {{4}} = {{5}} {{6}}. The velocity is constant, so every minute the position changes by {{5}} ÷ {{2}} = {{7}} {{6}}.',n(b.minutes),n(a.minutes),exact(elapsed),n(b.value),operand(q(a.value)),exact(change),unit,exact(slope))}</p>
          {graph && <p>{tr('Проведите прямую через эти две точки и продолжите её до t = {{0}} мин.', 'Draw the line through the two points and extend it to t = {{0}} min.',exact(end))}{' '}
            {calculatedStart && tr('Продолжение прямой назад до t = {{0}} мин даёт начальную координату.', 'Extend the line back to t = {{0}} min to find the starting position.', n(calculatedStart.minutes))}</p>}
          {within.filter(row => !row.givenPosition && (!graph || row.calculatedStart || row.minutes === last.minutes)).map(row => {
            const t = q(row.minutes), base = t.cmp(b.minutes) >= 0 ? b : a
            const interval = t.sub(base.minutes), delta = interval.mul(slope)
            return <p key={row.minutes}>{tr('Для t = {{0}} мин отсчитываем время от {{7}} мин: x = {{1}} {{2}} {{3}} × {{4}} = {{5}} {{6}}.', 'For t = {{0}} min, start at the given reading at {{7}} min: x = {{1}} {{2}} {{3}} × {{4}} = {{5}} {{6}}.',n(row.minutes),n(base.value),delta.cmp(0)<0 ? '−' : '+',exact(slope.abs()),exact(interval.abs()),n(row.value),unit,n(base.minutes))}</p>
          })}
        </div>
      }
      const rate = q(stage.rate), initial = q(stage.initial)
      if (rate.cmp(0)===0) return <p key={stage.minutes}>{tr('С {{0}} до {{1}} мин координата остаётся равной {{2}} {{3}}.', 'From {{0}} to {{1}} min the position stays at {{2}} {{3}}.',exact(start),exact(end),exact(initial),unit)}{' '}
        {graph && tr('Это горизонтальный отрезок.', 'Draw a horizontal segment.')}</p>
      const span = end.sub(start)
      const interval = graph && !finalSegment && !stages[index+1] ? q(constructionInterval(span)) : span
      const secondTime = start.add(interval)
      const perMinute = rate.abs().div(law.period)
      const secondPosition = initial.add(rate.mul(interval).div(law.period))
      return <p key={stage.minutes}>{tr('В {{0}} мин координата равна {{1}} {{2}}. Скорость {{3}} {{4}}.', 'At {{0}} min the position is {{1}} {{2}}. The speed is {{3}} {{4}}.',exact(start),exact(initial),unit,exact(rate.abs()),law.rateUnit)}{' '}
        {law.period === 60 && tr('За минуту пройдено {{0}} ÷ 60 = {{1}} {{2}}. ', 'In one minute the distance travelled is {{0}} ÷ 60 = {{1}} {{2}}. ',exact(rate.abs()),exact(perMinute),unit)}
        {tr('В {{0}} мин получим x = {{1}} {{2}} {{3}} × {{4}} = {{5}} {{6}}.', 'At {{0}} min this gives x = {{1}} {{2}} {{3}} × {{4}} = {{5}} {{6}}.',exact(secondTime),exact(initial),rate.cmp(0)>0 ? '+' : '−',exact(perMinute),exact(interval),exact(secondPosition),unit)}{' '}
        {graph && tr('Соедините эти точки отрезком.', 'Join the two points with a straight segment.')}</p>
    })}
  </section>
}
