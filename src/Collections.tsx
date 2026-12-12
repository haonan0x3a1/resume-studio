import { useMemo, useState } from 'react'
import {
  ArchiveRestore,
  ArrowDownToLine,
  BookMarked,
  Check,
  Copy,
  FileClock,
  FilePlus2,
  FileText,
  History,
  LibraryBig,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react'
import {
  experience,
  facts,
  item,
  kindNames,
  makeResume,
  nextName,
  preset,
  presets,
  section,
  titleOf,
  uid,
  type Doc,
  type Experience,
  type Kind,
  type Style,
  type Version,
} from './model'
import { sample } from './sample'
import { useStudio } from './context'
import { Empty, Icon, Modal, Select, dateTime } from './ui'
import { EntryForm } from './Controls'
import { Pages, Thumbnail } from './Paper'

export function Templates({
  pick,
  custom = true,
  selected,
}: {
  pick: (s: Style) => void
  custom?: boolean
  selected?: Style
}) {
  const app = useStudio()
  const data = useMemo(() => sample(), [])
  const list = [
    ...(custom ? app.db.templates : []),
    ...Object.entries(presets).map(([k, title]) => ({
      id: k,
      style: preset(k as Style['preset']),
      title,
    })),
  ]
  return (
    <div className="template-grid">
      {list.map((t) => (
        <article className="template-card" key={t.id}>
          <button
            className={
              'template-select' +
              (selected === t.style ||
              (!app.db.templates.some((a) => a.style === selected) && selected?.preset === t.id)
                ? ' picked'
                : '')
            }
            onClick={() => pick(t.style)}
            aria-label={'使用' + t.title}
          >
            <div className={'template-image bg-' + t.style.preset}>
              <Thumbnail doc={{ ...data, style: t.style }} />
            </div>
            <div className="template-label">
              <b>{t.title}</b>
              <span>{t.style.layout === 'two' ? '双栏' : '单栏'}</span>
            </div>
          </button>
          {app.db.templates.some((v) => v.id === t.id) && (
            <Icon
              title="移除模板"
              className="remove-template"
              onClick={async () => {
                if (
                  await app.ask({
                    title: '移除这个模板？',
                    hint: '已在使用的简历不会改变。',
                    danger: true,
                    cta: '移除',
                  })
                )
                  app.update((d) => ({ ...d, templates: d.templates.filter((v) => v.id !== t.id) }))
              }}
            >
              <Trash2 />
            </Icon>
          )}
        </article>
      ))}
    </div>
  )
}
export function NewResume({ close, initial }: { close: () => void; initial?: Style }) {
  const app = useStudio()
  const [presetStyle, setPreset] = useState(initial || preset())
  const [title, setTitle] = useState(nextName(app.db.resumes, '我的简历'))
  const [example, setExample] = useState(false)
  const available = app.db.resumes.filter((r) => r.status !== 'trash')
  const [base, setBase] = useState('')
  const src = available.find((r) => r.id === base)
  return (
    <Modal title="新建简历" close={close} wide>
      <div className="new-form scroller">
        <div className="split">
          <label className="labeled">
            <span>简历名称</span>
            <input
              data-first
              aria-label="简历名称"
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label className="labeled">
            <span>起始内容</span>
            <Select
              label="起始内容"
              value={base || (example ? 'sample' : 'blank')}
              options={{
                blank: '空白简历',
                sample: '使用示例内容',
                ...Object.fromEntries(available.map((r) => [r.id, '复制自 · ' + r.title])),
              }}
              onChange={(v) => {
                setExample(v === 'sample')
                setBase(['sample', 'blank'].includes(v) ? '' : v)
              }}
            />
          </label>
        </div>
        <h3>
          选择模板 <small>之后可以随时更换</small>
        </h3>
        <div className="selectable-templates" data-selected={presetStyle.preset}>
          <Templates pick={setPreset} selected={presetStyle} />
        </div>
      </div>
      <footer>
        <span className="selected-theme">
          <Check />
          {app.db.templates.find((t) => t.style === presetStyle)?.title || presets[presetStyle.preset]}
        </span>
        <button className="btn" onClick={close}>
          取消
        </button>
        <button
          className="btn primary"
          disabled={!title.trim()}
          onClick={() => {
            const d = src?.doc || (example ? sample() : makeResume(title).doc)
            app.create(nextName(app.db.resumes, title), { ...d, style: presetStyle })
            close()
          }}
        >
          <FilePlus2 />
          创建简历
        </button>
      </footer>
    </Modal>
  )
}
export function SectionDialog({
  close,
  add,
}: {
  close: () => void
  add: (kind: Kind, title: string) => void
}) {
  const [kind, setKind] = useState<Kind>('work')
  const [value, setValue] = useState<string>(kindNames.work)
  return (
    <Modal title="添加栏目" close={close} small>
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (value.trim()) {
            add(kind, value.trim())
            close()
          }
        }}
      >
        <label className="labeled">
          <span>栏目类型</span>
          <Select
            label="栏目类型"
            options={kindNames}
            value={kind}
            onChange={(v) => {
              setValue(kindNames[v])
              setKind(v)
            }}
          />
        </label>
        <label className="labeled">
          <span>显示名称</span>
          <input value={value} data-first maxLength={60} onChange={(e) => setValue(e.target.value)} />
        </label>
        <footer>
          <button type="button" className="btn" onClick={close}>
            取消
          </button>
          <button className="btn primary" disabled={!value.trim()}>
            添加栏目
          </button>
        </footer>
      </form>
    </Modal>
  )
}
export function ExperienceDialog({ initial, close }: { initial?: Experience; close: () => void }) {
  const app = useStudio()
  const [entry, setEntry] = useState(initial || experience(section('work'), item(), '通用版'))
  const ok =
    entry.item.title.trim() || entry.item.note.trim() || entry.item.bullets.some((b) => b.text.trim())
  return (
    <Modal
      title={initial ? '编辑经历' : '添加经历'}
      subtitle="修改经历库不会改动已经插入简历的内容。"
      close={close}
    >
      <div className="scroller exp-edit form-stack">
        <div className="split">
          <label className="labeled">
            <span>所属栏目</span>
            <Select
              options={kindNames}
              label="所属栏目"
              value={entry.kind}
              onChange={(kind) => setEntry({ ...entry, kind, category: kindNames[kind] })}
            />
          </label>
          <label className="labeled">
            <span>版本标签</span>
            <input
              value={entry.label}
              onChange={(e) => setEntry({ ...entry, label: e.target.value })}
              placeholder="例如 技术版、英文版"
            />
          </label>
        </div>
        <EntryForm kind={entry.kind} entry={entry.item} set={(item) => setEntry({ ...entry, item })} />
      </div>
      <footer>
        <button className="btn" onClick={close}>
          取消
        </button>
        <button
          className="btn primary"
          disabled={!ok}
          onClick={() => {
            app.update((d) => ({
              ...d,
              library: [{ ...entry, updated: Date.now() }, ...d.library.filter((v) => v.id !== entry.id)],
            }))
            close()
            app.notify('已保存经历')
          }}
        >
          保存经历
        </button>
      </footer>
    </Modal>
  )
}
export function Library({ insert }: { insert?: (rows: Experience[]) => void }) {
  const app = useStudio()
  const [q, setQ] = useState(''),
    [kind, setKind] = useState('all')
  const [checked, setChecked] = useState<string[]>([])
  const rows = app.db.library.filter(
    (v) =>
      (kind === 'all' || v.kind === kind) &&
      [
        v.label,
        v.category,
        v.item.title,
        v.item.subtitle,
        v.item.note,
        ...v.item.bullets.map((b) => b.label + b.text),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  )
  return (
    <div className="library">
      <div className="spread toolbar">
        <div className="row">
          <div className="search">
            <Search />
            <input placeholder="搜索经历" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Select
            label="筛选经历"
            options={{ all: '全部栏目', ...kindNames }}
            value={kind}
            onChange={setKind}
          />
        </div>
        <button className="btn primary" onClick={() => app.editExperience()}>
          <Plus />
          添加经历
        </button>
      </div>
      <div className="library-rows scroller">
        {rows.length === 0 && (
          <Empty
            icon={LibraryBig}
            title={app.db.library.length ? '没有匹配的经历' : '把值得记录的经历存到这里'}
            detail={
              app.db.library.length
                ? '试试其他关键词或栏目。'
                : '可以新建经历，也可以在编辑简历时把已有条目保存到经历库。'
            }
          />
        )}
        {rows.map((r) => (
          <article key={r.id} className={'experience ' + (checked.includes(r.id) ? 'checked' : '')}>
            <div className="row">
              {insert && (
                <input
                  type="checkbox"
                  aria-label={'选择' + titleOf(r.item)}
                  checked={checked.includes(r.id)}
                  onChange={(e) =>
                    setChecked(e.target.checked ? [...checked, r.id] : checked.filter((a) => a !== r.id))
                  }
                />
              )}
              <span className="chip">{r.category}</span>
              <small>{r.label}</small>
              <div className="spacer" />
              <Icon title="编辑经历" onClick={() => app.editExperience(r)}>
                <Pencil />
              </Icon>
              <Icon
                title="复制为其他版本"
                onClick={() => {
                  const copy = { ...r, id: uid(), label: r.label + ' · 副本', updated: Date.now() }
                  app.update((d) => ({ ...d, library: [copy, ...d.library] }))
                }}
              >
                <Copy />
              </Icon>
              <Icon
                title="删除经历"
                onClick={async () => {
                  if (
                    await app.ask({
                      title: '从经历库删除？',
                      hint: '已插入简历的内容不会改变。',
                      danger: true,
                      cta: '删除',
                    })
                  )
                    app.update((d) => ({ ...d, library: d.library.filter((a) => a.id !== r.id) }))
                }}
              >
                <Trash2 />
              </Icon>
            </div>
            <h3>{titleOf(r.item)}</h3>
            <p>
              {[
                r.item.subtitle,
                r.item.period,
                r.item.title ? r.item.note : '',
                r.item.bullets.map((b) => b.label + b.text).join(' '),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </article>
        ))}
      </div>
      {insert && (
        <footer>
          <button
            className="btn primary"
            disabled={!checked.length}
            onClick={() => {
              const selected = app.db.library.filter((a) => checked.includes(a.id))
              if (selected.length) insert(selected)
            }}
          >
            <BookMarked />
            插入所选经历{checked.length ? ' (' + checked.length + ')' : ''}
          </button>
        </footer>
      )}
    </div>
  )
}
export function Versions({ resumeId }: { resumeId?: string }) {
  const app = useStudio()
  const [filter, setFilter] = useState(resumeId || 'all')
  const docs = app.db.resumes.filter((r) => r.status !== 'trash')
  const rows = app.db.versions.filter(
    (v) => (filter === 'all' || filter === v.resumeId) && docs.some((d) => d.id === v.resumeId),
  )
  return (
    <div className="versions">
      {!resumeId && (
        <div className="toolbar">
          <Select
            label="选择简历"
            options={{ all: '全部简历', ...Object.fromEntries(docs.map((d) => [d.id, d.title])) }}
            value={filter}
            onChange={setFilter}
          />
        </div>
      )}
      {!rows.length ? (
        <Empty
          title="还没有历史版本"
          icon={History}
          detail="编辑时点击「保存版本」，或导出 PDF，都会在这里留下当时的快照。"
        />
      ) : (
        <div className="version-list scroller">
          {rows.map((v) => {
            const r = docs.find((d) => d.id === v.resumeId)!
            return (
              <div className="version-row" key={v.id}>
                <div className="v-icon">{v.pdf ? <FileText /> : <FileClock />}</div>
                <button className="grow" onClick={() => app.inspect(v)}>
                  <b>{v.title}</b>
                  <small>
                    {r.title} · {dateTime(v.date)}
                  </small>
                </button>
                {v.pdf && (
                  <Icon
                    title="另存归档 PDF"
                    onClick={() =>
                      app.run(async () => {
                        if (await window.studio.copyPDF(v.pdf!, v.title.replace(/\.pdf$/i, '')))
                          app.notify('已保存原版 PDF')
                      })
                    }
                  >
                    <ArrowDownToLine />
                  </Icon>
                )}
                <button className="btn" onClick={() => app.inspect(v)}>
                  查看版本
                </button>
                <Icon
                  title="删除版本"
                  onClick={async () => {
                    if (
                      await app.ask({
                        title: '删除这个历史版本？',
                        hint: '当前简历不会改变，无法通过撤销找回此版本。',
                        danger: true,
                        cta: '删除',
                      })
                    )
                      app.update((d) => ({ ...d, versions: d.versions.filter((a) => a.id !== v.id) }))
                  }}
                >
                  <Trash2 />
                </Icon>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
function diff(oldDoc: Doc, newDoc: Doc) {
  function subtract(a: string[], b: string[]) {
    const left = b.slice()
    return a.filter((x) => {
      const i = left.indexOf(x)
      if (i === -1) return true
      left.splice(i, 1)
      return false
    })
  }
  const old = facts(oldDoc),
    current = facts(newDoc)
  return {
    removed: subtract(old, current),
    added: subtract(current, old),
    style: JSON.stringify(oldDoc.style) !== JSON.stringify(newDoc.style),
    photo: oldDoc.profile.photo !== newDoc.profile.photo,
    order: old.join('\n') !== current.join('\n'),
  }
}
export function VersionDialog({ v, close }: { v: Version; close: () => void }) {
  const app = useStudio()
  const r = app.db.resumes.find((d) => d.id === v.resumeId)!
  const d = diff(v.doc, r.doc)
  const photo = v.doc.profile.photo
  return (
    <Modal title={v.title} subtitle={r.title + ' · ' + dateTime(v.date)} close={close} wide>
      <div className="compare">
        <div className="compare-left scroller">
          <Pages
            doc={v.doc}
            photo={photo ? app.photos[photo] : undefined}
            zoom={0.54}
            onLayout={() => {}}
          />
        </div>
        <div className="compare-right scroller">
          <h3>与当前简历对比</h3>
          {!d.order && !d.style && !d.photo && <p>可见文字、照片和样式一致。</p>}
          {d.style && <p>排版样式有变化。</p>}
          {d.photo && <p>照片有变化。</p>}
          {d.order && !d.removed.length && !d.added.length && <p>内容顺序有变化。</p>}
          {d.removed.length > 0 && (
            <>
              <h4>这个版本独有</h4>
              {d.removed.map((s, k) => (
                <p className="removed" key={k}>
                  {s}
                </p>
              ))}
            </>
          )}
          {d.added.length > 0 && (
            <>
              <h4>当前简历独有</h4>
              {d.added.map((s, k) => (
                <p className="added" key={k}>
                  {s}
                </p>
              ))}
            </>
          )}
        </div>
      </div>
      <footer>
        {v.pdf && (
          <button
            className="btn"
            onClick={() =>
              app.run(async () => {
                if (await window.studio.copyPDF(v.pdf!, v.title.replace(/\.pdf$/i, '')))
                  app.notify('已保存原版 PDF')
              })
            }
          >
            <ArrowDownToLine />
            另存原 PDF
          </button>
        )}
        <div className="spacer" />
        <button
          className="btn"
          onClick={() => {
            app.create(nextName(app.db.resumes, r.title + ' · 副本'), v.doc)
            close()
          }}
        >
          <Copy />
          创建副本
        </button>
        <button
          className="btn primary"
          onClick={async () => {
            if (
              !(await app.ask({
                title: '恢复这个版本？',
                hint: '恢复前会自动保存当前简历的快照。',
                cta: '恢复',
              }))
            )
              return
            const updated = { ...r, updated: Date.now(), doc: v.doc }
            app.update((db) => ({
              ...db,
              resumes: db.resumes.map((a) => (a.id === r.id ? updated : a)),
              versions: [
                { title: '恢复前的自动快照', resumeId: r.id, date: Date.now(), id: uid(), doc: r.doc },
                ...db.versions,
              ],
            }))
            app.open(updated)
            close()
            app.notify('已恢复版本')
          }}
        >
          <ArchiveRestore />
          恢复此版本
        </button>
      </footer>
    </Modal>
  )
}
