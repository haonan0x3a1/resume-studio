import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  Download,
  Eye,
  FileClock,
  Focus,
  Settings as SettingsIcon,
  Maximize,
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
  move,
  titleOf,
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
import type { Command, StructureAction, StructureRow } from './api'

// Walk changed paths only. Retain no-op detection for blur, sliders and undo grouping.
function sameBranch(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      (k) =>
        Object.hasOwn(b, k) &&
        sameBranch((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
    )
  )
}

type Scale = number | 'width' | 'page'
type Overlay = 'section' | 'templates' | 'library' | 'versions' | 'more' | 'zoom' | ''
export function Editor({ resume: r }: { resume: Resume }) {
  const app = useStudio()
  const [sel, setSel] = useState<Selection>({ sid: 'profile' })
  const [tab, setTab] = useState<'content' | 'style'>(r.doc.profile.name ? 'style' : 'content')
  const [preview, setPreview] = useState(false)
  const [left, setLeft] = useState(true),
    [right, setRight] = useState(true)
  const [overlay, show] = useState<Overlay>('')
  const [{ width, height }, setCanvasSize] = useState({ width: 780, height: 780 })
  const [editingScale, setEditingScale] = useState<Scale>('width')
  const [previewScale, setPreviewScale] = useState<Scale>('page')
  const scale = preview ? previewScale : editingScale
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
  const fitWidth = Math.max(0.3, Math.min(1, (width - 52) / (210 * px)))
  const fitPage = Math.min(fitWidth, Math.max(1, height - 72) / (layout.height * px))
  const zoom = scale === 'page' ? fitPage : scale === 'width' ? fitWidth : scale
  const previousZoom = useRef(zoom)
  const previousScale = useRef(scale)
  const anchor = useRef({ index: 0, offset: 0 })
  const doc = r.doc
  const photo = doc.profile.photo ? app.photos[doc.profile.photo] : undefined
  const blocked = layout.overflow || (doc.style.mode === 'single' && layout.count > 1)
  function patch(part: Partial<Doc>, key = '') {
    const s = stack.current
    const original = current.current
    // Updates only replace the edited branch. Do not serialize every section per keystroke.
    if ((Object.keys(part) as (keyof Doc)[]).every((k) => sameBranch(original[k], part[k]))) return
    const next = { ...original, ...part }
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
    item: (s: Section, i: Item, p: Partial<Item>) => {
      // Unchanged rows may have been rendered before a sibling was edited.
      const section = current.current.sections.find((v) => v.id === s.id)
      if (section)
        setSec(
          section,
          { items: section.items.map((v) => (v.id === i.id ? { ...v, ...p } : v)) },
          'item-' + i.id,
        )
    },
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
    const measure = () => setCanvasSize({ width: target.clientWidth, height: target.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(target)
    return () => ro.disconnect()
  }, [])
  function pageNumber() {
    const canvas = scroller.current
    if (!canvas) return
    const pages = Array.from(canvas.querySelectorAll<HTMLElement>('.scaled-sheet'))
    const y = canvas.getBoundingClientRect().top + canvas.clientHeight * 0.45
    const hit = pages.findIndex((p) => p.getBoundingClientRect().bottom >= y)
    const index = hit < 0 ? pages.length - 1 : hit
    const page = pages[index]
    if (!page) return
    anchor.current = { index, offset: (canvas.scrollTop - page.offsetTop) / Math.max(1, page.offsetHeight) }
    setNow(index + 1)
  }
  function goToPage(number: number) {
    const canvas = scroller.current!
    const page = canvas.querySelectorAll<HTMLElement>('.scaled-sheet')[number - 1]
    if (!page) return
    canvas.scrollTop = page.offsetTop
    pageNumber()
  }
  useLayoutEffect(() => {
    const canvas = scroller.current!
    const page = canvas.querySelectorAll<HTMLElement>('.scaled-sheet')[anchor.current.index]
    if (page && (zoom !== previousZoom.current || scale !== previousScale.current)) {
      // Stay on the same page when entering preview or changing the panel layout.
      const origin = page.offsetTop
      canvas.scrollTop =
        scale === 'page' ? origin : Math.max(0, origin + anchor.current.offset * page.offsetHeight)
      canvas.scrollLeft = Math.max(0, (canvas.scrollWidth - canvas.clientWidth) / 2)
    }
    previousScale.current = scale
    previousZoom.current = zoom
    pageNumber()
  }, [zoom, layout, scale])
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
  function changeScale(n: Scale) {
    const setScale = preview ? setPreviewScale : setEditingScale
    setScale(typeof n === 'number' ? Math.max(0.3, Math.min(2, Math.round(n * 100) / 100)) : n)
    show('')
  }
  function togglePreview() {
    show('')
    setPreview((v) => !v)
  }
  function editableCopy() {
    show('')
    void app.run(async () => {
      if (await window.studio.document(r)) app.notify('已导出可编辑简历')
    })
  }
  function structure({ method, sid, iid, to }: StructureAction) {
    if (preview || !left || document.querySelector('dialog[open]')) return
    if (method === 'section') return show('section')
    if (method === 'library') return show('library')
    if (method === 'jump' && sid === 'profile') return select({ sid }, true)
    const sections = current.current.sections
    const index = sections.findIndex((s) => s.id === sid)
    const s = sections[index]
    if (!s) return
    if (method === 'jump') select({ sid, iid }, true)
    if (method === 'toggle') setSec(s, { hidden: !s.hidden })
    if (method === 'add') {
      const v = item()
      setSec(s, { items: [...s.items, v] })
      select({ sid, iid: v.id })
    }
    if (method === 'move') {
      if (iid)
        setSec(s, {
          items: move(
            s.items,
            s.items.findIndex((i) => i.id === iid),
            s.items.findIndex((i) => i.id === to),
          ),
        })
      else
        patch({
          sections: move(
            sections,
            index,
            sections.findIndex((x) => x.id === to),
          ),
        })
    }
  }
  const initial = Array.from(doc.profile.name.slice(0, 2))[0] || '我'
  const outline = useMemo(() => {
    if (!window.studio.chrome || preview || !left) return null
    const rows: StructureRow[] = [
      { kind: 'profile', sid: 'profile', title: initial, active: sel.sid === 'profile' },
    ]
    for (const s of doc.sections) {
      rows.push({
        kind: 'section',
        sid: s.id,
        title: s.title.slice(0, 160) || '未命名栏目',
        hidden: s.hidden,
        active: s.id === sel.sid,
        count: s.items.length,
      })
      if (sel.sid !== s.id || s.hidden) continue
      for (const i of s.items)
        rows.push({
          kind: 'entry',
          sid: s.id,
          iid: i.id,
          title: titleOf(i).slice(0, 160),
          hidden: i.hidden,
          active: i.id === sel.iid,
        })
      rows.push({ kind: 'add', sid: s.id, title: '添加条目' })
    }
    rows.push({ kind: 'new', sid: '', title: '添加栏目' })
    return rows
  }, [initial, doc.sections, preview, left, sel.sid, sel.iid])
  const percent = Math.round(zoom * 100)
  const canUndo = !!stack.current.undo.length,
    canRedo = !!stack.current.redo.length
  useLayoutEffect(() => {
    window.studio.chrome?.({
      screen: 'editor',
      title: r.title,
      saved: app.saveState,
      undo: canUndo,
      redo: canRedo,
      zoom: percent,
      scale,
      preview,
      outline,
      blocked: blocked || !!fitting,
    })
  }, [r.title, app.saveState, canUndo, canRedo, percent, scale, preview, outline, blocked, fitting])
  useEffect(() =>
    window.studio.onCommand((cmd: Command) => {
      if (typeof cmd !== 'string') return structure(cmd)
      const input = document.activeElement as HTMLElement
      if (cmd === 'undo' || cmd === 'redo') {
        if (input?.matches('input,textarea,[contenteditable]')) document.execCommand(cmd)
        else if (!document.querySelector('dialog[open]')) undo(cmd === 'redo')
      } else if (!document.querySelector('dialog[open]')) {
        if (cmd === 'export') print()
        if (cmd === 'version') void version()
        if (cmd === 'history') show('versions')
        if (cmd === 'rename') void app.rename(r)
        if (cmd === 'document') editableCopy()
        if (cmd === 'undoDocument' || cmd === 'redoDocument') undo(cmd === 'redoDocument')
        if (cmd === 'zoomIn') changeScale(zoom + 0.1)
        if (cmd === 'zoomOut') changeScale(zoom - 0.1)
        if (cmd.startsWith('zoom:')) changeScale(Number(cmd.slice(5)))
        if (cmd === 'settings') show('')
        if (cmd === 'preview') togglePreview()
        if (cmd === 'fitWidth') changeScale('width')
        if (cmd === 'fitPage') changeScale('page')
        if (cmd === 'toggleOutline' && !preview) setLeft((v) => !v)
        if (cmd === 'toggleInspector' && !preview) setRight((v) => !v)
      }
    }),
  )
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') {
        show('')
        if (preview && !overlay) setPreview(false)
      }
      if (
        preview &&
        layout.count > 1 &&
        ['ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown'].includes(e.key)
      ) {
        e.preventDefault()
        goToPage(now + (['ArrowLeft', 'PageUp'].includes(e.key) ? -1 : 1))
      }
      if (e.metaKey && ['+', '-', '='].includes(e.key)) {
        e.preventDefault()
        changeScale(zoom + (e.key === '-' ? -0.1 : 0.1))
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  const menu = overlay === 'zoom' || overlay === 'more'
  return (
    <div className={'editor' + (preview ? ' is-preview' : '')}>
      {menu && <div className="click-away" onClick={() => show('')} />}
      {!window.studio.chrome && (
        <header className="editor-bar drag">
          <div className="editor-heading row">
            <Icon title="返回简历库" onClick={() => app.home()}>
              <ArrowLeft />
            </Icon>
            <button className="title-btn" title="重命名简历" onClick={() => app.rename(r)}>
              {r.title}
            </button>
            <span role="status" className={'saved ' + (app.saveState === '保存失败' ? 'bad' : '')}>
              {app.saveState === '保存失败' ? <CloudOff /> : <Check />}
              {app.saveState}
            </span>
          </div>
          <div className="row edit-buttons">
            {!preview && (
              <div className="control-group row tight">
                <Icon title="撤销" disabled={!stack.current.undo.length} onClick={() => undo()}>
                  <Undo2 />
                </Icon>
                <Icon title="重做" disabled={!stack.current.redo.length} onClick={() => undo(true)}>
                  <Redo2 />
                </Icon>
              </div>
            )}
            <div className="zoom-controls control-group row tight">
              <Icon title="缩小" onClick={() => changeScale(zoom - 0.1)} disabled={zoom <= 0.3}>
                <Minus />
              </Icon>
              <button
                className="zoom-val"
                title="缩放比例"
                aria-label="缩放比例"
                aria-expanded={overlay === 'zoom'}
                onClick={() => show('zoom')}
              >
                {Math.round(zoom * 100)}% <ChevronDown />
              </button>
              <Icon title="放大" onClick={() => changeScale(zoom + 0.1)} disabled={zoom >= 2}>
                <Plus />
              </Icon>
              {overlay === 'zoom' && (
                <div className="pop zoom-menu">
                  {(['width', 'page', 0.5, 0.75, 1, 1.25, 1.5, 2] as const).map((z) => (
                    <button key={z} aria-pressed={scale === z} onClick={() => changeScale(z)}>
                      <span>{scale === z && <Check />}</span>
                      {z === 'width' ? '适应宽度' : z === 'page' ? '适应整页' : Math.round(z * 100) + '%'}
                      {typeof z === 'string' && <kbd aria-hidden="true">{z === 'width' ? '⌘0' : '⌘9'}</kbd>}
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
            <button className="btn ghost save-version" title="保存版本 (⇧⌘S)" onClick={version}>
              <FileClock />
              保存版本
            </button>
            <button className="btn" onClick={togglePreview}>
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
                  <button onClick={editableCopy}>
                    <Download />
                    导出可编辑简历
                  </button>
                  <button
                    onClick={() => {
                      show('')
                      app.settings()
                    }}
                  >
                    <SettingsIcon />
                    备份与设置
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
      )}
      <div className="desk">
        {!window.studio.chrome && !preview && left && <Outline {...controls} />}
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
          <Icon
            title="切换简历结构"
            aria-pressed={left}
            className={left ? 'on' : ''}
            onClick={() => setLeft(!left)}
          >
            <PanelLeft />
          </Icon>
        )}
        {layout.count > 1 && (
          <Icon title="上一页" disabled={now <= 1} onClick={() => goToPage(now - 1)}>
            <ChevronLeft />
          </Icon>
        )}
        <span className="paper-status" aria-live="polite">
          {doc.style.mode === 'long'
            ? '长单页 · 210 × ' + layout.height + ' mm'
            : 'A4 · 第 ' + Math.min(now, layout.count) + ' / ' + layout.count + ' 页'}
        </span>
        {layout.count > 1 && (
          <Icon title="下一页" disabled={now >= layout.count} onClick={() => goToPage(now + 1)}>
            <ChevronRight />
          </Icon>
        )}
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
        <button
          className="inline-btn"
          title="适应宽度 (⌘0)"
          aria-pressed={scale === 'width'}
          onClick={() => changeScale('width')}
        >
          <Focus /> 适应宽度
        </button>
        <button
          className="inline-btn"
          title="适应整页 (⌘9)"
          aria-pressed={scale === 'page'}
          onClick={() => changeScale('page')}
        >
          <Maximize /> 适应整页
        </button>
        {!preview && (
          <Icon
            title="切换属性面板"
            aria-pressed={right}
            className={right ? 'on' : ''}
            onClick={() => setRight(!right)}
          >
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
