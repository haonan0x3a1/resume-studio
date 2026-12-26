import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AlertCircle, Check, LoaderCircle, X } from 'lucide-react'
import { StudioContext, type Tab, type Workspace } from './context'
import { Modal, Prompt, Mark, Icon, type PromptData } from './ui'
import { Editor } from './Editor'
import { Home, Settings } from './Home'
import { NewResume, ExperienceDialog, VersionDialog } from './Collections'
import {
  makeResume,
  nextName,
  type Resume,
  type DB,
  type Experience,
  type Style,
  type Version,
} from './model'
import type { Appearance, AppearanceMode, Initial } from './api'

function errorText(e: unknown) {
  const text = e instanceof Error ? e.message : String(e)
  return text.replace(/^Error invoking remote method '[^']+': (Error: )?/, '').slice(0, 320)
}
function StartError({ message, retry }: { message: string; retry: () => void }) {
  const [failure, setFailure] = useState('')
  async function recover() {
    try {
      if (await window.studio.restore()) retry()
    } catch (e) {
      setFailure(errorText(e))
    }
  }
  return (
    <div className="start-failed">
      <Mark size={60} />
      <h2>资料库未能打开</h2>
      <p>{failure || message}</p>
      <div className="row">
        <button className="btn" onClick={() => window.studio.folder('backups')}>
          打开备份目录
        </button>
        <button className="btn" onClick={retry}>
          重试
        </button>
        <button className="btn primary" onClick={recover}>
          从备份恢复
        </button>
      </div>
    </div>
  )
}
export function App() {
  const [initial, init] = useState<Initial>()
  const [fatal, setFatal] = useState('')
  const [db, render] = useState<DB>()
  const [state, setState] = useState('已保存')
  const [toast, showToast] = useState<{ msg: string; error: boolean }>()
  const [tab, setTab] = useState<Tab>('all')
  const [id, setID] = useState('')
  const [key, reset] = useState(0)
  const [createDialog, setCreate] = useState<{ style?: Style }>()
  const [exp, setExp] = useState<{ entry?: Experience }>()
  const [version, inspect] = useState<Version>()
  const [dialog, setDialog] = useState<PromptData>()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const working = useRef(false)
  const latest = useRef<DB | null>(null)
  const written = useRef<DB | null>(null)
  const timer = useRef<number>(0)
  const toastTimer = useRef<number>(0)
  const active = db?.resumes.find((r) => r.id === id)
  function notify(msg: string, error = false) {
    clearTimeout(toastTimer.current)
    showToast({ msg, error })
    toastTimer.current = window.setTimeout(() => showToast(undefined), error ? 9500 : 2800)
  }
  async function run<T>(fn: () => Promise<T>) {
    if (working.current) return
    working.current = true
    setBusy(true)
    try {
      return await fn()
    } catch (e) {
      notify(errorText(e), true)
    } finally {
      working.current = false
      setBusy(false)
    }
  }
  function home(page: Tab = 'all') {
    setSettingsOpen(false)
    setID('')
    setTab(page)
    inspect(undefined)
    setCreate(undefined)
    setExp(undefined)
  }
  function settings() {
    if (active) setSettingsOpen(true)
    else home('settings')
  }
  function syncAppearance(appearance: Appearance) {
    init((prev) => prev && { ...prev, appearance })
  }
  async function setAppearance(mode: AppearanceMode) {
    try {
      await window.studio.setAppearance(mode)
    } catch (e) {
      notify('外观未保存。' + errorText(e), true)
    }
  }
  useLayoutEffect(() => {
    if (!initial) return
    const { effective, contrast, vibrancy } = initial.appearance
    const root = document.documentElement
    root.dataset.appearance = effective
    root.toggleAttribute('data-contrast', contrast)
    root.toggleAttribute('data-vibrancy', vibrancy)
  }, [initial?.appearance])
  useEffect(() => window.studio.onAppearance(syncAppearance), [])
  function load(s: Initial) {
    clearTimeout(timer.current)
    latest.current = written.current = s.db
    render(s.db)
    init(s)
    setFatal('')
    setState('已保存')
    home()
    if (s.warning) notify(s.warning, true)
  }
  function start() {
    window.studio
      .init()
      .then(load)
      .catch((e) => setFatal(errorText(e)))
  }
  useEffect(() => {
    // A retained macOS window never fires beforeunload on an ordinary close.
    const offHide = window.studio.onBeforeHide(async () => {
      try {
        await save()
        return latest.current === written.current
      } catch (e) {
        notify(errorText(e), true)
        return false
      }
    })
    start()
    function flush(e: BeforeUnloadEvent) {
      if (!window.studio.saveNow || !latest.current || written.current === latest.current) return
      clearTimeout(timer.current)
      const problem = window.studio.saveNow(latest.current)
      if (problem) {
        e.preventDefault()
        e.returnValue = true
        setState('保存失败')
        notify('未能保存，请先检查存储空间。' + problem, true)
      } else written.current = latest.current
    }
    window.addEventListener('beforeunload', flush)
    return () => {
      offHide()
      window.removeEventListener('beforeunload', flush)
    }
  }, [])
  // One editor owns mutations. The desktop host commits local writes in order.
  async function save() {
    clearTimeout(timer.current)
    const data = latest.current
    if (!data || written.current === data) return
    try {
      const warning = await window.studio.save(data)
      if (data === latest.current) {
        written.current = data
        setState('已保存')
        if (warning) notify(warning, true)
      }
    } catch (e) {
      setState('保存失败')
      throw new Error('保存失败，请勿退出。' + errorText(e))
    }
  }
  function update(f: (data: DB) => DB) {
    const next = f(latest.current!)
    latest.current = next
    render(next)
    setState('保存中')
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => save().catch((e) => notify(errorText(e), true)), 260)
  }
  function open(r: Resume) {
    setSettingsOpen(false)
    setID(r.id)
    inspect(undefined)
    reset((n) => n + 1)
  }
  function add(r: Resume) {
    update((d) => ({ ...d, resumes: [r, ...d.resumes] }))
    open(r)
  }
  function change(r: Resume, partial: Partial<Resume>) {
    update((d) => ({ ...d, resumes: d.resumes.map((a) => (a.id === r.id ? { ...a, ...partial } : a)) }))
  }
  function ask(p: Omit<PromptData, 'resolve'>) {
    return new Promise<string | null>((resolve) =>
      setDialog({
        ...p,
        resolve: (s) => {
          setDialog(undefined)
          resolve(s)
        },
      }),
    )
  }
  function addPhotos(p: Record<string, string>) {
    init((prev) => prev && { ...prev, photos: { ...prev.photos, ...p } })
  }
  function importOne(file?: File) {
    void run(async () => {
      const result = await window.studio.importResume(file)
      if (!result) return
      addPhotos(result.photos)
      add({ ...result.resume, title: nextName(latest.current!.resumes, result.resume.title) })
      await save()
      notify('已导入独立副本')
    })
  }
  useEffect(() =>
    window.studio.onCommand((c) => {
      if (working.current || typeof c !== 'string') return
      if (document.querySelector('dialog[open]')) {
        if (!active && (c === 'redo' || c === 'undo')) document.execCommand(c)
        return
      }
      if (c === 'new') setCreate({})
      if (c === 'home') home()
      if (c === 'settings') settings()
      if (c === 'save')
        void run(async () => {
          await save()
          notify('已保存到本机')
        })
      if (c === 'choose') importOne()
      if (!active) {
        if (c.startsWith('tab:')) home(c.slice(4) as Tab)
        if (c === 'search') {
          home()
          requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.resume-search')?.focus())
        }
        if (c === 'undo' || c === 'redo') document.execCommand(c)
      }
    }),
  )
  if (fatal) return <StartError message={fatal} retry={start} />
  if (!initial || !db)
    return (
      <div className="start-failed">
        <Mark size={60} />
      </div>
    )
  const ctx: Workspace = {
    db,
    appearance: initial.appearance,
    setAppearance,
    settings,
    active,
    photos: initial.photos,
    folder: initial.folder,
    version: initial.version,
    update,
    ask,
    notify,
    run,
    save,
    home,
    open,
    saveState: state,
    newDoc: (style) => setCreate({ style }),
    create: (title, d) => add(makeResume(title, d)),
    importOne: () => importOne(),
    dropFile: importOne,
    editExperience: (entry) => setExp({ entry }),
    inspect,
    change,
    photo: () =>
      run(async () => {
        const result = await window.studio.photo()
        if (result) {
          addPhotos({ [result.id]: result.data })
          return result.id
        }
      }),
    rename: async (r) => {
      const title = await ask({ title: '重命名简历', value: r.title, cta: '重命名' })
      if (title && title !== r.title) change(r, { title, updated: Date.now() })
    },
    restore: () =>
      run(async () => {
        await save()
        const restored = await window.studio.restore()
        if (restored) {
          load(restored)
          notify('资料库已恢复')
        }
      }),
  }
  const notification = toast && (
    <div className={'toast ' + (toast.error ? 'error' : '')} role="status">
      {toast.error ? <AlertCircle /> : <Check />}
      <span>{toast.msg}</span>
      <Icon title="关闭提示" onClick={() => showToast(undefined)}>
        <X />
      </Icon>
    </div>
  )
  return (
    <StudioContext.Provider value={ctx}>
      {active ? <Editor resume={active} key={key} /> : <Home tab={tab} />}
      {createDialog && <NewResume initial={createDialog.style} close={() => setCreate(undefined)} />}
      {exp && <ExperienceDialog initial={exp.entry} close={() => setExp(undefined)} />}
      {version && <VersionDialog v={version} close={() => inspect(undefined)} />}
      {dialog && <Prompt {...dialog} />}
      {settingsOpen ? (
        <Modal title="设置" close={() => setSettingsOpen(false)} wide>
          <div className="scroller">
            <Settings />
          </div>
          {notification}
        </Modal>
      ) : (
        notification
      )}
      {busy && (
        <div className="busy">
          <LoaderCircle />
        </div>
      )}
    </StudioContext.Provider>
  )
}
