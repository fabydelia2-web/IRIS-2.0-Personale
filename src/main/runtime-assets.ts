import fs from 'node:fs'
import path from 'node:path'

// Never resolve executable resources against the caller's working directory.
export function runtimeAsset(name: 'hud.html' | 'os_bridge.py' | 'cad_bridge.py') {
  const dist = process.resourcesPath && path.join(process.resourcesPath, 'app', 'dist')
  const dirs = [__dirname]
  if (dist) dirs.push(dist)
  if (!process.resourcesPath || process.defaultApp) {
    const root = path.basename(__dirname) === 'dist' ? path.dirname(__dirname) : path.resolve(__dirname, '../..')
    dirs.push(path.join(root, name === 'hud.html' ? 'src/renderer' : 'scripts'))
  }
  for (const dir of dirs) {
    const file = path.join(dir, name)
    if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) continue
    if (name === 'hud.html' && !fs.statSync(path.join(dir, 'hud.js'), { throwIfNoEntry: false })?.isFile()) continue
    return file
  }
  throw Error('Risorsa IRIS mancante: ' + name)
}
