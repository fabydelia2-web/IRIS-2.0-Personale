// Controllo nativo Windows 11 di mouse e tastiera tramite Win32 e SendInput.
// DPI Per-Monitor V2, coordinate fisiche multi-monitor, verifica tramite GetCursorPos.
import path from 'node:path'
import { foregroundState } from './desktop'
import { spawn } from 'node:child_process'

export interface PhysicalDisplay {
  id: string
  x: number
  y: number
  width: number
  height: number
  primary?: boolean
}

export type CoordinateSpace = 'normalized' | 'screenshot' | 'physical'

export interface PointInput {
  x: number
  y: number
  space?: CoordinateSpace
  displayId?: string
  imageWidth?: number
  imageHeight?: number
}

export interface CalibratedPoint {
  x: number
  y: number
  display: PhysicalDisplay
}

/**
 * Calibra una coordinata del modello (0-1000), di uno screenshot o fisica
 * nella posizione in pixel fisici del desktop virtuale multi-monitor.
 * I display devono essere già espressi in pixel fisici (DIP × scaleFactor).
 */
export function calibratePoint(input: PointInput, displays: PhysicalDisplay[]): CalibratedPoint {
  if (!Array.isArray(displays) || !displays.length) throw Error('Nessuno schermo disponibile per la calibrazione.')
  const valid = displays.filter(
    (d) => d && Number.isFinite(d.x) && Number.isFinite(d.y) && Number.isFinite(d.width) && d.width > 0 && Number.isFinite(d.height) && d.height > 0
  )
  if (!valid.length) throw Error('Dimensioni schermo non valide.')
  const chosen = input.displayId
    ? valid.find((d) => d.id === String(input.displayId))
    : valid.find((d) => d.primary) || valid[0]
  if (!chosen) throw Error('Schermo richiesto non trovato: ' + input.displayId)
  const x = Number(input.x)
  const y = Number(input.y)
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw Error('Coordinate non valide.')
  const space: CoordinateSpace = input.space || 'normalized'
  if (space === 'normalized') {
    if (x < 0 || x > 1000 || y < 0 || y > 1000) throw Error('Coordinate normalizzate fuori intervallo (0-1000).')
    return {
      x: chosen.x + Math.min(chosen.width - 1, Math.max(0, Math.round((x / 1000) * chosen.width))),
      y: chosen.y + Math.min(chosen.height - 1, Math.max(0, Math.round((y / 1000) * chosen.height))),
      display: chosen
    }
  }
  if (space === 'screenshot') {
    const iw = Number(input.imageWidth)
    const ih = Number(input.imageHeight)
    if (!Number.isFinite(iw) || !Number.isFinite(ih) || iw <= 0 || ih <= 0)
      throw Error('Dimensioni immagine richieste per coordinate screenshot.')
    if (x < 0 || x > iw || y < 0 || y > ih) throw Error('Coordinate fuori dall’immagine.')
    return {
      x: chosen.x + Math.min(chosen.width - 1, Math.max(0, Math.round((x / iw) * chosen.width))),
      y: chosen.y + Math.min(chosen.height - 1, Math.max(0, Math.round((y / ih) * chosen.height))),
      display: chosen
    }
  }
  // Coordinate fisiche: devono ricadere nel desktop virtuale dei monitor noti.
  const px = Math.round(x)
  const py = Math.round(y)
  const inside = valid.some((d) => px >= d.x && px < d.x + d.width && py >= d.y && py < d.y + d.height)
  if (!inside) throw Error('Coordinate fisiche fuori dagli schermi disponibili.')
  const owner = valid.find((d) => px >= d.x && px < d.x + d.width && py >= d.y && py < d.y + d.height)!
  return { x: px, y: py, display: owner }
}

/** Converte i limiti DIP di Electron in pixel fisici per monitor. */
export function physicalDisplay(
  info: { id: string | number; bounds: { x: number; y: number; width: number; height: number }; scaleFactor?: number; primary?: boolean }
): PhysicalDisplay {
  const scale = Number(info.scaleFactor) > 0 ? Number(info.scaleFactor) : 1
  return {
    id: String(info.id),
    x: Math.round(info.bounds.x * scale),
    y: Math.round(info.bounds.y * scale),
    width: Math.round(info.bounds.width * scale),
    height: Math.round(info.bounds.height * scale),
    primary: info.primary === true
  }
}

export interface HotkeySpec {
  mods: number
  vk: number
  normalized: string
}

const VK_KEYS: Record<string, number> = {
  enter: 0x0d,
  invio: 0x0d,
  tab: 0x09,
  space: 0x20,
  spazio: 0x20,
  esc: 0x1b,
  escape: 0x1b,
  backspace: 0x08,
  delete: 0x2e,
  del: 0x2e,
  insert: 0x2d,
  ins: 0x2d,
  home: 0x24,
  end: 0x23,
  pageup: 0x21,
  pagedown: 0x22,
  up: 0x26,
  arrowup: 0x26,
  down: 0x28,
  arrowdown: 0x28,
  left: 0x25,
  arrowleft: 0x25,
  right: 0x27,
  arrowright: 0x27
}
for (let i = 1; i <= 24; i++) VK_KEYS['f' + i] = 0x6f + i
for (let i = 0; i < 10; i++) VK_KEYS[String(i)] = 0x30 + i

export function parseHotkey(spec: string): HotkeySpec {
  const raw = String(spec || '')
    .toLowerCase()
    .replace(/\s+/g, '')
  if (!raw || raw.length > 80) throw Error('Scorciatoia non valida.')
  const parts = raw.split('+').filter(Boolean)
  if (!parts.length) throw Error('Scorciatoia non valida.')
  let mods = 0
  const modNames: string[] = []
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i]
    const bit = ['ctrl', 'control', 'controllo'].includes(p)
      ? 1
      : ['alt', 'option'].includes(p)
        ? 2
        : ['shift', 'maiusc'].includes(p)
          ? 4
          : ['win', 'windows', 'meta', 'super'].includes(p)
            ? 8
            : 0
    if (!bit) throw Error('Modificatore non riconosciuto: ' + p)
    if (!(mods & bit)) {
      mods |= bit
      modNames.push(p === 'control' ? 'ctrl' : p)
    }
  }
  const key = parts[parts.length - 1]
  let vk = VK_KEYS[key]
  if (vk === undefined && /^[a-z]$/.test(key)) vk = key.toUpperCase().charCodeAt(0)
  if (vk === undefined) throw Error('Tasto non riconosciuto: ' + key)
  return { mods, vk, normalized: [...modNames, key].join('+') }
}

const MOUSE_FLAGS = {
  left: { down: 0x0002, up: 0x0004 },
  right: { down: 0x0008, up: 0x0010 },
  middle: { down: 0x0020, up: 0x0040 }
} as const

export const NATIVE_CS = String.raw`
using System;
using System.Runtime.InteropServices;
using System.Threading;
public class IrisInput {
  [DllImport("user32.dll", SetLastError=true)] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll", SetLastError=true)] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll", SetLastError=true)] public static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll", SetLastError=true)] public static extern uint SendInput(uint n, INPUT[] inputs, int size);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", SetLastError=true)] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern uint MapVirtualKey(uint code, uint mapType);
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Explicit, Size=40)] public struct INPUT { [FieldOffset(0)] public uint type; [FieldOffset(8)] public MOUSEINPUT mi; [FieldOffset(8)] public KEYBDINPUT ki; }
  static readonly int INPUT_SIZE = Marshal.SizeOf(typeof(INPUT));
  public static void InitDpi() {
    try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { try { SetProcessDPIAware(); } catch {} }
  }
  public static int[] GetPos() { POINT p; GetCursorPos(out p); return new int[] { p.X, p.Y }; }
  public static int[] Move(int x, int y, int steps, int delay) {
    int[] before = GetPos();
    steps = Math.Max(1, Math.Min(60, steps));
    for (int i = 1; i <= steps; i++) {
      double t = (double)i / steps;
      int cx = before[0] + (int)Math.Round((x - before[0]) * t);
      int cy = before[1] + (int)Math.Round((y - before[1]) * t);
      SetCursorPos(cx, cy);
      if (delay > 0) Thread.Sleep(delay);
    }
    SetCursorPos(x, y);
    if (delay > 0) Thread.Sleep(Math.Min(80, delay));
    return GetPos();
  }
  static INPUT Mouse(uint flags, uint data) {
    INPUT inp = new INPUT();
    inp.type = 0;
    inp.mi.dx = 0; inp.mi.dy = 0; inp.mi.mouseData = data; inp.mi.dwFlags = flags; inp.mi.time = 0; inp.mi.dwExtraInfo = IntPtr.Zero;
    return inp;
  }
  public static uint MouseSend(uint flags, uint data) {
    INPUT[] list = new INPUT[1]; list[0] = Mouse(flags, data);
    return SendInput(1, list, INPUT_SIZE);
  }
  public static void Click(uint downFlag, uint upFlag, int count) {
    count = Math.Max(1, Math.Min(3, count));
    for (int i = 0; i < count; i++) {
      uint a = MouseSend(downFlag, 0);
      Thread.Sleep(30);
      uint b = MouseSend(upFlag, 0);
      if (a != 1 || b != 1) throw new Exception("SendInput click non riuscito (" + Marshal.GetLastWin32Error() + ")");
      if (i + 1 < count) Thread.Sleep(70);
    }
  }
  public static void Scroll(int notches) {
    int sign = notches < 0 ? -1 : 1;
    int steps = Math.Min(20, Math.Max(1, Math.Abs(notches)));
    for (int i = 0; i < steps; i++) {
      uint res = MouseSend(0x0800, unchecked((uint)(sign * 120)));
      if (res != 1) throw new Exception("SendInput scroll non riuscito (" + Marshal.GetLastWin32Error() + ")");
      Thread.Sleep(25);
    }
  }
  static INPUT Key(ushort vk, ushort scan, uint flags) {
    INPUT inp = new INPUT();
    inp.type = 1;
    inp.ki.wVk = vk; inp.ki.wScan = scan; inp.ki.dwFlags = flags; inp.ki.time = 0; inp.ki.dwExtraInfo = IntPtr.Zero;
    return inp;
  }
  public static void KeyDown(ushort vk) {
    INPUT[] list = new INPUT[1]; list[0] = Key(vk, (ushort)MapVirtualKey(vk, 0), 0);
    if (SendInput(1, list, INPUT_SIZE) != 1) throw new Exception("SendInput tastiera non riuscito (" + Marshal.GetLastWin32Error() + ")");
  }
  public static void KeyUp(ushort vk) {
    INPUT[] list = new INPUT[1]; list[0] = Key(vk, (ushort)MapVirtualKey(vk, 0), 0x0002);
    if (SendInput(1, list, INPUT_SIZE) != 1) throw new Exception("SendInput tastiera non riuscito (" + Marshal.GetLastWin32Error() + ")");
  }
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int index);
  [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h,System.Text.StringBuilder name,int max);
  [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h,uint msg,UIntPtr size,System.Text.StringBuilder text,uint flags,uint timeout,out UIntPtr length);
  public static string ReadEdit(IntPtr h) {
    var name=new System.Text.StringBuilder(256);
    GetClassName(h,name,256);
    if ((!name.ToString().Equals("Edit",StringComparison.OrdinalIgnoreCase) &&
         !name.ToString().StartsWith("WindowsForms10.EDIT.",StringComparison.OrdinalIgnoreCase)) ||
        (GetWindowLong(h,-16) & 0x20)!=0) throw new Exception("Campo protetto o non verificabile.");
    var text=new System.Text.StringBuilder(65536);
    UIntPtr length;
    if (SendMessageTimeout(h,13,(UIntPtr)65536,text,2,500,out length)==IntPtr.Zero || length.ToUInt64()>=65535)
      throw new Exception("Testo non verificabile.");
    return text.ToString();
  }
  public static int TypeUnicode(string text,IntPtr target) {
    int sent = 0;
    for (int i = 0; i < text.Length; i++) {
      if (GetForegroundWindow()!=target) throw new Exception("Focus cambiato durante la digitazione.");
      char ch = text[i];
      if (ch == '\r' || ch == '\n') {
        if (ch == '\r' && i + 1 < text.Length && text[i + 1] == '\n') continue;
        KeyDown(0x0D); Thread.Sleep(15); KeyUp(0x0D);
        sent++;
        Thread.Sleep(8);
        continue;
      }
      INPUT[] down = new INPUT[1]; down[0] = Key(0, (ushort)ch, 0x0004);
      if (SendInput(1, down, INPUT_SIZE) != 1) throw new Exception("SendInput Unicode non riuscito (" + Marshal.GetLastWin32Error() + ")");
      INPUT[] up = new INPUT[1]; up[0] = Key(0, (ushort)ch, 0x0004 | 0x0002);
      if (SendInput(1, up, INPUT_SIZE) != 1) throw new Exception("SendInput Unicode non riuscito (" + Marshal.GetLastWin32Error() + ")");
      sent++;
      Thread.Sleep(4);
    }
    return sent;
  }
  public static void Hotkey(int mods, int vk) {
    ushort[] order = new ushort[] { (ushort)0xA2, (ushort)0xA4, (ushort)0xA0, (ushort)0x5B };
    for (int i = 0; i < order.Length; i++) {
      if ((mods & (1 << i)) != 0) { KeyDown(order[i]); Thread.Sleep(8); }
    }
    Thread.Sleep(12);
    KeyDown((ushort)vk); Thread.Sleep(15); KeyUp((ushort)vk);
    for (int i = order.Length - 1; i >= 0; i--) {
      if ((mods & (1 << i)) != 0) { KeyUp(order[i]); Thread.Sleep(6); }
    }
  }
}
`

export const POWERSHELL_SCRIPT = [
  "$ErrorActionPreference='Stop'",
  '[Console]::OutputEncoding=[Text.Encoding]::UTF8',
  'Add-Type @"',
  NATIVE_CS,
  '"@',
  'Add-Type -AssemblyName System.Windows.Forms',
  '[IrisInput]::InitDpi()',
  '$raw=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($env:IRIS_INPUT_B64))',
  '$req=$raw | ConvertFrom-Json',
  'try {',
  '  function CheckFocus { if($req.handle -and [IrisInput]::GetForegroundWindow().ToInt64() -ne [long]$req.handle){throw "Focus cambiato prima dell’input."} }',
  '  CheckFocus',
  '  $before=[IrisInput]::GetPos()',
  '  $result=@{ok=$true;before=@{x=[int]$before[0];y=[int]$before[1]}}',
  '  $action=[string]$req.action',
  '  if($req.x -ne $null -and $req.y -ne $null){',
  '    $x=[int]$req.x; $y=[int]$req.y; $steps=[int]$req.steps; $delay=[int]$req.delayMs',
  '    if($steps -lt 1){$steps=20}; if($delay -lt 1){$delay=12}',
  '    $after=[IrisInput]::Move($x,$y,$steps,$delay)',
  '    if([int]$after[0] -ne $x -or [int]$after[1] -ne $y){throw ("Il cursore non ha raggiunto la posizione richiesta: " + $after[0] + "," + $after[1] + " invece di " + $x + "," + $y)}',
  '    $result.after=@{x=[int]$after[0];y=[int]$after[1]}',
  '  }',
  '  CheckFocus',
  '  if($action -eq "move"){',
  '    if($req.x -eq $null){throw "Coordinate mancanti per lo spostamento."}',
  '  } elseif($action -eq "click"){',
  '    [IrisInput]::Click([uint32]$req.down,[uint32]$req.up,[int]$req.count)',
  '    $pos=[IrisInput]::GetPos(); $result.after=@{x=[int]$pos[0];y=[int]$pos[1]}; $result.clicks=[int]$req.count',
  '  } elseif($action -eq "scroll"){',
  '    [IrisInput]::Scroll([int]$req.notches); $result.notches=[int]$req.notches',
  '  } elseif($action -eq "type"){',
  '    if($req.app){',
  '      $app=[string]$req.app; $proc=[IO.Path]::GetFileNameWithoutExtension($app)',
  '      $p=Get-Process -Name $proc -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1',
  '      if(-not $p){ Start-Process -FilePath $app | Out-Null; $until=[DateTime]::UtcNow.AddMilliseconds(1500); while([DateTime]::UtcNow -lt $until -and -not $p){ Start-Sleep -Milliseconds 100; $p=Get-Process -Name $proc -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1 } }',
  '      if(-not $p -or -not [IrisInput]::SetForegroundWindow([IntPtr]$p.MainWindowHandle)){ throw "Finestra dell’app target non disponibile." }',
  '      Start-Sleep -Milliseconds 80; if([IrisInput]::GetForegroundWindow() -ne [IntPtr]$p.MainWindowHandle){ throw "Il focus dell’app target non è verificato." }',
  '    } else { $fg=[IrisInput]::GetForegroundWindow(); if($fg -eq [IntPtr]::Zero -or -not [IrisInput]::IsWindow($fg)){ throw "Nessuna finestra attiva verificabile per la digitazione." } }',
  '    $value=[string]$req.text',
  '    Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes',
  '    $field=[Windows.Automation.AutomationElement]::FocusedElement',
  '    if(!$field -or $field.Current.IsPassword -or !$field.Current.HasKeyboardFocus){throw "Campo non verificabile o protetto."}',
  '    function ReadField {',
  '      $pattern=$null',
  '      if($field.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern,[ref]$pattern)){return $pattern.Current.Value}',
  '      if($field.TryGetCurrentPattern([Windows.Automation.TextPattern]::Pattern,[ref]$pattern)){return $pattern.DocumentRange.GetText(100000)}',
  '      if($field.Current.NativeWindowHandle){return [IrisInput]::ReadEdit([IntPtr]$field.Current.NativeWindowHandle)}',
  '      throw "Testo del campo non verificabile. Nessun input inviato."',
  '    }',
  '    if($req.app){$req | Add-Member -Force NoteProperty handle ($p.MainWindowHandle.ToInt64())}',
  '    $original=[string](ReadField)',
  '    CheckFocus',
  '    if(!$field.Current.HasKeyboardFocus){throw "Focus del campo cambiato."}',
  '    if($value.Length -gt 80 -or $value -match "[àèéìòùÀÈÉÌÒÙ]" -or ($req.app -and [IO.Path]::GetFileName($app) -ieq "notepad.exe")){',
  '      $saved=[Windows.Forms.Clipboard]::GetDataObject(); try { [Windows.Forms.Clipboard]::SetText($value,[Windows.Forms.TextDataFormat]::UnicodeText); CheckFocus; [IrisInput]::Hotkey(1,0x56); Start-Sleep -Milliseconds 120; $result.sent=$value.Length; $result.method="clipboard-paste" } finally { if($saved){ [Windows.Forms.Clipboard]::SetDataObject($saved,$true) } else { [Windows.Forms.Clipboard]::Clear() } }',
  '    } else { $result.sent=[IrisInput]::TypeUnicode($value,[IntPtr][long]$req.handle); $result.method="sendinput-unicode" }',
  '    Start-Sleep -Milliseconds 100; CheckFocus',
  '    $actual=[string](ReadField)',
  '    if(!$field.Current.HasKeyboardFocus -or $actual -ceq $original -or !$actual.Contains($value) -or ($original.Contains($value) -and $actual.Length -le $original.Length)){ if($req.app){throw "Il testo non è stato verificato in Blocco note."}; throw "Input inviato ma testo non verificabile nella finestra." }',
  '    $result.textVerified=$true',
  '  } elseif($action -eq "hotkey"){',
  '    [IrisInput]::Hotkey([int]$req.mods,[int]$req.vk); $result.hotkey=[string]$req.normalized',
  '  } else { throw ("Azione input non supportata: " + $action) }',
  '  $final=[IrisInput]::GetPos(); $result.cursor=@{x=[int]$final[0];y=[int]$final[1]}; $result.applied=$true',
  '  $result | ConvertTo-Json -Depth 6 -Compress',
  '} catch {',
  '  @{ok=$false;error=$_.Exception.Message;applied=$false} | ConvertTo-Json -Depth 4 -Compress',
  '  exit 1',
  '}'
].join('\n')

export interface InputProcessResult {
  code: number
  stdout: string
  stderr: string
}

export type InputRunner = (
  file: string,
  args: string[],
  opts: { timeoutMs: number; env: NodeJS.ProcessEnv; signal?: AbortSignal }
) => Promise<InputProcessResult>

export const defaultInputRunner: InputRunner = (file, args, opts) =>
  new Promise((resolve) => {
    let stdout = '',
      stderr = '',
      settled = false
    const done = (result: InputProcessResult) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      opts.signal?.removeEventListener('abort', abort)
      resolve(result)
    }
    const child = spawn(file, args, {
      env: opts.env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    const abort = () => {
      try {
        child.kill()
      } catch {}
      done({ code: -1, stdout, stderr: 'Operazione annullata.' })
    }
    const timer = setTimeout(() => {
      try {
        child.kill()
      } catch {}
      done({ code: -1, stdout, stderr: stderr + '\nTimeout input.' })
    }, opts.timeoutMs)
    if (opts.signal?.aborted) abort()
    else opts.signal?.addEventListener('abort', abort, { once: true })
    child.stdout?.on('data', (x) => {
      if (stdout.length < 200000) stdout += x.toString('utf8')
    })
    child.stderr?.on('data', (x) => {
      if (stderr.length < 100000) stderr += x.toString('utf8')
    })
    child.once('error', (e: any) => done({ code: -1, stdout, stderr: String(e?.message || e) }))
    child.once('close', (code) => done({ code: code ?? -1, stdout, stderr }))
  })

const powershellExe = () =>
  path.join(process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')

export interface InputResult {
  ok: boolean
  before?: { x: number; y: number }
  after?: { x: number; y: number }
  cursor?: { x: number; y: number }
  sent?: number
  clicks?: number
  applied?: boolean
  [key: string]: any
}

/** Azioni Win32 reali; ogni azione verifica il risultato e lancia errore se non applicata. */
export class Win32Input {
  private runner: InputRunner
  private ps: () => string
  private timeoutMs: number
  constructor(options: { runner?: InputRunner; powershell?: () => string; timeoutMs?: number } = {}) {
    this.runner = options.runner || defaultInputRunner
    this.ps = options.powershell || powershellExe
    this.timeoutMs = options.timeoutMs || 20000
  }

  async run(payload: Record<string, any>, signal?: AbortSignal, timeoutMs?: number): Promise<InputResult> {
    signal?.throwIfAborted()
    if (this.runner === defaultInputRunner && !payload.app && process.platform === 'win32') {
      const focus = foregroundState()
      if (focus.modal || focus.error) throw Error('Finestra modale o errore. Input sospeso.')
      payload = {...payload,handle:focus.handle}
    }
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64')
    const r = await this.runner(
      this.ps(),
      ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-Command', POWERSHELL_SCRIPT],
      {
        timeoutMs: timeoutMs || this.timeoutMs,
        env: { ...process.env, IRIS_INPUT_B64: encoded },
        signal
      }
    )
    let parsed: any = null
    const lines = String(r.stdout || '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!lines[i].startsWith('{')) continue
      try {
        parsed = JSON.parse(lines[i])
        break
      } catch {
        /* ignora righe non JSON */
      }
    }
    if (!parsed || parsed.ok !== true || r.code !== 0) {
      const detail =
        parsed?.error ||
        String(r.stderr || '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 240) ||
        'Input non applicato.'
      throw Error(String(detail))
    }
    if (!parsed.cursor) throw Error('Verifica posizione cursore non disponibile.')
    return parsed
  }

  async move(x: number, y: number, options: { steps?: number; delayMs?: number } = {}, signal?: AbortSignal) {
    const steps = Math.max(6, Math.min(6, Math.floor(Number(options.steps) || 6)))
    const delayMs = Math.max(1, Math.min(10, Math.floor(Number(options.delayMs) || 8)))
    return this.run({ action: 'move', x: Math.round(x), y: Math.round(y), steps, delayMs }, signal)
  }

  async click(
    x: number | undefined,
    y: number | undefined,
    options: { button?: 'left' | 'right' | 'middle'; count?: number; steps?: number; delayMs?: number } = {},
    signal?: AbortSignal
  ) {
    const button = options.button && options.button in MOUSE_FLAGS ? options.button : 'left'
    const flags = MOUSE_FLAGS[button]
    const count = Math.max(1, Math.min(3, Math.floor(Number(options.count) || 1)))
    const steps = Math.max(15, Math.min(25, Math.floor(Number(options.steps) || 20)))
    const delayMs = Math.max(6, Math.min(30, Math.floor(Number(options.delayMs) || Math.round(250 / steps))))
    const payload: any = { action: 'click', button, down: flags.down, up: flags.up, count, steps, delayMs }
    if (x !== undefined && y !== undefined) {
      payload.x = Math.round(x)
      payload.y = Math.round(y)
    }
    return this.run(payload, signal)
  }

  async scroll(notches: number, options: { x?: number; y?: number; button?: 'left' | 'right' | 'middle'; steps?: number; delayMs?: number } = {}, signal?: AbortSignal) {
    const n = Math.max(-20, Math.min(20, Math.round(Number(notches) || 0)))
    if (!n) throw Error('Quantità di scorrimento non valida.')
    const payload: any = { action: 'scroll', notches: n, button: 'left', down: 0x0002, up: 0x0004, count: 1, steps: 20, delayMs: 12 }
    if (options.x !== undefined && options.y !== undefined) {
      payload.x = Math.round(options.x)
      payload.y = Math.round(options.y)
    }
    return this.run(payload, signal)
  }

  async typeText(text: string, signal?: AbortSignal, app?: string) {
    const value = String(text ?? '').slice(0, 2000)
    if (!value) throw Error('Testo mancante.')
    return this.run({ action: 'type', text: value, ...(app ? { app: String(app).slice(0, 260) } : {}) }, signal)
  }

  async hotkey(spec: string, signal?: AbortSignal) {
    const parsed = parseHotkey(spec)
    const result = await this.run({ action: 'hotkey', mods: parsed.mods, vk: parsed.vk, normalized: parsed.normalized }, signal)
    return { ...result, hotkey: parsed.normalized }
  }
}
