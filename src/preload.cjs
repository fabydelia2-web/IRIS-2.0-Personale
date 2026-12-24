const { contextBridge, ipcRenderer } = require('electron')
const allowed = new Set(
  'cad_generate_model cad_validate_build_plate cad_open_bambu_studio hud-status jobs job-start job-stop job-open job-folder task-list task-add task-pause task-resume task-cancel task-retry task-priority task-stop-all task-approve task-reject task-orchestrate agents-list agents-roles agent-models tools-list tool-run tool-approve tool-reject tool-operations vision-start vision-stop vision-status vision-display vision-targets vision-target memory-archive memory-update memory-delete memory-search memory-export memory-import memory-user-delete memory-users memory-user-save piper-status piper-install firstrun-get firstrun-complete firstrun-pull-model firstrun-open-ollama voice-model-status voice-model-install voce-config voce-salva plugins-list plugins-set mcp-status mcp-save mcp-connect selfdev-list selfdev-analyze selfdev-draft selfdev-chat selfdev-propose selfdev-request-apply selfdev-apply selfdev-rollback live-select brain-test-active telegram-get telegram-save telegram-pair identity-get identity-save identity-open identity-close identity-console identity-import brain-get brain-save brain-test motori seleziona-modello-locale seleziona-motore catalogo-api prova-api apri-gateway status agenda begin-chat stop-chat abort-chat get-history add-message clear-history save-core-memory search-core-memory forget save-note get-notes delete-note load-workflows save-workflows start-voice voice-mode stop-voice synthesize stop-synthesis capture list-monitors select-file dropped-file open-app search-web open-map open-folder settings get-settings weather device system-stats search-files notify autonomia-status autonomia-set computer-stop'.split(
    ' '
  )
)
const invoke = (name, ...args) =>
  allowed.has(name) ? ipcRenderer.invoke(name, ...args) : Promise.reject(new Error('Canale non disponibile'))
function subscribe(fn) {
  const handler = (_event, message) => {
    const report = error => console.error('Errore listener iris-event', message?.type, error)
    try {
      Promise.resolve(fn(message)).catch(report)
    } catch (error) {
      report(error)
    }
  }
  ipcRenderer.on('iris-event', handler)
  return () => ipcRenderer.removeListener('iris-event', handler)
}
if (location.pathname.endsWith('/hud.html')) {
  contextBridge.exposeInMainWorld('hud', {
    send: (op, text) => ipcRenderer.send('hud-control', op, text),
    subscribe
  })
} else {
  contextBridge.exposeInMainWorld('electron', { ipcRenderer: { invoke } })
  contextBridge.exposeInMainWorld('iris', {
    invoke,
    frame: (pcm) => {
      if (pcm instanceof ArrayBuffer && pcm.byteLength <= 16384) ipcRenderer.send('audio-frame', pcm)
    },
    control: (action) => ipcRenderer.send('title', action),
    subscribe
  })
}
