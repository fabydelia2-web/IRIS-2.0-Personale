const input = document.querySelector('input'),
  panel = document.querySelector('main')
const answer = document.querySelector('#answer'),
  output = document.querySelector('output')
let height = 76
new ResizeObserver(() => {
  const next = Math.ceil(76 + answer.getBoundingClientRect().height)
  if (next !== height) {
    height = next
    window.hud.send('resize', next)
  }
}).observe(answer)
function status(text, busy = false) {
  input.placeholder = text || 'Chiedi a IRIS…'
  panel.classList.toggle('busy', busy)
  panel.classList.toggle('listen',busy && !/^Elaboro/i.test(text))
  panel.classList.toggle('reply',false)
  output.textContent = ''
  answer.style.height = '0px'
  if (height !== 76) {
    height = 76
    window.hud.send('resize', height)
  }
}
for (const id of ['main', 'mic', 'stop'])
  document.getElementById(id).onclick = () => {
    if (id === 'mic') status('In ascolto…', true)
    window.hud.send(id)
  }
document.querySelector('form').onsubmit = (e) => {
  e.preventDefault()
  if (!input.value.trim()) return
  window.hud.send('submit', input.value)
  input.value = ''
  status('Elaboro…', true)
}
window.onkeydown = (e) => {
  if (e.key === 'Escape') window.hud.send('stop')
}
window.hud.subscribe(({ type, text }) => {
  if (type === 'dismiss') {
    panel.classList.remove('open')
    return
  }
  if (type === 'focus') {
    status('')
    answer.getAnimations().forEach((animation) => animation.finish())
    panel.classList.add('open')
    input.focus()
  } else if (type === 'response' || type === 'token') {
    panel.classList.toggle('busy', type === 'token')
    panel.classList.toggle('listen',false)
    panel.classList.toggle('reply',true)
    input.placeholder = 'Chiedi a IRIS…'
    if (type === 'token') {
      output.textContent += String(text || '')
      output.scrollTop = output.scrollHeight
      answer.style.height = '56px'
      height = 132
      window.hud.send('resize', height)
      return
    }
    const raw = String(text || '').trim()
    let reply = raw
    if (/^(?:\x60{3}(?:json)?\s*)?[\[{]/i.test(raw) || /"live_context"\s*:/i.test(raw)) {
      reply = 'Ho ricevuto dati tecnici senza una risposta in italiano.'
      try {
        const data = JSON.parse(raw.replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi,''))
        const message = data.answer || data.response || data.message?.content || data.text
        if (typeof message === 'string' && !/^\s*[\[{]|"live_context"/i.test(message)) reply = message
      } catch {
        console.warn('HUD: risposta strutturata non leggibile')
      }
    }
    output.textContent = reply
    answer.style.height = output.textContent ? output.offsetHeight + 'px' : '0px'
    output.scrollTop = 0
  } else status(text, type === 'partial' || /^(In ascolto|Elaboro)/i.test(text))
})
