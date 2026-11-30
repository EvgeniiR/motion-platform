import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { ProofText } from './ProofText'

it('lets long parenthesized terms wrap inside an equation', () => {
  const formula = 't = d·(1 ÷ 24 + 1 ÷ 36 + 1 ÷ 72) = d·(1/12)'
  const text = 'Складываем времена.\n' + formula + '.'
  expect(renderToStaticMarkup(<ProofText text={text}/>)).toBe(
    'Складываем времена.\n<span class="cp-expression">t = d·(1 ÷ 24 + 1 ÷ 36 + 1 ÷ 72) = <span class="cp-math-term">d·(1/12)</span>.</span>')
})

it('keeps actual units with short calculations and retains spaces and punctuation', () => {
  const text = 'За 28 с. Скорость 54 + 36 = 90 км/ч. Ищем v.'
  expect(renderToStaticMarkup(<ProofText text={text}/>)).toBe(
    'За <span class="wb-inline-quantity">28 с</span>. Скорость <span class="cp-expression">54 + 36 = 90 км/ч.</span> Ищем v.')
})

it('keeps a parenthesized duration together inside a sentence', () => {
  const text = 'До встречи прошло (0,5 + x/66) ч. Дорога занимает (один час).'
  expect(renderToStaticMarkup(<ProofText text={text}/>)).toBe(
    'До встречи прошло <span class="cp-expression"><span class="cp-math-term">(0,5 + x/66)</span> ч.</span> Дорога занимает (один час).')
})

it('keeps short products and powers together in prose and in an equation', () => {
  const text = 'Умножим на x(x + 12). Получим (T + 10)² = 2400 + 100.'
  expect(renderToStaticMarkup(<ProofText text={text}/>)).toBe(
    'Умножим на <span class="cp-expression"><span class="cp-math-term">x(x + 12)</span>.</span> Получим '
    + '<span class="cp-expression"><span class="cp-math-term">(T + 10)²</span> = 2400 + 100.</span>')
})

it('allows a sum of quotients to wrap between compound terms', () => {
  const text = 'S / x = 0,5S / (x − 7) + 0,5S / 72'
  expect(renderToStaticMarkup(<ProofText text={text}/>)).toBe(
    '<span class="cp-expression"><span class="cp-math-term">S / x</span> = <span class="cp-math-term">0,5S / (x − 7)</span> + <span class="cp-math-term">0,5S / 72</span></span>')
})

it('keeps a radical sign with its value', () => {
  expect(renderToStaticMarkup(<ProofText text="x + 6 = √2916 = 54"/>)).toBe(
    '<span class="cp-expression">x + 6 = <span class="cp-math-term">√2916</span> = 54</span>')
})

it('keeps both ends of a time range with their unit', () => {
  expect(renderToStaticMarkup(<ProofText text="60–120 мин"/>)).toBe('<span class="wb-inline-quantity">60–120 мин</span>')
})
