/** Instant jumps around the (very long) menu page. Client-side only. */

function flash(el: Element) {
  el.removeAttribute('data-flash')
  // restart the CSS animation if it was already running
  void (el as HTMLElement).offsetWidth
  el.setAttribute('data-flash', '')
  window.setTimeout(() => el.removeAttribute('data-flash'), 1900)
}

/** Jump straight to a category heading (no slow smooth-scroll across 25,000px). */
export function jumpToCategory(slug: string) {
  const el = document.getElementById(`cat-${slug}`)
  if (!el) return
  el.scrollIntoView({ behavior: 'instant', block: 'start' })
  const heading = el.querySelector('h3')
  if (heading) flash(heading)
}

/** Jump to a dish card and pulse a ring around it so it's easy to spot. */
export function jumpToItem(slug: string) {
  const el = document.getElementById(`item-${slug}`)
  if (!el) return
  el.scrollIntoView({ behavior: 'instant', block: 'center' })
  flash(el)
}
