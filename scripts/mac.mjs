import { build } from 'esbuild'
import { readFile, writeFile, mkdir, copyFile, readdir, mkdtemp, rename, rm } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { join, basename, resolve } from 'node:path'
import { diskImage, optimizeIcon } from './package.mjs'
import { Resvg } from '@resvg/resvg-js'
import assert from 'node:assert/strict'

const { productName, version } = JSON.parse(await readFile('package.json', 'utf8'))
const mode = process.argv[2] || 'dev'
assert(['test', 'dev', 'release', 'web'].includes(mode))
const isTest = mode === 'test'
const release = mode === 'release'
const run = (name, args) => execFileSync(name, args, { stdio: 'inherit' })
const name = release ? productName : productName + (isTest ? ' Test' : ' Dev')
const bundleId = 'app.resumestudio.desktop' + (release ? '' : '.' + mode)
const base = resolve(release ? 'release' : 'tmp/native')
const output = join(base, name + '.app')

async function web(folder) {
  const ui = join(folder, 'Web')
  await mkdir(ui, { recursive: true })
  const shared = {
    bundle: true,
    charset: 'utf8',
    target: 'safari16',
    minify: true,
    legalComments: 'eof',
    platform: 'browser',
    define: { 'process.env.NODE_ENV': '"production"' },
  }
  await Promise.all([
    build({ ...shared, entryPoints: ['mac/index.ts'], jsx: 'automatic', outfile: join(ui, 'ui.js') }),
    build({
      ...shared,
      entryPoints: ['mac/schema.ts'],
      format: 'iife',
      globalName: 'Schema',
      outfile: join(folder, 'schema.js'),
    }),
    copyFile('src/index.html', join(ui, 'index.html')),
  ])
  // macOS 13 can still be running a WebKit predating light-dark(). Emit
  // equivalent tokens driven by the same system / manual appearance signal.
  const sheet = join(ui, 'ui.css')
  const light = [],
    dark = []
  const css = (await readFile(sheet, 'utf8')).replace(
    /light-dark\((rgb\([^)]+\)|[\w#]+),\s*(rgb\([^)]+\)|[\w#]+)\)/g,
    (_pair, a, b) => {
      const key = '--mode' + light.length
      light.push(key + ':' + a)
      dark.push(key + ':' + b)
      return 'var(' + key + ')'
    },
  )
  assert(!css.includes('light-dark('), 'Unsupported color expression in native stylesheet')
  await writeFile(
    sheet,
    ':root{' + light.join(';') + '}:root[data-appearance=dark]{' + dark.join(';') + '}' + css,
  )
}

async function resources(folder, tmp) {
  let notices = ''
  for (const pkg of ['react', 'react-dom', 'scheduler', 'zod', 'lucide-react']) {
    const path = join('node_modules', pkg)
    const filename = (await readdir(path)).find((n) => /^LICENSE(\..*)?$/i.test(n))
    assert.ok(filename, 'Missing license for ' + pkg)
    notices += pkg + '\n' + (await readFile(join(path, filename), 'utf8')) + '\n\n'
  }
  await writeFile(join(folder, 'THIRD-PARTY-NOTICES.txt'), notices)
  await copyFile('LICENSE', join(folder, 'LICENSE'))
  const icons = join(tmp, 'Studio.iconset')
  await mkdir(icons)
  const svg = await readFile('build/icon.svg')
  for (const size of [16, 32, 128, 256, 512])
    for (const scale of [1, 2]) {
      const icon = new Resvg(svg, { fitTo: { mode: 'width', value: size * scale } }).render().asPng()
      await writeFile(join(icons, `icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`), icon)
    }
  const icon = join(folder, 'Studio.icns')
  run('iconutil', ['--convert', 'icns', '--output', icon, icons])
  if (release) await optimizeIcon(icon, tmp)
}

async function compile(tmp, bundle) {
  const dest = join(bundle, 'Contents')
  const res = join(dest, 'Resources')
  const bin = join(dest, 'MacOS', productName)
  await mkdir(join(dest, 'MacOS'), { recursive: true })
  const plist = join(dest, 'Info.plist')
  await writeFile(
    plist,
    JSON.stringify({
      CFBundleName: name,
      CFBundleDisplayName: name,
      CFBundleExecutable: productName,
      CFBundleIdentifier: bundleId,
      CFBundleIconFile: 'Studio.icns',
      CFBundlePackageType: 'APPL',
      CFBundleVersion: version,
      CFBundleShortVersionString: version,
      CFBundleDevelopmentRegion: 'zh_CN',
      CFBundleLocalizations: ['zh_CN', 'en'],
      LSApplicationCategoryType: 'public.app-category.productivity',
      LSMinimumSystemVersion: '13.0',
      NSHighResolutionCapable: true,
      NSPrincipalClass: 'NSApplication',
      NSHumanReadableCopyright: 'Resume Studio contributors',
    }),
  )
  run('plutil', ['-convert', 'xml1', plist])
  await web(res)
  await resources(res, tmp)
  const files = (await readdir('mac'))
    .filter((n) => n.endsWith('.swift'))
    .sort()
    .map((n) => join('mac', n))
  if (isTest) files.push('tests/mac/Runner.swift')
  run('xcrun', [
    '--sdk',
    'macosx',
    'swiftc',
    '-module-name',
    'ResumeStudio',
    '-swift-version',
    '5',
    '-parse-as-library',
    '-module-cache-path',
    resolve('tmp/swift-modules'),
    '-target',
    (process.arch === 'arm64' ? 'arm64' : 'x86_64') + '-apple-macosx13.0',
    '-whole-module-optimization',
    ...(release ? ['-Osize'] : ['-D', isTest ? 'STUDIO_TEST' : 'STUDIO_DEV']),
    ...files,
    '-o',
    bin,
  ])
  if (release) run('strip', ['-x', bin])
  run('codesign', ['--force', '--sign', '-', '--timestamp=none', '--options', 'runtime', bundle])
  run('codesign', ['--verify', '--deep', '--strict', bundle])
}

if (mode === 'web') await web(resolve('dist/native'))
else {
  assert.equal(process.platform, 'darwin', 'Use a Mac with the macOS 26 SDK or newer.')
  await mkdir(base, { recursive: true })
  const tmp = await mkdtemp(join(base, '.mac-'))
  try {
    const volume = join(tmp, 'volume')
    const bundle = join(volume, basename(output))
    await compile(tmp, bundle)
    try {
      const existing = await readFile(join(output, 'Contents', 'Info.plist'), 'utf8')
      assert(
        existing.includes('<string>' + bundleId + '</string>'),
        'Refusing to replace an unrelated bundle',
      )
      await rename(output, join(tmp, 'previous.app'))
    } catch (e) {
      if (e.code !== 'ENOENT') throw e
    }
    try {
      if (release) await diskImage(tmp, volume, base, productName, version)
      await rename(bundle, output)
    } catch (e) {
      await rename(join(tmp, 'previous.app'), output).catch(() => {})
      throw e
    }
    console.log('Built', basename(output))
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
}
