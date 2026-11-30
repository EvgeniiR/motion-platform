import { q, type Rational } from '../domain/rational'
import { tr } from '../i18n/messages'
import { divisionText } from '../solver/notation'
import { compact, exact } from '../timeline/labels'
import { useDisplayLabelScale } from '../display/DisplayPreferences'

interface Props {
  joint:Rational; gap:Rational; timeUnit:string; shorter:string; longer:string; solo:Rational; amount:string;
  method:'table'|'graph'; equation:string; water:boolean
}

/** During the measured joint time, the contributions are fractions of the same remaining amount. */
export function GapComparison({joint,gap,timeUnit,shorter,longer,solo,amount,method,equation,water}:Props) {
  const labels = useDisplayLabelScale()
  const share = (t:Rational) => joint.div(t).add(joint.div(t.add(gap)))
  const samples = [4,5,6,7,8].map(i => joint.mul(i).div(4))
  const x = (t:Rational) => 44 + 324 * t.sub(joint).div(joint).toNumber()
  const y = (fraction:Rational) => 145 - 62 * fraction.toNumber()
  const curve = Array.from({length:65},(_,i) => {
    const t = joint.add(joint.mul(i).div(64))
    return `${x(t)},${y(share(t))}`
  }).join(' ')
  const pretty = (n:Rational) => exact(n).includes('/') ? '('+exact(n)+')' : exact(n)
  const J = pretty(joint), D = exact(gap), S = exact(solo), L = exact(solo.add(gap))
  const shorterFraction = J + '/t', longerFraction = J + '/(t + ' + D + ')'
  const upperIndex = samples.findIndex(t => share(t).cmp(1) <= 0)
  const high = samples[upperIndex], low = samples[Math.max(0,upperIndex-1)]
  const integerTrials:Rational[] = []
  if (share(high).cmp(1) !== 0 && high.sub(low).cmp(8) <= 0) {
    for (let n=low.numerator/low.denominator+1n; q(n.toString()).cmp(high)<0; n++) integerTrials.push(q(n.toString()))
  }
  const exactTrial = share(high).cmp(1) === 0 || integerTrials.some(t => share(t).cmp(1) === 0)
  return <div className="wc-proof">
    <p>{tr('Примем оставшийся объём ({{0}}) за одно целое.', 'Count the remaining amount ({{0}}) as one whole.',amount)}{' '}
      {water ? tr('Пусть {{0}} подаёт весь этот объём за t {{1}}. Тогда {{2}} подаёт такой же объём за (t + {{3}}) {{1}}.', 'Suppose {{0}} can supply this volume in t {{1}}. Then {{2}} needs (t + {{3}}) {{1}}.',shorter,timeUnit,longer,D)
        : tr('Пусть {{0}} выполнит работу самостоятельно за t {{1}}. Тогда {{2}} выполнит её за (t + {{3}}) {{1}}.', 'Suppose {{0}} finishes the work alone in t {{1}}. Then {{2}} takes (t + {{3}}) {{1}}.',shorter,timeUnit,longer,D)}</p>
    <p>{tr('За известные {{0}} {{1}} доли составят {{2}} и {{3}}. Ищем t, при котором их сумма равна 1.',
      'During the measured {{0}} {{1}}, the two fractions are {{2}} and {{3}}. Find t for which their sum is 1.',J,timeUnit,shorterFraction,longerFraction)}</p>
    <p>{tr('Проверим значения t от {{0}} до {{1}} {{2}}. При t = {{0}} доля {{3}} уже равна 1. При t = {{1}} доля {{3}} равна половине, а доля {{4}} — не больше половины. Чем больше t, тем меньше обе доли.',
      'Try values of t from {{0}} to {{1}} {{2}}. At t = {{0}}, {{3}} alone is 1. At t = {{1}}, {{3}} is half and {{4}} is at most half. Both fractions decrease as t increases.',J,exact(joint.mul(2)),timeUnit,shorterFraction,longerFraction)}</p>
    <div className="ms-table-scroll"><table aria-label={tr('Доли работы за известное время', 'Fractions completed in the measured time')}>
      <thead><tr><th>t, {timeUnit}</th><th>{shorterFraction}</th><th>{longerFraction}</th><th>{tr('Сумма долей','Sum of fractions')}</th></tr></thead>
      <tbody>{samples.map(t => <tr key={t.toString()}><th scope="row">{exact(t)}</th><td>{exact(joint.div(t))}</td><td>{exact(joint.div(t.add(gap)))}</td><td>{exact(share(t))}</td></tr>)}</tbody>
    </table></div>
    {method === 'graph' && <div className="ms-graph-method">
      <p>{tr('По горизонтали отложим t, по вертикали — сумму долей из таблицы. Через точки проведём плавную убывающую кривую. Где она пересекает горизонталь 1?',
        'Plot t horizontally and the sum of the two fractions vertically. Draw a smooth decreasing curve through the points. Where does it cross the horizontal line at 1?')}</p>
      <div className="ms-axis-names"><span>{tr('Сумма долей','Sum of fractions')}</span><span>t, {timeUnit}</span></div>
      <svg viewBox="0 0 400 174" role="img" aria-label={tr('Совместная доля работы в зависимости от времени t','Combined fraction completed as the solo time t varies')}>
        {[0,1,2].map(n => <g key={n} className="ms-grid"><line x1="44" x2="368" y1={y(q(n))} y2={y(q(n))} className={n===1?'ms-target':undefined}/><text x="34" y={y(q(n))+4} textAnchor="end">{n}</text></g>)}
        {samples.map((t,i) => <g key={t.toString()} className="ms-grid"><line x1={x(t)} x2={x(t)} y1="21" y2="145"/>{(labels<=1.15 || i%2===0) && <text x={x(t)} y="165" textAnchor="middle">{compact(t)}</text>}</g>)}
        <polyline points={curve} fill="none" stroke="var(--teal)" strokeWidth="2.7"/>
        {samples.map(t => <circle key={t.toString()} cx={x(t)} cy={y(share(t))} r="3" fill="var(--teal)"/>)}
      </svg>
    </div>}
    {share(high).cmp(1) === 0 ? <p>{tr('В строке t = {{0}} сумма уже равна 1.', 'The row for t = {{0}} already gives a sum of 1.',exact(high))}</p>
      : <p>{tr('При t = {{0}} сумма больше 1, а при t = {{1}} меньше 1. Искомое время лежит между этими значениями.', 'The sum is greater than 1 at t = {{0}} and less than 1 at t = {{1}}. The required time lies between them.',exact(low),exact(high))}
        {integerTrials.length > 0 && ' '+tr('Попробуем целые значения внутри промежутка: {{0}}.', 'Try the whole numbers in this interval: {{0}}.',integerTrials.map(exact).join(', '))}</p>}
    {!exactTrial && <p>{tr('Для точного значения решим уравнение суммы долей. ', 'To find the exact value, solve the equation for the two fractions. ')}{equation}</p>}
    <p>{tr('Проверим точное значение t = {{0}}. За {{1}} {{2}} получаем {{6}} + {{7}} = {{4}} + {{5}} = 1. Сумма убывает, поэтому это единственное решение.',
      'Check the exact value t = {{0}}. In {{1}} {{2}} the fractions add up to {{6}} + {{7}} = {{4}} + {{5}} = 1. The sum decreases, so this solution is unique.',S,J,timeUnit,L,exact(joint.div(solo)),exact(joint.div(solo.add(gap))),divisionText(joint,solo),divisionText(joint,solo.add(gap)))}</p>
    <p>{tr('Время по отдельности: {{0}} — {{1}} {{4}}, {{2}} — {{1}} + {{3}} = {{5}} {{4}}.',
      'Solo completion times: {{0}}, {{1}} {{4}}. For {{2}}, {{1}} + {{3}} = {{5}} {{4}}.',shorter,S,longer,D,timeUnit,L)}</p>
  </div>
}
