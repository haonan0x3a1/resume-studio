import type { DB, Resume } from './model'
export const appearanceOptions = { system: '跟随系统', light: '浅色', dark: '深色' } as const
export type AppearanceMode = keyof typeof appearanceOptions
export type Appearance = {
  mode: AppearanceMode
  effective: 'light' | 'dark'
  contrast: boolean
  vibrancy: boolean
}
export type Command =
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
  saveNow: (db: DB) => string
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
