const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

module.exports = function updateDesktop(packaged) {
  if (process.platform !== 'win32' || process.env.IRIS_ISOLATED_BUILD === '1') return
  const root = path.resolve(__dirname, '..')
  const target = packaged || path.join(root, 'node_modules/electron/dist/electron.exe')
  if (!fs.statSync(target).isFile()) throw Error('Eseguibile non disponibile.')
  const command = String.raw`
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'
    $folder = Join-Path $env:USERPROFILE 'Desktop'
    $shell = New-Object -ComObject WScript.Shell
    $names = @('IRIS 2.0 Personale - aggiornato.lnk')
    if (Test-Path -LiteralPath (Join-Path $folder 'IRIS 2.0 Personale.lnk')) {
      $names += 'IRIS 2.0 Personale.lnk'
    }
    foreach ($name in $names) {
      $file = Join-Path $folder $name
      $link = $shell.CreateShortcut($file)
      $link.TargetPath = $env:IRIS_EXE
      $link.Arguments = [string]$env:IRIS_ARGS
      $link.WorkingDirectory = $env:IRIS_WORK
      $link.IconLocation = $env:IRIS_ICON + ',0'
      $link.Description = 'IRIS 2.0 Personale'
      $link.Save()
      $saved = $shell.CreateShortcut($file)
      if ($saved.TargetPath -ne $env:IRIS_EXE -or $saved.Arguments -ne [string]$env:IRIS_ARGS) { throw 'Collegamento non aggiornato' }
      Write-Output $file
    }`
  execFileSync(
    path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')],
    {
      windowsHide: true,
      stdio: 'inherit',
      env: {
        ...process.env,
        IRIS_EXE: target,
        IRIS_ARGS: packaged ? '' : '"' + root + '"',
        IRIS_WORK: packaged ? path.dirname(target) : root,
        IRIS_ICON: packaged || path.join(root, 'assets/iris.ico')
      }
    }
  )
}
