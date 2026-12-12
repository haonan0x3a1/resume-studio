import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronDown,
  CloudOff,
  Download,
  Eye,
  FileClock,
  Focus,
  History,
  Minus,
  MoreHorizontal,
  PanelLeft,
  PanelRight,
  Plus,
  Redo2,
  Undo2,
  X,
} from 'lucide-react'
import { ContentPanel, Outline, StylePanel } from './Controls'
import { Library, SectionDialog, Templates, Versions } from './Collections'
import { useStudio } from './context'
import {
  item,
  section,
  uid,
  type Doc,
  type Experience,
  type Item,
  type Resume,
  type Section,
  type Selection,
  type Style,
} from './model'
import { compact, px, type Sheets } from './pagination'
import { Icon, Modal } from './ui'
import { Pages } from './Paper'
import { FormatBar } from './Rich'
import type { Command } from './api'

type Overlay = 'section' | 'templates' | 'library' | 'versions' | 'more' | 'zoom' | ''
export function Editor({ resume: r }: { resume: Resume }) {
  const app = useStudio()
  const [sel, setSel] = useState<Selection>({ sid: 'profile' })
  const [tab, setTab] = useState<'content' | 'style'>(r.doc.profile.name ? 'style' : 'content')
  const [preview, setPreview] = useState(false)
  const [left, setLeft] = useState(true),
    [right, setRight] = useState(true)
  const [overlay, show] = useState<Overlay>('')
  const [width, setWidth] = useState(780)
  const [scale, setScale] = useState(0)
  const [layout, setLayout] = useState<Sheets>({
    count: 1,
    main: [],
    side: [],
    height: 297,
    max: 0,
    overflow: false,
  })
  const [fitting, fit] = useState(0)
  const [now, setNow] = useState(1)
  const scroller = useRef<HTMLDivElement>(null)
  const stack = useRef<{ undo: Doc[]; redo: Doc[]; key: string; time: number }>({
    undo: [],
    redo: [],
    key: '',
    time: 0,
  })
  const current = useRef(r.doc)
  current.current = r.doc
  const zoom = scale || Math.max(0.32, Math.min(1, (width - 52) / (210 * px)))
  const doc = r.doc
  const photo = doc.profile.photo ? app.photos[doc.profile.photo] : undefined
  const blocked = layout.overflow || (doc.style.mode === 'single' && layout.count > 1)
  function patch(part: Partial<Doc>, key = '') {
    const s = stack.current
    const original = current.current
    const next = { ...original, ...part }
    if (JSON.stringify(original) === JSON.stringify(next)) return
    if (!key || key !== s.key || Date.now() - s.time > 850) {
      s.undo.push(original)
      if (s.undo.length > 100) s.undo.shift()
    }
    s.key = key
    s.time = Date.now()
    s.redo = []
    current.current = next
    app.change(r, { doc: next, updated: Date.now() })
  }
  function undo(reverse = false) {
    const s = stack.current
    const next = (reverse ? s.redo : s.undo).pop()
    if (!next) return
    ;(reverse ? s.undo : s.redo).push(current.current)
    s.key = ''
    current.current = next
    app.change(r, { doc: next, updated: Date.now() })
  }
  function setSec(s: Section, part: Partial<Section>, reason = '') {
    patch(
      { sections: current.current.sections.map((a) => (a.id === s.id ? { ...a, ...part } : a)) },
      reason,
    )
  }
  function select(value: Selection, jump = false) {
    setSel(value)
    setTab('content')
    setRight(true)
    if (jump)
      requestAnimationFrame(() => {
        const attr = value.iid ? '[data-iid="' + value.iid + '"]' : '[data-sid="' + value.sid + '"]'
        scroller.current
          ?.querySelector('.scaled-sheet ' + attr)
          ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      })
  }
  function updateStyle(p: Partial<Style>, key?: string) {
    patch({ style: { ...current.current.style, ...p } }, key)
  }
  function applyTemplate(s: Style) {
    updateStyle({
      ...s,
      mode: doc.style.mode,
      photoScale: doc.style.photoScale,
      photoX: doc.style.photoX,
      photoY: doc.style.photoY,
    })
    show('')
    app.notify('已切换模板，可通过撤销恢复')
  }
  const editing = {
    select,
    profile: (p: Partial<Doc['profile']>) =>
      patch({ profile: { ...current.current.profile, ...p } }, 'profile'),
    section: (s: Section, p: Partial<Section>) => setSec(s, p, 'title-' + s.id),
    item: (s: Section, i: Item, p: Partial<Item>) =>
      setSec(s, { items: s.items.map((v) => (v.id === i.id ? { ...v, ...p } : v)) }, 'item-' + i.id),
  }
  function insert(rows: Experience[]) {
    const list = doc.sections.slice()
    let first: Selection | undefined
    for (const row of rows) {
      let n = list.findIndex((s) => s.kind === row.kind && s.title === row.category)
      if (n === -1) {
        list.push(section(row.kind, [], row.category))
        n = list.length - 1
      }
      const v = {
        ...row.item,
        hidden: false,
        id: uid(),
        bullets: row.item.bullets.map((b) => ({ ...b, id: uid() })),
      }
      list[n] = { ...list[n], hidden: false, items: [...list[n].items, v] }
      first ??= { sid: list[n].id, iid: v.id }
    }
    patch({ sections: list })
    show('')
    if (first) select(first, true)
    app.notify('已插入 ' + rows.length + ' 条经历')
  }
  const controls = {
    doc,
    patch,
    sel,
    select,
    setSec,
    library: () => show('library'),
    addSection: () => show('section'),
  }
  useLayoutEffect(() => {
    const target = scroller.current!
    const measure = () => setWidth(target.clientWidth)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(target)
    return () => ro.disconnect()
  }, [])
  function pageNumber() {
    const canvas = scroller.current
    if (!canvas) return
    const pages = Array.from(canvas.querySelectorAll('.scaled-sheet'))
    const y = canvas.getBoundingClientRect().top + canvas.clientHeight * 0.45
    const hit = pages.findIndex((p) => p.getBoundingClientRect().bottom >= y)
    setNow(hit < 0 ? pages.length : hit + 1)
  }
  useLayoutEffect(pageNumber, [zoom, layout])
  function optimize(target = 1) {
    if (!doc.profile.name.trim() && !doc.sections.some((s) => s.items.length))
      return app.notify('先添加简历内容')
    stack.current.key = ''
    const mode = target === 1 ? 'single' : 'a4'
    if (doc.style.mode !== mode) updateStyle({ mode }, 'fit')
    fit(target)
  }
  useEffect(() => {
    if (!fitting) return
    const id = requestAnimationFrame(() => {
      if (!scroller.current) return
      if (layout.count <= fitting && !layout.overflow) {
        fit(0)
        app.notify('已适配 A4，共 ' + layout.count + ' 页，可撤销')
        return
      }
      const smaller = compact(doc.style)
      if (JSON.stringify(smaller) === JSON.stringify(doc.style)) {
        fit(0)
        app.notify('内容仍超过目标页数，请精简经历或使用 A4 自动分页', true)
        return
      }
      updateStyle(smaller, 'fit')
    })
    return () => cancelAnimationFrame(id)
  }, [fitting, layout, doc.style])
  function snapshot(title: string, pdf?: string) {
    stack.current.key = ''
    const v = { id: uid(), title, date: Date.now(), doc: current.current, resumeId: r.id, pdf }
    app.update((d) => ({ ...d, versions: [v, ...d.versions] }))
  }
  async function version() {
    show('')
    const title = await app.ask({
      title: '保存版本',
      value: '版本 ' + (app.db.versions.filter((v) => v.resumeId === r.id).length + 1),
      hint: '将此刻的内容和排版保存为独立快照。',
      cta: '保存版本',
    })
    if (title) {
      snapshot(title)
      await app.run(async () => {
        await app.save()
        app.notify('已保存版本')
      })
    }
  }
  function print() {
    show('')
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    if (blocked) return app.notify('请先处理页面溢出，再导出 PDF', true)
    if (!doc.profile.name.trim() && !doc.sections.some((s) => !s.hidden && s.items.some((i) => !i.hidden)))
      return app.notify('请先填写简历内容')
    if (doc.style.showPhoto && doc.profile.photo && !photo)
      return app.notify('照片附件缺失，请重新选择或关闭照片', true)
    void app.run(async () => {
      await app.save()
      await document.fonts.ready
      await Promise.all(
        Array.from(document.querySelectorAll<HTMLImageElement>('.scaled-sheet img'), (img) => img.decode()),
      )
      const result = await window.studio.print({
        height: layout.height,
        pages: layout.count,
        title: r.title,
      })
      if (result) {
        snapshot(result.name, result.id)
        await app.save()
        app.notify('已导出 PDF，并在历史版本中归档')
      }
    })
  }
  function changeScale(n: number) {
    setScale(n ? Math.max(0.3, Math.min(2, Math.round(n * 100) / 100)) : 0)
    show('')
  }
  useEffect(() =>
    window.studio.onCommand((cmd: Command) => {
      const input = document.activeElement as HTMLElement
      if (cmd === 'undo' || cmd === 'redo') {
        if (input?.matches('input,textarea,[contenteditable]')) document.execCommand(cmd)
        else if (!document.querySelector('dialog[open]')) undo(cmd === 'redo')
      } else if (!document.querySelector('dialog[open]')) {
        if (cmd === 'export') print()
        if (cmd === 'version') void version()
        if (cmd === 'preview') setPreview((v) => !v)
      }
    }),
  )
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') {
        show('')
        if (preview) setPreview(false)
      }
      if (e.metaKey && ['0', '+', '-', '='].includes(e.key)) {
        e.preventDefault()
        changeScale(e.key === '0' ? 0 : zoom + (e.key === '-' ? -0.1 : 0.1))
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  const menu = overlay === 'zoom' || overlay === 'more'
  return (
    <div className={'editor' + (preview ? ' is-preview' : '')}>
      {menu && <div className="click-away" onClick={() => show('')} />}
      <header className="editor-bar drag">
        <div className="editor-heading row">
          <Icon title="返回简历库" onClick={() => app.home()}>
            <ArrowLeft />
          </Icon>
          <button className="title-btn" title="重命名简历" onClick={() => app.rename(r)}>
            {r.title}
          </button>
          <span className={'saved ' + (app.saveState === '保存失败' ? 'bad' : '')}>
            {app.saveState === '保存失败' ? <CloudOff /> : <Check />}
            {app.saveState}
          </span>
        </div>
        <div className="row edit-buttons">
          {!preview && (
            <>
              <Icon title="撤销" disabled={!stack.current.undo.length} onClick={() => undo()}>
                <Undo2 />
              </Icon>
              <Icon title="重做" disabled={!stack.current.redo.length} onClick={() => undo(true)}>
                <Redo2 />
              </Icon>
              <span className="divide" />
            </>
          )}
          <div className="zoom-controls row tight">
            <Icon title="缩小" onClick={() => changeScale(zoom - 0.1)} disabled={zoom <= 0.3}>
              <Minus />
            </Icon>
            <button className="zoom-val" title="缩放比例" onClick={() => show('zoom')}>
              {Math.round(zoom * 100)}% <ChevronDown />
            </button>
            <Icon title="放大" onClick={() => changeScale(zoom + 0.1)} disabled={zoom >= 2}>
              <Plus />
            </Icon>
            {overlay === 'zoom' && (
              <div className="pop">
                {[0, 0.5, 0.75, 1, 1.25, 1.5, 2].map((z) => (
                  <button key={z} onClick={() => changeScale(z)}>
                    {z ? Math.round(z * 100) + '%' : '适应宽度'}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="row actions">
          <Icon title="历史版本" onClick={() => show('versions')}>
            <History />
          </Icon>
          <button className="btn ghost save-version" onClick={version}>
            <FileClock />
            保存版本
          </button>
          <button
            className="btn"
            onClick={() => {
              setPreview(!preview)
              setScale(0)
            }}
          >
            {preview ? (
              <>
                <X />
                退出预览
              </>
            ) : (
              <>
                <Eye />
                预览
              </>
            )}
          </button>
          <button className="btn primary" onClick={print} disabled={blocked || !!fitting}>
            <Download />
            导出 PDF
          </button>
          <div className="relative">
            <Icon title="更多操作" onClick={() => show('more')}>
              <MoreHorizontal />
            </Icon>
            {overlay === 'more' && (
              <div className="pop end">
                <button onClick={version}>
                  <FileClock />
                  保存版本
                </button>
                <button
                  onClick={() => {
                    show('')
                    app.run(async () => {
                      if (await window.studio.document(r)) app.notify('已导出可编辑简历')
                    })
                  }}
                >
                  <Download />
                  导出可编辑简历
                </button>
                <button
                  onClick={() => {
                    show('')
                    app.home('settings')
                  }}
                >
                  <Focus />
                  备份与设置
                </button>
              </div>
            )}
          </div>
        </div>
      </header>
      <div className="desk">
        {!preview && left && <Outline {...controls} />}
        <div className="canvas scroller" ref={scroller} onScroll={pageNumber}>
          <Pages
            doc={doc}
            zoom={zoom}
            edit={preview ? undefined : editing}
            photo={photo}
            onLayout={setLayout}
          />
        </div>
        {!preview && right && (
          <aside className="inspector">
            <div className="panel-tabs">
              <div className="segmented">
                <button className={tab === 'content' ? 'chosen' : ''} onClick={() => setTab('content')}>
                  内容
                </button>
                <button className={tab === 'style' ? 'chosen' : ''} onClick={() => setTab('style')}>
                  排版
                </button>
              </div>
            </div>
            <div
              className="inspector-scroll scroller"
              key={tab + (tab === 'style' ? '' : sel.sid + (sel.iid || ''))}
            >
              {tab === 'style' ? (
                <StylePanel
                  s={doc.style}
                  apply={updateStyle}
                  choose={() => show('templates')}
                  fit={optimize}
                />
              ) : (
                <ContentPanel {...controls} />
              )}
            </div>
          </aside>
        )}
      </div>
      <footer className="editor-status">
        {!preview && (
          <Icon title="切换简历结构" className={left ? 'on' : ''} onClick={() => setLeft(!left)}>
            <PanelLeft />
          </Icon>
        )}
        <span>
          {doc.style.mode === 'long'
            ? '长单页 · 210 × ' + layout.height + ' mm'
            : 'A4 · 第 ' + Math.min(now, layout.count) + ' / ' + layout.count + ' 页'}
        </span>
        <div className="spacer" />
        {blocked ? (
          <div className="row warn">
            {layout.overflow ? '条目超出页面，请拆分内容或调整纸张' : '内容超过一页，已暂停单页导出'}
            {!layout.overflow && <button onClick={() => optimize()}>自动调整</button>}
            <button
              onClick={() =>
                updateStyle({ mode: layout.overflow && doc.style.mode !== 'long' ? 'long' : 'a4' })
              }
            >
              {layout.overflow && doc.style.mode !== 'long' ? '改用长单页' : '改用自动分页'}
            </button>
          </div>
        ) : (
          <span>{preview ? '打印预览' : '点击纸面编辑文字 · 选中描述文字设置格式'}</span>
        )}
        <div className="spacer" />
        <button className="inline-btn" onClick={() => changeScale(0)}>
          <Focus />
          适应宽度
        </button>
        {!preview && (
          <Icon title="切换属性面板" className={right ? 'on' : ''} onClick={() => setRight(!right)}>
            <PanelRight />
          </Icon>
        )}
      </footer>
      {!preview && <FormatBar />}
      {overlay === 'templates' && (
        <Modal title="切换模板" close={() => show('')} wide subtitle="保留简历内容和纸张模式。">
          <div className="scroller">
            <Templates pick={applyTemplate} />
          </div>
        </Modal>
      )}
      {overlay === 'section' && (
        <SectionDialog
          close={() => show('')}
          add={(k, title) => {
            const v = item(),
              s = section(k, [v], title)
            patch({ sections: [...doc.sections, s] })
            select({ sid: s.id, iid: v.id })
          }}
        />
      )}
      {overlay === 'library' && (
        <Modal title="从经历库插入" close={() => show('')} wide>
          <Library insert={insert} />
        </Modal>
      )}
      {overlay === 'versions' && (
        <Modal title="历史版本" close={() => show('')} wide>
          <Versions resumeId={r.id} />
        </Modal>
      )}
    </div>
  )
}
