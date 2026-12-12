import { contextBridge, ipcRenderer } from 'electron'
import type { Command, Studio } from '../src/api'
const call = (type: string, ...params: unknown[]) => ipcRenderer.invoke(type, ...params)
const studio: Studio = {
  init: () => call('init'),
  save: (data) => call('save', data),
  saveNow: (data) => ipcRenderer.sendSync('saveNow', data),
  onCommand: (fn) => {
    const listener = (_: unknown, type: Command) => fn(type)
    ipcRenderer.on('command', listener)
    return () => ipcRenderer.off('command', listener)
  },
  importResume: () => call('importResume'),
  document: (r) => call('document', r),
  photo: () => call('photo'),
  backup: () => call('backup'),
  restore: () => call('restore'),
  folder: (k) => call('folder', k),
  print: (spec) => call('print', spec),
  copyPDF: (hash, name) => call('copyPDF', hash, name),
}
contextBridge.exposeInMainWorld('studio', studio)
