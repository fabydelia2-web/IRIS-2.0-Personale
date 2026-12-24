// Build release-manifest.json from the final installer bytes and repository metadata.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')
const { execFileSync } = require('node:child_process')
const { version, dependencies } = require('../package.json')

const root = path.resolve(__dirname, '..')
const release = path.join(root, 'release')
const hashes = ['IRIS-Setup.exe', 'SHA256SUMS.txt']
const assets = hashes.map((name) => {
  const bytes = fs.readFileSync(path.join(release, name))
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex')
  return {
    filename: name,
    type: name.endsWith('.exe') ? 'Windows x64 installer (unsigned)' : 'SHA-256 checksum file',
    bytes: bytes.length,
    sha256,
    signed: false,
    signer: 'unsigned'
  }
})
const fileSha = (relative) => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, relative))).digest('hex')
const command = (cmd, args) => {
  try {
    if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(cmd)) {
      return execFileSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `${cmd} ${args.join(' ')}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    }
    return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}
const commit = process.env.GITHUB_SHA || command('git', ['rev-parse', 'HEAD']) || 'unknown'
const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
const buildDate = process.env.IRIS_BUILD_DATE_UTC || now
const publishDate = process.env.IRIS_PUBLISH_DATE_UTC || now
const workflowRun = process.env.IRIS_WORKFLOW_RUN || (process.env.GITHUB_RUN_ID
  ? `https://github.com/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
  : 'manual')
const manifest = {
  schema: '1.0',
  project: 'IRIS 2.0 Personale',
  version,
  tag: process.env.IRIS_TAG || 'v' + version,
  commit,
  build_date_utc: buildDate,
  publish_date_utc: publishDate,
  workflow_run: workflowRun,
  environment: {
    os: os.type() + ' ' + os.release() + ' (' + os.arch() + ')',
    architecture: os.arch(),
    node: process.versions.node,
    npm: command(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['--version']),
    python: command(process.env.IRIS_PYTHON_BUILD || 'python', ['--version']).replace(/^Python\s+/i, ''),
    electron: dependencies.electron,
    esbuild: dependencies.esbuild,
    inno_setup: '6.7.4',
    git: command('git', ['--version']),
    signing_tool: 'none (unsigned installer release)'
  },
  dependencies: {
    lockfile: 'package-lock.json',
    lockfile_sha256: fileSha('package-lock.json'),
    npm_audit: process.env.IRIS_NPM_AUDIT || 'see release notes',
    python_runtime_requirements: 'requirements-runtime.txt',
    python_runtime_requirements_sha256: fileSha('requirements-runtime.txt'),
    python_runtime_notes: 'Embedded Python 3.11.9 runtime with pinned third-party wheels; license inventory in Licenze/Python-runtime.txt inside the installed app. Pillow 13.0.0 advisory GHSA-rr9w-vmjp-9cg9 is tracked in docs/KNOWN-VULNERABILITIES.md.'
  },
  changelog: `https://github.com/fabydelia2-web/IRIS-2.0-Personale/blob/${process.env.IRIS_TAG || 'v' + version}/CHANGELOG.md`,
  assets,
  signer: 'unsigned',
  official: process.env.IRIS_OFFICIAL === '1' || process.env.GITHUB_ACTIONS === 'true'
}
fs.writeFileSync(path.join(release, 'release-manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log(JSON.stringify(manifest, null, 2))
