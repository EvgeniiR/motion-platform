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

function addAnswerLine(card: HTMLElement, line: HTMLElement | null) {
  if (!line) return
  card.append(line)
  if (!fits(card)) line.remove()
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
  function putRows(figure: HTMLElement, sourceList: HTMLElement) {
    const table = sourceList instanceof HTMLTableElement ? sourceList : undefined
    const rows = table ? table.tBodies[0] : sourceList
    if (!rows) return
    function openRows() {
      const fragment = figure.cloneNode(false) as HTMLElement
      const list = sourceList.cloneNode(false) as HTMLElement
      const body = table ? rows!.cloneNode(false) as HTMLElement : list
      if (table) {
        if (table.tHead) list.append(clone(table.tHead))
        list.append(body)
      }
      fragment.append(list)
      card.append(fragment)
      return {fragment, body}
    }
    let target = openRows()
    for (const sourceRow of [...rows.children] as HTMLElement[]) {
      const row = clone(sourceRow)
      target.body.append(row)
      if (fits(card)) continue
      row.remove()
      if (!target.body.children.length) target.fragment.remove()
      if (card.children.length > 1) card = next()
      target = openRows()
      target.body.append(row)
      if (fits(card)) continue

      // Keep even the text of a row too large for a fresh page.
      target.fragment.remove()
      const line = document.createElement('p')
      line.className = 'variant-continued-fact'
      const headings = table?.tHead?.rows[0]?.cells
      line.textContent = [...row.children].map((cell, index) => {
        const heading = headings?.[index]?.textContent?.trim()
        return heading ? heading + ' — ' + cell.textContent : cell.textContent
      }).join(' · ')
      putText(line)
      target = openRows()
    }
    if (!target.body.children.length) target.fragment.remove()
  }

  function putFigure(figure: HTMLElement) {
    const parts = [...figure.children] as HTMLElement[]
    const figureStart = figure.cloneNode(false) as HTMLElement
    const section = (part: HTMLElement) => part.matches('dl, table, .paper-graph-vertices')
    figureStart.append(...parts.filter(part => !section(part)).map(clone))
    card.append(figureStart)
    if (!fits(card)) {
      figureStart.remove()
      for (const child of [...figureStart.children]) {
        if (child instanceof SVGElement) {
          const graphic = figure.cloneNode(false) as HTMLElement
          graphic.append(child)
          card.append(graphic)
          if (!fits(card)) {
            card = next()
            card.append(graphic)
          }
        } else if (child instanceof HTMLElement) {
          putText(child)
        }
      }
    }
    for (const part of parts.filter(section)) {
      if (part.classList.contains('paper-graph-vertices')) putText(part)
      else putRows(figure, part)
    }
  }

  const answer = source.querySelector<HTMLElement>('.paper-answer-line')
  for (const block of Array.from(source.children).slice(1) as HTMLElement[]) {
    if (block === answer) continue
    const copy = clone(block)
    card.append(copy)
    if (fits(card)) continue
    copy.remove()
    if (block.classList.contains('variant-statement')) {
      putText(block)
      continue
    }
    if (card.children.length > 1) card = next()
    card.append(copy)
    if (fits(card)) continue
    copy.remove()
    putFigure(copy)
  }
  addAnswerLine(card, answer && clone(answer))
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
    const answer = card.querySelector<HTMLElement>('.paper-answer-line')
    answer?.remove()
    page.append(card)
    let span = 1
    if (!fits(card) && perPage === 4) {
      // Keep both halves of a long card together, on one full-width row.
      card.remove()
      if (slots % 2 === 1) page = newGrid()
      span = 2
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
    const columns = perPage / 2
    card.dataset.paperRow = String(1 + Math.floor(slots / columns))
    card.dataset.paperColumn = String(1 + slots % columns)
    addAnswerLine(card, answer)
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
