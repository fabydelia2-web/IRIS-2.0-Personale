// Build a self-contained Python runtime for the installed Windows app.
// The end user needs no system Python: python.exe and all runtime wheels live in resources/python.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { execFileSync } = require('node:child_process')
const yauzl = require('yauzl')

const PYTHON_VERSION = '3.11.9'
const EMBED_URL = `https://www.python.org/ftp/python/${PYTHON_VERSION}/python-${PYTHON_VERSION}-embed-amd64.zip`
const EMBED_SHA256 = '009d6bf7e3b2ddca3d784fa09f90fe54336d5b60f0e0f305c37f400bf83cfd3b'
const out = path.resolve(process.env.IRIS_PYTHON_RUNTIME_DIR || 'build/python-runtime')
const cache = path.resolve('build/cache')
const python = process.env.IRIS_PYTHON_BUILD || 'python'
const force = process.argv.includes('--force')

async function download(url, destination, limit = 40 * 1024 * 1024) {
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(120000) })
  if (!res.ok || !res.body) throw Error('Download runtime Python: HTTP ' + res.status)
  const chunks = []
  let size = 0
  for await (const chunk of res.body) {
    size += chunk.length
    if (size > limit) throw Error('Download runtime Python oltre il limite.')
    chunks.push(Buffer.from(chunk))
  }
  const bytes = Buffer.concat(chunks)
  const digest = crypto.createHash('sha256').update(bytes).digest('hex')
  if (digest !== EMBED_SHA256) throw Error('Hash Python incorporato non valido: ' + digest)
  fs.writeFileSync(destination, bytes)
}

function extractZip(zipPath, destination) {
  return new Promise((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true }, (error, zip) => {
      if (error || !zip) return reject(error || Error('ZIP Python non valido'))
      const root = path.resolve(destination)
      let total = 0
      const fail = (e) => {
        zip.close()
        reject(e)
      }
      zip.on('error', fail)
      zip.on('end', resolve)
      zip.on('entry', (entry) => {
        try {
          const mode = (entry.externalFileAttributes >>> 16) & 0xf000
          total += entry.uncompressedSize
          if (
            mode === 0xa000 ||
            /^[/\\]|(?:^|[/\\])\.\.(?:[/\\]|$)/.test(entry.fileName) ||
            entry.fileName.includes(':') ||
            total > 120 * 1024 * 1024
          )
            throw Error('Archivio Python non consentito.')
          if (/\/$/.test(entry.fileName)) {
            fs.mkdirSync(path.join(root, entry.fileName), { recursive: true })
            zip.readEntry()
            return
          }
          const file = path.join(root, entry.fileName)
          fs.mkdirSync(path.dirname(file), { recursive: true })
          zip.openReadStream(entry, (err, stream) => {
            if (err || !stream) return fail(err)
            const handle = fs.openSync(file, 'w')
            let offset = 0
            stream.on('data', (chunk) => {
              fs.writeSync(handle, chunk, 0, chunk.length, offset)
              offset += chunk.length
            })
            stream.on('error', (e) => {
              fs.closeSync(handle)
              fail(e)
            })
            stream.on('end', () => {
              fs.closeSync(handle)
              zip.readEntry()
            })
          })
        } catch (e) {
          fail(e)
        }
      })
      zip.readEntry()
    })
  })
}

function prune(node) {
  for (const entry of fs.readdirSync(node, { withFileTypes: true })) {
    const full = path.join(node, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === '__pycache__') fs.rmSync(full, { recursive: true, force: true })
      else prune(full)
    } else if (/\.(?:chm|pyc|pyo)$/i.test(entry.name)) fs.rmSync(full, { force: true })
  }
}

function writeLicenseInventory(runtime) {
  const site = path.join(runtime, 'Lib', 'site-packages')
  const rows = ['Python ' + PYTHON_VERSION + ' — PSF License Agreement (LICENSE.txt in this folder)']
  for (const entry of fs.readdirSync(site).sort()) {
    if (!entry.endsWith('.dist-info')) continue
    const meta = path.join(site, entry, 'METADATA')
    if (!fs.existsSync(meta)) continue
    const text = fs.readFileSync(meta, 'utf8')
    const field = (name) => (text.match(new RegExp('^' + name + ': (.+)$', 'm')) || [])[1]?.trim() || ''
    const name = field('Name') || entry.replace(/\.dist-info$/, '')
    const version = field('Version')
    const license = field('License-Expression') || field('License') || 'see package files'
    rows.push(`${name} ${version} — ${license} — ${entry}`)
    for (const candidate of fs.readdirSync(path.join(site, entry))) {
      if (/^(?:licen[cs]e|copying|notice)/i.test(candidate)) {
        const from = path.join(site, entry, candidate)
        const to = path.join(runtime, 'LICENSES', entry, candidate)
        fs.mkdirSync(path.dirname(to), { recursive: true })
        if (fs.statSync(from).isDirectory()) fs.cpSync(from, to, { recursive: true })
        else fs.copyFileSync(from, to)
      }
    }
  }
  fs.writeFileSync(path.join(runtime, 'THIRD_PARTY_LICENSES.txt'), rows.join('\n') + '\n')
}

async function main() {
  if (force) fs.rmSync(out, { recursive: true, force: true })
  const marker = path.join(out, '.runtime-ready')
  if (fs.existsSync(marker)) {
    console.log('Runtime Python già pronto: ' + out)
    return
  }
  fs.rmSync(out, { recursive: true, force: true })
  fs.mkdirSync(out, { recursive: true })
  fs.mkdirSync(cache, { recursive: true })
  const zip = path.join(cache, `python-${PYTHON_VERSION}-embed-amd64.zip`)
  if (!fs.existsSync(zip)) await download(EMBED_URL, zip)
  const digest = crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex')
  if (digest !== EMBED_SHA256) throw Error('Hash Python in cache non valido: ' + digest)
  await extractZip(zip, out)
  const site = path.join(out, 'Lib', 'site-packages')
  fs.mkdirSync(site, { recursive: true })
  console.log('Installo dipendenze Python runtime in ' + site)
  execFileSync(
    python,
    [
      '-m',
      'pip',
      'install',
      '--disable-pip-version-check',
      '--no-input',
      '--target',
      site,
      '--only-binary=:all:',
      '--no-compile',
      '-r',
      'requirements-runtime.txt'
    ],
    { stdio: 'inherit', env: { ...process.env, PIP_NO_COLOR: '1' } }
  )
  fs.writeFileSync(
    path.join(out, 'python311._pth'),
    ['python311.zip', '.', 'Lib\\site-packages', 'win32', 'win32\\lib', 'Pythonwin', 'pywin32_system32', 'import site', ''].join('\r\n')
  )
  prune(out)
  writeLicenseInventory(out)
  fs.writeFileSync(marker, JSON.stringify({ python: PYTHON_VERSION, builtAt: new Date().toISOString() }, null, 2))
  console.log('Runtime Python pronto in ' + out)
}

main().catch((error) => {
  console.error(error.message || error)
  process.exit(1)
})
