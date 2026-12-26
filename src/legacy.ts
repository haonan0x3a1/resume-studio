import * as z from 'zod'
import { docSchema } from './schema'
import { contact, contactNames, item, bullet, section, preset, kindNames, type Doc } from './model'

const text = z.string().optional().default('')
const oldItem = z.union([
  z.string(),
  z.object({
    school: text,
    degree: text,
    major: text,
    company: text,
    location: text,
    role: text,
    department: text,
    authors: text,
    title: text,
    url: text,
    status: text,
    period: text,
    note: text,
    detail: text,
    bullets: z.array(z.union([z.string(), z.object({ label: text, text: z.string() })])).default([]),
  }),
])
const schema = z.object({
  profile: z.object({
    name: z.string(),
    title: text,
    contacts: z.array(z.object({ type: text, value: z.string(), href: text })),
  }),
  sections: z.array(
    z.object({
      kind: z.enum(Object.keys(kindNames) as (keyof typeof kindNames)[]),
      title: z.string(),
      items: z.array(oldItem),
    }),
  ),
})
// Only an explicitly supplied picture is attached. Paths from a JSON document are never opened.
export function legacy(data: unknown, photo?: string): Doc {
  const parsed = schema.parse(data)
  const profile = {
    name: parsed.profile.name,
    title: parsed.profile.title,
    photo,
    contacts: parsed.profile.contacts.map((c) =>
      contact(
        z
          .enum(Object.keys(contactNames) as (keyof typeof contactNames)[])
          .catch('other')
          .parse(c.type),
        c.value,
        c.href === 'mailto:' + c.value || c.href === 'tel:' + c.value.replace(/\s/g, '') ? '' : c.href,
      ),
    ),
  }
  const sections = parsed.sections.map((s) =>
    section(
      s.kind,
      s.items.map((v) => {
        if (typeof v === 'string') return item({ note: v })
        const bullets = v.bullets.map((b) => (typeof b === 'string' ? bullet(b) : bullet(b.text, b.label)))
        if (s.kind === 'papers')
          return item({ title: v.title, url: v.url, subtitle: v.authors, right: v.status, bullets })
        return item({
          title: v.company || v.school || v.title,
          subtitle: v.role || v.major,
          right: v.location || v.degree,
          period: v.period,
          note: v.department || v.note || v.detail,
          url: v.url,
          bullets,
        })
      }),
      s.title,
    ),
  )
  return docSchema.parse({ profile, sections, style: { ...preset('blue'), mode: 'long' } })
}
