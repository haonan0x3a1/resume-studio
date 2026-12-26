import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { basename, join, resolve } from 'node:path'
import { copyFile, mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { PDFDocument, PDFName, PDFDict, PDFRawStream, decodePDFRawStream } from 'pdf-lib'
import { fixture } from './fixture.mjs'

const root = resolve('output/playwright')
await mkdir(root, { recursive: true })
const program = resolve('tmp/native/Resume Studio Test.app/Contents/MacOS/Resume Studio')
const isolate = async () => mkdtemp(join(root, 'native-'))
function run(folder, scenario) {
  const child = spawnSync(program, [], {
    env: { ...process.env, STUDIO_CASE: basename(folder), STUDIO_SCENARIO: scenario },
    stdio: 'inherit',
    timeout: 105000,
    killSignal: 'SIGKILL',
  })
  assert.ifError(child.error)
  assert.equal(child.status, 0, scenario + ' failed in ' + folder)
}
const db = async (dir) => JSON.parse(await readFile(join(dir, 'Library', 'library.json'), 'utf8'))
async function pdf(dir, name, count, height = 297) {
  const bytes = await readFile(join(dir, name + '.pdf'))
  const file = await PDFDocument.load(bytes)
  assert.equal(file.getPageCount(), count)
  for (const page of file.getPages()) {
    assert.ok(Math.abs(page.getWidth() - (210 * 72) / 25.4) < 0.02)
    assert.ok(Math.abs(page.getHeight() - (height * 72) / 25.4) < 0.02)
  }
  // These fixtures contain ordinary Chinese text. Check every embedded
  // font across all pages, including small subsets used only by headings.
  let maps = 0
  for (const [, object] of file.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict)) continue
    const raw = object.lookup(PDFName.of('ToUnicode'))
    if (!(raw instanceof PDFRawStream)) continue
    const map = Buffer.from(decodePDFRawStream(raw).decode()).toString('ascii')
    for (const chars of map.matchAll(/beginbf(char|range)([\s\S]*?)endbf\1/g)) {
      const start = chars[1] === 'char' ? 1 : 2
      for (const row of chars[2].split(/\r?\n/)) {
        const values = row.match(/<[a-f\d]+>/gi) ?? []
        for (const dest of values.slice(start))
          assert.doesNotMatch(dest, /^<2f(?:[0-c][a-f\d]|d[0-5])>$/i, 'unmapped radical: ' + row)
      }
    }
    maps++
  }
  assert.ok(maps > 0, 'expected searchable text')
  const links = file.getPage(0).node.lookup(PDFName.of('Annots'))
  assert.ok(links && links.size() >= 3, 'expected contact links')
  return bytes
}
if (process.argv.includes('--benchmark')) {
  for (const n of [1, 12]) {
    const dir = await isolate()
    await fixture(dir, n)
    run(dir, 'bench')
  }
} else {
  const full = await isolate()
  console.log('Testing', full)
  await copyFile('dist/icon.png', join(full, 'out.png'))
  run(full, 'full')
  const saved = await db(full)
  assert.equal(saved.resumes[0].doc.profile.name, '退出时保存')
  assert.ok(saved.resumes[0].doc.profile.photo)
  assert.equal(saved.versions.length, 3)
  const original = await pdf(full, 'out', 1)
  const archived = saved.versions.find((v) => v.pdf)
  assert.deepEqual(await readFile(join(full, 'Library', 'assets', archived.pdf)), original)
  run(full, 'reopen')

  // Cross-read with the independent Node implementation of the 1.x format.
  const entry = join(full, 'vault.cjs')
  await build({ entryPoints: ['app/vault.ts'], bundle: true, platform: 'node', outfile: entry })
  const { Vault } = await import(entry).then((mod) => mod.default)
  const reference = new Vault(join(full, 'Library'))
  const fromApp = reference.unpack(await readFile(join(full, 'out.resumebackup')), 'library')
  const document = reference.unpack(await readFile(join(full, 'out.resume')), 'resume')
  assert.equal(document.db.resumes.length, 1)
  assert.equal(document.db.resumes[0].doc.profile.name, '林知夏测试')
  assert.equal(document.db.versions.length, 0)
  assert.equal(fromApp.db.versions.length, 3)
  assert.ok(fromApp.assets.has(archived.pdf))
  const exchange = await isolate()
  await writeFile(join(exchange, 'out.resumebackup'), reference.pack(fromApp.db))
  await writeFile(join(exchange, 'out.resume'), reference.document(document.db.resumes[0]))
  run(exchange, 'exchange')
  const loaded = await db(exchange)
  assert.equal(loaded.resumes.length, 3)
  assert.equal(new Set(loaded.resumes.map((v) => v.id)).size, 3)
  assert.equal(loaded.resumes[0].doc.profile.name, '拖入示例')
  assert.equal(loaded.resumes[1].doc.profile.photo, saved.resumes[0].doc.profile.photo)
  assert.deepEqual(loaded.versions, fromApp.db.versions)
  assert.ok((await readdir(join(exchange, 'Library', 'backups'))).some((v) => v.startsWith('daily-')))
  // A truncated current file must be preserved and the last good copy loaded.
  const gallery = await isolate()
  await fixture(gallery, 1)
  const library = join(gallery, 'Library')
  const many = await db(gallery)
  many.resumes = Array.from({ length: 60 }, (_, i) => ({
    ...many.resumes[0],
    id: randomUUID(),
    title: '岗位 ' + (i + 1),
  }))
  await writeFile(join(library, 'library.previous.json'), JSON.stringify(many))
  await writeFile(join(library, 'library.json'), '{')
  run(gallery, 'gallery')
  assert.deepEqual(await db(gallery), many)
  const bad = (await readdir(library)).find((n) => n.startsWith('library.json.invalid-'))
  assert.ok(bad)
  assert.equal(await readFile(join(library, bad), 'utf8'), '{')
  const multi = await isolate()
  console.log('Pagination', multi)
  await fixture(multi, 12)
  run(multi, 'multi')
  const layout = JSON.parse(await readFile(join(multi, 'layout.json'), 'utf8'))
  await pdf(multi, 'multi', layout.count)
  await pdf(multi, 'long', 1, layout.height)
  console.log('OK native file exchange, archive identity, links and page dimensions')
}
