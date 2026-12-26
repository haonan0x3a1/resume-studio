import type { Appearance, ChromeState, Command, Initial, Studio } from '../src/api'
import type { Resume } from '../src/model'

// This entry point is compiled only for the AppKit host. No generic filesystem or
// script execution API is exposed to the page.
declare const webkit: {
  messageHandlers: { studio: { postMessage: (args: object) => Promise<unknown> } }
}
const call = <T>(action: string, fields: object = {}) =>
  webkit.messageHandlers.studio.postMessage({ action, ...fields }) as Promise<T>

function subscribers<T>() {
  const listeners = new Set<(value: T) => void>()
  return {
    on(callback: (value: T) => void) {
      listeners.add(callback)
      return () => {
        listeners.delete(callback)
      }
    },
    send(value: T) {
      for (const callback of [...listeners]) callback(value)
    },
  }
}
const commands = subscribers<Command>()
const appearances = subscribers<Appearance>()
let flush: (() => Promise<boolean>) | undefined

// Wait for blur-driven pagination and React's effects before exporting the new layout.
const settle = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
Object.assign(window, {
  desktop: {
    appearance: appearances.send,
    flush: async () => {
      if (document.querySelector('.busy')) return false
      return flush ? await flush() : true
    },
    command: async (cmd: Command) => {
      if (document.querySelector('.busy')) return
      if (cmd !== 'undo' && cmd !== 'redo') {
        if (document.querySelector('dialog[open]')) return
        const active = document.activeElement
        if (active instanceof HTMLElement && active !== document.body) {
          active.blur()
          await settle()
        }
      }
      commands.send(cmd)
    },
  },
})

type WireInitial = Omit<Initial, 'db'> & { json: string }
function unpack({ json, ...rest }: WireInitial): Initial {
  return { ...rest, db: JSON.parse(json) }
}
function printContent() {
  // Copy only the measured sheets. The PDF view has scripting turned off,
  // no file access, and no editing handles, scaling, or page counters.
  const target = document.createElement('div')
  const sheets = document.querySelectorAll<HTMLElement>('.canvas .scaled-sheet .sheet')
  const paper = document.querySelector<HTMLElement>('.canvas .paper-set')!
  target.style.cssText = paper.style.cssText
  for (const sheet of sheets) {
    const copy = sheet.cloneNode(true) as HTMLElement
    for (const e of copy.querySelectorAll('.rs-empty')) e.remove()
    for (const e of copy.querySelectorAll('[contenteditable]')) {
      e.removeAttribute('contenteditable')
      e.removeAttribute('data-hint')
      e.classList.remove('field')
    }
    target.append(copy)
  }
  return target.outerHTML
}
let last: ChromeState | undefined
let previous = ''
function refresh() {
  if (!last) return
  const state = { ...last, modal: !!document.querySelector('dialog[open],.busy') }
  const snapshot = JSON.stringify(state)
  if (previous === snapshot) return
  previous = snapshot
  void call('chrome', state)
}
new MutationObserver((records) => {
  if (
    records.some(
      (r) =>
        (r.type === 'attributes' && r.target instanceof HTMLDialogElement) ||
        [...r.addedNodes, ...r.removedNodes].some((n) => n instanceof Element && n.matches('dialog,.busy')),
    )
  )
    refresh()
}).observe(document.body, { attributes: true, attributeFilter: ['open'], childList: true, subtree: true })

const studio: Studio = {
  chrome: (state) => {
    last = state
    refresh()
  },
  init: async () => unpack(await call<WireInitial>('init')),
  setAppearance: (mode) => call('appearance', { mode }),
  onAppearance: appearances.on,
  onCommand: commands.on,
  onBeforeHide: (fn) => {
    flush = fn
    return () => {
      flush = undefined
    }
  },
  save: (db) => call('save', { json: JSON.stringify(db) }),
  photo: () => call('photo'),
  importResume: async (file) => {
    let attachment = {}
    if (file) {
      const legacy = /\.json$/i.test(file.name)
      if (!legacy && !/\.resume$/i.test(file.name)) throw Error('仅支持 .resume 或旧版 resume.json。')
      if (file.size > (legacy ? 8 * 1024 ** 2 : 250 * 1024 ** 2 + 69)) throw Error('文件过大，无法导入。')
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).split(',')[1])
        reader.onerror = () => reject(Error('无法读取拖入的文件。'))
        reader.readAsDataURL(file)
      })
      attachment = { legacy, base64 }
    }
    const result = await call<{
      json: string
      photos: Initial['photos']
      photo?: { id: string; data: string }
    } | null>('import', attachment)
    if (!result) return null
    const resume: Resume = JSON.parse(result.json).resumes[0]
    if (result.photo) {
      resume.doc.profile.photo = result.photo.id
      result.photos[result.photo.id] = result.photo.data
    }
    return { resume, photos: result.photos }
  },
  document: (r) => call('document', { json: JSON.stringify(r), title: r.title }),
  backup: () => call('backup'),
  restore: async () => {
    const result = await call<WireInitial | null>('restore')
    return result && unpack(result)
  },
  folder: (kind) => call('folder', { kind }),
  print: (spec) => call('print', { ...spec, content: printContent() }),
  copyPDF: (id, title) => call('copyPDF', { id, title }),
}
window.studio = studio
document.documentElement.dataset.native = ''
