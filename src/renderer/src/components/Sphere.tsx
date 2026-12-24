import React, { useEffect, useRef } from 'react'

const tau = Math.PI * 2
const { cos, sin } = Math
function Surface({ active, level, reduce, small = false }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const phase = useRef(active)
  phase.current = active
  useEffect(() => {
    const canvas = ref.current!
    const c = canvas.getContext('2d')
    if (!c) return
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let w = 0,
      h = 0,
      t = 0,
      last = 0,
      frame = 0,
      power = 0,
      px = 0,
      py = 0
    const particles = Array.from({ length: small ? 0 : 1100 }, () => [
      Math.random() * tau,
      Math.random() * 2 - 1,
      Math.random()
    ])
    const stars = particles.slice(0, 260)
    function size() {
      const d = Math.min(devicePixelRatio, 1.75)
      w = canvas.clientWidth
      h = canvas.clientHeight
      canvas.width = w * d
      canvas.height = h * d
      c.setTransform(d, 0, 0, d, 0, 0)
    }
    function move(e: PointerEvent) {
      px = e.offsetX / w - 0.5
      py = e.offsetY / h - 0.5
    }
    const reset = () => {
      px = py = 0
    }
    const ro = new ResizeObserver(size)
    ro.observe(canvas)
    canvas.onpointermove = move
    canvas.onpointerleave = reset
    size()
    let hidden = false
    function sync() {
      cancelAnimationFrame(frame)
      frame = hidden || document.hidden ? 0 : requestAnimationFrame(draw)
    }
    const hide = () => { hidden = true; sync() }
    const show = () => { hidden = false; sync() }
    function draw(now: number) {
      if (hidden || document.hidden) return
      frame = requestAnimationFrame(draw)
      const quiet = reduce || motion.matches
      const activeFrame = ['thinking','talking','listening'].includes(phase.current)
      if (!w || !h || now - last < (quiet ? 150 : activeFrame ? 15 : 50)) return
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const thinking = phase.current === 'thinking',
        talk = phase.current === 'talking',
        mic = phase.current === 'listening'
      power += (Math.min(1, level.current || 0) - power) * 0.45
      if (!quiet) t += dt * (thinking ? 2.6 : 1 + power * 2)
      const hue = thinking ? 37 : talk ? 166 : mic ? 189 : 188
      const shift = thinking ? 12 : talk ? 30 : mic ? 47 : 76
      const color = (x = 0, a = 1, l = 63) => 'hsla(' + (hue + shift * x) + ',100%,' + l + '%,' + a + ')'
      c.clearRect(0, 0, w, h)
      c.save()
      c.translate(w / 2, h / 2)
      const r = Math.min(w * 0.235, h * 0.345, 196)
      const grad = c.createLinearGradient(-w / 2, 0, w / 2, 0)
      grad.addColorStop(0, color(0.1, 0.4))
      grad.addColorStop(0.33, color(0))
      grad.addColorStop(0.67, color(0.55))
      grad.addColorStop(1, color(1, 0.75))
      if (small) {
        c.fillStyle = grad
        for (let i = 0; i < 41; i++) {
          const v = (0.5 + 0.5 * sin(i * 0.86 + t * 5)) * (0.6 + 0.4 * sin(i * 0.4 - t * 3))
          const y = 1 + v * (4 + power * 12 + (talk || mic ? 4 : 0))
          c.fillRect(((i - 20) * w) / 42, -y, 2, 2 * y)
        }
        c.restore()
        return
      }
      function glow(x, y, r, shade, opacity) {
        const g = c.createRadialGradient(x, y, 0, x, y, r)
        g.addColorStop(0, color(shade, opacity, 81))
        g.addColorStop(0.28, color(shade, opacity * 0.54))
        g.addColorStop(1, color(shade, 0))
        c.fillStyle = g
        c.fillRect(x - r, y - r, 2 * r, 2 * r)
      }
      c.globalCompositeOperation = 'lighter'
      glow(-r * 0.36, 0, r * 1.95, 0, 0.19)
      glow(r * 0.44, 0, r * 1.93, 0.84, 0.21)
      c.fillStyle = grad
      for (const [a, b, d] of stars) {
        c.globalAlpha = 0.25 + 0.22 * sin(a * 7 + t)
        c.fillRect((a / tau - 0.5) * w, b * h * 0.49 + sin(t + a) * 5, d * 2, d * 2)
      }
      // Layered filaments carry the audio envelope across the whole viewport.
      c.strokeStyle = grad
      for (let j = 0; j < 36; j++) {
        c.beginPath()
        const f = j / 35
        for (let x = -w / 2; x <= w / 2; x += 4) {
          const u = (x / w) * tau
          const y =
            r *
            ((0.17 + power * 0.22) * sin(u * 2.35 + t * 0.7 + f * 3) +
              0.1 * cos(u * 4 - t * 0.66 + f * 4) +
              0.21 * sin(u * 1.52 - t * 0.42) +
              0.45 * (f - 0.5))
          c.lineTo(x, y)
        }
        c.globalAlpha = j % 9 === 0 ? 0.34 : 0.105
        c.lineWidth = j % 9 === 0 ? 1.2 : 0.68
        c.stroke()
      }
      c.globalAlpha = 1
      c.translate(px * r * 0.11, py * r * 0.1)
      c.scale(1 + power * 0.07, 1 + power * 0.07)
      function ring(radius, start, length, stroke, width = 1, axis = 1, angle = 0) {
        c.beginPath()
        c.ellipse(0, 0, r * radius, r * radius * axis, angle, start, start + length)
        c.strokeStyle = stroke
        c.lineWidth = width
        c.stroke()
      }
      ring(1.34, 0, tau, color(0.28, 0.18))
      ring(1.17, 0, tau, color(0.18, 0.28))
      for (let i = 0; i < 144; i++) {
        const a = (i * tau) / 144
        const l = i % 6 === 0 ? 1.31 : 1.26 + power * 0.06 * (1 + sin(a * 14 + t * 7))
        c.beginPath()
        c.moveTo(r * 1.23 * cos(a), r * 1.23 * sin(a))
        c.lineTo(r * l * cos(a), r * l * sin(a))
        c.strokeStyle = color(0.47 + 0.46 * cos(a), i % 6 === 0 ? 0.8 : 0.38)
        c.stroke()
      }
      for (let i = 0; i < 4; i++) {
        const a = (i * tau) / 4 + t * 0.19
        ring(1.34, a, 0.47, color(i % 2, 0.87), 2)
        ring(1.18, -a, 0.83, color(i % 2, 0.65), 1.6)
        const x = r * 1.34 * cos(a),
          y = r * 1.34 * sin(a)
        glow(x, y, 11, i % 2, 1)
        c.fillStyle = 'white'
        c.fillRect(x - 1.6, y - 1.6, 3.2, 3.2)
      }
      // A translucent shell, inclined gyroscopes and rotating spherical point cloud.
      const shell = c.createRadialGradient(0, 0, 0, 0, 0, r)
      shell.addColorStop(0, color(0.6, 0.11))
      shell.addColorStop(0.79, color(0.4, 0.02))
      shell.addColorStop(0.98, color(0.3, 0.37))
      shell.addColorStop(1, color(0.1, 0.08))
      c.fillStyle = shell
      c.beginPath()
      c.arc(0, 0, r, 0, tau)
      c.fill()
      for (let i = 0; i < 5; i++) {
        const a = t * 0.22 + i * 1.23 + px
        ring(1.08, 0, tau, color(i / 5, 0.41), 0.85, 0.35 + 0.22 * sin(t * 0.4 + i), a)
      }
      for (const [a, b, d] of particles) {
        const q = a + t * (0.4 + d * 0.15)
        const rad = r * Math.sqrt(1 - b * b) * (0.76 + 0.24 * d)
        const x = cos(q) * rad,
          y = b * r * (0.76 + 0.24 * d),
          z = sin(q) * 0.5 + 0.5
        c.fillStyle = grad
        c.globalAlpha = 0.2 + 0.73 * z
        c.fillRect(x, y, 1.75 * z + 0.45, d * 1.8 + 0.55)
        if (d > 0.96) glow(x, y, 5, (x / r) * 0.5 + 0.5, 0.8)
      }
      c.globalAlpha = 1
      for (let i = 0; i < 24; i++) {
        c.beginPath()
        for (let k = 0; k <= 180; k++) {
          const a = (k * tau) / 180
          const rad =
            r *
            (0.78 +
              0.12 * sin(3 * a + t + i * 0.21) +
              0.085 * sin(a * 5 - t * 1.2 + i * 0.34) +
              0.05 * sin(11 * a + i * 0.2 + t))
          c.lineTo(cos(a) * rad, sin(a) * rad)
        }
        c.strokeStyle = grad
        c.globalAlpha = i % 6 === 0 ? 0.73 : 0.24
        c.lineWidth = 0.85
        c.stroke()
      }
      c.globalAlpha = 1
      glow(0, 0, r * 0.58, 0.24, 0.8)
      glow(0, 0, r * 0.26, 0, 1)
      c.scale(1, 0.055)
      glow(0, 0, r * 1.55, 0.14, 0.95)
      c.restore()
    }
    window.addEventListener('window:hidden', hide)
    window.addEventListener('window:shown', show)
    document.addEventListener('visibilitychange', sync)
    sync()
    return () => {
      window.removeEventListener('window:hidden', hide)
      window.removeEventListener('window:shown', show)
      document.removeEventListener('visibilitychange', sync)
      cancelAnimationFrame(frame)
      ro.disconnect()
      canvas.onpointermove = canvas.onpointerleave = null
    }
  }, [reduce, small, level])
  return <canvas aria-hidden="true" ref={ref} className={small ? 'spectrum' : 'neural'} />
}
export default Surface
export function Spectrum(props) {
  return <Surface {...props} small />
}
