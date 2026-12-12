import { join } from 'node:path'
import { z } from 'zod'
import { appearanceOptions, type AppearanceMode } from '../src/api'
import { atomic, boundedRead } from './vault'

// These settings belong to this Mac, never to an exported résumé or library.
const geometry = z.object({
  x: z.int().min(-100000).max(100000),
  y: z.int().min(-100000).max(100000),
  width: z.int().positive().max(32768),
  height: z.int().positive().max(32768),
})
type Rect = z.infer<typeof geometry>
export const minimum = { width: 980, height: 650 }
export function isMode(mode: unknown): mode is AppearanceMode {
  return typeof mode === 'string' && Object.hasOwn(appearanceOptions, mode)
}
function read(path: string) {
  try {
    return JSON.parse(boundedRead(path, 4096).toString('utf8'))
  } catch {
    return undefined
  }
}
export function readMode(dir: string): AppearanceMode {
  const mode: unknown = read(join(dir, 'appearance.json'))?.mode
  return isMode(mode) ? mode : 'system'
}
export function writeMode(dir: string, mode: unknown) {
  if (!isMode(mode)) throw new Error('请选择跟随系统、浅色或深色。')
  atomic(join(dir, 'appearance.json'), JSON.stringify({ mode }))
  return mode
}
export function readBounds(dir: string) {
  const parsed = geometry.safeParse(read(join(dir, 'window.json')))
  return parsed.success ? parsed.data : undefined
}
export function storeBounds(dir: string, rect: Rect) {
  atomic(join(dir, 'window.json'), JSON.stringify(geometry.parse(rect)))
}
// Refit after an external display is disconnected, keeping the title bar reachable.
export function placeWindow(rect: Rect | undefined, area: Rect) {
  const width = Math.min(area.width, Math.max(minimum.width, rect?.width ?? 1392))
  const height = Math.min(area.height, Math.max(minimum.height, rect?.height ?? 904))
  const clamp = (pos: number | undefined, start: number, room: number) =>
    pos === undefined ? start + Math.floor(room / 2) : Math.max(start, Math.min(pos, start + room))
  return {
    width,
    height,
    x: clamp(rect?.x, area.x, area.width - width),
    y: clamp(rect?.y, area.y, area.height - height),
  }
}
