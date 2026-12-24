import fs from 'node:fs'
import path from 'node:path'

export function voiceModelError(root: string) {
  const missing = ['it', 'en'].filter((lang) => !fs.existsSync(path.join(root, lang)))
  return missing.length
    ? 'Modello vocale mancante (' + missing.join(', ') + '). Inserisci i modelli Vosk nelle cartelle: ' + missing.map((lang) => path.join(root, lang)).join(' e ') + '.'
    : ''
}
