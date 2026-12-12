import type { Doc, Section, Item, Style } from './model'
export const px = 96 / 25.4
export type Block = {
  id: string
  kind: 'profile' | 'title' | 'head' | 'point'
  section?: Section
  item?: Item
  point?: number
  first?: boolean
}
export type Sheets = {
  main: number[][]
  side: number[][]
  height: number
  overflow: boolean
  max: number
  count: number
}
export function blocks(doc: Doc) {
  const main: Block[] = [],
    side: Block[] = []
  for (const s of doc.sections) {
    if (s.hidden) continue
    const rows: Block[] = []
    for (const i of s.items) {
      if (i.hidden) continue
      const ref = { section: s, item: i }
      let fields = [i.title, i.subtitle, i.period, i.note, i.right].some(Boolean)
      if (fields) rows.push({ id: i.id, kind: 'head', ...ref })
      for (const [index, b] of i.bullets.entries()) {
        if (b.text || b.label) rows.push({ id: b.id, kind: 'point', point: index, first: !fields, ...ref })
        if (b.text || b.label) fields = true
      }
    }
    if (rows.length) {
      const dest = doc.style.layout === 'two' && s.side ? side : main
      dest.push({ id: s.id, kind: 'title', section: s }, ...rows)
    }
  }
  return { main, side }
}
export function paginate(list: Block[], heights: number[], first: number, next: number) {
  const pages: number[][] = [[]]
  let left = first,
    overflow = false
  for (let n = 0; n < list.length; n++) {
    const row = list[n]
    let keep = heights[n]
    // Keep a heading with its first entry, and fit whole entries whenever possible.
    const h = n + Number(row.kind === 'title')
    if (h !== n) keep += heights[h] || 0
    if (list[h]?.item && (list[h]?.kind === 'head' || list[h]?.first)) {
      let group = keep
      for (let j = h + 1; j < list.length && list[j].item === list[h].item; j++) group += heights[j]
      if (group <= next) keep = group
      else if (list[h + 1]?.item === list[h].item && keep + heights[h + 1] <= next) keep += heights[h + 1]
    }
    if (keep > left && (left < next - 0.01 || pages.at(-1)!.length > 0)) {
      pages.push([])
      left = next
    }
    if (heights[n] > left + 0.15) overflow = true
    pages.at(-1)!.push(n)
    left -= heights[n]
  }
  return { pages, overflow }
}
export function measure(
  style: Style,
  head: number,
  rows: ReturnType<typeof blocks>,
  a: number[],
  b: number[],
): Sheets {
  const max =
    (head +
      Math.max(
        a.reduce((s, n) => s + n, 0),
        b.reduce((s, n) => s + n, 0),
      )) /
      px +
    2 * style.marginY
  const height = style.mode === 'long' ? Math.max(70, Math.ceil(max + 0.8)) : 297
  const next = (height - 2 * style.marginY) * px - 1
  const main = paginate(rows.main, a, next - head, next),
    side = paginate(rows.side, b, next - head, next)
  const count = Math.max(main.pages.length, side.pages.length)
  const overflow = main.overflow || side.overflow || head > next || height > 4800
  return { main: main.pages, side: side.pages, height, overflow, max, count }
}
export function compact(style: Style): Style {
  const less = (n: number, step: number, min: number) =>
    Math.min(n, Math.max(min, Number((n - step).toFixed(2))))
  return {
    ...style,
    paragraph: less(style.paragraph, 0.3, 0.3),
    gap: less(style.gap, 0.5, 1),
    sectionGap: less(style.sectionGap, 0.55, 2.3),
    leading: less(style.leading, 0.05, 1.28),
    marginX: less(style.marginX, 1, 10),
    marginY: less(style.marginY, 1, 9),
    size: less(style.size, 0.2, 9),
    headingSize: less(style.headingSize, 0.3, 11),
    nameSize: less(style.nameSize, 1, 20),
  }
}
