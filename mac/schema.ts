// JavaScriptCore runs the same versioned schemas as the editor and the
// compatibility tests. Only this bundled program is evaluated; files are JSON.
export { repairCMap } from '../app/cmap'
import { dbSchema, resumeSchema } from '../src/schema'
import { emptyDB, makeResume, type DB } from '../src/model'
import { legacy } from '../src/legacy'

export function read(kind: 'empty' | 'library' | 'legacy' | 'document' | 'resume', raw: string) {
  let db: DB
  switch (kind) {
    case 'empty':
      db = emptyDB()
      break
    case 'legacy': {
      const doc = legacy(JSON.parse(raw))
      db = { ...emptyDB(), resumes: [makeResume((doc.profile.name || '旧版') + ' · 个人简历', doc)] }
      break
    }
    case 'document': {
      const r = resumeSchema.parse(JSON.parse(raw))
      db = { ...emptyDB(), resumes: [makeResume(r.title, r.doc)] }
      break
    }
    case 'library':
    case 'resume': {
      db = dbSchema.parse(JSON.parse(raw))
      if (kind === 'resume') {
        if (db.resumes.length !== 1 || db.versions.length || db.library.length || db.templates.length)
          throw Error('Invalid single document')
        const r = db.resumes[0]
        db = { ...emptyDB(), resumes: [makeResume(r.title, r.doc)] }
      }
    }
  }
  return {
    json: JSON.stringify(db),
    photos: [...new Set([...db.resumes, ...db.versions].map((r) => r.doc.profile.photo).filter(Boolean))],
    pdfs: [...new Set(db.versions.map((v) => v.pdf).filter(Boolean))],
    daily: db.daily && !!(db.resumes.length || db.templates.length || db.library.length),
    counts: [db.resumes.length, db.versions.length, db.library.length],
  }
}
