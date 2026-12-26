import type { DB, Resume } from './model'
import type { Tab } from './context'
export const appearanceOptions = { system: '跟随系统', light: '浅色', dark: '深色' } as const
export type AppearanceMode = keyof typeof appearanceOptions
export type Appearance = {
  mode: AppearanceMode
  effective: 'light' | 'dark'
  contrast: boolean
  vibrancy: boolean
}
export type StructureRow = {
  kind: 'profile' | 'section' | 'entry' | 'add' | 'new'
  sid: string
  iid?: string
  title: string
  active?: boolean
  hidden?: boolean
  count?: number
}
export type StructureAction = {
  method: 'jump' | 'add' | 'toggle' | 'move' | 'section' | 'library'
  sid: string
  iid?: string
  to?: string
}
export type Command =
  | StructureAction
  | 'new'
  | 'home'
  | 'save'
  | 'export'
  | 'version'
  | 'choose'
  | 'undo'
  | 'redo'
  | 'settings'
  | 'preview'
  | 'fitPage'
  | 'fitWidth'
  | 'toggleOutline'
  | 'toggleInspector'
  | 'search'
  | 'history'
  | 'rename'
  | 'document'
  | 'zoomIn'
  | 'zoomOut'
  | 'undoDocument'
  | 'redoDocument'
  | `zoom:${number}`
  | `tab:${Tab}`

export type ChromeState =
  | { screen: 'home'; tab: Tab; count: number }
  | {
      screen: 'editor'
      title: string
      saved: string
      zoom: number
      scale: number | 'width' | 'page'
      undo: boolean
      redo: boolean
      preview: boolean
      blocked: boolean
      outline: StructureRow[] | null
    }
export type Initial = {
  appearance: Appearance
  db: DB
  photos: Record<string, string>
  warning: string
  folder: string
  version: string
}
export type PrintSpec = { height: number; pages: number; title: string }
export type Studio = {
  init: () => Promise<Initial>
  setAppearance: (mode: AppearanceMode) => Promise<void>
  onAppearance: (callback: (state: Appearance) => void) => () => void
  save: (db: DB) => Promise<string>
  chrome?: (state: ChromeState) => void
  saveNow?: (db: DB) => string
  onBeforeHide: (save: () => Promise<boolean>) => () => void
  onCommand: (callback: (cmd: Command) => void) => () => void
  importResume: (droppedFile?: File) => Promise<{ resume: Resume; photos: Record<string, string> } | null>
  document: (r: Resume) => Promise<boolean>
  photo: () => Promise<{ id: string; data: string } | null>
  backup: () => Promise<boolean>
  restore: () => Promise<Initial | null>
  folder: (kind: 'root' | 'backups') => Promise<void>
  print: (spec: PrintSpec) => Promise<{ id: string; name: string } | null>
  copyPDF: (hash: string, title: string) => Promise<boolean>
}
declare global {
  interface Window {
    studio: Studio
  }
}
