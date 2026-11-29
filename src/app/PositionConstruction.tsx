import { q } from '../domain/rational'
import { tr } from '../i18n/messages'
import type { RouteEvidence } from '../solver/evidence'
import { exact } from '../timeline/labels'
import { constructionInterval } from './proofGraphLabels'

const n = (value:string) => exact(q(value))

export function PositionConstruction({evidence,law}: {evidence:RouteEvidence; law:NonNullable<RouteEvidence['positionLaw']>}) {
  const {rows,unit} = evidence
  const last = rows[rows.length-1]
  return <section className="mf-construction"><h3>{tr('Построение графика', 'Draw the position graph')}</h3>
    {law.stages.map((stage,index) => {
      const start = q(stage.minutes)
      const end = q(law.stages[index+1]?.minutes ?? last.minutes)
      const givens = rows.filter(row => row.givenPosition && q(row.minutes).cmp(start)>=0 && q(row.minutes).cmp(end)<=0)
      if (givens.length>=2) {
        const [a,b] = givens
        return <p key={stage.minutes}>{tr('Отметьте две точки из условия ({{0}}; {{1}}) и ({{2}}; {{3}}). На этом участке скорость постоянна, поэтому через эти точки проходит прямая. Продолжите её до t = {{4}} мин.',
          'Plot the two given points ({{0}}, {{1}}) and ({{2}}, {{3}}). The velocity is constant on this segment. Draw the line through those points and extend it to t = {{4}} min.',n(a.minutes),n(a.value),n(b.minutes),n(b.value),exact(end))}</p>
      }
      const rate = q(stage.rate)
      if (rate.cmp(0)===0) return <p key={stage.minutes}>{tr('С {{0}} до {{1}} мин — стоянка. Проведите горизонталь на отметке {{2}} {{3}}.',
        'From {{0}} to {{1}} min the participant is stationary. Draw a horizontal line at {{2}} {{3}}.',exact(start),exact(end),n(stage.initial),unit)}</p>
      const span = end.sub(start)
      const interval = law.stages[index+1] ? span : constructionInterval(span)
      const secondTime = start.add(interval)
      const secondPosition = q(stage.initial).add(rate.mul(interval).div(law.period))
      return <p key={stage.minutes}>{tr('Начните в точке ({{0}}; {{1}}). При скорости {{2}} {{3}} координата {{4}}. В момент {{5}} мин она равна {{6}} {{7}}. Проведите прямую через эти две точки.',
        'Start at ({{0}}, {{1}}). At {{2}} {{3}}, the position {{4}}. At {{5}} min it is {{6}} {{7}}. Draw the line through these two points.',
        exact(start),n(stage.initial),exact(rate.abs()),law.rateUnit,rate.cmp(0)>0 ? tr('увеличивается','increases') : tr('уменьшается','decreases'),exact(secondTime),exact(secondPosition),unit)}</p>
    })}
  </section>
}
