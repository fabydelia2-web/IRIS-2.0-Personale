import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawn } from 'node:child_process'
import { bridge } from './os-nervous-system'
import type { ToolRegistry, ToolParam } from './tools'

export const projects = path.join(os.homedir(), 'Documents', 'IRIS_3D_Projects')
export function projectPath(file: string, folder = projects) {
  const full = path.resolve(file)
  if (
    !/\.(stl|3mf)$/i.test(full) ||
    path.dirname(full).toLowerCase() !== path.resolve(folder).toLowerCase() ||
    !fs.lstatSync(full).isFile() ||
    path.dirname(fs.realpathSync(full)).toLowerCase() !== path.resolve(folder).toLowerCase()
  )
    throw Error('Seleziona un progetto STL o 3MF nella cartella IRIS_3D_Projects.')
  return full
}
async function openStudio(file: string, openPath: (p: string) => Promise<string>) {
  const executable = [
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs')
  ]
    .filter(Boolean)
    .map((base) => path.join(base!, 'Bambu Studio', 'bambu-studio.exe'))
    .find((p) => fs.existsSync(p))
  if (executable) {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(executable, [file], { stdio: 'ignore', detached: true })
      child.once('error', reject)
      child.once('spawn', () => {
        child.unref()
        resolve()
      })
    })
  } else {
    const error = await openPath(file)
    if (error) throw Error(error)
  }
  return { opened: file, application: executable || 'Windows' }
}
const mm = (description: string, max = 256): ToolParam => ({ type: 'number', description, min: 0.4, max })
const file: ToolParam = {
  type: 'string',
  description: 'Percorso STL o 3MF del progetto IRIS',
  maxLength: 1024
}
export function registerPrint3D(
  registry: ToolRegistry,
  openPath: (p: string) => Promise<string>,
  invoke = bridge
) {
  const common = { category: 'cad', agent: 'Design Agent', timeoutMs: 60000 }
  registry.register({
    ...common,
    name: 'cad_generate_model',
    risk: 'write',
    description:
      'Crea progetto Bambu Lab A1 in STL e 3MF. Misure in mm, volume massimo 256³. Per ingranaggi X è il diametro esterno, per adattatori X/Y sono i diametri delle estremità.',
    params: {
      kind: {
        type: 'string',
        description: 'Tipo di modello',
        required: true,
        enum: ['box', 'organizer', 'stand', 'bracket', 'adapter', 'toolholder', 'nameplate', 'gear']
      },
      x: mm('Larghezza'),
      y: mm('Profondità'),
      z: mm('Altezza'),
      wall: mm('Spessore parete'),
      columns: { ...mm('Colonne', 12), min: 1 },
      rows: { ...mm('Righe', 10), min: 1 },
      teeth: { ...mm('Denti', 80), min: 8 },
      bore: mm('Diametro foro centrale'),
      text: { type: 'string', description: 'Testo targhetta', maxLength: 18 },
      material: { type: 'string', description: 'Profilo filamento', enum: ['PLA', 'PETG', 'TPU'] },
      ams: { type: 'object', description: '{"slots":[{"slot":1,"color":"#00AAFF"}]} fino a 4 slot unici' },
      preview: { type: 'boolean', description: 'Includi geometria per il visualizzatore locale' },
      previewOnly: { type: 'boolean', description: 'Simula senza salvare i file' }
    },
    async run(args, { signal }) {
      return invoke('cad_generate_model', args, signal, 58000)
    }
  })
  registry.register({
    ...common,
    name: 'cad_validate_build_plate',
    risk: 'read',
    description: 'Verifica il volume A1 tramite x,y,z in mm oppure file STL/3MF già generato.',
    params: { x: mm('X', 100000), y: mm('Y', 100000), z: mm('Z', 100000), path: file },
    async run(args, { signal }) {
      if (args.path)
        return invoke('cad_validate_build_plate', { path: projectPath(args.path) }, signal, 58000)
      const size = [args.x, args.y, args.z]
      if (size.some((n) => !Number.isFinite(n)))
        throw Error('Indica X, Y e Z oppure il percorso del progetto')
      return { valid: size.every((n) => n > 0 && n <= 256), size, limit: [256, 256, 256] }
    }
  })
  registry.register({
    ...common,
    name: 'cad_open_bambu_studio',
    risk: 'write',
    description: 'Apri il progetto richiesto in Bambu Studio senza avviare la stampa.',
    params: { path: { ...file, required: true } },
    async run({ path: file }) {
      return openStudio(projectPath(file), openPath)
    }
  })
}
