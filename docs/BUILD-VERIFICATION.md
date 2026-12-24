# Verifiable builds and release provenance

[Italiano](BUILD-VERIFICATION.it.md)

This guide explains how the community can rebuild IRIS 2.0 Personale, which checks are automatic, and how the official installer is built.

**Current status (3.2.0):** published on 2026-12-24 on the [canonical repository](https://github.com/fabydelia2-web/IRIS-2.0-Personale) with the official **unsigned** Windows installer `IRIS-Setup.exe`, `release-manifest.json`, `SHA256SUMS.txt` and source archive. The previous 3.1.1 release remains source-only. The Windows workflow in `.github/workflows/windows.yml` verifies the source tree and package on a clean runner for pushes to `main` and pull requests. The `.github/workflows/installer.yml` workflow, triggered by `v*` tags or manually, builds and publishes the installer for future releases with manifest and checksums; it does not sign binaries yet or generate provenance attestations.

## Chain of trust for a release

A release is traceable when a user can follow every link without guessing:

```text
signed or annotated tag
        ↓
exact Git commit SHA (clean tree)
        ↓
GitHub Actions run / recorded local build environment
        ↓
build outputs + packaged artifacts (final bytes)
        ↓
release-manifest.json + SHA256SUMS.txt (hashes of final bytes)
        ↓
optional Windows Authenticode signature + timestamp
        ↓
GitHub Release on the canonical repository
```

Every release note and manifest must contain the full commit SHA, tag, version, build UTC timestamp, publication UTC timestamp, change list link, artifact hashes and signature status. A release built from a dirty working tree or from an unrecorded local folder must not be presented as official.

## What already exists in the repository

- `package-lock.json` pins **178** dependency entries with resolved npm registry URLs and SHA-512 integrity values. `docs/dependencies.csv` mirrors that inventory and is checked by `.github/check.py`.
- `.github/workflows/windows.yml` pins each GitHub Action to a full commit SHA, uses `permissions: contents: read`, sets `IRIS_ISOLATED_BUILD=1`, uses Node.js **26.2.0** and Python **3.11**, then runs:
  - `python .github/check.py` (dependency inventory, bilingual links, blocked paths, secret-pattern scan over Git objects);
  - `npm.cmd audit --audit-level=moderate`;
  - `npm.cmd ci`;
  - `node node_modules/electron/install.js`;
  - `npm.cmd run build`;
  - `npm.cmd test` (243 Node tests in the audited snapshot);
  - `node scripts/pack.cjs`;
  - a post-package check that the executable file version equals `package.json` and that `dist/main.cjs`, `dist/preload.cjs` and `dist/app.js` match the copies inside `release/IRIS Personale <version>`.
- `scripts/build.cjs` bundles the main process, preload and renderer with `esbuild` **0.28.2**, copies assets and Python bridge scripts, and does not minify the Node bundles. `scripts/pack.cjs` builds a portable folder from the locally installed Electron **45.8.2** runtime, rewrites the executable icon and version resources with `resedit` **3.1.1**, and includes the embedded Python runtime.
- `scripts/runtime.cjs` builds `build/python-runtime` from embedded Python **3.11.9** (pinned URL and SHA-256 `009d6bf7e3b2ddca3d784fa09f90fe54336d5b60f0e0f305c37f400bf83cfd3b`) and the dependencies pinned in `requirements-runtime.txt`; it produces `THIRD_PARTY_LICENSES.txt` and a `LICENSES` folder. `pack.cjs` copies the runtime to `resources/python` and the inventory to `Licenze/Python-runtime.txt`.
- `installer/IRIS-Setup.iss` and `scripts/installer.cjs` compile the per-user Windows 10/11 x64 installer with Inno Setup **6.7.4**, check for the app and Python runtime, and generate `release/IRIS-Setup.exe` plus `SHA256SUMS.txt`. `scripts/release-manifest.cjs` generates `release-manifest.json` from final assets. The installer is unsigned.
- `.github/workflows/installer.yml` runs on `v*` tags or `workflow_dispatch`: checks, build, Python runtime, package, verified download of Inno Setup 6.7.4, installer compilation, silent install/uninstall test, manifest generation, artifact upload and publishing assets to the tag release. It does not modify existing releases for other tags.
- `scripts/archive.py` can create local source and portable ZIPs plus `SHA256SUMS.txt`, and `scripts/export_full_source.py` creates a local source export. These are development utilities, not a GitHub release pipeline; `export_full_source.py` also writes to the user's Documents/Desktop paths and must not be used unchanged as an official publishing tool.
- Dependabot is configured for weekly npm and GitHub Actions updates (`.github/dependabot.yml`).

### Known gaps in the current build pipeline

- The installer and executable are unsigned: there is no code-signing certificate (see [code signing](CODE-SIGNING.md)). The workflow does not record GitHub provenance attestations.
- `scripts/pack.cjs` copies `models/` and `gateway/FreeLLMAPI-0.16.79/` automatically **if those folders exist in the build directory** in unpackaged mode; the packaged app ignores local `models/` and downloads Vosk models into the profile. An official release build must still run in a clean checkout without local models or gateway folders, or explicitly include pinned components with hashes, licenses and notices.
- The `windows.yml` workflow runs on `main` and pull requests; `installer.yml` runs on tags. Release 3.2.0 was built and verified locally on the public repository copy and published by the maintainer; the installer workflow is ready for future releases.
- The installer is not proven bit-for-bit reproducible (timestamps, LZMA2 compression, Electron runtime, Python wheels). See the assessment below.
- Clean virtual machine/Windows testing was not performed for 3.2.0; a dedicated test path and profile were used on the build machine. Future releases should add a clean-runner or VM test.

## Rebuild and verify from source

Use a disposable Windows profile or clean virtual machine, a new empty folder and the exact release tag. Do not reuse a personal project directory.

```powershell
git clone <canonical-repository-url> iris-verify
Set-Location .\iris-verify
git checkout <tag>
git rev-parse HEAD
git status --porcelain

$env:IRIS_ISOLATED_BUILD = '1'
npm.cmd ci
npm.cmd audit --audit-level=moderate
node node_modules/electron/install.js
npm.cmd run build
npm.cmd test
```

Requirements:

- `git rev-parse HEAD` must equal the commit in the release manifest.
- `git status --porcelain` must be empty.
- `npm.cmd ci` must finish with exit code 0; it replaces `node_modules` from the lockfile.
- `npm.cmd test` must report all tests passing and no unexpected skips. The audited 3.2.0 snapshot reported **243/243** passing.
- Compare any published hashes for `dist/main.cjs`, `dist/preload.cjs` and `dist/app.js` with your local build where the environment matches. If bytes differ, compare the toolchain and report the difference; do not assume full reproducibility until tested.
- Optional checks are listed in [development](DEVELOPMENT.md). Missing Ollama, models, microphone, Vosk/Piper resources or GPU mean blocked coverage, not a passing result.

To verify the portable package locally and, with Python 3.11 and Inno Setup 6.7.4, rebuild the installer:

```powershell
node scripts/pack.cjs
$v = (Get-Content package.json -Raw | ConvertFrom-Json).version
$dir = "release/IRIS Personale $v"
foreach ($file in 'main.cjs','preload.cjs','app.js') {
  $a = (Get-FileHash "dist/$file").Hash
  $b = (Get-FileHash "$dir/resources/app/dist/$file").Hash
  if ($a -ne $b) { throw "Hash mismatch: $file" }
}
# Only to rebuild the setup: requires Inno Setup 6.7.4
node scripts/runtime.cjs
node scripts/pack.cjs
$env:IRIS_OFFICIAL = '1'
node scripts/installer.cjs
node scripts/release-manifest.cjs
Get-FileHash -Algorithm SHA256 -LiteralPath .\release\IRIS-Setup.exe
```

A local portable folder is for testing; the installer is official only when published from the canonical repository Releases page and matching manifest and checksums. The Python runtime can be reused if `build/python-runtime/.runtime-ready` exists; use `node scripts/runtime.cjs --force` to rebuild it.

## Reproducible builds: current assessment

**Pinned or deterministic factors**

- Dependency versions and integrity hashes are locked in `package-lock.json`; `npm ci` installs exactly the lockfile tree.
- CI fixes Node.js 26.2.0 and Python 3.11; Electron is pinned at 45.8.2 and esbuild at 0.28.2.
- GitHub Actions are pinned to full commit SHAs.
- Main and preload bundles are not minified; renderer minification uses a fixed esbuild target (`chrome135`).

**Sources of variation not yet controlled**

- `node_modules/electron/install.js` downloads an Electron runtime binary from an external host. Its exact bytes depend on the upstream release and download artifact; the hash of the runtime used should be recorded in the release manifest.
- `scripts/pack.cjs` rewrites the Electron executable resources (icon and version metadata) with `resedit`. PE timestamps, resource ordering and tool behaviour must be checked for determinism before claiming byte-identical packages.
- `scripts/runtime.cjs` downloads embedded Python (hash pinned) and Python wheels from PyPI: wheels are version-pinned but may contain non-deterministic timestamps or metadata. `scripts/installer.cjs` uses Inno Setup/LZMA2, which can produce different bytes across versions or environments.
- ZIP creation in `scripts/archive.py` and `scripts/export_full_source.py` inherits filesystem modification times, file order and platform compression details.
- Local optional folders (`models/`, `gateway/FreeLLMAPI-0.16.79/`) can alter package contents if present during non-isolated `pack.cjs`.
- Windows checkout line endings (`core.autocrlf`), Node/npm/Python versions outside CI and local caches can affect output bytes.

**Conclusion:** source builds are traceable by commit and lockfile, and CI can verify functional consistency, but **bit-for-bit reproducible packaging is not yet guaranteed**. Do not advertise "reproducible builds" as a completed property. Verify it with controlled double builds before making that claim.

**Recommended work before claiming reproducibility**

1. Build twice in clean, identical CI runners from the same commit and compare hashes of every output.
2. Normalize archives: sorted file list, fixed timestamps (for example a release timestamp derived from the commit), fixed compression settings and documented tool versions.
3. Record hashes of external toolchain inputs: Electron runtime archive/binary, native modules and any bundled optional components.
4. Require the release build to run without local `models/` or `gateway/` folders unless they are explicitly pinned and included in the manifest.
5. Publish a provenance record with the hashes of everything that still differs.

## Official release pipeline

The `.github/workflows/installer.yml` workflow implements the pipeline for future `vX.Y.Z` tagged releases or `workflow_dispatch`. It does not modify previous tag releases and does not run from pull requests.

1. **Trigger:** push of a `v*` tag or `workflow_dispatch` on the canonical repository; `permissions: contents: write` is limited to the release job. Actions are pinned to full commit SHAs.
2. **Preflight:** verify the tag exists, `v` + `package.json` version matches the tag, and `CHANGELOG.md`, README and release notes contain the version; run `python .github/check.py`, `npm audit` and the Node suite.
3. **Build and runtime:** `npm ci`, Electron install, build, tests, `node scripts/runtime.cjs` (embedded Python with pinned hash and `requirements-runtime.txt`), `node scripts/pack.cjs`.
4. **Installer:** download Inno Setup 6.7.4 from the official URL, verify SHA-256 `a549929319f9120716677c685535ca4671e4b937b5fdc87e2585f32d8eb30e8c`, install current-user and compile with `node scripts/installer.cjs`.
5. **Signing:** absent for 3.2.0. If a certificate exists in the future, sign the app executable and then the installer before computing hashes (see [code signing](CODE-SIGNING.md)).
6. **Installer verification:** silent install to a path with spaces, check file version `3.2.0.0`, shortcuts, launch and uninstall; check `Get-AuthenticodeSignature` and that profile data is preserved.
7. **Manifest and checksums:** `node scripts/release-manifest.cjs` computes byte size and SHA-256 on final assets and generates `release-manifest.json`; `SHA256SUMS.txt` is already produced by `installer.cjs`.
8. **Publication:** upload `IRIS-Setup.exe`, `SHA256SUMS.txt` and `release-manifest.json` to the tag release (creating it if missing); re-download assets and recompute hashes as a post-publication check. For 3.2.0 publication was performed by the maintainer after the local checks documented in [release notes](RELEASE.md).
9. **Least privilege:** `contents: read` for verification jobs; no signing secrets in pull-request workflows. Optional GitHub provenance attestations remain to be added.

## Dependencies, licenses and external components

- Every bundled npm package comes from the lockfile tree with integrity verification; `docs/dependencies.csv` and [LICENSES.md](LICENSES.md) document versions and licenses.
- The installer includes the embedded Python 3.11.9 runtime with dependencies pinned in `requirements-runtime.txt`; `scripts/runtime.cjs` writes the inventory and copies license texts to `Licenze/Python-runtime.txt` and the installed app's `Licenze/` folder.
- The source repository contains no Electron runtime, model weights, Vosk models, Piper runtime/voices, FreeLLMAPI or native DLLs from local folders. Vosk models and the Piper voice are downloaded on request on first run with size and SHA-256 verification for Vosk; Ollama remains external.
- Do not bundle a developer's local model or gateway folder in the official build. If an official package bundles any optional component, its exact version, source URL, SHA-256 and license/notice must be added to the manifest and release review.
- `scripts/pack.cjs` copies dependency license texts into the portable build; release review must confirm that Electron/Chromium, Koffi, Vosk native libraries, unpdf/PDF.js, Python and bundled wheels have their notices in the final package.

## Maintainer verification checklist before publishing

- [ ] Release tag points to the reviewed commit on the canonical repository.
- [ ] CI passed on that exact commit; workflow logs/run are recorded.
- [ ] Build was made from a clean tree and clean runner without personal data, local models or unapproved gateway folders.
- [ ] Node tests and required E2E checks passed; gaps are documented honestly.
- [ ] Version, changelog, release notes and license/notice files match.
- [ ] Executables/installer signed with the documented certificate and timestamp (if signing is enabled), or explicitly marked `unsigned`.
- [ ] Final byte sizes and SHA-256 computed **after** signing and packaging, on the files actually uploaded.
- [ ] Draft assets re-downloaded and hashes recomputed successfully.
- [ ] Manifest, commit, build date, publication date and provenance published with the release.
- [ ] Public page checked as a signed-out visitor.
