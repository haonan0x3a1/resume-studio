import { build } from 'esbuild'
import { mkdir, copyFile, readFile, writeFile } from 'node:fs/promises'
import { Resvg } from '@resvg/resvg-js'
await mkdir('dist', { recursive: true })
const common = { bundle: true, legalComments: 'eof', charset: 'utf8', sourcemap: false, minify: true }
await Promise.all([
  build({
    ...common,
    entryPoints: ['app/main.ts', 'app/preload.ts'],
    outdir: 'dist',
    outExtension: { '.js': '.cjs' },
    platform: 'node',
    external: ['electron'],
    target: 'node22',
  }),
  build({
    ...common,
    entryPoints: ['src/index.tsx'],
    jsx: 'automatic',
    target: 'chrome130',
    platform: 'browser',
    outfile: 'dist/ui.js',
    define: { 'process.env.NODE_ENV': '"production"' },
  }),
  copyFile('src/index.html', 'dist/index.html'),
])
const icon = new Resvg(await readFile('build/icon.svg'), { fitTo: { mode: 'width', value: 1024 } })
await writeFile('dist/icon.png', icon.render().asPng())
