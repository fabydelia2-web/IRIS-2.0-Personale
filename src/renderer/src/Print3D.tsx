import React, { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { Box, ExternalLink, RotateCcw, CheckCircle2 } from 'lucide-react'
import './print3d.css'

const models = {
  box: ['Scatola', 100, 70, 42],
  organizer: ['Organizzatore', 138, 90, 35],
  stand: ['Supporto da tavolo', 80, 45, 95],
  bracket: ['Staffa a L', 50, 65, 68],
  adapter: ['Adattatore conico', 42, 30, 50],
  toolholder: ['Portautensili', 105, 64, 90],
  nameplate: ['Targhetta', 110, 34, 4],
  gear: ['Ingranaggio', 56, 56, 9]
}
const initial = {
  kind: 'organizer',
  x: 138,
  y: 90,
  z: 35,
  wall: 2,
  rows: 2,
  columns: 3,
  teeth: 20,
  bore: 6,
  text: 'IRIS'
}
const palette = ['#34D8E5', '#FFF3DC', '#FF865F', '#9F85FF']
async function cad(tool: string, args: any) {
  const outcome = await window.iris.invoke(tool, args)
  if (outcome.status !== 'ok')
    throw Error(outcome.error || outcome.assessment?.why || 'Operazione non riuscita')
  return outcome.result
}
function bytes(encoded: string) {
  return Uint8Array.from(atob(encoded), (ch) => ch.charCodeAt(0)).buffer
}
function Viewport({ model, colors }) {
  const host = useRef<HTMLDivElement>(null)
  const illumination = useRef((v: number) => {})
  const [lux, setLux] = useState(100)
  const brightness = useRef(100)
  const reset = useRef(() => {})
  const [error, setError] = useState(false)
  useEffect(() => {
    if (!model || !host.current) return
    const container = host.current
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    } catch {
      setError(true)
      return
    }
    setError(false)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    container.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 3200)
    camera.up.set(0, 0, 1)
    const control = new OrbitControls(camera, renderer.domElement)
    const [x, y, z] = model.size
    const radius = Math.hypot(x, y, z) / 2
    control.minDistance = radius * 0.6
    control.maxDistance = Math.max(1300, radius * 12)
    control.enablePan = false
    const grid = new THREE.GridHelper(256, 32, 0x59efff, 0x245578)
    grid.rotation.x = Math.PI / 2
    grid.position.z = -0.1
    scene.add(grid)
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(256, 256),
      new THREE.MeshBasicMaterial({ color: 0x091c32, side: THREE.DoubleSide })
    )
    plate.position.z = -0.2
    scene.add(plate)
    const bounds = new THREE.Box3Helper(
      new THREE.Box3(new THREE.Vector3(-128, -128, 0), new THREE.Vector3(128, 128, 256)),
      0x4abde8
    )
    bounds.material.transparent = true
    bounds.material.opacity = 0.35
    scene.add(bounds)
    const light = new THREE.DirectionalLight(0xfff8ef, 2.1)
    light.position.set(-80, -100, 155)
    const rim = new THREE.DirectionalLight(0x9bdcff, 1.3)
    rim.position.set(65, 100, 80)
    scene.add(light, rim, new THREE.HemisphereLight(0xf7fbff, 0x9dacbf, 1.55))
    for (const part of model.preview) {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bytes(part.vertices)), 3))
      geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(part.indices)), 1))
      const material = new THREE.MeshStandardMaterial({
        color: colors[part.slot - 1],
        flatShading: true,
        roughness: 0.72
      })
      scene.add(new THREE.Mesh(geometry, material))
      const edges = new THREE.EdgesGeometry(geometry, 24)
      scene.add(
        new THREE.LineSegments(
          edges,
          new THREE.LineBasicMaterial({
            color: 0xffffff,
            opacity: 0.2,
            transparent: true
          })
        )
      )
    }
    const draw = () => renderer.render(scene, camera)
    illumination.current = (v) => {
      light.intensity = (2.1 * v) / 100
      rim.intensity = (1.3 * v) / 100
      draw()
    }
    illumination.current(brightness.current)
    const resize = () => {
      const w = container.clientWidth,
        h = container.clientHeight
      if (!w || !h) return
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
      draw()
    }
    reset.current = () => {
      control.target.set(0, 0, z / 2)
      camera.position
        .set(1, -1.55, 1.25)
        .normalize()
        .multiplyScalar((radius * 3.65) / Math.min(1, camera.aspect))
        .add(control.target)
      control.update()
      draw()
    }
    control.addEventListener('change', draw)
    resize()
    reset.current()
    const observer = new ResizeObserver(resize)
    observer.observe(container)
    return () => {
      observer.disconnect()
      control.dispose()
      scene.traverse((object: any) => {
        object.geometry?.dispose()
        object.material?.dispose()
      })
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
      illumination.current = () => {}
      reset.current = () => {}
    }
  }, [model, colors])
  return (
    <div className="cad-view">
      <div ref={host} className="cad-scene" />
      <span className="cad-view-label">PIATTO A1 · 256 mm</span>
      <button className="cad-reset" onClick={() => reset.current()} title="Ripristina vista">
        <RotateCcw size={16} />
        Ripristina
      </button>
      {error && <p>WebGL non disponibile su questo dispositivo.</p>}
      <label className="cad-light">
        Luce
        <input
          type="range"
          min="0"
          max="200"
          value={lux}
          onChange={(e) => {
            brightness.current = Number(e.target.value)
            setLux(brightness.current)
            illumination.current(brightness.current)
          }}
        />
      </label>
      <small>Trascina per ruotare · Rotella per lo zoom</small>
    </div>
  )
}
export function Print3D() {
  const [params, setParams] = useState(initial)
  const [colors, setColors] = useState(palette)
  const [enabled, setEnabled] = useState([true, false, false, false])
  const [material, setMaterial] = useState('PLA')
  const [model, setModel] = useState<any>()
  const [saved, setSaved] = useState<any>()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const kind = params.kind
  const slots = colors.flatMap((color, i) => (enabled[i] ? [{ slot: i + 1, color }] : []))
  const args = { ...params, material, ams: { slots } }
  const [revision, setRevision] = useState(0)
  const pending = useRef<Promise<void>>(Promise.resolve())
  const dirty = () => {
    setRevision((v) => v + 1)
    setSaved(undefined)
    setError('')
  }
  function update(key: string, value: any) {
    dirty()
    if (key === 'kind') {
      const [, x, y, z] = models[value]
      setParams({ ...initial, kind: value, x, y, z })
      if (value === 'nameplate' && slots.length === 1) setEnabled([true, true, false, false])
    } else setParams((p) => ({ ...p, [key]: value }))
  }
  useEffect(() => {
    let active = true
    setModel(undefined)
    setBusy('Calcolo anteprima…')
    const timer = setTimeout(() => {
      // Only one Python preview at a time. Skip superseded edits before spawn.
      pending.current = pending.current.then(async () => {
        if (!active) return
        try {
          const next = await cad('cad_generate_model', {
            ...args,
            preview: true,
            previewOnly: true
          })
          if (active) setModel(next)
        } catch (e) {
          if (active) setError(e.message)
        } finally {
          if (active) setBusy('')
        }
      })
    }, 350)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [revision])
  async function save() {
    setBusy('Salvataggio…')
    setError('')
    try {
      const result = await cad('cad_generate_model', args)
      const check = await cad('cad_validate_build_plate', {
        path: result.project
      })
      if (!check.valid) throw Error('Validazione del progetto non superata')
      setSaved(result)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }
  async function open() {
    setBusy('Apertura…')
    setError('')
    try {
      await cad('cad_open_bambu_studio', { path: saved.project })
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }
  const number = (key, label, max = 256, min = 0.4, step = 0.1) => (
    <label>
      {label}
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={params[key] ?? ''}
        onChange={(e) => update(key, e.target.value === '' ? null : Number(e.target.value))}
      />
    </label>
  )
  return (
    <section className="cad">
      <header>
        <div>
          <h1>Stampa 3D</h1>
          <p>Bambu Lab A1 Combo · Ugello 0,4 mm</p>
        </div>
        <span>256 × 256 × 256 mm</span>
      </header>
      <div className="cad-layout">
        <fieldset disabled={busy === 'Salvataggio…' || busy === 'Apertura…'}>
          <label>
            Modello
            <select value={kind} onChange={(e) => update('kind', e.target.value)}>
              {Object.entries(models).map(([id, [label]]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <div className="cad-heading">Dimensioni · mm</div>
          <div className="cad-fields">
            {number('x', kind === 'gear' ? 'Ø esterno' : kind === 'adapter' ? 'Ø base' : 'Larghezza X')}
            {kind !== 'gear' && number('y', kind === 'adapter' ? 'Ø uscita' : 'Profondità Y')}
            {number('z', 'Altezza Z')}
            {!['gear', 'nameplate'].includes(kind) && number('wall', 'Parete')}
            {['organizer', 'toolholder'].includes(kind) && (
              <>
                {number('columns', 'Colonne', 12, 1, 1)}
                {number('rows', 'Righe', 10, 1, 1)}
              </>
            )}
            {kind === 'gear' && (
              <>
                {number('teeth', 'Denti', 80, 8, 1)}
                {number('bore', 'Ø foro')}
              </>
            )}
          </div>
          {kind === 'nameplate' && (
            <label>
              Testo in rilievo
              <input value={params.text} maxLength={18} onChange={(e) => update('text', e.target.value)} />
            </label>
          )}
          <label>
            Filamento
            <select
              value={material}
              onChange={(e) => {
                setMaterial(e.target.value)
                dirty()
              }}
            >
              {['PLA', 'PETG', 'TPU'].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <div className="cad-heading">AMS Lite · {slots.length} di 4</div>
          <div className="cad-slots">
            {colors.map((c, i) => (
              <div key={i} className={enabled[i] ? 'selected' : ''}>
                <button
                  aria-pressed={enabled[i]}
                  style={{ '--filament': c } as React.CSSProperties}
                  title={'Attiva o disattiva slot ' + (i + 1)}
                  onClick={() => {
                    if (enabled[i] && slots.length === 1) return
                    setEnabled(enabled.map((v, j) => (j === i ? !v : v)))
                    dirty()
                  }}
                >
                  {i + 1}
                </button>
                <input
                  aria-label={'Colore slot ' + (i + 1)}
                  type="color"
                  value={c}
                  onChange={(e) => {
                    setColors(colors.map((v, j) => (i === j ? e.target.value : v)))
                    setSaved(undefined)
                  }}
                />
              </div>
            ))}
          </div>
          <small>
            {material === 'TPU'
              ? 'TPU generico · verifica la compatibilità del filamento prima di usare AMS Lite.'
              : kind === 'nameplate'
                ? 'Primo slot per la base, successivi per il testo.'
                : 'I colori seguono strati orizzontali dal basso verso l’alto.'}
          </small>
        </fieldset>
        <div className="cad-preview">
          <Viewport model={model} colors={colors} />
          <div className="cad-stats">
            {['X', 'Y', 'Z'].map((axis, i) => (
              <div key={axis}>
                {axis}
                <b>{model ? +model.size[i].toFixed(2) : '—'} mm</b>
              </div>
            ))}
            <div>
              Volume<b>{model ? model.volume : '—'} cm³</b>
            </div>
          </div>
          <div className={'cad-result' + (error ? ' invalid' : '')} role="status">
            {error ||
              busy ||
              (saved ? (
                <>
                  <CheckCircle2 size={16} />{' '}
                  <span>
                    {saved.stl}
                    <br />
                    {saved.project}
                  </span>
                </>
              ) : (
                model && (
                  <>
                    <CheckCircle2 size={16} /> Solido chiuso · Dimensioni compatibili con A1
                  </>
                )
              ))}
          </div>
          <div className="cad-actions">
            <button disabled={!!busy || !model} onClick={save}>
              <Box size={17} />
              Genera STL + 3MF
            </button>
            <button disabled={!!busy || !saved} onClick={open}>
              <ExternalLink size={16} />
              Apri in Bambu Studio
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
