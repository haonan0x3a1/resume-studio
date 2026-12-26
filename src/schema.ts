import * as z from 'zod'
import { kindNames, contactNames, modeNames, families, presets } from './model'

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
