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
  let page:HTMLElement, card:HTMLElement
  function next(continued:boolean) {
    page = sheet(root,'variant-page-full')
    card = source.cloneNode(false) as HTMLElement
    const head = clone(header)
    if (continued) {
      head.querySelector('h3')!.append(' · продолжение')
      head.querySelector('.variant-name')?.remove()
    }
    card.append(head)
    page.append(card)
  }
  next(false)
  const putText = (sourceBlock:HTMLElement) => {
    let rest = sourceBlock.textContent ?? ''
    while (rest) {
      const copy = clone(sourceBlock)
      copy.textContent = rest
      card.append(copy)
      if (fits(card)) return
      const end = splitText(card,copy,rest)
      if (!end) copy.remove()
      rest = rest.slice(end)
      next(true)
    }
  }
  for (const block of Array.from(source.children).slice(1) as HTMLElement[]) {
    if (block.classList.contains('variant-statement')) {
      putText(block)
      continue
    }
    const copy = clone(block)
    card!.append(copy)
    if (fits(card!)) continue
    copy.remove()
    next(true)
    card!.append(copy)
    if (fits(card!)) continue
    // Lengthy vertex lists and lists of landmarks can exceed an entire A4.
    // Preserve the plot and caption, then flow their textual data across pages.
    const longRows = [...copy.querySelectorAll<HTMLElement>('.variant-vertices, dt, dd')]
    for (const row of longRows) row.remove()
    for (const row of longRows) putText(row)
  }
}

function cardPages(root:HTMLElement, sources:HTMLElement[], plan:readonly number[], perPage:2|4) {
  let page:HTMLElement|undefined
  for (const index of plan) {
    const source = sources[index]
    if (!source) continue
    page ??= sheet(root,'variant-page-cards variant-page-' + perPage)
    const card = clone(source)
    page.append(card)
    if (!fits(card)) {
      card.remove()
      if (!page.children.length) page.remove()
      fullCardPages(root,source)
      page = undefined
    } else if (page.children.length === perPage) page = undefined
  }
}

function answerPages(root:HTMLElement, source:HTMLElement) {
  let page:HTMLElement, body:HTMLTableSectionElement
  const rows = [...source.querySelectorAll<HTMLTableRowElement>('tbody > tr')]
  function next() {
    page = sheet(root,'variant-page-answers')
    const key = clone(source)
    body = key.querySelector('tbody')!
    body.replaceChildren()
    page.append(key)
  }
  next()
  for (const row of rows) {
    const copy = clone(row)
    body!.append(copy)
    if (!fits(page!) && body!.rows.length > 1) {
      next()
      body!.append(copy)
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
