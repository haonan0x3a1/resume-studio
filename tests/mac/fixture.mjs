import { build } from 'esbuild'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export async function fixture(root, copies) {
  const { outputFiles } = await build({
    stdin: {
      contents: "export * from './src/schema'; export * from './src/model';export * from './src/sample'",
      resolveDir: process.cwd(),
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
  })
  const { sample, makeResume, emptyDB, dbSchema } = await import(
    'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
  )
  const doc = sample()
  doc.style.mode = 'a4'
  for (let i = 1; i < copies; i++) doc.sections[0].items.push(...sample().sections[0].items)
  const db = dbSchema.parse({ ...emptyDB(), daily: false, resumes: [makeResume('示例 · 产品设计师', doc)] })
  await mkdir(join(root, 'Library'), { recursive: true })
  await writeFile(join(root, 'Library', 'library.json'), JSON.stringify(db))
}
