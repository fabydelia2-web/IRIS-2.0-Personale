const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const os = require('node:os')
const { execFileSync } = require('node:child_process')
const Module = require('node:module')
const esbuild = require('esbuild')
const mod = new Module(path.resolve('dist/print3d-test.cjs'))
mod.filename = mod.id
mod.require = (name) => (name === 'electron' ? {} : require(name))
mod._compile(
  esbuild.buildSync({
    stdin: {
      contents: ['tools', 'print3d', 'context-watcher', 'daemon']
        .map((name) => "export * from './src/main/" + name + "'")
        .join('\n'),
      resolveDir: process.cwd()
    },
    platform: 'node',
    bundle: true,
    external: ['electron', 'koffi'],
    write: false
  }).outputFiles[0].text,
  mod.id
)
const { clipboardText, liveContext, registerPrint3D, projectPath, hudAnchor, ToolRegistry, ToolGateway } =
  mod.exports
function temp(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-cad-'))
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }))
  return folder
}
function python(code, ...args) {
  return execFileSync('python', ['-B', '-X', 'utf8', '-c', code, ...args], {
    windowsHide: true,
    encoding: 'utf8',
    timeout: 60000
  })
}
test('appunti stringa, oggetto e dati inattesi senza TypeError', async () => {
  for (const value of [false, null, undefined, 1234, {}, [], { text: 3 }, { text: ['abc'] }])
    assert.equal(clipboardText(value), '')
  assert.equal(clipboardText('caffè'), 'caffè')
  assert.equal(clipboardText({ text: 'IRIS' }), 'IRIS')
  const signal = AbortSignal.abort()
  const result = await liveContext({ text: 'b'.repeat(3200) }, signal)
  assert.equal(result.clipboard, 'b'.repeat(3000))
  assert.equal((await liveContext({}, signal)).clipboard, '')
})
test('HUD centrato al 16% anche con monitor a coordinate negative', () => {
  assert.deepEqual(hudAnchor({ x: -1920, y: -100, width: 1920, height: 1080 }), [-1300, 73])
  assert.deepEqual(hudAnchor({ x: 0, y: 0, width: 2560, height: 1440 }), [940, 230])
})
test('gateway CAD, limite incluso e convalida parametri', async () => {
  const registry = new ToolRegistry()
  registerPrint3D(registry, assert.fail, async () => {
    throw Error('Chiamata inattesa')
  })
  const gw = new ToolGateway(registry)
  assert.equal(registry.list().length, 3)
  for (const x of [256, 256.01]) {
    const r = await gw.execute('cad_validate_build_plate', { x, y: 256, z: 256 }, { fromModel: true })
    assert.equal(r.status, 'ok')
    assert.equal(r.result.valid, x === 256)
  }
  for (const args of [
    { kind: 'box', z: 270 },
    { kind: 'stand', material: 'ABS' },
    { kind: 'gear', teeth: 1 },
    { kind: 'unknown' }
  ]) {
    assert.equal((await gw.execute('cad_generate_model', args)).status, 'error')
  }
  const result = await gw.execute('cad_open_bambu_studio', { path: 'C:\\Windows\\notepad.exe' })
  assert.equal(result.status, 'error')
})
test('apertura limitata ai file di progetto', (t) => {
  const folder = temp(t)
  const f = path.join(folder, 'modello.3mf')
  fs.writeFileSync(f, 'fixture')
  assert.equal(projectPath(f, folder), f)
  assert.throws(() => projectPath(f, path.join(folder, 'sub')))
  assert.throws(() => projectPath(f + '.exe', folder))
})
test('otto solidi reali, 3MF ricaricabili e assegnazioni AMS Lite', () => {
  const result = python(String.raw`
import sys, tempfile, pathlib, json, zipfile
sys.path.insert(0,'dist')
import cad_bridge as c
from lxml import etree as xml
import numpy as np
with tempfile.TemporaryDirectory() as work:
    c.ROOT=pathlib.Path(work)
    slots=[{'slot':i,'color':color} for i,color in zip([3,1,4,2],['#123456','#ABCDEF','#00AABB','#FF2211'])]
    for i,k in enumerate(sorted(c.KINDS)):
        mat=['PLA','PETG','TPU'][i%3]
        a=dict(kind=k,x=94,y=60,z=20,wall=2,material=mat,text='IRIS A1',ams=dict(slots=slots),preview=True)
        r=c.generate(a,c.ROOT)
        assert r['valid'] and r['volume']>0 and len(r['preview'])==4
        for key in ('stl','project'):
            mesh=c.trimesh.load_mesh(r[key])
            assert mesh.is_volume and mesh.is_watertight, (k,key)
            assert np.allclose(mesh.extents,r['size'],atol=.0001)
            assert np.isclose(mesh.volume/1000,r['volume'],atol=.001)
            assert c.run(dict(tool='cad_validate_build_plate',args=dict(path=r[key])))['valid']
        with zipfile.ZipFile(r['project']) as z:
            assert z.testzip() is None
            settings=json.loads(z.read('Metadata/project_settings.config'))
            assert settings['filament_type']==[mat]*4
            assert settings['printer_model']=='Bambu Lab A1'
            assert settings['filament_colour']==['#ABCDEF','#FF2211','#123456','#00AABB']
            config=xml.fromstring(z.read('Metadata/model_settings.config'))
            assert config.xpath('//part/metadata[@key="extruder"]/@value')==['3','1','4','2']
        if k=='box':
            assert np.isclose(r['volume'],(94*60*20-90*56*18)/1000)
    assert c.generate(dict(kind='box',x=256,y=256,z=256,previewOnly=True),c.ROOT)['valid']
    assert c.generate(dict(kind='gear',x=256,teeth=79,previewOnly=True),c.ROOT)['valid']
    for args in [dict(x=257),dict(wall=51),dict(ams={'slots':slots+[slots[0]]}),dict(ams={'slots':slots[:1]*2}),dict(material='ABS')]:
        try: c.generate(dict(kind='box',**args),c.ROOT)
        except ValueError: pass
        else: raise AssertionError(args)
    assert len(list(c.ROOT.iterdir()))==16
    assert c.plate([256]*3)['valid'] and not c.plate([256,257,1])['valid']
    print(len(c.KINDS))
`)
  assert.equal(result.trim(), '8')
})
test('bridge e anteprima offline WebGL, HUD dinamico', async (t) => {
  const folder = temp(t)
  const registry = new ToolRegistry()
  registerPrint3D(registry, assert.fail)
  const gw = new ToolGateway(registry)
  const response = await gw.execute(
    'cad_generate_model',
    { kind: 'organizer', preview: true, previewOnly: true },
    { fromModel: true }
  )
  assert.equal(response.status, 'ok', response.error)
  assert.ok(response.result.preview[0].indices)
  assert.equal(response.result.stl, undefined)
  fs.writeFileSync(path.join(folder, 'model.json'), JSON.stringify(response.result))
  esbuild.buildSync({
    stdin: {
      contents:
        "import {createRoot} from 'react-dom/client';import {Print3D} from './src/renderer/src/Print3D';createRoot(document.getElementById('root')).render(<Print3D/>)",
      loader: 'tsx',
      resolveDir: process.cwd()
    },
    bundle: true,
    jsx: 'automatic',
    outfile: path.join(folder, 'check.js'),
    platform: 'browser',
    define: { 'process.env.NODE_ENV': '"production"' }
  })
  fs.writeFileSync(
    path.join(folder, 'check.html'),
    '<link rel="stylesheet" href="check.css"><div id="root"></div><script src="check.js"></script>'
  )
  python(
    String.raw`
import json,pathlib,sys
from playwright.sync_api import sync_playwright
folder=pathlib.Path(sys.argv[1])
with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,args=['--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':1100,'height':750},offline=True)
    page.set_default_timeout(10000)
    page.add_init_script('window.iris={invoke:async()=>({status:"ok",result:'+ (folder/'model.json').read_text()+'})}')
    page.goto((folder/'check.html').as_uri())
    page.wait_for_selector('.cad-view canvas')
    assert page.locator('.cad-view canvas').evaluate('(c)=>c.width>100 && !!c.getContext("webgl2")')
    assert '100 mm' in page.locator('.cad-stats').inner_text()
    page.add_init_script('window.sizes=[];window.hud={subscribe:fn=>window.update=fn,send:(op,h)=>{if(op==="resize") sizes.push(h)}}')
    page.goto(pathlib.Path('dist/hud.html').resolve().as_uri())
    page.evaluate('update({type:"focus"})')
    page.evaluate('update({type:"status",text:"Elaboro…"})')
    assert page.evaluate('document.body.offsetHeight')==76
    page.evaluate('update({type:"token",text:"ciao"})')
    def wait_height(predicate):
        for _ in range(60):
            if predicate(page.evaluate('sizes.at(-1) || 0')):
                return
            page.wait_for_timeout(30)
        raise AssertionError(page.evaluate('sizes'))
    wait_height(lambda h: h > 105)
    page.evaluate('update({type:"status",text:"In ascolto…"})')
    wait_height(lambda h: h == 76)
    browser.close()
`,
    folder
  )
})
