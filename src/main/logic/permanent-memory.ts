import type { IpcMain, App } from 'electron'
import { electronRuntime } from '../electron-runtime'
import { MemoryStore } from './memory-store'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

/** Ricordi attivi del solo profilo principale, senza contaminare progetti o chat dedicate. */
export function defaultScopeMemories(
  store: Pick<MemoryStore, 'list'>,
  query = ''
) {
  const needle = String(query || '').trim().toLocaleLowerCase('it')
  return store
    .list({ userId: 'default' })
    .filter((x) => !x.projectId && !x.chatId)
    .filter((x) => !needle || x.fact.toLocaleLowerCase('it').includes(needle))
}

export default function registerPermanentMemory({
  ipcMain,
  app,
  embed,
  review,
  onDelete
}: {
  ipcMain: Pick<IpcMain, 'handle'>
  app: App
  embed?: import('./memory-store').Embed
  review?: import('./memory-store').Review
  onDelete?: (id: string, fact?: string) => void
}) {
  const safeStorage = electronRuntime()?.safeStorage
  if (!safeStorage) throw Error('Protezione della memoria di Windows non disponibile.')
  const store = new MemoryStore(
    app.getPath('userData') + '/Memory/saved-user-memory.json',
    Date.now,
    embed,
    safeStorage,
    review
  )
  ipcMain.handle('save-core-memory', async (_event, input: string | Record<string, unknown>) => {
    try {
      await store.remember(typeof input === 'string' ? { fact: input, kind: 'long' } : (input as any))
      return true
    } catch (e) {
      throw e
    }
  })
  ipcMain.handle('search-core-memory', async (_event, filter) =>
    store.list(filter || {}).map((x) => ({ ...x, timestamp: x.updatedAt }))
  )
  ipcMain.handle('memory-archive', (_event, filter) => store.list(filter || {}, true))
  ipcMain.handle('memory-update', (_event, id, patch) => store.update(String(id), patch || {}))
  ipcMain.handle('memory-delete', (_event, id) => {
    const key = String(id)
    const item = [...store.list(), ...store.list({}, true)].find((x) => x.id === key)
    const removed = store.delete(key)
    if (removed) {
      try {
        onDelete?.(key, item?.fact)
      } catch {}
    }
    return removed
  })
  ipcMain.handle('memory-search', (_event, query, filter) => store.hybrid(String(query || ''), filter || {}))
  ipcMain.handle('memory-export', (_event, filter) => {
    const data = store.export(filter || {})
    const ids = new Set(data.items.map((x) => x.userId))
    return { ...data, users: users().filter((x) => ids.has(x.id) || x.id === 'default') }
  })
  ipcMain.handle('memory-import', (_event, payload) => {
    const result = store.import(payload)
    if (Array.isArray(payload?.users)) {
      const current = users(),
        known = new Set(current.map((x) => x.id))
      const incoming = payload.users
        .filter((x) => x && typeof x.id === 'string' && typeof x.name === 'string' && !known.has(x.id))
        .slice(0, 100)
        .map((x) => ({
          id: x.id.slice(0, 80),
          name: x.name.slice(0, 80),
          createdAt: String(x.createdAt || new Date().toISOString())
        }))
      if (incoming.length) saveUsers([...current, ...incoming])
    }
    return result
  })
  const usersFile = path.join(app.getPath('userData'), 'Memory', 'users.json')
  const users = () => {
    let x = []
    try {
      x = JSON.parse(fs.readFileSync(usersFile, 'utf8'))
    } catch {}
    const list = Array.isArray(x) ? x : []
    return [
      { id: 'default', name: 'Utente principale', createdAt: new Date(0).toISOString() },
      ...list.filter((v) => v?.id && v.id !== 'default')
    ]
  }
  const saveUsers = (xs) => {
    fs.mkdirSync(path.dirname(usersFile), { recursive: true })
    fs.writeFileSync(usersFile + '.tmp', JSON.stringify(xs, null, 2))
    fs.renameSync(usersFile + '.tmp', usersFile)
    return xs
  }
  ipcMain.handle('memory-users', () => users())
  ipcMain.handle('memory-user-save', (_event, input) => {
    const name = String(input?.name || '')
      .trim()
      .slice(0, 80)
    if (!name) throw Error('Nome utente richiesto.')
    const xs = users()
    const id = String(input?.id || '')
    const old = xs.find((x) => x.id === id)
    if (old) {
      old.name = name
      return saveUsers(xs).find((x) => x.id === id)
    }
    const item = { id: randomUUID(), name, createdAt: new Date().toISOString() }
    saveUsers([...xs, item])
    return item
  })
  ipcMain.handle('memory-user-delete', (_event, userId) => {
    const id = String(userId)
    if (id === 'default') throw Error('L’utente principale non si può eliminare.')
    store.deleteUser(id)
    saveUsers(users().filter((x) => x.id !== id))
    return true
  })
  return store
}
