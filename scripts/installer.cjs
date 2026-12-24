// Compile the official unsigned Windows installer from the packaged portable directory.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { execFileSync } = require('node:child_process')
const { version } = require('../package.json')

const root = path.resolve(__dirname, '..')
const source = path.join(root, 'release', 'IRIS Personale ' + version)
const python = path.join(source, 'resources', 'python', 'python.exe')
if (!fs.existsSync(path.join(source, 'IRIS 2.0 Personale.exe'))) {
  console.error('Build pacchettizzata assente: esegui prima npm run pack.')
  process.exit(1)
}
if (!fs.existsSync(python)) {
  console.error('Runtime Python incorporato assente: esegui prima npm run runtime.')
  process.exit(1)
}

const candidates = [
  process.env.ISCC,
  'C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe',
  'C:\\Program Files\\Inno Setup 6\\ISCC.exe',
  path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Inno Setup 6', 'ISCC.exe')
].filter(Boolean)
const iscc = candidates.find((candidate) => fs.existsSync(candidate))
if (!iscc) {
  console.error('Inno Setup 6 (ISCC.exe) non trovato. Imposta la variabile ISCC con il percorso del compilatore.')
  process.exit(1)
}

const script = path.join(root, 'installer', 'IRIS-Setup.iss')
execFileSync(iscc, ['/Qp', '/DAppVersion=' + version, script], { stdio: 'inherit', cwd: root })
const setup = path.join(root, 'release', 'IRIS-Setup.exe')
if (!fs.existsSync(setup)) {
  console.error('Compilazione terminata ma IRIS-Setup.exe non creato.')
  process.exit(1)
}
const bytes = fs.readFileSync(setup)
const sha256 = crypto.createHash('sha256').update(bytes).digest('hex')
fs.writeFileSync(path.join(root, 'release', 'IRIS-Setup.exe.sha256'), sha256 + '  IRIS-Setup.exe\n')
fs.writeFileSync(
  path.join(root, 'release', 'SHA256SUMS.txt'),
  sha256 + '  IRIS-Setup.exe\n'
)
console.log(JSON.stringify({ version, setup, size: bytes.length, sha256 }, null, 2))
