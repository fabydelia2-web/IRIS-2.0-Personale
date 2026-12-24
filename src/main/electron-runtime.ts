// Accesso dinamico a Electron: i moduli possono essere caricati anche fuori dall'app
// (test Node, script di collaudo) senza eseguire il bootstrap di node_modules/electron.
export function electronRuntime(): any {
  try {
    const pkg = 'electr' + 'on'
    if (typeof module !== 'undefined' && typeof (module as any).require === 'function')
      return process.versions.electron ? (module as any).require(pkg) : undefined
    return typeof require === 'function' ? require(pkg) : undefined
  } catch {
    return undefined
  }
}
