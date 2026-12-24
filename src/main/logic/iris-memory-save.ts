import fs from 'fs'
import path from 'path'
import { IpcMain, App } from 'electron'

export default function registerIpcHandlers({
  ipcMain,
  app
}: {
  ipcMain: Pick<IpcMain, 'handle' | 'removeHandler'>
  app: App
}) {
  const CHAT_DIR = path.resolve(app.getPath('userData'), 'Chat')
  const FILE_PATH = path.join(CHAT_DIR, 'iris_memory.json')

  ipcMain.removeHandler('add-message')
  ipcMain.removeHandler('get-history')

  ipcMain.handle('add-message', async (_event, msg) => {
    try {
      if(!['model','user'].includes(msg?.role) || typeof msg.parts?.[0]?.text!=='string' || msg.parts[0].text.length>64000)
        throw Error('Messaggio non valido.')
      if (!fs.existsSync(CHAT_DIR)) fs.mkdirSync(CHAT_DIR, { recursive: true })

      let history: { role: string; content: string; timestamp: string }[] = []
      if (fs.existsSync(FILE_PATH)) {
        const data = fs.readFileSync(FILE_PATH, 'utf-8')
        history = data ? JSON.parse(data) : []
      }

      const newEntry: {
        role: string
        content: string
        timestamp: string
        source?: string
      } = {
        ...(msg.role === 'model' && msg.source ? { source: String(msg.source).slice(0, 900) } : {}),
        role: msg.role,
        content: msg.parts[0].text,
        timestamp: new Date().toISOString()
      }
      history.push(newEntry)

      if (history.length > 20) history = history.slice(-20)

      fs.writeFileSync(FILE_PATH + '.tmp', JSON.stringify(history, null, 2))
      fs.renameSync(FILE_PATH + '.tmp', FILE_PATH)
      return true
    } catch (err) {
      throw Error('Salvataggio della cronologia non riuscito.')
    }
  })

  ipcMain.handle('get-history', async () => {
    try {
      if (fs.existsSync(FILE_PATH)) {
        const data = fs.readFileSync(FILE_PATH, 'utf-8')
        const raw = JSON.parse(data)
        return raw.map((m: any) => ({
          role: m.role === 'iris' ? 'model' : m.role,
          source: typeof m.source === 'string' ? m.source : '',
          parts: [{ text: m.content }]
        }))
      }
    } catch (err) {throw Error('Cronologia illeggibile. Nessun dato modificato.')}
    return []
  })
}
