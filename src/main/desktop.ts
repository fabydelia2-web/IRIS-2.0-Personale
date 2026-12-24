// Active window information on Windows through a small PowerShell helper.
// Used by the vision service to know which application the user is working in.
import { spawn } from 'node:child_process'
import path from 'node:path'

const SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class IrisWindow {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
}
"@
$h = [IrisWindow]::GetForegroundWindow()
$sb = New-Object Text.StringBuilder 512
[void][IrisWindow]::GetWindowText($h, $sb, 512)
$pidValue = [uint32]0
[void][IrisWindow]::GetWindowThreadProcessId($h, [ref]$pidValue)
$proc = ''
try { $proc = (Get-Process -Id $pidValue -ErrorAction Stop).ProcessName + '.exe' } catch {}
@{ title = $sb.ToString(); process = $proc; pid = [int]$pidValue } | ConvertTo-Json -Compress
`

export interface ActiveWindowInfo {
  title: string
  process: string
  pid?: number
}

export function activeWindow(): Promise<ActiveWindowInfo> {
  return new Promise((resolve) => {
    const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    const p = spawn(ps, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', SCRIPT], {
      windowsHide: true,
      timeout: 8000
    })
    let out = ''
    p.stdout.on('data', (x) => (out += x.toString('utf8')))
    p.stderr.resume()
    p.once('error', () => resolve({ title: '', process: '' }))
    p.once('close', () => {
      try {
        const j = JSON.parse(out.trim().split(/\r?\n/).pop() || '{}')
        resolve({ title: String(j.title || '').slice(0, 300), process: String(j.process || '').slice(0, 120), pid: Number(j.pid) || undefined })
      } catch {
        resolve({ title: '', process: '' })
      }
    })
  })
}

// Lettura sincrona prima dell'input. Non attiva finestre e non invia tasti.
function windowApi() {
  const nativeModule = 'koffi'
  const lib = require(nativeModule).load('user32.dll')
  return {
    active:lib.func('uintptr_t __stdcall GetForegroundWindow()'),
    owner:lib.func('uintptr_t __stdcall GetWindow(uintptr_t, uint32_t)'),
    enabled:lib.func('int __stdcall IsWindowEnabled(uintptr_t)'),
    pid:lib.func('uint32_t __stdcall GetWindowThreadProcessId(uintptr_t, void *)'),
    title:lib.func('int __stdcall GetWindowTextW(uintptr_t, void *, int)'),
    className:lib.func('int __stdcall GetClassNameW(uintptr_t, void *, int)'),
    rect:lib.func('int __stdcall GetWindowRect(uintptr_t, void *)')
  }
}
let api:ReturnType<typeof windowApi> | undefined
export function foregroundState() {
  const win = api ??= windowApi()
  const hwnd = win.active()
  const pid=Buffer.alloc(4), rect=Buffer.alloc(16), title=Buffer.alloc(1024), cls=Buffer.alloc(256)
  if (!hwnd || !win.pid(hwnd,pid) || !win.rect(hwnd,rect)) throw Error('Finestra attiva non identificabile.')
  const name=title.toString('utf16le',0,2*win.title(hwnd,title,512))
  const kind=cls.toString('utf16le',0,2*win.className(hwnd,cls,128))
  const owner=win.owner(hwnd,4)
  return {handle:String(hwnd),pid:pid.readUInt32LE(),title:name,
    modal:kind==='#32770' || !!(owner && !win.enabled(owner)),
    error:/^(?:errore|error|accesso negato|access denied|avviso di sicurezza|security warning)\b/i.test(name),
    center:{x:Math.round((rect.readInt32LE()+rect.readInt32LE(8))/2),
      y:Math.round((rect.readInt32LE(4)+rect.readInt32LE(12))/2)}}
}
