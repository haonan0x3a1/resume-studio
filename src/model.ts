// The editor only needs these types. Validation runs in the storage process.
import type { DB, Doc, Style, Profile, Section, Item, Resume, Experience } from './schema'
export type { DB, Doc, Style, Profile, Section, Item, Resume, Version, Experience } from './schema'

export const uid = () => crypto.randomUUID() as string
export const modeNames = { a4: 'A4 自动分页', single: 'A4 单页', long: '长单页' } as const
export const kindNames = {
  work: '工作经历',
  education: '教育经历',
  projects: '项目经历',
  papers: '论文与成果',
  simple: '自定义栏目',
  bullets: '专业技能',
  groups: '活动经历',
} as const
export type Kind = keyof typeof kindNames
export const contactNames = {
  email: '邮箱',
  phone: '电话',
  location: '地点',
  link: '链接',
  age: '年龄',
  other: '其他',
} as const
export const families = {
  sans: '苹方',
  song: '宋体',
  hei: '黑体',
  kai: '楷体',
  serif: 'Times',
  arial: 'Arial',
} as const
export const presets = {
  clean: '简约青绿',
  blue: '经典技术',
  ink: '学术衬线',
  modern: '现代双栏',
  plain: '极简纯文本',
  slate: '都市靛蓝',
} as const
export function preset(key: Style['preset'] = 'clean'): Style {
  const base: Style = {
    preset: key,
    mode: 'a4',
    color: '#126F61',
    textColor: '#1D2B30',
    font: 'sans',
    size: 10.5,
    nameSize: 25,
    headingSize: 13,
    leading: 1.55,
    sectionGap: 5.5,
    gap: 3,
    paragraph: 1,
    marginX: 16,
    marginY: 15,
    photoWidth: 21,
    photoRound: 5,
    showPhoto: true,
    icons: true,
    layout: 'one',
    rules: true,
    marker: 'dot',
    align: 'left',
    photoX: 50,
    photoY: 50,
    photoScale: 1,
  }
  const overrides: Record<Style['preset'], Partial<Style>> = {
    clean: {},
    blue: {
      font: 'arial',
      color: '#0070C0',
      textColor: '#111111',
      size: 11,
      nameSize: 24,
      headingSize: 13,
      sectionGap: 4.9,
      marginX: 13,
      marginY: 13,
      paragraph: 0.8,
      photoWidth: 19,
      photoRound: 0,
      photoY: 0,
    },
    ink: {
      color: '#533D33',
      textColor: '#241E1C',
      font: 'serif',
      align: 'center',
      icons: false,
      marker: 'dash',
      photoRound: 0,
    },
    modern: {
      layout: 'two',
      color: '#984429',
      textColor: '#242226',
      marginX: 13,
      photoRound: 12,
      sectionGap: 5,
      size: 10,
    },
    plain: {
      color: '#181818',
      textColor: '#171717',
      font: 'arial',
      icons: false,
      showPhoto: false,
      rules: false,
      marker: 'dash',
      nameSize: 22,
    },
    slate: {
      color: '#405690',
      textColor: '#1C2437',
      rules: false,
      font: 'hei',
      nameSize: 27,
      photoRound: 10,
    },
  }
  return { ...base, ...overrides[key] }
}
export function emptyDB(): DB {
  return { format: 1, resumes: [], versions: [], templates: [], library: [], daily: true, view: 'grid' }
}
export function bullet(text = '', label = '') {
  return { id: uid(), text, label }
}
export function item(options: Partial<Item> = {}): Item {
  return {
    id: uid(),
    hidden: false,
    title: '',
    right: '',
    subtitle: '',
    period: '',
    url: '',
    note: '',
    bullets: [],
    ...options,
  }
}
export function section(kind: Kind, items: Item[] = [], title: string = kindNames[kind]): Section {
  return {
    id: uid(),
    kind,
    items,
    title,
    hidden: false,
    side: ['simple', 'bullets', 'education'].includes(kind),
  }
}
export function blank(): Doc {
  return {
    profile: { name: '', title: '', contacts: [contact('email'), contact('phone'), contact('location')] },
    sections: [section('education'), section('work'), section('projects'), section('bullets')],
    style: preset(),
  }
}
export function makeResume(title: string, doc = blank()): Resume {
  return {
    id: uid(),
    title: title.trim().slice(0, 150) || '未命名简历',
    doc,
    updated: Date.now(),
    status: 'active',
    favorite: false,
  }
}
export function contact(type: Profile['contacts'][number]['type'], value = '', href = '') {
  return { id: uid(), type, value, href }
}
export function experience(s: Section, i: Item, label = ''): Experience {
  return {
    id: uid(),
    kind: s.kind,
    category: s.title,
    item: { ...i, hidden: false },
    label,
    updated: Date.now(),
  }
}
export function safeURL(s: string) {
  const v = s.trim()
  return /^(https?:\/\/|mailto:|tel:)[^<>\s]+$/i.test(v) ? v : ''
}
export function contactURL(c: Profile['contacts'][number]) {
  if (c.href) return safeURL(c.href)
  if (!c.value.trim()) return ''
  return safeURL(
    c.type === 'email'
      ? 'mailto:' + c.value
      : c.type === 'phone'
        ? 'tel:' + c.value.replace(/\s/g, '')
        : c.type === 'link'
          ? c.value
          : '',
  )
}
export function move<T>(arr: T[], from: number, to: number): T[] {
  if (from < 0 || to < 0 || from >= arr.length || to >= arr.length || from === to) return arr
  const next = arr.slice()
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}
export const titleOf = (i: Item) => i.title || i.note || i.bullets[0]?.text || '未命名条目'
export type Selection = { sid: string; iid?: string }
export function assetIds(db: DB): Set<string> {
  const out = new Set<string>()
  for (const r of [...db.resumes, ...db.versions]) if (r.doc.profile.photo) out.add(r.doc.profile.photo)
  for (const v of db.versions) if (v.pdf) out.add(v.pdf)
  return out
}
export function nextName(list: Resume[], title: string) {
  const stem = title.trim().slice(0, 140) || '未命名简历'
  const names = new Set(list.map((r) => r.title))
  let i = 1,
    name = stem
  while (names.has(name)) name = stem + ' ' + ++i
  return name
}
export function facts(d: Doc) {
  return [
    d.profile.name,
    d.profile.title,
    ...d.profile.contacts.map((c) => c.value),
    ...d.sections
      .filter((s) => !s.hidden)
      .flatMap((s) => [
        s.title,
        ...s.items
          .filter((i) => !i.hidden)
          .flatMap((i) => [
            i.title,
            i.right,
            i.subtitle,
            i.period,
            i.note,
            ...i.bullets.map((b) => b.label + b.text),
          ]),
      ]),
  ].filter(Boolean)
}
