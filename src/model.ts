import { z } from 'zod'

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
export const idSchema = z.string().regex(/^[A-Za-z0-9_-]{1,90}$/)
const line = z.string().max(32000)
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const time = z.number().int().min(0).max(8640000000000000)
const color = z.string().regex(/^#[\da-fA-F]{6}$/)
export const styleSchema = z.object({
  preset: z.enum(Object.keys(presets) as (keyof typeof presets)[]),
  mode: z.enum(Object.keys(modeNames) as (keyof typeof modeNames)[]),
  color,
  textColor: color,
  font: z.enum(Object.keys(families) as (keyof typeof families)[]),
  size: z.number().min(8).max(16),
  nameSize: z.number().min(16).max(40),
  headingSize: z.number().min(10).max(23),
  leading: z.number().min(1.1).max(2.1),
  sectionGap: z.number().min(1).max(14),
  gap: z.number().min(0).max(12),
  paragraph: z.number().min(0).max(6),
  marginX: z.number().min(6).max(32),
  marginY: z.number().min(6).max(36),
  photoWidth: z.number().min(12).max(36),
  photoRound: z.number().min(0).max(50),
  showPhoto: z.boolean(),
  icons: z.boolean(),
  rules: z.boolean(),
  layout: z.enum(['one', 'two']),
  marker: z.enum(['dot', 'dash', 'none']),
  align: z.enum(['left', 'center']),
  photoX: z.number().min(0).max(100),
  photoY: z.number().min(0).max(100),
  photoScale: z.number().min(1).max(3),
})
export type Style = z.infer<typeof styleSchema>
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
export const contactSchema = z.object({
  id: idSchema,
  type: z.enum(Object.keys(contactNames) as (keyof typeof contactNames)[]),
  value: line,
  href: line,
})
export const profileSchema = z.object({
  name: line,
  title: line,
  photo: hash.optional(),
  contacts: z.array(contactSchema).max(50),
})
export type Profile = z.infer<typeof profileSchema>
export const bulletSchema = z.object({ id: idSchema, label: line, text: line })
export const itemSchema = z.object({
  id: idSchema,
  hidden: z.boolean(),
  title: line,
  right: line,
  subtitle: line,
  period: line,
  note: line,
  url: line,
  bullets: z.array(bulletSchema).max(500),
})
export type Item = z.infer<typeof itemSchema>
export function unique<T extends { id: string }>(list: T[]) {
  return new Set(list.map((v) => v.id)).size === list.length
}
const sectionSchema = z.object({
  id: idSchema,
  kind: z.enum(Object.keys(kindNames) as (keyof typeof kindNames)[]),
  title: line,
  hidden: z.boolean(),
  side: z.boolean(),
  items: z.array(itemSchema).max(500).refine(unique),
})
export type Section = z.infer<typeof sectionSchema>
export const docSchema = z.object({
  profile: profileSchema,
  sections: z.array(sectionSchema).max(100).refine(unique),
  style: styleSchema,
})
export type Doc = z.infer<typeof docSchema>
export const resumeSchema = z.object({
  id: idSchema,
  title: z.string().min(1).max(150),
  updated: time,
  favorite: z.boolean(),
  status: z.enum(['active', 'archived', 'trash']),
  doc: docSchema,
})
export type Resume = z.infer<typeof resumeSchema>
export const versionSchema = z.object({
  id: idSchema,
  resumeId: idSchema,
  date: time,
  title: z.string().min(1).max(300),
  doc: docSchema,
  pdf: hash.optional(),
})
export type Version = z.infer<typeof versionSchema>
const experienceSchema = z.object({
  id: idSchema,
  kind: z.enum(Object.keys(kindNames) as (keyof typeof kindNames)[]),
  category: line,
  item: itemSchema,
  label: line,
  updated: time,
})
export type Experience = z.infer<typeof experienceSchema>
export const dbSchema = z
  .object({
    format: z.literal(1),
    resumes: z.array(resumeSchema).max(2000).refine(unique),
    versions: z.array(versionSchema).max(20000).refine(unique),
    library: z.array(experienceSchema).max(10000).refine(unique),
    templates: z
      .array(z.object({ id: idSchema, title: line, style: styleSchema }))
      .max(500)
      .refine(unique),
    daily: z.boolean(),
    view: z.enum(['grid', 'list']),
  })
  .refine((db) => {
    const ids = new Set(db.resumes.map((r) => r.id))
    return db.versions.every((v) => ids.has(v.resumeId))
  })
export type DB = z.infer<typeof dbSchema>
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
