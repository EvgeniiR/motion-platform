import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { ProofText } from './ProofText'

it('keeps a parenthesized travel-time sum and equation together', () => {
  const formula = 't = d·(1 ÷ 24 + 1 ÷ 36 + 1 ÷ 72) = d·(1/12)'
  const text = 'Складываем времена.\n' + formula + '.'
  expect(renderToStaticMarkup(<ProofText text={text}/>)).toBe(
    'Складываем времена.\n<span class="cp-expression">' + formula + '.</span>')
})

it('keeps actual units with short calculations and retains spaces and punctuation', () => {
  const text = 'За 28 с. Скорость 54 + 36 = 90 км/ч. Ищем v.'
  expect(renderToStaticMarkup(<ProofText text={text}/>)).toBe(
    'За <span class="wb-inline-quantity">28 с</span>. Скорость <span class="cp-expression">54 + 36 = 90 км/ч.</span> Ищем v.')
})

it('keeps a parenthesized duration together inside a sentence', () => {
  const text = 'До встречи прошло (0,5 + x/66) ч. Дорога занимает (один час).'
  expect(renderToStaticMarkup(<ProofText text={text}/>)).toBe(
    'До встречи прошло <span class="cp-expression">(0,5 + x/66) ч.</span> Дорога занимает (один час).')
})
