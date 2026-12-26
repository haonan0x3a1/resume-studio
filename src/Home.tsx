import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  Archive,
  ArchiveRestore,
  ArrowDownToLine,
  ArrowUpFromLine,
  Blocks,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Copy,
  Download,
  FileClock,
  FilePlus2,
  FileText,
  Folder,
  HardDrive,
  History,
  LayoutGrid,
  LibraryBig,
  List,
  MoreHorizontal,
  Monitor,
  PenLine,
  Plus,
  RotateCcw,
  Search,
  Settings as SettingsIcon,
  Star,
  Trash2,
  X,
} from 'lucide-react'
import { useStudio, type Tab } from './context'
import { experience, nextName, presets, type Resume } from './model'
import { sample } from './sample'
import { Library, Templates, Versions } from './Collections'
import { dateTime, Empty, Icon, Mark, Switch, type IconType } from './ui'
import { Thumbnail } from './Paper'
import { appearanceOptions, type AppearanceMode } from './api'

const tabs: Record<Tab, [string, IconType]> = {
  all: ['我的简历', FileText],
  favorites: ['我的收藏', Star],
  archive: ['已归档', Archive],
  trash: ['回收站', Trash2],
  library: ['经历库', LibraryBig],
  templates: ['模板库', Blocks],
  history: ['历史版本', History],
  settings: ['设置', SettingsIcon],
}
function Navigation({ tab }: { tab: Tab }) {
  const app = useStudio()
  function link(key: Tab) {
    const [title, Symbol] = tabs[key]
    const count = app.db.resumes.filter((d) => d.status === 'active').length
    return (
      <button
        key={key}
        aria-current={tab === key ? 'page' : undefined}
        className={'nav-item ' + (tab === key ? 'current' : '')}
        onClick={() => app.home(key)}
      >
        <Symbol />
        <span>{title}</span>
        {key === 'all' && count > 0 && <small>{count}</small>}
      </button>
    )
  }
  return (
    <nav className="sidebar drag">
      <div className="brand">
        <Mark size={31} />
        <strong>Resume Studio</strong>
      </div>
      <div className="nav-group">
        {link('all')}
        {link('favorites')}
        {link('archive')}
      </div>
      <div className="nav-group">
        <small>资源</small>
        {link('library')}
        {link('templates')}
        {link('history')}
      </div>
      <div className="spacer" />
      <div className="nav-group">
        {link('trash')}
        {link('settings')}
      </div>
      <div className="nav-bottom">
        <HardDrive />
        本地资料库
        <span className="spot" />
      </div>
    </nav>
  )
}
function Tools({ r, close, pos }: { r: Resume; close: () => void; pos: { x: number; y: number } }) {
  const app = useStudio()
  const change = (p: Partial<Resume>) => app.change(r, p)
  function action(label: string, Icon: IconType, fn: () => void, red = false) {
    return (
      <button
        className={red ? 'red' : ''}
        onClick={() => {
          close()
          fn()
        }}
      >
        <Icon />
        {label}
      </button>
    )
  }
  return (
    <>
      <div
        className="click-away"
        onMouseDown={close}
        onContextMenu={(e) => {
          e.preventDefault()
          close()
        }}
      />
      <div
        className="pop card-menu"
        role="menu"
        style={{
          left: Math.max(8, Math.min(pos.x, innerWidth - 204)),
          top: Math.max(10, Math.min(pos.y, innerHeight - (r.status === 'trash' ? 103 : 296))),
        }}
      >
        {r.status === 'trash' ? (
          <>
            {action('恢复到我的简历', RotateCcw, () => change({ status: 'active' }))}
            {action(
              '永久删除',
              Trash2,
              async () => {
                if (
                  !(await app.ask({
                    title: '永久删除这份简历？',
                    hint: '“' + r.title + '”和它的所有历史版本将从当前资料库移除。已有备份不会改变。',
                    cta: '永久删除',
                    danger: true,
                  }))
                )
                  return
                app.update((d) => ({
                  ...d,
                  resumes: d.resumes.filter((v) => v.id !== r.id),
                  versions: d.versions.filter((v) => v.resumeId !== r.id),
                }))
                app.notify('已从资料库删除')
              },
              true,
            )}
          </>
        ) : (
          <>
            {action('重命名', PenLine, () => app.rename(r))}
            {action('创建副本', Copy, () =>
              app.create(nextName(app.db.resumes, r.title + ' · 副本'), r.doc),
            )}
            {action(r.favorite ? '取消收藏' : '加入收藏', Star, () => change({ favorite: !r.favorite }))}
            {action('收录到经历库', LibraryBig, async () => {
              const existing = new Set(app.db.library.map((v) => JSON.stringify([v.category, v.item])))
              const fresh = r.doc.sections.flatMap((s) =>
                s.items
                  .filter((i) => !s.hidden && !i.hidden && !existing.has(JSON.stringify([s.title, i])))
                  .map((i) => experience(s, i, r.title)),
              )
              if (!fresh.length) return app.notify('没有新的可见经历可以收录')
              if (
                !(await app.ask({
                  title: '收录 ' + fresh.length + ' 条经历？',
                  hint: '收录所有可见条目，不包含姓名、照片和联系方式。已收录且未修改的同一条目不会重复保存。',
                  cta: '确认收录',
                }))
              )
                return
              app.update((d) => ({ ...d, library: [...fresh, ...d.library] }))
              app.notify('已收录到经历库')
            })}
            {action('导出可编辑简历', Download, () =>
              app.run(async () => {
                if (await window.studio.document(r)) app.notify('已导出可编辑简历')
              }),
            )}
            <hr />
            {action(
              r.status === 'archived' ? '取消归档' : '归档',
              r.status === 'archived' ? ArchiveRestore : Archive,
              () => change({ status: r.status === 'archived' ? 'active' : 'archived' }),
            )}
            {action(
              '移到回收站',
              Trash2,
              () => {
                change({ status: 'trash' })
                app.notify('已移到回收站')
              },
              true,
            )}
          </>
        )}
      </div>
    </>
  )
}
function Welcome() {
  const app = useStudio()
  return (
    <div className="welcome">
      <div className="welcome-lead">
        <div className="welcome-copy">
          <h2>从第一份简历开始</h2>
          <p>
            挑一套排版，或先打开示例试试。
            <br />
            你的简历和照片只保存在这台 Mac 上。
          </p>
          <div className="row">
            <button className="btn primary" onClick={() => app.newDoc()}>
              <Plus />
              新建简历
            </button>
            <button className="btn" title="选择文件，或从访达拖入简历" onClick={app.importOne}>
              <ArrowUpFromLine />
              导入简历
            </button>
          </div>
          <button className="text-action" onClick={() => app.create('示例 · 产品设计师', sample())}>
            打开示例简历 <ChevronRight />
          </button>
        </div>
        <div className="welcome-art">
          <div className="art-back" />
          <div className="art-mid" />
          <Thumbnail doc={sample()} />
        </div>
      </div>
      <div className="spread">
        <h2>从模板新建</h2>
        <button className="text-action" onClick={() => app.home('templates')}>
          查看全部 <ChevronRight />
        </button>
      </div>
      <Templates pick={app.newDoc} custom={false} />
    </div>
  )
}
// Keep a document-sized placeholder outside the scroll area. A large library
// should never need a fully typeset preview of every offscreen document.
const CardPreview = memo(function CardPreview({
  r,
  photo,
  defer,
}: {
  r: Resume
  photo?: string
  defer: boolean
}) {
  const placeholder = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    if (!defer) {
      setNear(false)
      return
    }
    if (!placeholder.current) return
    const card = placeholder.current.parentElement!
    const observer = new IntersectionObserver(
      (entries) => {
        setNear(entries[0].isIntersecting)
      },
      { root: card.closest('.main-scroll'), rootMargin: '600px' },
    )
    observer.observe(card)
    return () => observer.disconnect()
  }, [defer])
  return !defer || near ? (
    <Thumbnail doc={r.doc} photo={photo} />
  ) : (
    <div ref={placeholder} className="thumb" aria-hidden="true" />
  )
})

function Files({ tab }: { tab: Tab }) {
  const app = useStudio()
  const [q, query] = useState('')
  const [sort, setSort] = useState('updated')
  const [menu, pop] = useState<{ r: Resume; x: number; y: number } | null>(null)
  const grid = app.db.view === 'grid'
  const view = (value: 'list' | 'grid') => app.update((d) => ({ ...d, view: value }))
  const rows = app.db.resumes.filter((r) => {
    if (tab === 'favorites') return r.status === 'active' && r.favorite
    return r.status === (tab === 'archive' ? 'archived' : tab === 'trash' ? 'trash' : 'active')
  })
  const term = q.toLowerCase().trim()
  const matches = rows
    .filter((r) =>
      (r.title + ' ' + r.doc.profile.name + ' ' + r.doc.profile.title).toLowerCase().includes(term),
    )
    .sort((a, b) => (sort === 'updated' ? b.updated - a.updated : a.title.localeCompare(b.title, 'zh-CN')))
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Escape') pop(null)
    }
    document.addEventListener('keydown', down)
    return () => document.removeEventListener('keydown', down)
  }, [])
  if (tab === 'all' && !app.db.resumes.length) return <Welcome />
  return (
    <>
      <div className="spread toolbar">
        <div className="search">
          <Search />
          <input
            className="resume-search"
            aria-label="搜索简历"
            placeholder="搜索简历"
            value={q}
            onChange={(e) => query(e.target.value)}
          />
          {q ? (
            <Icon title="清除搜索" onClick={() => query('')}>
              <X />
            </Icon>
          ) : (
            <kbd>⌘ F</kbd>
          )}
        </div>
        <div className="row">
          <span className="sort-pick">
            <select aria-label="排序" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="updated">最近修改</option>
              <option value="title">按名称</option>
            </select>
            <ChevronDown />
          </span>
          <div className="segmented">
            <Icon
              title="网格视图"
              aria-pressed={grid}
              className={grid ? 'chosen' : ''}
              onClick={() => view('grid')}
            >
              <LayoutGrid />
            </Icon>
            <Icon
              title="列表视图"
              aria-pressed={!grid}
              className={!grid ? 'chosen' : ''}
              onClick={() => view('list')}
            >
              <List />
            </Icon>
          </div>
        </div>
      </div>
      {!matches.length && (
        <Empty
          icon={q ? Search : tabs[tab][1]}
          title={
            q
              ? '没有匹配的简历'
              : tab === 'all'
                ? '还没有简历'
                : tab === 'trash'
                  ? '回收站为空'
                  : tab === 'favorites'
                    ? '还没有收藏'
                    : '还没有归档的简历'
          }
          detail={
            q
              ? '可以按简历名、姓名或求职方向搜索。'
              : tab === 'trash'
                ? '移到回收站的简历可以在这里恢复。'
                : tab === 'favorites'
                  ? '给常用的简历点一颗星，方便下次找到。'
                  : tab === 'archive'
                    ? '不常用的简历可以归档，版本也会保留。'
                    : '从新建或导入开始。'
          }
        />
      )}
      <div className={grid ? 'doc-grid' : 'doc-list'}>
        {matches.map((r, index) => {
          const open = (e: React.MouseEvent) => {
            e.preventDefault()
            pop({ r, x: e.clientX, y: e.clientY + 5 })
          }
          const edit = () => (r.status !== 'trash' ? app.open(r) : app.change(r, { status: 'active' }))
          const id = r.doc.profile.photo
          return (
            <article key={r.id} className="doc-card" onContextMenu={open}>
              <button
                className={'doc-preview bg-' + r.doc.style.preset}
                onClick={edit}
                aria-label={r.status === 'trash' ? '恢复' + r.title : '打开' + r.title}
              >
                <CardPreview r={r} photo={id ? app.photos[id] : undefined} defer={index >= 12} />
                {!r.doc.profile.name && !r.doc.sections.some((s) => s.items.length) && (
                  <FileText className="blank-icon" />
                )}
                {r.status === 'trash' && (
                  <span className="recover-label">
                    <RotateCcw />
                    恢复简历
                  </span>
                )}
              </button>
              <div className="doc-line">
                <button className="grow card-title" onClick={edit} title={r.title}>
                  {r.title}
                </button>
                {r.status !== 'trash' && (
                  <Icon
                    title={r.favorite ? '取消收藏' : '加入收藏'}
                    className={r.favorite ? 'starred' : 'star'}
                    onClick={() => app.change(r, { favorite: !r.favorite })}
                  >
                    <Star />
                  </Icon>
                )}
                <Icon title={'更多 · ' + r.title} onClick={open}>
                  <MoreHorizontal />
                </Icon>
              </div>
              <div className="doc-meta">
                <Clock3 />
                {dateTime(r.updated)}
                <span>·</span>
                {presets[r.doc.style.preset]}
              </div>
            </article>
          )
        })}
        {grid && tab === 'all' && !q && (
          <button className="new-card" onClick={() => app.newDoc()}>
            <span>
              <Plus />
            </span>
            新建简历
          </button>
        )}
      </div>
      {menu && <Tools r={menu.r} close={() => pop(null)} pos={menu} />}
    </>
  )
}
function MiniWindow({ dark = false }: { dark?: boolean }) {
  return (
    <span className={'mini-window' + (dark ? ' night' : '')} aria-hidden="true">
      <span className="mini-frame">
        <span className="mini-nav">
          <i />
          <i />
          <i />
        </span>
        <span className="mini-desk">
          <i />
        </span>
      </span>
    </span>
  )
}
function AppearancePicker() {
  const { appearance, setAppearance } = useStudio()
  return (
    <section className="appearance" aria-labelledby="appearance-title">
      <div className="spread">
        <h3 id="appearance-title">外观</h3>
        <span className="helper" role="status">
          {appearance.mode === 'system' ? '跟随系统 · ' : ''}当前为{appearanceOptions[appearance.effective]}
        </span>
      </div>
      <div className="settings-block">
        <div className="appearance-options" role="radiogroup" aria-label="外观">
          {(Object.keys(appearanceOptions) as AppearanceMode[]).map((mode) => (
            <label key={mode} className={'look ' + mode}>
              <input
                type="radio"
                name="appearance"
                value={mode}
                checked={appearance.mode === mode}
                onChange={() => void setAppearance(mode)}
              />
              <span className="look-sample">
                {mode !== 'dark' && <MiniWindow />}
                {mode !== 'light' && <MiniWindow dark />}
              </span>
              <span className="look-name">{appearanceOptions[mode]}</span>
            </label>
          ))}
        </div>
        <p className="helper">仅调整应用界面，简历和导出的 PDF 始终保持白色纸面。</p>
      </div>
    </section>
  )
}
export function Settings() {
  const app = useStudio()
  function line(symbol: IconType, title: string, text: string, children: ReactNode) {
    const Symbol = symbol
    return (
      <div className="settings-row">
        <div className="settings-icon">
          <Symbol />
        </div>
        <div className="grow">
          <h3>{title}</h3>
          <p>{text}</p>
        </div>
        {children}
      </div>
    )
  }
  return (
    <div className="settings">
      <AppearancePicker />
      <h3>资料库</h3>
      <div className="settings-block">
        {line(
          HardDrive,
          '本机存储',
          app.folder,
          <button className="btn" onClick={() => app.run(() => window.studio.folder('root'))}>
            <Folder />
            在访达中显示
          </button>,
        )}
        {line(
          History,
          '每日自动备份',
          '每天首次打开已有资料库或首次写入时保存一份，保留最近 7 份。',
          <Switch
            label="每日自动备份"
            value={app.db.daily}
            onChange={(v) => app.update((d) => ({ ...d, daily: v }))}
          />,
        )}
        {line(
          FileClock,
          '本机备份目录',
          '本机备份不能防止电脑丢失，建议定期将完整备份另存到其他设备。',
          <button className="btn" onClick={() => app.run(() => window.studio.folder('backups'))}>
            打开目录
          </button>,
        )}
      </div>
      <h3>换机与恢复</h3>
      <div className="settings-block">
        {line(
          ArrowDownToLine,
          '导出完整备份',
          '包含全部简历、经历、模板、照片和归档 PDF。备份未加密，请妥善保管。',
          <button
            className="btn primary"
            onClick={() =>
              app.run(async () => {
                await app.save()
                if (await window.studio.backup()) app.notify('已导出完整备份')
              })
            }
          >
            导出备份
          </button>,
        )}
        {line(
          ArchiveRestore,
          '从备份恢复',
          '选择 .resumebackup 文件。恢复前会为当前资料库保留一份单独的备份。',
          <button className="btn" onClick={app.restore}>
            恢复备份
          </button>,
        )}
        {line(
          FilePlus2,
          '导入单份简历',
          '支持可编辑的 .resume 文件或旧项目的 resume.json。导入会创建新文档。',
          <button className="btn" title="选择文件，或从访达拖入简历" onClick={app.importOne}>
            导入简历
          </button>,
        )}
      </div>
      <h3>关于</h3>
      <div className="settings-block">
        {line(
          Monitor,
          'Resume Studio  ' + app.version,
          '离线简历编辑器。无需账号，不上传简历，也不收集使用数据。',
          <span className="chip">
            <Check />
            本地运行
          </span>,
        )}
      </div>
    </div>
  )
}
export function Home({ tab }: { tab: Tab }) {
  const app = useStudio()
  const [dragging, setDragging] = useState(false)
  useLayoutEffect(() => {
    window.studio.chrome?.({
      screen: 'home',
      tab,
      count: app.db.resumes.filter((r) => r.status === 'active').length,
    })
  }, [tab, app.db.resumes])
  return (
    <div
      className="workspace"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files') || document.querySelector('dialog[open]')) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
        setDragging(true)
      }}
      onDragLeave={(e) => {
        if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget))
          setDragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        if (!e.dataTransfer.types.includes('Files') || document.querySelector('dialog[open]')) return
        const files = e.dataTransfer.files
        if (files.length !== 1) return app.notify('请一次拖入一份简历。', true)
        if (/\.resumebackup$/i.test(files[0].name))
          return app.notify('完整备份请在「设置 → 从备份恢复」中打开。')
        if (!/\.(resume|json)$/i.test(files[0].name))
          return app.notify('仅支持 .resume 或旧版 resume.json。', true)
        app.dropFile(files[0])
      }}
    >
      {dragging && (
        <div className="drop-curtain">
          <div>
            <ArrowDownToLine />
            <h2>松开以导入简历</h2>
            <p>支持 .resume 或旧版 resume.json，将创建独立副本。</p>
          </div>
        </div>
      )}
      {!window.studio.chrome && <Navigation tab={tab} />}
      <main className="home-body">
        <div className="window-strip drag" />
        <div className="main-scroll scroller" key={tab}>
          <div className="home-inner">
            <div className="spread home-title">
              <h1>{tabs[tab][0]}</h1>
              {tab === 'all' && app.db.resumes.length > 0 && (
                <div className="row">
                  <button className="btn" title="选择文件，或从访达拖入简历" onClick={app.importOne}>
                    <ArrowUpFromLine />
                    导入简历
                  </button>
                  <button className="btn primary" onClick={() => app.newDoc()}>
                    <Plus />
                    新建简历
                  </button>
                </div>
              )}
              {tab === 'templates' && <span className="helper">选择模板，创建新简历</span>}
            </div>
            {tab === 'templates' ? (
              <Templates pick={app.newDoc} />
            ) : tab === 'settings' ? (
              <Settings />
            ) : tab === 'history' ? (
              <Versions />
            ) : tab === 'library' ? (
              <Library />
            ) : (
              <Files tab={tab} />
            )}
          </div>
        </div>
      </main>
    </div>
  )
}
