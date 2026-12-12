import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { Command, Studio, Appearance } from '../src/api'
const call = (type: string, ...params: unknown[]) => ipcRenderer.invoke(type, ...params)
const studio: Studio = {
  init: () => call('init'),
  setAppearance: (mode) => call('appearance', mode),
  onAppearance: (fn) => {
    const listener = (_: unknown, state: Appearance) => fn(state)
    ipcRenderer.on('appearance', listener)
    return () => ipcRenderer.off('appearance', listener)
  },
  save: (data) => call('save', data),
  saveNow: (data) => ipcRenderer.sendSync('saveNow', data),
  onBeforeHide: (save) => {
    const listener = async (_: unknown, request: number) => {
      if (await save()) ipcRenderer.send('hideSavedWindow', request)
    }
    ipcRenderer.on('prepareToHide', listener)
    return () => ipcRenderer.off('prepareToHide', listener)
  },
  onCommand: (fn) => {
    const listener = (_: unknown, type: Command) => fn(type)
    ipcRenderer.on('command', listener)
    return () => ipcRenderer.off('command', listener)
  },
  importResume: (file) =>
    file ? call('importResume', webUtils.getPathForFile(file)) : call('importResume'),
  document: (r) => call('document', r),
  photo: () => call('photo'),
  backup: () => call('backup'),
  restore: () => call('restore'),
  folder: (k) => call('folder', k),
  print: (spec) => call('print', spec),
  copyPDF: (hash, name) => call('copyPDF', hash, name),
}
contextBridge.exposeInMainWorld('studio', studio)
