// Public IRIS 1.2.3 memory bridge. Same channel and parts[] format.
// Superficie esposta da preload.cjs. I canali restano filtrati nel preload.
type Invoke = Electron.IpcRenderer['invoke']
declare global {
  interface Window {
    electron: { ipcRenderer: { invoke: Invoke } }
    iris: {
      invoke: Invoke
      subscribe(listener: (message: { type:string; [key:string]:any }) => unknown): () => void
      control(action: 'min' | 'max' | 'close'): void
      frame(pcm: ArrayBuffer): void
    }
  }
}
const invoke: Invoke = (channel, ...args) => window.electron.ipcRenderer.invoke(channel, ...args)
export async function saveMessage(role, text, source = '') {
  if (
    text &&
    !(await invoke('add-message', { role: role === 'iris' ? 'model' : role, source, parts: [{ text }] }))
  )
    throw Error('Problema nel salvare la conversazione.')
}
export const getHistory = () => invoke('get-history')
export const saveCoreMemory = (fact) => invoke('save-core-memory', fact)
export const retrieveCoreMemory = () => invoke('search-core-memory')
