import { readFile, writeFile, rename, symlink } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const run = (exe, args) => execFileSync(exe, args, { stdio: 'inherit' })

// iconutil re-encodes PNGs when building an icon. Compress those payloads
// losslessly, preserving every HiDPI and small legacy icon. Skip the optional
// pass on Command Line Tools installations without Xcode's pngcrush.
export async function optimizeIcon(file, tmp) {
  let tool
  try {
    tool = execFileSync('xcrun', ['--find', 'pngcrush'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return
  }
  const raw = await readFile(file)
  assert.equal(raw.toString('ascii', 0, 4), 'icns')
  const pieces = [raw.subarray(0, 8)]
  const cache = new Map()
  for (let i = 8; i < raw.length; ) {
    const size = raw.readUInt32BE(i + 4)
    assert(size >= 8 && i + size <= raw.length)
    if (raw.toString('ascii', i, i + 4) === 'TOC ') return
    const payload = raw.subarray(i + 8, i + size)
    if (payload.readUInt32BE(0) !== 0x89504e47) pieces.push(raw.subarray(i, i + size))
    else {
      const id = createHash('sha256').update(payload).digest('hex')
      if (!cache.has(id)) {
        const input = join(tmp, id + '.png'),
          out = join(tmp, id + '-optimized.png')
        await writeFile(input, payload)
        execFileSync(tool, ['-q', '-brute', input, out])
        const optimized = await readFile(out)
        cache.set(id, optimized.length < payload.length ? optimized : payload)
      }
      const bytes = cache.get(id)
      const header = Buffer.from(raw.subarray(i, i + 8))
      header.writeUInt32BE(8 + bytes.length, 4)
      pieces.push(header, bytes)
    }
    i += size
  }
  const smaller = Buffer.concat(pieces)
  smaller.writeUInt32BE(smaller.length, 4)
  await writeFile(file, smaller)
  run('iconutil', ['--convert', 'iconset', '--output', join(tmp, 'verify.iconset'), file])
}

export async function diskImage(tmp, volume, base, productName, version) {
  await symlink('/Applications', join(volume, 'Applications'))
  const file = `Resume-Studio-${version}-${process.arch}.dmg`
  const image = join(tmp, file)
  const major = Number(execFileSync('sw_vers', ['-productVersion'], { encoding: 'utf8' }).split('.')[0])
  const modern = major >= 27
  if (modern)
    run('diskutil', [
      'image',
      'create',
      'from',
      '--format',
      'ULMO',
      '--volumeName',
      productName,
      volume,
      image,
    ])
  else
    run('hdiutil', [
      'create',
      '-volname',
      productName,
      '-srcfolder',
      volume,
      '-fs',
      'HFS+',
      '-format',
      'ULMO',
      '-quiet',
      image,
    ])
  run('hdiutil', ['verify', '-quiet', image])
  const bytes = await readFile(image)
  const hash = createHash('sha256').update(bytes).digest('hex')
  await rename(image, join(base, file))
  await writeFile(join(base, file + '.sha256'), hash + '  ' + file + '\n')
  console.log(file, bytes.length, hash)
}
