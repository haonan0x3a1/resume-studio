import { build } from 'esbuild'
import { spawnSync } from 'node:child_process'
await build({
  entryPoints: ['tests/core.test.ts'],
  bundle: true,
  platform: 'node',
  outfile: 'tmp/core.test.cjs',
})
const result = spawnSync(process.execPath, ['--test', 'tmp/core.test.cjs'], { stdio: 'inherit' })
process.exitCode = result.status ?? 1
