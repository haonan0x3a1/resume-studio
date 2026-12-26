import {
  copyFileSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  renameSync,
  existsSync,
  statSync,
  readdirSync,
  unlinkSync,
} from 'node:fs'
import path from 'node:path'
import { gzipSync, gunzipSync } from 'node:zlib'
import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { dbSchema, resumeSchema } from '../src/schema'
import { type DB, type Resume, assetIds, emptyDB, makeResume, uid } from '../src/model'
import { legacy } from '../src/legacy'

export const MB = 1024 * 1024
const maxArchive = 250 * MB,
  maxStore = 60 * MB
export const digest = (data: Buffer) => createHash('sha256').update(data).digest('hex')
export function boundedRead(file: string, limit = 12 * MB) {
  const st = statSync(file)
  if (!st.isFile() || st.size > limit)
    throw new Error('文件不可读或超过 ' + Math.ceil(limit / MB) + ' MB 上限。')
  return readFileSync(file)
}
export function atomic(file: string, data: Buffer | string) {
  const temp = path.join(path.dirname(file), '.write-' + randomUUID())
  try {
    writeFileSync(temp, data, { flag: 'wx', mode: 0o600, flush: true })
    renameSync(temp, file)
  } finally {
    if (existsSync(temp)) unlinkSync(temp)
  }
}
export function media(buf: Buffer) {
  if (buf.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png'
  if (buf[0] === 255 && buf[1] === 216 && buf[2] === 255) return 'image/jpeg'
  if (buf.toString('ascii', 0, 5) === '%PDF-') return 'application/pdf'
  throw new Error('附件不是受支持的 PNG、JPEG 或 PDF。')
}
export const imageURL = (b: Buffer) => 'data:' + media(b) + ';base64,' + b.toString('base64')
function parseDB(data: unknown) {
  const result = dbSchema.safeParse(data)
  if (!result.success) throw new Error('资料库结构无效或版本不兼容，原有文件已保留。')
  return result.data
}
const wrapper = z.object({
  format: z.literal('resume-studio/1'),
  type: z.enum(['resume', 'library']),
  data: z.unknown(),
  assets: z.record(z.string(), z.string()),
})
function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-')
}
function readLibrary(file: string) {
  return parseDB(JSON.parse(boundedRead(file, maxStore).toString()))
}

export class Vault {
  root: string
  store: string
  previous: string
  assets: string
  backups: string
  warning = ''
  dailyChecked = ''
  constructor(root: string) {
    this.root = root
    this.store = path.join(root, 'library.json')
    this.previous = path.join(root, 'library.previous.json')
    this.assets = path.join(root, 'assets')
    this.backups = path.join(root, 'backups')
    for (const dir of [root, this.assets, this.backups]) mkdirSync(dir, { recursive: true, mode: 0o700 })
  }
  assetFile(id: string) {
    if (!/^[0-9a-f]{64}$/.test(id)) throw new Error('附件标识无效。')
    return path.join(this.assets, id)
  }
  put(data: Buffer) {
    media(data)
    if (data.length > 32 * MB) throw new Error('单个附件过大，无法归档。')
    const id = digest(data)
    const file = this.assetFile(id)
    if (!existsSync(file) || digest(boundedRead(file, 32 * MB)) !== id) atomic(file, data)
    return id
  }
  get(id: string) {
    const buf = boundedRead(this.assetFile(id), 32 * MB)
    if (digest(buf) !== id) throw new Error('附件内容校验失败。')
    return buf
  }
  images(db: DB) {
    const photos: Record<string, string> = {}
    for (const v of [...db.resumes, ...db.versions]) {
      const key = v.doc.profile.photo
      if (key && !photos[key]) {
        try {
          photos[key] = imageURL(this.get(key))
        } catch {
          this.warning = '有照片附件缺失，请从完整备份恢复或重新选择照片。'
        }
      }
    }
    return photos
  }
  open(): DB {
    if (!existsSync(this.store) && !existsSync(this.previous)) return emptyDB()
    try {
      return readLibrary(this.store)
    } catch {
      try {
        const fallback = readLibrary(this.previous)
        if (existsSync(this.store)) renameSync(this.store, this.store + '.invalid-' + stamp())
        atomic(this.store, JSON.stringify(fallback))
        this.warning = '已恢复上一次有效保存，异常文件仍保留在资料库目录。'
        return fallback
      } catch {
        throw new Error('本地资料库无法读取，未覆盖文件。请从备份恢复。')
      }
    }
  }
  save(data: unknown) {
    const db = parseDB(data)
    const json = JSON.stringify(db)
    if (Buffer.byteLength(json) > maxStore) throw new Error('资料库过大，请先导出备份并整理历史版本。')
    if (existsSync(this.store)) {
      const old = boundedRead(this.store, maxStore)
      if (old.toString() === json) return db
      atomic(this.previous, old)
    }
    atomic(this.store, json)
    return db
  }
  pack(db: DB, type: 'library' | 'resume' = 'library') {
    if (
      type === 'resume' &&
      (db.resumes.length !== 1 || db.versions.length || db.library.length || db.templates.length)
    )
      throw new Error('单份简历只能包含当前文档。')
    const assets: Record<string, string> = {}
    let total = 0
    for (const id of assetIds(db)) {
      const bytes = this.get(id)
      total += bytes.length
      if (total > maxArchive) throw new Error('附件总量超过 250 MB，无法导出完整备份。')
      assets[id] = bytes.toString('base64')
    }
    const body = Buffer.from(JSON.stringify({ format: 'resume-studio/1', type, data: db, assets }))
    const gz = gzipSync(body, { level: 4 })
    if (gz.length > maxArchive) throw new Error('备份文件过大，未写入。')
    return Buffer.concat([Buffer.from('RS1\n' + digest(gz) + '\n'), gz])
  }
  unpack(bytes: Buffer, type: 'library' | 'resume') {
    if (
      bytes.length > maxArchive + 69 ||
      bytes.toString('ascii', 0, 4) !== 'RS1\n' ||
      bytes.toString('ascii', 4, 68) !== digest(bytes.subarray(69))
    )
      throw new Error('文件已损坏或格式不受支持。')
    const body = gunzipSync(bytes.subarray(69), { maxOutputLength: 420 * MB })
    const file = wrapper.parse(JSON.parse(body.toString()))
    if (file.type !== type) throw new Error('文件类型不匹配，请选择相应的导入方式。')
    const db = parseDB(file.data)
    if (
      type === 'resume' &&
      (db.resumes.length !== 1 || db.versions.length || db.library.length || db.templates.length)
    )
      throw new Error('无效的单份简历文件。')
    const pdf = new Set(db.versions.map((v) => v.pdf).filter(Boolean))
    const assets = new Map<string, Buffer>()
    for (const key of assetIds(db)) {
      const b = Buffer.from(file.assets[key] || '', 'base64')
      if (digest(b) !== key || b.length > 32 * MB || (media(b) === 'application/pdf') !== pdf.has(key))
        throw new Error('附件缺失或校验失败，未导入。')
      assets.set(key, b)
    }
    return { db, assets }
  }
  restore(bytes: Buffer) {
    const { db, assets } = this.unpack(bytes, 'library')
    const saved = JSON.stringify(db)
    if (Buffer.byteLength(saved) > maxStore) throw new Error('备份数据量超过当前版本上限。')
    if (existsSync(this.store) || existsSync(this.previous)) {
      const token = stamp()
      let backup: Buffer | undefined
      try {
        backup = this.pack(this.open())
      } catch {
        // A missing attachment or corrupt metadata must not make recovery impossible.
        // Keep the raw files and all content-addressed assets available for repair.
        const folder = path.join(this.backups, 'unreadable-' + token)
        mkdirSync(folder, { mode: 0o700 })
        for (const file of [this.store, this.previous]) {
          if (existsSync(file)) copyFileSync(file, path.join(folder, path.basename(file)))
        }
      }
      if (backup) atomic(path.join(this.backups, 'before-restore-' + token + '.resumebackup'), backup)
    }
    for (const b of assets.values()) this.put(b)
    atomic(this.store, saved)
    atomic(this.previous, saved)
    return db
  }
  document(input: unknown) {
    const r = resumeSchema.parse(input)
    const data = { ...emptyDB(), resumes: [makeResume(r.title, r.doc)] }
    return this.pack(data, 'resume')
  }
  importOne(file: string, photo?: string): Resume {
    if (path.extname(file).toLowerCase() === '.json') {
      const data = JSON.parse(boundedRead(file, 8 * MB).toString())
      const doc = legacy(data, photo)
      return makeResume((doc.profile.name || '旧版') + ' · 个人简历', doc)
    }
    const { db, assets } = this.unpack(boundedRead(file, maxArchive + 69), 'resume')
    for (const b of assets.values()) this.put(b)
    return { ...db.resumes[0], status: 'active', favorite: false, id: uid(), updated: Date.now() }
  }
  daily(db: DB, date = new Date()) {
    if (!db.daily || !(db.resumes.length || db.templates.length || db.library.length)) return
    const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map((n) => String(n).padStart(2, '0'))
      .join('-')
    if (day === this.dailyChecked) return
    const name = 'daily-' + day + '.resumebackup'
    const file = path.join(this.backups, name)
    if (!existsSync(file)) atomic(file, this.pack(db))
    this.dailyChecked = day
    const older = readdirSync(this.backups)
      .filter((f) => /^daily-\d{4}-\d{2}-\d{2}\.resumebackup$/.test(f))
      .sort()
      .slice(0, -7)
    for (const f of older) unlinkSync(path.join(this.backups, f))
  }
}
