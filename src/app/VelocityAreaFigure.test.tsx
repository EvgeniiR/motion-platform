import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { withAppLocale } from '../i18n/locale'
import type { VelocityAreaEvidence } from '../solver/evidence'
import { VelocityAreaFigure } from './VelocityAreaFigure'

it('draws each half of a reversal on its signed side of the axis and describes both positive distances', () => {
  const evidence:VelocityAreaEvidence = {
    kind:'velocityArea', name:'Cyclist', quantity:'distance', speedUnit:'m/s', distanceUnit:'m',
    segments:[
      {fromMinutes:'0', toMinutes:'1/2', fromVelocity:'2', toVelocity:'0', distance:'30'},
      {fromMinutes:'1/2', toMinutes:'1', fromVelocity:'0', toVelocity:'-2', distance:'30'},
    ],
  }
  const markup = withAppLocale('en', () => renderToStaticMarkup(
    <VelocityAreaFigure evidence={evidence} steps={[]} duration="1" />,
  ))
  expect(markup).toContain('Signed velocity v, m/s')
  expect(markup).toContain('0–0.5 min · 30 m. 0.5–1 min · 30 m')
  const areas = [...markup.matchAll(/data-area-from="[^"]+"[^>]+ d="M \S+ (\S+) V (\S+) L \S+ (\S+) V/g)]
  expect(areas).toHaveLength(2)
  const [, zero, above, firstEnd] = areas[0].map(Number)
  const [, secondZero, secondStart, below] = areas[1].map(Number)
  expect(above).toBeLessThan(zero)
  expect(firstEnd).toBe(zero)
  expect(secondStart).toBe(secondZero)
  expect(below).toBeGreaterThan(secondZero)
})
