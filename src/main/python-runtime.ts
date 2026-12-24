import fs from 'node:fs'
import path from 'node:path'

export function bundledPython(): string {
  const root = process.resourcesPath
  if (!root) return ''
  const candidate = path.join(root, 'python', 'python.exe')
  return fs.existsSync(candidate) ? candidate : ''
}

export function pythonExecutable(): string {
  return process.env.IRIS_PYTHON || bundledPython() || 'python'
}

export function configureBundledRuntime(home: string) {
  const python = bundledPython()
  if (python && !process.env.IRIS_PYTHON) process.env.IRIS_PYTHON = python
  if (python && !process.env.IRIS_PIPER_PYTHON) process.env.IRIS_PIPER_PYTHON = python
  if (!process.env.IRIS_VOICE_DIR) {
    const legacy = 'C:\\IRIS\\Voce'
    process.env.IRIS_VOICE_DIR = fs.existsSync(legacy) ? legacy : path.join(home, 'Voce')
  }
}
