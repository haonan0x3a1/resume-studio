import { memo, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Mail, Phone, MapPin, Globe2, CalendarDays, CircleUserRound } from 'lucide-react'
import {
  contactURL,
  safeURL,
  type Doc,
  type Item,
  type Section,
  type Selection,
  type Profile,
  type Style,
} from './model'
import { blocks, measure, px, type Block, type Sheets } from './pagination'
import { Field } from './Rich'

type Editing = {
  profile: (p: Partial<Profile>) => void
  section: (s: Section, p: Partial<Section>) => void
  item: (s: Section, i: Item, p: Partial<Item>) => void
  select: (sel: Selection) => void
}
const icons = {
  email: Mail,
  phone: Phone,
  location: MapPin,
  link: Globe2,
  age: CalendarDays,
  other: CircleUserRound,
}
const fonts = {
  sans: '"PingFang SC",sans-serif',
  song: '"Songti SC","STSong",serif',
  hei: '"Heiti SC","PingFang SC",sans-serif',
  kai: '"Kaiti SC","STKaiti",serif',
  serif: '"Times New Roman","Songti SC",serif',
  arial: 'Arial,"PingFang SC",sans-serif',
}
function variables(s: Style): CSSProperties {
  return {
    '--accent': s.color,
    '--paper-text': s.textColor,
    '--font': fonts[s.font],
    '--size': s.size + 'pt',
    '--heading': s.headingSize + 'pt',
    '--name': s.nameSize + 'pt',
    '--leading': s.leading,
    '--sg': s.sectionGap + 'mm',
    '--ig': s.gap + 'mm',
    '--pg': s.paragraph + 'mm',
    '--mx': s.marginX + 'mm',
    '--my': s.marginY + 'mm',
    '--pic': s.photoWidth + 'mm',
    '--radius': s.photoRound + '%',
  } as CSSProperties
}
function Link({ url, children }: { url: string; children: ReactNode }) {
  const safe = safeURL(url)
  return safe ? (
    <a href={safe} onClick={(e) => e.preventDefault()}>
      {children}
    </a>
  ) : (
    <>{children}</>
  )
}
const ProfileBlock = memo(
  function ProfileBlock({ doc, photo, edit }: { doc: Doc; photo?: string; edit?: Editing }) {
    const { profile: p, style: s } = doc
    return (
      <div
        className={'rs-profile align-' + s.align}
        data-sid="profile"
        onClick={() => edit?.select({ sid: 'profile' })}
        onFocus={() => edit?.select({ sid: 'profile' })}
      >
        <div className="rs-bio">
          <div className="rs-name">
            <Field
              label="你的姓名"
              text={p.name}
              change={edit ? (v) => edit.profile({ name: v }) : undefined}
            />
          </div>
          {p.title && (
            <div className="rs-intro">
              <Field
                label="求职方向"
                text={p.title}
                change={edit ? (v) => edit.profile({ title: v }) : undefined}
              />
            </div>
          )}
          <div className="rs-contacts">
            {p.contacts.map((c, n) => {
              const Icon = icons[c.type]
              return c.value ? (
                <div className="rs-contact" key={c.id}>
                  {s.icons && <Icon />}
                  <Link url={contactURL(c)}>
                    <Field
                      label="联系方式"
                      text={c.value}
                      change={
                        edit
                          ? (v) =>
                              edit.profile({
                                contacts: p.contacts.map((a, k) => (k === n ? { ...a, value: v } : a)),
                              })
                          : undefined
                      }
                    />
                  </Link>
                </div>
              ) : null
            })}
          </div>
        </div>
        {photo && s.showPhoto && (
          <div className="rs-photo">
            <img
              src={photo}
              alt="证件照"
              draggable={false}
              style={{
                objectPosition: s.photoX + '% ' + s.photoY + '%',
                transformOrigin: s.photoX + '% ' + s.photoY + '%',
                transform: 'scale(' + s.photoScale + ')',
              }}
            />
          </div>
        )}
      </div>
    )
  },
  (a, b) =>
    a.doc.profile === b.doc.profile &&
    a.doc.style === b.doc.style &&
    a.photo === b.photo &&
    a.edit === b.edit,
)
const Row = memo(
  function Row({ row, edit }: { row: Block; edit?: Editing }) {
    const s = row.section!,
      i = row.item
    if (row.kind === 'title')
      return (
        <div className="rs-section" data-sid={s.id} onClick={() => edit?.select({ sid: s.id })}>
          <div>
            <Field
              label="栏目名称"
              text={s.title}
              change={edit ? (v) => edit.section(s, { title: v }) : undefined}
            />
          </div>
        </div>
      )
    if (!i) return null
    const field = (k: 'title' | 'subtitle' | 'period' | 'right' | 'note', rich = false) => {
      return (
        <Field
          label="简历文字"
          text={i[k]}
          rich={rich}
          change={edit ? (v) => edit.item(s, i, { [k]: v }) : undefined}
        />
      )
    }
    const point = row.point === undefined ? null : i.bullets[row.point]
    const change = (p: Partial<Item['bullets'][number]>) =>
      edit?.item(s, i, { bullets: i.bullets.map((b, n) => (n === row.point ? { ...b, ...p } : b)) })
    const sel = { sid: s.id, iid: i.id }
    const attrs = {
      'data-sid': s.id,
      'data-iid': i.id,
      onClick: () => edit?.select(sel),
      onFocus: () => edit?.select(sel),
    }
    if (point)
      return (
        <div {...attrs} className={'rs-point' + (row.first ? ' rs-entry' : '')}>
          <div>
            {point.label && (
              <strong>
                <Field
                  label="标签"
                  text={point.label}
                  change={edit ? (v) => change({ label: v }) : undefined}
                />
              </strong>
            )}
            <Field
              rich
              label="描述"
              text={point.text}
              change={edit ? (v) => change({ text: v }) : undefined}
            />
          </div>
        </div>
      )
    if (s.kind === 'bullets')
      return (
        <div {...attrs} className="rs-point">
          {field('note', true)}
        </div>
      )
    const separate = !!i.subtitle || !!i.right
    return (
      <div {...attrs} className="rs-entry">
        {s.kind === 'papers' ? (
          <div className="rs-citation">
            {i.subtitle && (
              <>
                <strong>{field('subtitle')}</strong>{' '}
              </>
            )}
            <Link url={i.url}>{field('title')}</Link>
            {i.right && (
              <>
                {', '}
                {field('right')}
              </>
            )}
            {i.period && <> {field('period')}</>}
          </div>
        ) : (
          <>
            {(i.title || i.right || (!separate && i.period)) && (
              <div className="rs-row">
                <strong>
                  <Link url={i.url}>{field('title')}</Link>
                </strong>
                {i.right ? (
                  <span>{field('right')}</span>
                ) : !separate && i.period ? (
                  <span>{field('period')}</span>
                ) : null}
              </div>
            )}
            {separate && (i.subtitle || i.period) && (
              <div className="rs-row rs-sub">
                <span>{field('subtitle')}</span>
                <span>{field('period')}</span>
              </div>
            )}
          </>
        )}
        {i.note && <div className="rs-note">{field('note', true)}</div>}
      </div>
    )
  },
  ({ row: a, edit: x }, { row: b, edit: y }) =>
    x === y &&
    a.kind === b.kind &&
    a.item === b.item &&
    a.first === b.first &&
    a.point === b.point &&
    a.section?.id === b.section?.id &&
    a.section?.kind === b.section?.kind &&
    (a.kind !== 'title' || a.section?.title === b.section?.title),
)
function usePaper(doc: Doc, photo: string | undefined) {
  const el = useRef<HTMLDivElement>(null)
  const rows = useMemo(() => blocks(doc), [doc])
  const [pages, setPages] = useState<Sheets>({
    main: [[]],
    side: [[]],
    count: 1,
    height: 297,
    overflow: false,
    max: 0,
  })
  const freeze = useRef(false)
  function recompute() {
    const root = el.current
    // Keep the caret and IME composition in place. Measure the latest tree on blur.
    if (!root || (freeze.current && (document.activeElement as HTMLElement)?.isContentEditable)) return
    const size = (e: Element) => e.getBoundingClientRect().height
    const heights = (sel: string) => Array.from(root.querySelector(sel)?.children || [], size)
    const next = measure(doc.style, size(root.children[0]), rows, heights('.rs-main'), heights('.rs-side'))
    freeze.current = false
    setPages((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next))
  }
  useLayoutEffect(() => {
    recompute()
  }, [doc, photo])
  const dual = doc.style.layout === 'two' && rows.side.length > 0 && rows.main.length > 0
  const s = doc.style
  const classes = `sheet design-${s.preset} marker-${s.marker} ${s.rules ? 'has-rules' : ''} ${dual ? 'dual' : ''}`
  const columns = (a: Block[], b: Block[], edit?: Editing) => (
    <div className="rs-columns">
      <div className="rs-main">
        {a.map((r) => (
          <Row row={r} edit={edit} key={r.id} />
        ))}
      </div>
      <div className="rs-side">
        {b.map((r) => (
          <Row row={r} edit={edit} key={r.id} />
        ))}
      </div>
    </div>
  )
  const measuring = (
    <div className={'measure ' + classes} ref={el} aria-hidden="true">
      <ProfileBlock doc={doc} photo={photo} />
      {columns(rows.main, rows.side)}
    </div>
  )
  const draw = (n: number, edit?: Editing) => (
    <section className={classes} style={{ height: pages.height + 'mm' }} data-page={n + 1}>
      {n === 0 && <ProfileBlock doc={doc} photo={photo} edit={edit} />}
      {columns(
        (pages.main[n] || []).map((k) => rows.main[k]).filter(Boolean),
        (pages.side[n] || []).map((k) => rows.side[k]).filter(Boolean),
        edit,
      )}
      {edit && !rows.main.length && !rows.side.length && (
        <div className="rs-empty">从左侧选择栏目，添加第一段经历</div>
      )}
    </section>
  )
  return { draw, pages, freeze, measuring, recompute, vars: variables(s) }
}
export function Pages({
  doc,
  photo,
  edit,
  zoom,
  onLayout,
}: {
  doc: Doc
  photo?: string
  edit?: Editing
  zoom: number
  onLayout: (s: Sheets) => void
}) {
  const { draw, pages, freeze, measuring, recompute, vars } = usePaper(doc, photo)
  const live = useRef(edit)
  live.current = edit
  const actions = useMemo<Editing>(
    () => ({
      profile: (p) => live.current?.profile(p),
      section: (s, p) => live.current?.section(s, p),
      item: (s, i, p) => live.current?.item(s, i, p),
      select: (v) => live.current?.select(v),
    }),
    [],
  )
  useLayoutEffect(() => onLayout(pages), [pages])
  return (
    <div
      className={'paper-set' + (edit ? ' editable' : '')}
      style={vars}
      onClick={(e) => {
        if ((e.target as Element).closest('a')) e.preventDefault()
      }}
      onFocusCapture={(e) => {
        if ((e.target as HTMLElement).isContentEditable) freeze.current = true
      }}
      onBlurCapture={() => {
        freeze.current = false
        recompute()
      }}
    >
      <style>{'@page { size: 210mm ' + pages.height + 'mm; margin: 0; }'}</style>
      {measuring}
      {Array.from({ length: pages.count }, (_, n) => (
        <div
          className="scaled-sheet"
          key={n}
          style={{ width: 210 * px * zoom, height: pages.height * px * zoom }}
        >
          <div className="rs-scale" style={{ transform: 'scale(' + zoom + ')' }}>
            {draw(n, edit ? actions : undefined)}
          </div>
          {pages.count > 1 && (
            <span className="rs-number">
              {n + 1} / {pages.count}
            </span>
          )}
        </div>
      ))}
    </div>
  )
}
export const Thumbnail = memo(function Thumbnail({ doc, photo }: { doc: Doc; photo?: string }) {
  const el = useRef<HTMLDivElement>(null)
  const rows = useMemo(() => blocks(doc), [doc])
  const dual = doc.style.layout === 'two' && rows.main.length && rows.side.length
  const s = doc.style
  useLayoutEffect(() => {
    const p = el.current!
    const resize = () => p.style.setProperty('--thumb', String(p.clientWidth / (210 * px)))
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(p)
    return () => ro.disconnect()
  }, [])
  return (
    <div ref={el} className="thumb" style={variables(s)} aria-hidden="true">
      <div
        className={`sheet design-${s.preset} marker-${s.marker} ${s.rules ? 'has-rules' : ''} ${dual ? 'dual' : ''}`}
      >
        <ProfileBlock doc={doc} photo={photo} />
        <div className="rs-columns">
          {[rows.main, rows.side].map((rs, n) => (
            <div key={n} className={n ? 'rs-side' : 'rs-main'}>
              {rs.slice(0, 36).map((r) => (
                <Row row={r} key={r.id} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
})
