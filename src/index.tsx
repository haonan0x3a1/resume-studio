import { createRoot } from 'react-dom/client'
import { App } from './App'
import './base.css'
import './home.css'
import './editor.css'
import './paper.css'

document.addEventListener('dragover', (e) => {
  if (e.dataTransfer?.types.includes('Files')) e.preventDefault()
})
document.addEventListener('drop', (e) => e.preventDefault())
document.addEventListener('click', (e) => {
  if ((e.target as Element).closest('a')) e.preventDefault()
})
createRoot(document.getElementById('root')!).render(<App />)
