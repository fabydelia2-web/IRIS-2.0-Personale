import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { bridge } from './os-nervous-system'

export function readClipboard() {
  return clipboardText(require('electron').clipboard.readText())
}

export function clipboardText(raw: any): string {
  return typeof raw === 'string' ? raw : typeof raw?.text === 'string' ? raw.text : ''
}

export async function liveContext(clipboard: unknown, signal: AbortSignal, previous = 0, gpuSnapshot?: object) {
  // Use the resident GPU sample instead of launching nvidia-smi on every chat turn.
  const data = await bridge('stats', { live: true }, signal, 1500).catch((error) => {
    if (!signal.aborted) console.warn('Contesto finestre non disponibile', error)
    return { windows: [] }
  })
  const apps = data.windows.filter(
    (w) => w.pid !== process.pid && !['Program Manager', 'Windows Input Experience'].includes(w.title)
  )
  const active =
    apps.find((w) => w.active) || apps.find((w) => w.hwnd === previous) || apps.find((w) => !w.minimized)
  return {
    ...data,
    ...gpuSnapshot,
    windows: apps.slice(0, 30),
    active,
    clipboard: clipboardText(clipboard).slice(0, 3000)
  }
}
function nextTime(a: any, now: number) {
  if (!a.time) return now + a.seconds * 1000
  const d = new Date(now)
  const [h, m] = a.time.split(':').map(Number)
  d.setHours(h, m, 0, 0)
  if (+d <= now) d.setDate(d.getDate() + 1)
  return +d
}
export class Watchers {
  rules: any[] = []
  private state = new Map<string, any>()
  private controller = new AbortController()
  private timer: any
  private fileBusy = false
  private busy = false
  private net: any
  constructor(
    private file: string,
    private alert: Function,
    private power: Function,
    private invoke = bridge
  ) {
    if (fs.existsSync(file)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
        if (!Array.isArray(parsed)) throw Error('Formato watchers.json non valido')
        this.rules = parsed
      } catch {
        this.unreadable = true
      }
    }
  }
  private unreadable = false
  private save() {
    fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.rules, null, 2))
    fs.renameSync(this.file + '.tmp', this.file)
  }
  manage(a: any) {
    if (this.unreadable) throw Error('watchers.json illeggibile. File originale conservato.')
    if (a.action === 'list') return this.rules.map(({ baseline, ...rule }) => ({ ...rule }))
    if (a.action === 'delete') {
      if (!this.rules.some((r) => r.id === a.id)) throw Error('Regola assente')
      this.rules = this.rules.filter((r) => r.id !== a.id)
      this.state.delete(a.id)
      this.save()
      return { deleted: a.id }
    }
    if (a.action !== 'add' || !a.kind || this.rules.length >= 100)
      throw Error('Regola non valida o limite raggiunto')
    const r = { effect: 'notify', ...a, id: randomUUID() }
    if (r.kind === 'file') {
      if (!path.isAbsolute(r.folder || '') || !fs.statSync(r.folder).isDirectory() || !r.extensions)
        throw Error('Indica cartella ed estensioni')
      if (
        r.destination &&
        (!path.isAbsolute(r.destination) ||
          path.resolve(r.folder).toLowerCase() === path.resolve(r.destination).toLowerCase())
      )
        throw Error('Destinazione non valida')
      r.baseline = fs.readdirSync(r.folder)
    } else if (r.kind === 'process' && !r.process) throw Error('Indica processo')
    else if (r.kind === 'resource' && (!r.metric || r.threshold == null))
      throw Error('Indica metrica e soglia')
    else if (r.kind === 'schedule') {
      if (r.time ? !/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time) : !r.seconds)
        throw Error('Indica HH:mm o secondi')
      r.next = nextTime(r, Date.now())
    }
    this.rules.push(r)
    try {
      this.save()
    } catch (e) {
      this.rules.pop()
      throw e
    }
    const { baseline, ...summary } = r
    return summary
  }
  async cancelPower() {
    const pending = this.rules.filter((r) => r.kind === 'schedule' && r.once && r.effect !== 'notify')
    for (const r of pending) this.manage({ action: 'delete', id: r.id })
    try {
      return await this.invoke('os_power', { action: 'cancel' })
    } catch (e) {
      if (!pending.length) throw e
      return { cancelled: pending.length }
    }
  }
  private pulse?: ReturnType<typeof setInterval>
  private sampling = false
  private drives?: Set<string>
  private alarms = new Set<string>()
  async heartbeat() {
    if (this.sampling || this.controller.signal.aborted) return
    this.sampling = true
    try {
      const data = await this.invoke('stats', {heartbeat:true, gpu:true}, this.controller.signal, 9000)
      if (this.controller.signal.aborted) return
      const alerts = new Set<string>()
      if (data.ram > 92) alerts.add('RAM oltre il 92%')
      if (/RTX 5070/i.test(data.gpu)) {
        if (data.temperature > 83) alerts.add('RTX 5070 oltre 83 °C')
        if (data.total > 0 && data.vram / data.total > .95) alerts.add('VRAM RTX 5070 oltre il 95%')
      }
      for (const p of data.hung || []) alerts.add(p.process + ' non risponde (PID ' + p.pid + ')')
      const news = [...alerts].filter(x => !this.alarms.has(x))
      this.alarms = alerts
      const drives = new Set<string>(data.drives || [])
      for (const d of drives) if (this.drives && !this.drives.has(d)) news.push('Unità inserita ' + d)
      this.drives = drives
      if (news.length) this.alert(news.join(' · '), true)
    } finally { this.sampling = false }
  }
  start(canSample = () => true, immediate = true) {
    if (this.pulse || this.controller.signal.aborted) return
    const beat = () => canSample() && this.heartbeat().catch((e) => this.warn(e))
    this.pulse = setInterval(beat, 60000)
    if (immediate) beat()
    if (this.unreadable) {
      this.alert('watchers.json illeggibile. Regole sospese, file originale conservato.')
      return
    }
    const poll = () => {
      if (!this.rules.length) return
      if (!this.busy) {
        this.busy = true
        this.tick()
          .catch((e) => this.warn(e))
          .finally(() => (this.busy = false))
      }
      if (!this.fileBusy && this.rules.some((r) => r.kind === 'file')) {
        this.fileBusy = true
        this.scan()
          .catch((e) => this.warn(e))
          .finally(() => (this.fileBusy = false))
      }
    }
    this.timer = setInterval(poll, 1000)
    poll()
  }
  stop() {
    clearInterval(this.pulse)
    clearInterval(this.timer)
    this.controller.abort()
  }
  private lastWarning = 0
  private warn(e: any) {
    if (!this.controller.signal.aborted && Date.now() - this.lastWarning > 60000) {
      this.lastWarning = Date.now()
      this.alert(String(e.message).slice(0, 200))
    }
  }
  private async fire(r: any, detail = '') {
    if (!this.rules.includes(r) || this.controller.signal.aborted) return
    if (r.once) this.manage({ action: 'delete', id: r.id })
    this.alert((r.message || 'Regola IRIS · ' + (r.process || r.metric || r.kind)) + ' ' + detail)
    if (r.effect !== 'notify') await this.power(r.effect)
  }
  async tick(now = Date.now()) {
    const monitored = this.rules.filter((r) => ['process', 'network', 'resource'].includes(r.kind))
    const data = monitored.length
      ? await this.invoke(
          'stats',
          {
            processes: monitored.some((r) => r.process),
            gpu: monitored.some((r) => r.kind === 'resource')
          },
          this.controller.signal
        ).catch((e) => {
          this.warn(e)
          return null
        })
      : {}
    if (this.controller.signal.aborted) return
    const rate =
      data && this.net && data.time > this.net.time
        ? (data.received - this.net.received) / (data.time - this.net.time)
        : undefined
    this.net = data
    for (const r of [...this.rules]) {
      if (
        !this.rules.includes(r) ||
        r.kind === 'file' ||
        ((!data || !monitored.includes(r)) && r.kind !== 'schedule')
      )
        continue
      const s = this.state.get(r.id) || {}
      this.state.set(r.id, s)
      let hit = false
      if (r.kind === 'schedule' && now >= r.next) {
        r.next = nextTime(r, now)
        if (!r.once) this.save()
        hit = true
      } else if (r.kind === 'resource' && data[r.metric] != null) {
        const high = data[r.metric] >= r.threshold
        hit = high && !s.high
        s.high = high
      } else if (r.kind === 'process') {
        const running = data.processes?.some((p) => p?.toLowerCase() === r.process.toLowerCase())
        hit = s.running && !running
        s.running = running
      } else if (r.kind === 'network' && rate != null) {
        if (rate > (r.threshold ?? 65536)) {
          s.active = true
          s.last = now
        } else if (s.active && now - s.last >= (r.seconds || 30) * 1000) {
          hit = true
          s.active = false
        }
      }
      if (hit) await this.fire(r, r.metric ? String(data[r.metric]) : '')
    }
  }
  async scan() {
    const rules = this.rules.filter((r) => r.kind === 'file')
    const folders = [...new Set(rules.map((r) => r.folder))]
    const pendingChanges = rules.some((r) => this.state.get(r.id)?.size)
    const files = await this.invoke(
      'files',
      { folders, pending: pendingChanges },
      this.controller.signal,
      20000
    )
    for (const r of rules) {
      if (this.controller.signal.aborted) return
      const entries = files[r.folder]
      if (!entries || !this.rules.includes(r)) continue
      const exts = r.extensions
        .toLowerCase()
        .split(/[,;\s]+/)
        .map((x) => x.replace(/^\./, ''))
      const seen = new Set<string>(r.baseline)
      const pending = this.state.get(r.id) || new Map()
      this.state.set(r.id, pending)
      for (const name of pending.keys()) if (!Object.hasOwn(entries, name)) pending.delete(name)
      for (const name of seen) if (!Object.hasOwn(entries, name)) seen.delete(name)
      for (const [name, stamp] of Object.entries(entries)) {
        if (!this.rules.includes(r) || this.controller.signal.aborted) break
        if (seen.has(name) || !exts.includes(path.extname(name).slice(1).toLowerCase())) continue
        if (pending.get(name) !== stamp) {
          pending.set(name, stamp)
          continue
        }
        const src = path.join(r.folder, name)
        try {
          if (r.destination) {
            await fs.promises.mkdir(r.destination, { recursive: true })
            const dest = path.join(r.destination, name)
            const before = await fs.promises.lstat(src)
            if (!before.isFile() || before.isSymbolicLink()) continue
            await fs.promises.copyFile(src, dest, fs.constants.COPYFILE_EXCL)
            const after = await fs.promises.lstat(src)
            if (before.size !== after.size || before.mtimeMs !== after.mtimeMs || before.ino !== after.ino)
              throw Error('File modificato durante la copia, originale conservato')
            if (!this.rules.includes(r) || this.controller.signal.aborted) break
            await fs.promises.unlink(src)
          }
          seen.add(name)
          pending.delete(name)
          await this.fire(r, name)
        } catch (e) {
          this.warn(e)
        }
      }
      if (this.controller.signal.aborted) return
      if (JSON.stringify(r.baseline) !== JSON.stringify([...seen])) {
        r.baseline = [...seen]
        this.save()
      }
    }
  }
}
