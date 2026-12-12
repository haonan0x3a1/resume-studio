import { createContext, useContext } from 'react'
import type { DB, Doc, Resume, Style, Experience, Version } from './model'
import type { Appearance, AppearanceMode } from './api'
import type { PromptData } from './ui'
export type Tab =
  | 'all'
  | 'favorites'
  | 'archive'
  | 'trash'
  | 'library'
  | 'templates'
  | 'history'
  | 'settings'
export type Workspace = {
  appearance: Appearance
  setAppearance: (mode: AppearanceMode) => Promise<void>
  settings: () => void
  db: DB
  photos: Record<string, string>
  folder: string
  version: string
  update: (f: (db: DB) => DB) => void
  photo: () => Promise<string | undefined>
  ask: (p: Omit<PromptData, 'resolve'>) => Promise<string | null>
  notify: (s: string, error?: boolean) => void
  active?: Resume
  saveState: string
  run: <T>(fn: () => Promise<T>) => Promise<T | undefined>
  save: () => Promise<void>
  home: (tab?: Tab) => void
  open: (r: Resume) => void
  newDoc: (style?: Style) => void
  create: (title: string, doc: Doc) => void
  importOne: () => void
  dropFile: (file: File) => void
  editExperience: (x?: Experience) => void
  inspect: (v: Version) => void
  rename: (r: Resume) => void
  change: (r: Resume, partial: Partial<Resume>) => void
  restore: () => void
}
export const StudioContext = createContext<Workspace | null>(null)
export const useStudio = () => useContext(StudioContext)!
