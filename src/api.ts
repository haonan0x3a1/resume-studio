import type { DB, Resume } from './model'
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
  | 'search'
export type Initial = {
  db: DB
  photos: Record<string, string>
  warning: string
  folder: string
  version: string
}
export type PrintSpec = { height: number; pages: number; title: string }
export type Studio = {
  init: () => Promise<Initial>
  save: (db: DB) => Promise<string>
  saveNow: (db: DB) => string
  onCommand: (callback: (cmd: Command) => void) => () => void
  importResume: () => Promise<{ resume: Resume; photos: Record<string, string> } | null>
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
