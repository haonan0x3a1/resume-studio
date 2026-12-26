import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Vault } from '../app/vault'
import { readMode, writeMode, readBounds, storeBounds, placeWindow } from '../app/preferences'
import { legacy } from '../src/legacy'
import { blocks, measure, paginate, compact } from '../src/pagination'
import { sample } from '../src/sample'
import { dbSchema } from '../src/schema'
import { makeResume, emptyDB, preset, presets, uid, safeURL, move } from '../src/model'

function temp(t: import('node:test').TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'rs-core-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return new Vault(root)
}
test('all templates validate and dates/links are not guessed', () => {
  for (const k of Object.keys(presets) as (keyof typeof presets)[]) {
    const d = sample(preset(k))
    const db = { ...emptyDB(), resumes: [makeResume('A', d)] }
    assert.deepEqual(dbSchema.parse(db), db)
    assert.equal(dbSchema.safeParse({ ...db, resumes: [...db.resumes, ...db.resumes] }).success, false)
  }
  assert.equal(safeURL('javascript:void(0)'), '')
  assert.equal(safeURL('file:///tmp/bad'), '')
  assert.equal(safeURL('https://example.org'), 'https://example.org')
  assert.deepEqual(move([1, 2, 3], 2, 0), [3, 1, 2])
})
test('legacy conversion preserves all supported shapes, ignores paths', () => {
  const source = {
    profile: {
      name: '示例',
      photo: '/not-loaded',
      contacts: [{ type: 'email', value: 'a@example.com', href: 'mailto:a@example.com' }],
    },
    sections: [
      {
        kind: 'education',
        title: '学校',
        items: [{ school: '明湖', degree: '博士', major: '物理', period: '', note: '备注' }],
      },
      {
        kind: 'work',
        title: '工作',
        items: [{ company: '山水', role: '研究员', department: '产品', bullets: ['A'] }],
      },
      {
        kind: 'papers',
        title: '论文',
        items: [{ title: 'Paper', authors: '林', status: '2020', url: 'https://example.org' }],
      },
      { kind: 'projects', title: '项目', items: [{ title: 'A', bullets: [{ text: 'B', label: 'C' }] }] },
      { kind: 'simple', title: '其他', items: [{ title: '技能', detail: 'Y' }] },
      { kind: 'bullets', title: '能力', items: ['Z'] },
      { kind: 'groups', title: '公益', items: [{ title: 'G', bullets: ['H'] }] },
    ],
  }
  const d = legacy(source)
  assert.equal(d.sections.length, 7)
  assert.equal(d.sections[0].items[0].period, '')
  assert.equal(d.sections[1].items[0].note, '产品')
  assert.equal(d.sections[2].items[0].url, 'https://example.org')
  assert.equal(d.sections[3].items[0].bullets[0].label, 'C')
  assert.equal(d.sections[4].items[0].note, 'Y')
  assert.equal(d.sections[5].items[0].note, 'Z')
  assert.equal(d.sections[6].items[0].bullets[0].text, 'H')
  assert.equal(d.profile.photo, undefined)
  assert.equal(d.style.mode, 'long')
  assert.throws(() => legacy({}))
})
test('portable, integrity-checked backups and isolated single documents', (t) => {
  const a = temp(t),
    b = temp(t)
  const doc = sample()
  const photo = Buffer.from('89504e470d0a1a0a1122334455667788', 'hex')
  doc.profile.photo = a.put(photo)
  const r = makeResume('main', doc)
  const db = emptyDB()
  db.resumes.push(r, makeResume('private'))
  db.versions.push({
    id: uid(),
    title: 'Frozen',
    doc: r.doc,
    date: 1,
    resumeId: r.id,
    pdf: a.put(Buffer.from('%PDF-1.4\n%%EOF')),
  })
  a.save(db)
  assert.deepEqual(a.open(), db)
  const pack = a.pack(db)
  b.save({ ...emptyDB(), resumes: [makeResume('keep')] })
  const invalid = Buffer.from(pack)
  invalid[100] ^= 255
  assert.throws(() => b.restore(invalid))
  assert.equal(b.open().resumes[0].title, 'keep')
  assert.deepEqual(b.restore(pack), db)
  assert.deepEqual(b.get(doc.profile.photo), photo)
  assert.equal(readdirSync(b.backups).length, 1)
  const single = a.document(r)
  const unpacked = b.unpack(single, 'resume')
  assert.equal(unpacked.db.resumes.length, 1)
  assert.equal(unpacked.db.versions.length, 0)
  assert.equal(unpacked.assets.size, 1)
  assert.throws(() => a.unpack(single, 'library'))
  const file = join(b.root, 'one.resume')
  writeFileSync(file, single)
  const imported = b.importOne(file)
  assert.notEqual(imported.id, r.id)
  assert.deepEqual(imported.doc, doc)
  assert.throws(() => a.assetFile('../escape'))
})
test('invalid save never overwrites data, previous version and daily rotation work', (t) => {
  const v = temp(t)
  const db = { ...emptyDB(), resumes: [makeResume('first')] }
  v.save(db)
  const bytes = readFileSync(v.store)
  assert.throws(() => v.save({ format: 2 }))
  assert.deepEqual(bytes, readFileSync(v.store))
  v.save(emptyDB())
  writeFileSync(v.store, 'corrupt')
  assert.deepEqual(v.open(), db)
  assert.ok(v.warning && existsSync(v.previous))
  for (let n = 1; n < 11; n++) v.daily(db, new Date(2026, 1, n))
  assert.equal(readdirSync(v.backups).length, 7)
})
test('pagination keeps headings with entries, never loses a row and flags excess', () => {
  const doc = sample()
  const rows = blocks(doc)
  const paged = paginate(
    rows.main,
    rows.main.map(() => 20),
    30,
    110,
  )
  assert.equal(paged.pages[0].length, 0)
  assert.deepEqual(
    paged.pages.flat(),
    rows.main.map((_, n) => n),
  )
  const huge = measure(
    doc.style,
    80,
    rows,
    rows.main.map(() => 1400),
    [],
  )
  assert.equal(huge.overflow, true)
  const long = measure(
    { ...doc.style, mode: 'long' },
    80,
    rows,
    rows.main.map(() => 80),
    [],
  )
  assert.equal(long.count, 1)
  const result = Array.from({ length: 30 }).reduce<typeof doc.style>((s) => compact(s), doc.style)
  assert.equal(compact(result).size, 9)
  assert.equal(result.leading, 1.28)
})

import { repairCMap, improveSearch } from '../app/pdf'
import { PDFDocument, PDFName, PDFArray, PDFRawStream, decodePDFRawStream } from 'pdf-lib'
test('ToUnicode only normalizes compatibility radicals and ligatures on the target side', () => {
  const cmap = '2 beginbfchar\n<02> <2F2F>\n<FB00> <FB03>\nendbfchar\n<10> <FB03>'
  assert.equal(
    repairCMap(cmap),
    '2 beginbfchar\n<02> <5DE5>\n<FB00> <006600660069>\nendbfchar\n<10> <FB03>',
  )
})

test('Quartz ToUnicode ranges preserve ordinary runs and normalize shared Chinese glyphs', () => {
  const source = '3 beginbfrange\n<21><21><2f2f>\n<22><23><2f00>\n<30><39><0030>\nendbfrange'
  assert.equal(
    repairCMap(source),
    '3 beginbfrange\n<21><21><5DE5>\n<22><23>[<4E00> <4E28>]\n<30><39><0030>\nendbfrange',
  )
})

test('manual restore rescues a library even when both metadata files are damaged', (t) => {
  const v = temp(t)
  const db = { ...emptyDB(), resumes: [makeResume('restore me')] }
  v.save(db)
  const bytes = v.pack(db)
  writeFileSync(v.store, 'invalid current')
  writeFileSync(v.previous, 'invalid previous')
  assert.throws(() => v.open())
  v.restore(bytes)
  assert.deepEqual(v.open(), db)
  const files = readdirSync(v.backups)
  assert.equal(files.length, 1)
  assert.equal(readFileSync(join(v.backups, files[0], 'library.json'), 'utf8'), 'invalid current')
})

test('appearance is local to this Mac and malformed or untrusted values fall back safely', (t) => {
  const dir = temp(t).root
  const file = join(dir, 'appearance.json')
  assert.equal(readMode(dir), 'system')
  for (const mode of ['light', 'dark', 'system']) {
    writeMode(dir, mode)
    assert.equal(readMode(dir), mode)
  }
  writeMode(dir, 'dark')
  for (const bad of ['__proto__', 'constructor', 'auto', null, 42, ['light']]) {
    assert.throws(() => writeMode(dir, bad))
    assert.equal(readMode(dir), 'dark')
  }
  for (const raw of ['{"mode":"constructor"}', '{}', 'nu', 'null', ' '.repeat(5000)]) {
    writeFileSync(file, raw)
    assert.equal(readMode(dir), 'system')
    assert.equal(readFileSync(file, 'utf8'), raw)
  }
})
test('window placement handles disconnected monitors and a smaller work area', (t) => {
  const dir = temp(t).root
  const area = { x: 0, y: 29, width: 1200, height: 740 }
  assert.equal(readBounds(dir), undefined)
  assert.deepEqual(placeWindow(undefined, area), area)
  const rect = { x: -1560, y: 80, width: 1080, height: 700 }
  storeBounds(dir, rect)
  assert.deepEqual(readBounds(dir), rect)
  assert.deepEqual(placeWindow(rect, area), { x: 0, y: 69, width: 1080, height: 700 })
  assert.deepEqual(placeWindow(rect, { x: -1600, y: 0, width: 1600, height: 940 }), rect)
  writeFileSync(join(dir, 'window.json'), '{"x":"not a number"}')
  assert.equal(readBounds(dir), undefined)
})

test('PDF Type 3 blank glyphs retain their advance and fit inside the font bounds', async () => {
  const doc = await PDFDocument.create()
  const ctx = doc.context
  const glyph = ctx.register(ctx.flateStream('333 0 0 0 0 0 d1\n'))
  const visible = ctx.register(ctx.flateStream('824 0 50 -401 774 -319 d1\n50 -401 m\n50 -319 l\n'))
  const font = ctx.obj({
    Type: 'Font',
    Subtype: 'Type3',
    CharProcs: { space: glyph, rule: visible },
    FontBBox: [50, -319, 774, -401],
  })
  ctx.register(font)
  const stream = (ref: typeof glyph) =>
    Buffer.from(decodePDFRawStream(ctx.lookup(ref) as PDFRawStream).decode()).toString('latin1')
  const original = stream(visible)
  improveSearch(doc)
  assert.equal(font.lookup(PDFName.of('FontBBox'), PDFArray).toString(), '[ 0 -401 774 1 ]')
  assert.equal(stream(glyph), '333 0 0 0 1 1 d1\n')
  assert.equal(stream(visible), original)
})
