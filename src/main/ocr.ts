// Windows built-in OCR (WinRT Windows.Media.Ocr) executed in a short PowerShell helper.
// Everything stays on this PC: images are written to a temporary file and deleted after recognition.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'

const SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Storage.StorageFile, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Foundation, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + '`' + String.raw`1'
})[0]
function Await($op, $type) {
  $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
  $t.Wait()
  $t.Result
}
$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($args[0])) ([Windows.Storage.StorageFile])
$stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
$decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
$bmp = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
$engine = $null
if ($args.Length -gt 1 -and $args[1]) {
  try {
    $lang = [Windows.Globalization.Language]::new($args[1])
    $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
  } catch { $engine = $null }
}
if (-not $engine) { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }
if (-not $engine) { throw 'Nessun motore OCR Windows disponibile.' }
$result = Await ($engine.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
$lines = @()
foreach ($line in $result.Lines) { $lines += $line.Text }
[Console]::Out.Write(($lines -join [Environment]::NewLine))
`

let scriptFile: string | undefined
function helperPath(): string {
  if (scriptFile && fs.existsSync(scriptFile)) return scriptFile
  const dir = path.join(os.tmpdir(), 'iris-ocr')
  fs.mkdirSync(dir, { recursive: true })
  const f = path.join(dir, 'ocr.ps1')
  if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== SCRIPT) fs.writeFileSync(f, SCRIPT, 'utf8')
  scriptFile = f
  return f
}

export interface OcrResult {
  text: string
  ms: number
}

/** Recognize text from a PNG/JPEG/BMP buffer or base64 string. */
export async function ocrImage(input: Buffer | string, lang = '', signal?:AbortSignal): Promise<OcrResult> {
  signal?.throwIfAborted()
  const bytes = typeof input === 'string' ? Buffer.from(input.replace(/^data:image\/\w+;base64,/, ''), 'base64') : input
  if (!bytes.length) throw Error('Immagine vuota per OCR.')
  const started = Date.now()
  const tmp = path.join(os.tmpdir(), 'iris-ocr-' + crypto.randomBytes(6).toString('hex') + '.png')
  fs.writeFileSync(tmp, bytes)
  try {
    const text = await new Promise<string>((resolve, reject) => {
      const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
      const p = spawn(ps, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', helperPath(), tmp, lang], {
        windowsHide: true,
        signal, timeout: 25000
      })
      let stdout = '',
        stderr = ''
      p.stdout.on('data', (x) => (stdout += x.toString('utf8')))
      p.stderr.on('data', (x) => (stderr += x.toString('utf8')))
      p.once('error', reject)
      p.once('close', (code) => {
        if (code === 0) resolve(stdout.replace(/\r/g, '').trim())
        else reject(Error('OCR Windows non disponibile: ' + (stderr.trim().split('\n').pop() || 'codice ' + code).slice(0, 220)))
      })
    })
    return { text: text.slice(0, 8000), ms: Date.now() - started }
  } finally {
    fs.promises.unlink(tmp).catch(() => {})
  }
}
