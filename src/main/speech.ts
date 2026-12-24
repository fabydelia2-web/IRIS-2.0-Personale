import { spawn } from 'node:child_process'
import path from 'node:path'
const script = [
  '$ErrorActionPreference="Stop"',
  'Add-Type -AssemblyName System.Speech',
  '$voice=New-Object System.Speech.Synthesis.SpeechSynthesizer',
  '$voice.SelectVoiceByHints([System.Speech.Synthesis.VoiceGender]::NotSet,[System.Speech.Synthesis.VoiceAge]::NotSet,0,[Globalization.CultureInfo]::GetCultureInfo($env:IRIS_LANG))',
  '$voice.Rate=[int]$env:IRIS_RATE',
  '$audio=New-Object IO.MemoryStream',
  '$voice.SetOutputToWaveStream($audio)',
  '$voice.Speak([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd())))',
  '$voice.SetOutputToNull()',
  '[Console]::Out.Write([Convert]::ToBase64String($audio.ToArray()))',
  '$voice.Dispose()'
].join(';')
export function speak(text: string, rate: number = 0, lang = 'it-IT', signal?:AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      path.join(process.env.SystemRoot!, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-Command', script],
      {
        env: {
          ...process.env,
          IRIS_LANG: lang,
          IRIS_RATE: String(Math.max(-3, Math.min(4, Number(rate) || 0)))
        },
        signal, windowsHide: true,
        timeout: 30000
      }
    )
    let wav = '',
      error = ''
    child.stdout.on('data', (x) => (wav += x))
    child.stderr.on('data', (x) => (error += x))
    child.once('error', reject)
    child.stdin.on('error', () => {})
    child.on('close', (code) =>
      code === 0 && wav.startsWith('UklG')
        ? resolve(wav)
        : reject(new Error('Sintesi vocale Windows non disponibile. ' + error.slice(0, 100)))
    )
    child.stdin.end(Buffer.from(text.slice(0, 1550)).toString('base64'))
  })
}
