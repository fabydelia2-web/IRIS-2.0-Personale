// Build an independent, portable directory. Only use the project copy of the Electron runtime.
const fs = require('node:fs'),
  path = require('node:path')
const { NtExecutable, NtExecutableResource } = require('pe-library')
const { Data, Resource } = require('resedit')
const { name, version, main, description, license } = require('../package.json')
const [major, minor, patch] = version.split('.').map(Number)
const root = path.resolve('release', 'IRIS Personale ' + version),
  target = path.join(root, 'resources', 'app')
fs.mkdirSync(target, { recursive: true })
const copy = (a, b) => {
  fs.mkdirSync(path.dirname(b), { recursive: true })
  fs.cpSync(a, b, { recursive: true })
}
const e = 'node_modules/electron/dist/'
for (const n of fs.readdirSync(e)) {
  if (n === 'electron.exe' || n === 'resources') continue
  copy(e + n, path.join(root, n))
}
const exe = NtExecutable.from(fs.readFileSync(e + 'electron.exe'), { ignoreCert: true })
const res = NtExecutableResource.from(exe)
const icon = Data.IconFile.from(fs.readFileSync('assets/iris.ico'))
for (const group of Resource.IconGroupEntry.fromEntries(res.entries))
  Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    group.id,
    group.lang,
    icon.icons.map((item) => item.data)
  )
for (const v of Resource.VersionInfo.fromEntries(res.entries)) {
  v.setFileVersion(major, minor, patch, 0, 1033)
  v.setProductVersion(major, minor, patch, 0, 1033)
  v.setStringValues(
    { lang: 1033, codepage: 1200 },
    {
      FileDescription: 'IRIS 2.0 Personale',
      ProductName: 'IRIS 2.0 Personale',
      InternalName: 'iris-personale',
      OriginalFilename: 'IRIS 2.0 Personale.exe',
      CompanyName: 'Progetto personale IRIS'
    }
  )
  v.outputToResourceEntries(res.entries)
}
res.outputResource(exe)
fs.writeFileSync(path.join(root, 'IRIS 2.0 Personale.exe'), Buffer.from(exe.generate()))
for (const n of fs.readdirSync('dist'))
  if (!n.includes('-test.')) copy(path.join('dist', n), path.join(target, 'dist', n))
copy('LICENSE-IRIS.txt', path.join(target, 'LICENSE-IRIS.txt'))
if (fs.existsSync('build/python-runtime/python.exe')) {
  copy('build/python-runtime', path.join(root, 'resources', 'python'))
  copy('requirements-runtime.txt', path.join(root, 'resources', 'python', 'requirements-runtime.txt'))
  if (fs.existsSync('THIRD_PARTY_LICENSES.txt')) copy('THIRD_PARTY_LICENSES.txt', path.join(root, 'Licenze', 'Python-runtime.txt'))
} else {
  console.warn('Runtime Python incorporato assente: esegui npm run runtime prima di creare il setup.')
}
if (fs.existsSync('models')) copy('models', path.join(target,'models'))
else console.warn('Vosk assente: verra scaricato dalla guida al primo avvio.')
for (const n of [
  'unpdf',
  'vosk-koffi/lib',
  'vosk-koffi/package.json',
  'vosk-koffi/LICENSE',
  'koffi/package.json',
  'koffi/index.js',
  'koffi/LICENSE.txt',
  'koffi/build/koffi/win32_x64/koffi.node'
]) {
  copy('node_modules/' + n, path.join(target, 'node_modules', n))
}
const lib = 'node_modules/vosk-koffi/bin-win32-x64'
for (const n of fs.readdirSync(lib)) if (n.endsWith('.dll')) copy(lib + '/' + n, path.join(target, lib, n))
fs.writeFileSync(
  path.join(target, 'package.json'),
  JSON.stringify({ name, version, main, description, license, productName: 'IRIS 2.0 Personale' }, null, 2)
)
for (const n of ['LICENSE', 'LICENSE-IRIS.txt', 'README.md', 'NOTICE.txt'])
  if (fs.existsSync(n)) copy(n, path.join(root, n))
const deps = Object.keys(require('../package.json').dependencies)
for (const name of deps) {
  const dir = path.join('node_modules', name)
  const found = fs.readdirSync(dir).find((s) => /^licen[cs]e(?:.md|.txt)?$/i.test(s))
  if (found) copy(path.join(dir, found), path.join(root, 'Licenze', name.replaceAll('/', '-') + '.txt'))
}
if (fs.existsSync('licenses')) copy('licenses', path.join(root, 'Licenze'))
const gateway = 'gateway/FreeLLMAPI-0.16.79'
if (fs.existsSync(gateway + '/FreeLLMAPI.exe')) copy(gateway, path.join(root, 'FreeLLMAPI'))
console.log('Build disponibile in ' + root)

require('./desktop.cjs')(path.join(root, 'IRIS 2.0 Personale.exe'))
