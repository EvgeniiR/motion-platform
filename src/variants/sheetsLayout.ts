import { tr } from '../i18n/messages'
// Paginate at the paper's physical width. Both the dialog and the browser print
// the resulting pages; neither measures text at the width of the dialog.
const clone = <T extends HTMLElement>(element:T) => element.cloneNode(true) as T

function sheet(root:HTMLElement, className:string) {
  const page = document.createElement('section')
  page.className = 'variant-page ' + className
  root.append(page)
  return page
}

function fits(element:HTMLElement) {
  return element.scrollHeight <= element.clientHeight + 1
}

/** Append the longest prefix that fits, keeping word boundaries when possible. */
function splitText(page:HTMLElement, node:HTMLElement, content:string) {
  let lo = 0, hi = content.length
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    node.textContent = content.slice(0,mid)
    if (fits(page)) lo = mid
    else hi = mid - 1
  }
  const boundary = /\s+\S*$/u.exec(content.slice(0,lo))?.index
  const end = boundary !== undefined && boundary > 0 ? boundary + 1 : lo
  node.textContent = content.slice(0,end)
  return end
}

function fullCardPages(root:HTMLElement, source:HTMLElement) {
  // A long authored condition gets a full-width page. If even that is too
  // short, keep its number on every continuation and break at words/figures.
  const header = source.querySelector('header')!
  let part = 0
  function next() {
    part++
    const page = sheet(root,'variant-page-full')
    const card = source.cloneNode(false) as HTMLElement
    const head = clone(header)
    if (part > 1) {
      head.querySelector('h3')!.append(tr(' · продолжение ', ' · continued ') + part)
      head.querySelector('.variant-name')?.remove()
    }
    card.append(head)
    page.append(card)
    return card
  }
  let card = next()
  function putText(sourceBlock:HTMLElement) {
    let rest = sourceBlock.textContent ?? ''
    while (rest) {
      const copy = sourceBlock.cloneNode(false) as HTMLElement
      copy.textContent = rest
      card.append(copy)
      if (fits(card)) return
      const end = splitText(card,copy,rest)
      if (!end) copy.remove()
      rest = rest.slice(end)
      card = next()
    }
  }
  for (const block of Array.from(source.children).slice(1) as HTMLElement[]) {
    if (block.classList.contains('variant-statement')) {
      putText(block)
      continue
    }
    const copy = clone(block)
    card.append(copy)
    if (fits(card)) continue
    copy.remove()
    if (card.children.length > 1) card = next()
    card.append(copy)
    if (fits(card)) continue
    // A figure with hundreds of named marks or vertices has an intrinsically
    // long legend. Keep the plot, then flow its data with each value's label.
    copy.remove()
    const caption = copy.querySelector('figcaption')
    if (caption) putText(caption)
    const graphic = copy.querySelector<SVGElement>(':scope > svg, .variant-facts-body > svg')
    if (graphic) {
      const plot = copy.cloneNode(false) as HTMLElement
      plot.append(graphic)
      card.append(plot)
      if (!fits(card)) { card = next(); card.append(plot) }
    }
    for (const label of copy.querySelectorAll<HTMLElement>('.variant-axis-label, .variant-vertices')) putText(label)
    for (const row of copy.querySelectorAll('dl > div')) {
      const line = document.createElement('p')
      line.className = 'variant-continued-fact'
      line.textContent = row.querySelector('dt')!.textContent + ' — ' + row.querySelector('dd')!.textContent
      putText(line)
    }
  }

}

function cardPages(root:HTMLElement, sources:HTMLElement[], plan:readonly number[], perPage:2|4) {
  let page:HTMLElement|undefined
  let slots = 0
  function newGrid() {
    slots = 0
    return sheet(root,'variant-page-cards variant-page-' + perPage)
  }
  for (const index of plan) {
    const source = sources[index]
    if (!source) continue
    page ??= newGrid()
    const card = clone(source)
    page.append(card)
    if (!fits(card) && perPage === 4) card.classList.add('variant-card-compact')
    let span = 1
    if (!fits(card) && perPage === 4) {
      // Keep both halves of a long card together, on one full-width row.
      card.remove()
      if (slots % 2 === 1) page = newGrid()
      span = 2
      page.classList.add('variant-page-mixed')
      card.classList.remove('variant-card-compact')
      card.classList.add('variant-card-wide')
      page.append(card)
    }
    if (!fits(card)) {
      card.remove()
      if (!page.children.length) page.remove()
      fullCardPages(root,source)
      page = undefined
      continue
    }
    slots += span
    if (slots === perPage) page = undefined
  }
}

function answerPages(root:HTMLElement, source:HTMLElement) {
  const rows = [...source.querySelectorAll<HTMLTableRowElement>('tbody > tr')]
  const newPage = () => {
    const page = sheet(root,'variant-page-answers')
    const key = clone(source)
    const body = key.querySelector('tbody')!
    body.replaceChildren()
    const title = key.querySelector('p')!
    title.textContent = source.dataset.shortTitle ?? title.textContent
    page.append(key)
    return {page,body,title}
  }
  let current = newPage()
  let titleRest = source.querySelector('p')!.textContent ?? ''
  while (titleRest) {
    current.title.textContent = titleRest
    if (fits(current.page)) break
    const end = splitText(current.page,current.title,titleRest)
    titleRest = titleRest.slice(end)
    current = newPage()
  }
  for (const row of rows) {
    const copy = clone(row)
    current.body.append(copy)
    if (fits(current.page)) continue
    copy.remove()
    if (current.body.rows.length || current.title.textContent !== source.dataset.shortTitle) current = newPage()
    current.body.append(copy)
    if (fits(current.page)) continue
    // Very long exact rational answers can exceed a whole page by themselves.
    // Carry their original variant number through each continuation.
    const cell = copy.cells[1]
    const pieces = [...cell.childNodes]
    cell.replaceChildren()
    let target = cell
    for (const piece of pieces) {
      let rest = piece.textContent ?? ''
      while (rest) {
        const fragment = document.createElement('span')
        if (piece instanceof HTMLElement) fragment.className = piece.className
        fragment.textContent = rest
        target.append(fragment)
        if (fits(current.page)) break
        const end = splitText(current.page,fragment,rest)
        rest = rest.slice(end)
        current = newPage()
        const continuation = current.body.insertRow()
        const number = clone(row.cells[0])
        number.append(tr(' · продолжение', ' · continued'))
        continuation.append(number)
        target = continuation.insertCell()
      }
    }
  }

}

export function paginateVariants(root:HTMLElement, source:HTMLElement, plan:readonly number[], perPage:2|4) {
  root.replaceChildren()
  const cards = [...source.querySelectorAll<HTMLElement>('.variant-card')]
  if (cards.length) cardPages(root,cards,plan,perPage)
  const key = source.querySelector<HTMLElement>('.variant-answer-key')
  if (key) answerPages(root,key)
}
