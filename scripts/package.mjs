import { packager } from '@electron/packager'
import { execFileSync } from 'node:child_process'
import {
  readFile,
  writeFile,
  mkdir,
  mkdtemp,
  copyFile,
  symlink,
  rename,
  readdir,
  rm,
} from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { basename, join, resolve } from 'node:path'
import { Resvg } from '@resvg/resvg-js'
import assert from 'node:assert/strict'

if (process.platform !== 'darwin')
  throw new Error('Packaging requires a Mac (codesign, iconutil and hdiutil).')
const meta = JSON.parse(await readFile('package.json', 'utf8'))
const { name, productName, description, version, license, main } = meta
const arch = process.arch
const base = resolve('release')
const run = (exe, args) => execFileSync(exe, args, { stdio: 'inherit' })
await mkdir(base, { recursive: true })
const tmp = await mkdtemp(join(base, '.build-'))
try {
  const input = join(tmp, 'app')
  await mkdir(join(input, 'dist'), { recursive: true })
  // Only copy build outputs by name. No workspaces, config, logs or local data.
  for (const entry of ['main.cjs', 'preload.cjs', 'ui.js', 'ui.css', 'index.html', 'icon.png'])
    await copyFile(join('dist', entry), join(input, 'dist', entry))
  await writeFile(
    join(input, 'package.json'),
    JSON.stringify({ name, productName, version, description, license, main }),
  )
  await copyFile('LICENSE', join(input, 'LICENSE'))
  let notices = ''
  for (const pkg of [
    'react',
    'react-dom',
    'scheduler',
    'zod',
    'lucide-react',
    'pdf-lib',
    '@pdf-lib/standard-fonts',
    '@pdf-lib/upng',
    'tslib',
    'pako',
  ]) {
    const folder = join('node_modules', pkg)
    const filename = (await readdir(folder)).find((n) => /^LICENSE(\..*)?$/i.test(n))
    assert.ok(filename, 'Missing license for ' + pkg)
    notices += pkg + '\n' + (await readFile(join(folder, filename), 'utf8')) + '\n\n'
  }
  await writeFile(join(input, 'THIRD-PARTY-NOTICES.txt'), notices)
  const icons = join(tmp, 'Studio.iconset')
  await mkdir(icons)
  const svg = await readFile('build/icon.svg')
  for (const size of [16, 32, 128, 256, 512])
    for (const scale of [1, 2]) {
      const icon = new Resvg(svg, { fitTo: { mode: 'width', value: size * scale } }).render().asPng()
      await writeFile(join(icons, `icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`), icon)
    }
  const icon = join(tmp, 'Studio.icns')
  run('iconutil', ['--convert', 'icns', '--output', icon, icons])
  const [folder] = await packager({
    dir: input,
    out: join(tmp, 'bin'),
    platform: 'darwin',
    arch,
    name: productName,
    appVersion: version,
    buildVersion: version,
    appBundleId: 'app.resumestudio.desktop',
    appCategoryType: 'public.app-category.productivity',
    appCopyright: 'Resume Studio contributors',
    electronVersion: meta.devDependencies.electron,
    afterExtract: [
      async ({ buildPath: dir }) => {
        const file = join(dir, 'Electron.app', 'Contents', 'Info.plist')
        const plist = JSON.parse(
          execFileSync('plutil', ['-convert', 'json', '-o', '-', file], { encoding: 'utf8' }),
        )
        for (const key of Object.keys(plist)) {
          if (key === 'NSAppTransportSecurity' || key.endsWith('UsageDescription'))
            run('plutil', ['-remove', key, file])
        }
      },
    ],
    download: { checksums: JSON.parse(await readFile('node_modules/electron/checksums.json', 'utf8')) },
    asar: true,
    prune: false,
    icon,
    extendInfo: { CFBundleDevelopmentRegion: 'zh_CN', CFBundleLocalizations: ['zh_CN', 'en'] },
    osxSign: {
      identity: '-',
      identityValidation: false,
      continueOnError: false,
      preAutoEntitlements: false,
      preEmbedProvisioningProfile: false,
      optionsForFile: () => ({
        timestamp: 'none',
        entitlements: resolve('build/entitlements.plist'),
        hardenedRuntime: true,
      }),
    },
  })
  const appName = productName + '.app'
  const bundle = join(folder, appName)
  run('codesign', ['--verify', '--strict', '--deep', '--verbose=2', bundle])
  const volume = join(tmp, 'volume')
  await mkdir(volume)
  await rename(bundle, join(volume, appName))
  await symlink('/Applications', join(volume, 'Applications'))
  const dmg = join(tmp, `Resume-Studio-${version}-${arch}.dmg`)
  run('hdiutil', [
    'create',
    '-volname',
    productName,
    '-srcfolder',
    volume,
    '-fs',
    'HFS+',
    '-format',
    'UDZO',
    '-quiet',
    dmg,
  ])
  run('hdiutil', ['verify', '-quiet', dmg])
  const sum = createHash('sha256')
    .update(await readFile(dmg))
    .digest('hex')
  await writeFile(join(base, basename(dmg) + '.sha256'), sum + '  ' + basename(dmg) + '\n')
  const output = join(base, appName)
  // Only replace an earlier build of this same app under ./release.
  try {
    const existing = await readFile(join(output, 'Contents', 'Info.plist'), 'utf8')
    if (!existing.includes('app.resumestudio.desktop'))
      throw new Error('Target already exists and is not a Resume Studio build.')
    await rename(output, join(tmp, 'previous.app'))
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
  await rename(join(volume, appName), output)
  await rename(dmg, join(base, basename(dmg)))
  console.log(basename(dmg), sum)
} finally {
  await rm(tmp, { recursive: true, force: true })
}
