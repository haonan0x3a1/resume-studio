import type { ReactNode } from 'react'
import {
  ArrowLeft,
  Bookmark,
  Check,
  CirclePlus,
  Copy,
  Eye,
  EyeOff,
  ImagePlus,
  Layers,
  LibraryBig,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react'
import {
  bullet,
  contact,
  contactNames,
  experience,
  families,
  item,
  kindNames,
  modeNames,
  move,
  preset,
  presets,
  titleOf,
  uid,
  type Doc,
  type Item,
  type Kind,
  type Profile,
  type Section,
  type Selection,
  type Style,
} from './model'
import { useStudio } from './context'
import { Icon, Handle, dropTarget, Stepper, Select, Palette, Colors, Switch, Sort } from './ui'

type Edit = {
  doc: Doc
  sel: Selection
  select: (s: Selection, jump?: boolean) => void
  patch: (p: Partial<Doc>, action?: string) => void
  setSec: (s: Section, p: Partial<Section>) => void
  library: () => void
  addSection: () => void
}
function Labeled({
  label,
  value,
  set,
  placeholder,
  area = false,
}: {
  label: string
  value: string
  set: (s: string) => void
  placeholder?: string
  area?: boolean
}) {
  const attrs = {
    value,
    placeholder: placeholder || label,
    maxLength: 32000,
    'aria-label': label,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(e.target.value),
  }
  return (
    <label className="labeled">
      <span>{label}</span>
      {area ? <textarea rows={3} {...attrs} /> : <input {...attrs} />}
    </label>
  )
}
function Group({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="group">
      <div className="group-title">
        <strong>{title}</strong>
        {action}
      </div>
      {children}
    </div>
  )
}
export function Outline({ doc, patch, sel, select, setSec, library, addSection }: Edit) {
  function reorder(from: number, to: number) {
    patch({ sections: move(doc.sections, from, to) })
  }
  return (
    <aside className="outline">
      <div className="panel-caption">
        <strong>简历结构</strong>
        <Icon title="添加栏目" onClick={addSection}>
          <Plus />
        </Icon>
      </div>
      <div className="outline-list scroller">
        <button
          className={'outline-row profile ' + (sel.sid === 'profile' ? 'selected' : '')}
          onClick={() => select({ sid: 'profile' }, true)}
        >
          <span className="avatar">{doc.profile.name?.slice(0, 1) || '我'}</span>
          <span className="grow">个人信息</span>
        </button>
        {doc.sections.map((s, index) => (
          <div key={s.id} className="branch">
            <div
              {...dropTarget('sections', index, reorder)}
              className={
                'outline-row ' + (sel.sid === s.id ? 'selected ' : '') + (s.hidden ? 'dimmed' : '')
              }
              onClick={() => select({ sid: s.id }, true)}
            >
              <Handle group="sections" index={index} drop={reorder} />
              <button className="grow" title={s.title}>
                {s.title || '未命名栏目'}
              </button>
              <small>{s.items.length}</small>
              <Icon
                title={(s.hidden ? '显示' : '隐藏') + s.title}
                onClick={(e) => {
                  e.stopPropagation()
                  setSec(s, { hidden: !s.hidden })
                }}
              >
                {s.hidden ? <EyeOff /> : <Eye />}
              </Icon>
            </div>
            {sel.sid === s.id && !s.hidden && (
              <div className="outline-sub">
                {s.items.map((i, n) => {
                  const group = 'items-' + s.id
                  const drop = (f: number, t: number) => setSec(s, { items: move(s.items, f, t) })
                  return (
                    <div
                      key={i.id}
                      {...dropTarget(group, n, drop)}
                      className={
                        'child-row ' + (sel.iid === i.id ? 'is-active ' : '') + (i.hidden ? 'dimmed' : '')
                      }
                      onClick={() => select({ sid: s.id, iid: i.id }, true)}
                    >
                      <Handle group={group} index={n} drop={drop} />
                      <button className="grow" title={titleOf(i)}>
                        {titleOf(i)}
                      </button>
                    </div>
                  )
                })}
                <button
                  className="text-action"
                  onClick={() => {
                    const v = item()
                    setSec(s, { items: [...s.items, v] })
                    select({ sid: s.id, iid: v.id })
                  }}
                >
                  <Plus />
                  添加条目
                </button>
              </div>
            )}
          </div>
        ))}
        <button className="add-section" onClick={addSection}>
          <Plus />
          添加栏目
        </button>
      </div>
      <div className="outline-foot">
        <button className="btn full" onClick={library}>
          <LibraryBig />
          从经历库插入
        </button>
      </div>
    </aside>
  )
}
export function EntryForm({ kind, entry: i, set }: { kind: Kind; entry: Item; set: (v: Item) => void }) {
  function field(
    k: 'title' | 'subtitle' | 'right' | 'period' | 'note' | 'url',
    label: string,
    area = false,
    placeholder?: string,
  ) {
    return (
      <Labeled
        key={k}
        label={label}
        value={i[k]}
        area={area}
        placeholder={placeholder}
        set={(v) => set({ ...i, [k]: v })}
      />
    )
  }
  function drop(from: number, to: number) {
    set({ ...i, bullets: move(i.bullets, from, to) })
  }
  return (
    <div className="form-stack">
      {kind === 'work' && (
        <>
          {field('title', '公司名称')}
          {field('subtitle', '职位')}
          {field('right', '地点')}
        </>
      )}
      {kind === 'education' && (
        <>
          {field('title', '学校')}
          {field('subtitle', '专业')}
          {field('right', '学历 / 学位')}
        </>
      )}
      {kind === 'papers' && (
        <>
          {field('title', '论文标题', true)}
          {field('subtitle', '作者')}
          {field('right', '发表状态')}
        </>
      )}
      {['simple', 'projects', 'groups'].includes(kind) &&
        field('title', kind === 'projects' ? '项目名称' : '标题')}
      {kind !== 'bullets' && field('period', '时间', false, '例如 2024.09 – 至今')}
      {kind !== 'bullets' && field('url', '标题链接', false, 'https://…')}
      {field('note', kind === 'bullets' ? '内容' : kind === 'work' ? '部门 / 概述' : '补充说明', true)}
      {kind !== 'bullets' && (
        <>
          <div className="group-title">
            <strong>描述要点</strong>
            <small>支持 **加粗**、*斜体*</small>
          </div>
          {i.bullets.map((b, n) => {
            const setBullet = (p: Partial<typeof b>) =>
              set({ ...i, bullets: i.bullets.map((a, k) => (k === n ? { ...a, ...p } : a)) })
            return (
              <div key={b.id} className="point-edit" {...dropTarget('points', n, drop)}>
                <div className="spread">
                  <div className="row tight">
                    <Handle group="points" index={n} drop={drop} />
                    <small>要点 {n + 1}</small>
                  </div>
                  <div className="row tight">
                    <Sort
                      index={n}
                      count={i.bullets.length}
                      change={(t) => drop(n, t)}
                      label={'要点 ' + (n + 1)}
                    />
                    <Icon
                      title="移除要点"
                      onClick={() => set({ ...i, bullets: i.bullets.filter((a) => a !== b) })}
                    >
                      <X />
                    </Icon>
                  </div>
                </div>
                <input
                  value={b.label}
                  aria-label={'要点标签 ' + (n + 1)}
                  placeholder="加粗标签（可选）"
                  onChange={(e) => setBullet({ label: e.target.value })}
                />
                <textarea
                  rows={4}
                  value={b.text}
                  aria-label={'要点内容 ' + (n + 1)}
                  placeholder="填写工作内容或具体成果"
                  onChange={(e) => setBullet({ text: e.target.value })}
                />
              </div>
            )
          })}
          <button
            className="btn dashed full"
            onClick={() => set({ ...i, bullets: [...i.bullets, bullet()] })}
          >
            <CirclePlus />
            添加描述要点
          </button>
        </>
      )}
    </div>
  )
}
function ProfilePanel({
  p,
  set,
  style,
  update,
}: {
  p: Profile
  set: (p: Partial<Profile>) => void
  style: Style
  update: (p: Partial<Style>) => void
}) {
  const app = useStudio()
  const img = p.photo && app.photos[p.photo]
  return (
    <>
      <Group title="个人信息">
        <Labeled label="姓名" value={p.name} set={(name) => set({ name })} />
        <Labeled
          label="求职方向"
          value={p.title}
          placeholder="职位或个人简介（可选）"
          set={(title) => set({ title })}
        />
      </Group>
      <Group
        title="证件照"
        action={
          img && (
            <Switch
              label="显示照片"
              value={style.showPhoto}
              onChange={(showPhoto) => update({ showPhoto })}
            />
          )
        }
      >
        <div className="row">
          {img && <img className="pic-editor" alt="当前照片" src={img} />}
          <button
            className="btn grow"
            onClick={async () => {
              const id = await app.photo()
              if (id) set({ photo: id })
            }}
          >
            <ImagePlus />
            {img ? '更换照片' : '选择照片'}
          </button>
          {img && (
            <Icon title="移除照片" onClick={() => set({ photo: undefined })}>
              <Trash2 />
            </Icon>
          )}
        </div>
        {img && style.showPhoto && (
          <>
            <Stepper
              label="照片宽度"
              value={style.photoWidth}
              min={12}
              max={36}
              unit="mm"
              set={(photoWidth) => update({ photoWidth })}
            />
            <Stepper
              label="圆角"
              value={style.photoRound}
              min={0}
              max={50}
              step={5}
              unit="%"
              set={(photoRound) => update({ photoRound })}
            />
            {(['photoScale', 'photoX', 'photoY'] as const).map((key, n) => (
              <label className="option" key={key}>
                <span>{['缩放', '水平位置', '垂直位置'][n]}</span>
                <input
                  type="range"
                  min={n ? 0 : 1}
                  max={n ? 100 : 3}
                  step={n ? 1 : 0.05}
                  value={style[key]}
                  onChange={(e) => update({ [key]: +e.target.value })}
                />
              </label>
            ))}
            <button
              className="text-action"
              onClick={() => update({ photoX: 50, photoY: 50, photoScale: 1 })}
            >
              <RotateCcw />
              重置裁剪
            </button>
          </>
        )}
      </Group>
      <Group title="联系方式">
        {p.contacts.map((c, n) => {
          const apply = (v: Partial<typeof c>) =>
            set({ contacts: p.contacts.map((a) => (a.id === c.id ? { ...a, ...v } : a)) })
          return (
            <div className="point-edit" key={c.id}>
              <div className="spread">
                <Select
                  label="联系方式类型"
                  value={c.type}
                  options={contactNames}
                  onChange={(type) => apply({ type, href: '' })}
                />
                <Sort
                  index={n}
                  count={p.contacts.length}
                  label="联系方式"
                  change={(t) => set({ contacts: move(p.contacts, n, t) })}
                />
                <Icon
                  title="删除联系方式"
                  onClick={() => set({ contacts: p.contacts.filter((a) => a.id !== c.id) })}
                >
                  <X />
                </Icon>
              </div>
              <input
                aria-label={contactNames[c.type]}
                placeholder={contactNames[c.type]}
                value={c.value}
                onChange={(e) => apply({ value: e.target.value })}
              />
              {(c.type === 'link' || c.href) && (
                <input
                  placeholder="https://…"
                  aria-label="实际链接"
                  value={c.href}
                  onChange={(e) => apply({ href: e.target.value })}
                />
              )}
            </div>
          )
        })}
        <button
          className="btn dashed full"
          onClick={() => set({ contacts: [...p.contacts, contact('link')] })}
        >
          <Plus />
          添加联系方式
        </button>
      </Group>
    </>
  )
}
export function ContentPanel(props: Edit) {
  const { doc, patch, sel, select, setSec } = props
  const app = useStudio()
  const s = doc.sections.find((s) => s.id === sel.sid)
  if (!s)
    return (
      <ProfilePanel
        p={doc.profile}
        set={(p) => patch({ profile: { ...doc.profile, ...p } }, 'profile-side')}
        style={doc.style}
        update={(p) => patch({ style: { ...doc.style, ...p } }, 'photo')}
      />
    )
  const i = s.items.find((i) => i.id === sel.iid)
  const at = doc.sections.indexOf(s)
  const add = () => {
    const v = item()
    setSec(s, { items: [...s.items, v] })
    select({ sid: s.id, iid: v.id })
  }
  const secHead = (
    <button className="text-action" onClick={() => select({ sid: s.id })}>
      <ArrowLeft />
      {s.title || '返回栏目'}
    </button>
  )
  if (i) {
    const ix = s.items.indexOf(i)
    const set = (v: Item) =>
      patch(
        {
          sections: doc.sections.map((x) =>
            x.id === s.id ? { ...x, items: x.items.map((a) => (a.id === i.id ? v : a)) } : x,
          ),
        },
        'entry-' + i.id,
      )
    return (
      <>
        <Group title="编辑条目" action={secHead}>
          <div className="spread">
            <Sort
              index={ix}
              count={s.items.length}
              change={(n) => setSec(s, { items: move(s.items, ix, n) })}
              label="条目"
            />
            <div className="row tight">
              <Icon
                title={i.hidden ? '显示条目' : '隐藏条目'}
                onClick={() => set({ ...i, hidden: !i.hidden })}
              >
                {i.hidden ? <EyeOff /> : <Eye />}
              </Icon>
              <Icon
                title="复制条目"
                onClick={() => {
                  const next = { ...i, id: uid(), bullets: i.bullets.map((b) => ({ ...b, id: uid() })) }
                  setSec(s, { items: [...s.items.slice(0, ix + 1), next, ...s.items.slice(ix + 1)] })
                  select({ sid: s.id, iid: next.id })
                }}
              >
                <Copy />
              </Icon>
              <Icon
                title="删除条目"
                onClick={async () => {
                  if (
                    await app.ask({
                      title: '删除这条经历？',
                      cta: '删除',
                      danger: true,
                      hint: '可通过撤销恢复。',
                    })
                  ) {
                    setSec(s, { items: s.items.filter((a) => a.id !== i.id) })
                    select({ sid: s.id })
                  }
                }}
              >
                <Trash2 />
              </Icon>
            </div>
          </div>
          <EntryForm kind={s.kind} entry={i} set={set} />
        </Group>
        <Group title="复用经历">
          <button
            className="btn full"
            onClick={async () => {
              const d = await app.ask({
                title: '保存到经历库',
                hint: '此处的修改不会影响已保存的其他简历。',
                value: '通用版',
                cta: '保存',
              })
              if (!d) return
              app.update((db) => ({ ...db, library: [experience(s, i, d), ...db.library] }))
              app.notify('已保存到经历库')
            }}
          >
            <Bookmark />
            保存到经历库
          </button>
        </Group>
      </>
    )
  }
  return (
    <>
      <Group
        title="栏目设置"
        action={
          <Sort
            index={at}
            count={doc.sections.length}
            label="栏目"
            change={(n) => patch({ sections: move(doc.sections, at, n) })}
          />
        }
      >
        <Labeled label="栏目名称" value={s.title} set={(title) => setSec(s, { title })} />
        <div className="option">
          显示栏目
          <Switch label="显示栏目" value={!s.hidden} onChange={(v) => setSec(s, { hidden: !v })} />
        </div>
        {doc.style.layout === 'two' && (
          <div className="option">
            位置
            <Select
              label="栏目位置"
              options={{ main: '主栏', side: '侧栏' }}
              value={s.side ? 'side' : 'main'}
              onChange={(v) => setSec(s, { side: v === 'side' })}
            />
          </div>
        )}
      </Group>
      <Group title={kindNames[s.kind] + '条目'}>
        {s.items.map((v, n) => (
          <button key={v.id} className="entry-pick" onClick={() => select({ sid: s.id, iid: v.id }, true)}>
            <small>{n + 1}</small>
            <span className="grow">{titleOf(v)}</span>
            {v.hidden && <EyeOff />}
          </button>
        ))}
        <button className="btn primary full" onClick={add}>
          <Plus />
          添加条目
        </button>
        <button className="btn full" onClick={props.library}>
          <LibraryBig />
          从经历库插入
        </button>
      </Group>
      <div className="group">
        <button
          className="text-action red"
          onClick={async () => {
            if (
              await app.ask({
                title: '删除整个栏目？',
                hint: '栏目下的所有条目也会移除，可以撤销。',
                danger: true,
                cta: '删除栏目',
              })
            ) {
              patch({ sections: doc.sections.filter((a) => a.id !== s.id) })
              select({ sid: 'profile' })
            }
          }}
        >
          <Trash2 />
          删除栏目
        </button>
      </div>
    </>
  )
}
export function StylePanel({
  s,
  apply,
  choose,
  fit,
}: {
  s: Style
  apply: (p: Partial<Style>, key?: string) => void
  choose: () => void
  fit: (pages: number) => void
}) {
  const app = useStudio()
  function step(key: keyof Style, label: string, min: number, max: number, unit = 'mm', inc = 0.5) {
    return (
      <Stepper
        label={label}
        value={Number(s[key])}
        min={min}
        max={max}
        step={inc}
        unit={unit}
        set={(v) => apply({ [key]: v }, key)}
      />
    )
  }
  return (
    <>
      <Group
        title="简历模板"
        action={
          <button className="text-action" onClick={choose}>
            <Layers />
            切换
          </button>
        }
      >
        <button className="template-now" onClick={choose}>
          <span className={'mini-paper ' + s.preset} style={{ color: s.color }}>
            <i />
            <i />
            <i />
            <i />
          </span>
          <div>
            <b>{presets[s.preset]}</b>
            <small>
              {s.layout === 'one' ? '单栏' : '双栏'} · {modeNames[s.mode]}
            </small>
          </div>
          <Check />
        </button>
        <button
          className="text-action"
          onClick={async () => {
            const title = await app.ask({
              title: '保存为自定义模板',
              value: '我的' + presets[s.preset],
              hint: '仅保存版式和样式，不包含简历内容。',
              cta: '保存',
            })
            if (title) {
              app.update((db) => ({ ...db, templates: [{ title, id: uid(), style: s }, ...db.templates] }))
              app.notify('模板已保存')
            }
          }}
        >
          <Save />
          存为模板
        </button>
      </Group>
      <Group title="页面">
        <div className="option">
          纸张
          <Select label="纸张" value={s.mode} options={modeNames} onChange={(mode) => apply({ mode })} />
        </div>
        <div className="option">
          布局
          <Select
            label="布局"
            value={s.layout}
            options={{ one: '单栏', two: '双栏' }}
            onChange={(layout) => apply({ layout })}
          />
        </div>
        {s.layout === 'two' && <p className="helper">在栏目设置中选择主栏或侧栏。</p>}
        {step('marginX', '左右边距', 6, 32, 'mm', 1)}
        {step('marginY', '上下边距', 6, 36, 'mm', 1)}
        <div className="fit-pair">
          <button className="btn" onClick={() => fit(1)}>
            优化为一页
          </button>
          <button className="btn" onClick={() => fit(2)}>
            优化为两页
          </button>
        </div>
      </Group>
      <Group title="文字">
        <div className="option">
          字体
          <Select label="字体" value={s.font} options={families} onChange={(font) => apply({ font })} />
        </div>
        {step('nameSize', '姓名', 16, 40, 'pt', 1)}
        {step('headingSize', '栏目标题', 10, 23, 'pt')}
        {step('size', '正文', 8, 16, 'pt')}
        {step('leading', '行距', 1.1, 2.1, '', 0.05)}
        {step('sectionGap', '栏目间距', 1, 14)}
        {step('gap', '条目间距', 0, 12)}
        {step('paragraph', '段落间距', 0, 6, 'mm', 0.2)}
      </Group>
      <Group title="颜色与装饰">
        <Colors label="主题色" value={s.color} set={(color) => apply({ color }, 'color')} />
        <Palette value={s.color} set={(color) => apply({ color })} />
        <Colors label="正文色" value={s.textColor} set={(textColor) => apply({ textColor }, 'textColor')} />
        <div className="option">
          姓名对齐
          <Select
            label="姓名对齐"
            value={s.align}
            options={{ left: '靠左', center: '居中' }}
            onChange={(align) => apply({ align })}
          />
        </div>
        <div className="option">
          列表符号
          <Select
            label="列表符号"
            value={s.marker}
            options={{ dot: '圆点', dash: '短线', none: '无' }}
            onChange={(marker) => apply({ marker })}
          />
        </div>
        <div className="option">
          联系方式图标
          <Switch label="联系方式图标" value={s.icons} onChange={(icons) => apply({ icons })} />
        </div>
        <div className="option">
          栏目分隔线
          <Switch label="栏目分隔线" value={s.rules} onChange={(rules) => apply({ rules })} />
        </div>
        <button className="text-action" onClick={() => apply(preset(s.preset))}>
          <RotateCcw />
          恢复模板样式
        </button>
      </Group>
    </>
  )
}
