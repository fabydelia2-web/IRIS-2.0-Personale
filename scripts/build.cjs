const esbuild = require('esbuild'),
  fs = require('fs')
fs.mkdirSync('dist', { recursive: true })
const nodePaths = process.env.IRIS_ISOLATED_BUILD === '1' && process.env.NODE_PATH ? [process.env.NODE_PATH] : []
const common = { nodePaths, bundle: true, logLevel: 'info', minify: false, legalComments: 'eof', charset: 'utf8' }
esbuild.buildSync({
  ...common,
  entryPoints: {
    main: 'src/main/index.ts',
    preload: 'src/preload.cjs',
    listen: 'src/main/listen.cjs',
    document: 'src/main/document.cjs',
    'plugin-runner': 'src/main/plugin-runner.cjs',
    'docs-test': 'src/main/logic/read-document.ts',
    'speech-test': 'src/main/speech.ts'
  },
  outdir: 'dist',
  outExtension: { '.js': '.cjs' },
  platform: 'node',
  external: ['electron', 'vosk-koffi', 'koffi', 'unpdf'],
  target: 'node22',
  format: 'cjs',
  loader: { '.ts': 'tsx' }
})
esbuild.buildSync({
  ...common,
  entryPoints: ['src/renderer/src/main.tsx'],
  outfile: 'dist/app.js',
  loader: { '.woff2': 'file' },
  jsx: 'automatic',
  platform: 'browser',
  define: { 'process.env.NODE_ENV': '"production"' },
  minify: true,
  target: 'chrome135'
})
for (const n of ['index.html', 'audio-worklet.js', 'iris.ico', 'iris.png'])
  fs.copyFileSync('assets/' + n, 'dist/' + n)
fs.copyFileSync('LICENSE-IRIS.txt', 'dist/LICENSE-IRIS.txt')

for (const name of ['hud.html', 'hud.js']) fs.copyFileSync('src/renderer/' + name, 'dist/' + name)
for (const name of ['os_bridge.py','cad_bridge.py']) fs.copyFileSync('scripts/' + name, 'dist/' + name)
require('./desktop.cjs')()
