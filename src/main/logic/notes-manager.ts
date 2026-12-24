// Adapted from IRIS AI v1.2.3 under MIT. Isolated Markdown store.
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { electronRuntime } from '../electron-runtime'
export default function registerNotesHandlers(ipcMain) {
  const app = electronRuntime()?.app
  if (!app?.getPath) throw Error('Archivio note non disponibile fuori da Electron.')
  const dir = path.join(app.getPath('userData'), 'Notes')
  fs.mkdirSync(dir, { recursive: true })
  function note(id: string) {
    if (!/^[a-f0-9-]{36}\.md$/.test(id)) throw Error('Nota non valida')
    const p = path.join(dir, id)
    if (fs.existsSync(p) && !fs.lstatSync(p).isFile()) throw Error('Percorso non valido')
    return p
  }
  function saveNote({ filename = undefined, title, content }) {
    const id = filename || randomUUID() + '.md'
    const out = note(id)
    if (filename && !fs.existsSync(out)) throw Error('Nota non trovata')
    const h = String(title || 'Senza titolo')
      .replace(/[\n\r]+/g, ' ')
      .slice(0, 120)
    const body = String(content || '')
    if (body.length > 100000) throw Error('Nota troppo lunga.')
    const temp = out + '.' + randomUUID() + '.tmp'
    fs.writeFileSync(temp, '# ' + h + '\n\n' + body, { flag: 'wx' })
    fs.renameSync(temp, out)
    return { success: true, filename: id }
  }
  ipcMain.handle('save-note', (_, draft) => saveNote(draft))
  ipcMain.handle('get-notes', () =>
    fs
      .readdirSync(dir)
      .filter((id) => /^[a-f0-9-]{36}\.md$/.test(id))
      .flatMap((filename) => {
        try {
          const p = note(filename),
            s = fs.statSync(p)
          if (s.size > 440000) return []
          const [title, ...body] = fs.readFileSync(p, 'utf8').split('\n\n')
          return [
            { title: title.replace(/^# /, ''), content: body.join('\n\n'), filename, createdAt: s.mtimeMs }
          ]
        } catch {
          return []
        }
      })
      .sort((a, b) => b.createdAt - a.createdAt)
  )
  ipcMain.handle('delete-note', async (_, id) => {
    const shell = electronRuntime()?.shell
    if (!shell?.trashItem) throw Error('Cestino di Windows non disponibile.')
    await shell.trashItem(note(id))
    return true
  })
  return saveNote
}
