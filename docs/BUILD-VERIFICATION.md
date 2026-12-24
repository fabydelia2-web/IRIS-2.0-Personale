# Verifiable builds and release provenance

[Italiano](BUILD-VERIFICATION.it.md)

This guide explains how the community can rebuild IRIS 2.0 Personale, what is already checked automatically, and what still has to be added before binary releases can be considered verifiable. It is documentation and a technical proposal; it does not create an installer or release.

**Current status (3.1.1):** published on 2026-12-24 as a source-only release on the [canonical repository](https://github.com/fabydelia2-web/IRIS-2.0-Personale). The release includes a source archive, `release-manifest.json` and `SHA256SUMS.txt`; no official binary exists. The Windows workflow in `.github/workflows/windows.yml` verifies the source tree and packaging on a clean runner for pushes to `main` and pull requests. It does not yet sign binaries, publish releases, upload a hash manifest or generate provenance attestations.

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
- `scripts/build.cjs` bundles the main process, preload and renderer with `esbuild` **0.28.2**, copies assets and Python bridge scripts, and does not minify the Node bundles. `scripts/pack.cjs` builds a portable folder from the locally installed Electron **45.8.2** runtime and rewrites the executable icon and version resources with `resedit` **3.1.1**.
- `scripts/archive.py` can create local source and portable ZIPs plus `SHA256SUMS.txt`, and `scripts/export_full_source.py` creates a local source export. These are development utilities, not a GitHub release pipeline; `export_full_source.py` also writes to the user's Documents/Desktop paths and must not be used unchanged as an official publishing tool.
- Dependabot is configured for weekly npm and GitHub Actions updates (`.github/dependabot.yml`).

### Known gaps in the current build pipeline

- The workflow does not create a release manifest, upload artifacts, sign executables or record GitHub build provenance.
- `scripts/pack.cjs` copies `models/` and `gateway/FreeLLMAPI-0.16.79/` automatically **if those folders exist in the build directory**. An official release build must run in a clean checkout without local models or gateway folders, or decide explicitly to bundle pinned, reviewed components with their own hashes, licenses and notices.
- The workflow runs on `main` and pull requests; check the Actions run for the tagged commit. The 3.1.1 source archive and manifest were generated from the tagged commit and verified before publication.
- Packaging is not proven bit-for-bit reproducible. See the assessment below.
- There is no code-signing certificate currently (see [code signing](CODE-SIGNING.md)).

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
- `npm.cmd test` must report all tests passing and no unexpected skips. The audited 3.1.1 snapshot reported **243/243** passing.
- Compare any published hashes for `dist/main.cjs`, `dist/preload.cjs` and `dist/app.js` with your local build where the environment matches. If bytes differ, compare the toolchain and report the difference; do not assume full reproducibility until tested.
- Optional checks are listed in [development](DEVELOPMENT.md). Missing Ollama, models, microphone, Vosk/Piper resources or GPU mean blocked coverage, not a passing result.

To verify the portable package locally:

```powershell
node scripts/pack.cjs
$v = (Get-Content package.json -Raw | ConvertFrom-Json).version
$dir = "release/IRIS Personale $v"
foreach ($file in 'main.cjs','preload.cjs','app.js') {
  $a = (Get-FileHash "dist/$file").Hash
  $b = (Get-FileHash "$dir/resources/app/dist/$file").Hash
  if ($a -ne $b) { throw "Hash mismatch: $file" }
}
```

Packaging a local portable folder is allowed for testing, but it is not an official binary release unless it comes from the canonical repository's verified release process and matches its manifest.

## Reproducible builds: current assessment

**Pinned or deterministic factors**

- Dependency versions and integrity hashes are locked in `package-lock.json`; `npm ci` installs exactly the lockfile tree.
- CI fixes Node.js 26.2.0 and Python 3.11; Electron is pinned at 45.8.2 and esbuild at 0.28.2.
- GitHub Actions are pinned to full commit SHAs.
- Main and preload bundles are not minified; renderer minification uses a fixed esbuild target (`chrome135`).

**Sources of variation not yet controlled**

- `node_modules/electron/install.js` downloads an Electron runtime binary from an external host. Its exact bytes depend on the upstream release and download artifact; the hash of the runtime used should be recorded in the release manifest.
- `scripts/pack.cjs` rewrites the Electron executable resources (icon and version metadata) with `resedit`. PE timestamps, resource ordering and tool behaviour must be checked for determinism before claiming byte-identical packages.
- ZIP creation in `scripts/archive.py` and `scripts/export_full_source.py` inherits filesystem modification times, file order and platform compression details. The same source tree can produce different ZIP bytes on different runs or machines.
- Local optional folders (`models/`, `gateway/FreeLLMAPI-0.16.79/`) can alter package contents if present during `pack.cjs`.
- Windows checkout line endings (`core.autocrlf`), Node/npm versions outside CI, and local Electron caches can affect output bytes.

**Conclusion:** source builds are traceable by commit and lockfile, and CI can verify functional consistency, but **bit-for-bit reproducible packaging is not yet guaranteed**. Do not advertise "reproducible builds" as a completed property. Verify it with controlled double builds before making that claim.

**Recommended work before claiming reproducibility**

1. Build twice in clean, identical CI runners from the same commit and compare hashes of every output.
2. Normalize archives: sorted file list, fixed timestamps (for example a release timestamp derived from the commit), fixed compression settings and documented tool versions.
3. Record hashes of external toolchain inputs: Electron runtime archive/binary, native modules and any bundled optional components.
4. Require the release build to run without local `models/` or `gateway/` folders unless they are explicitly pinned and included in the manifest.
5. Publish a provenance record with the hashes of everything that still differs.

## Proposed official release pipeline

This is a proposal for a future authorized change; it is not implemented and creates no release now.

1. **Trigger:** a protected tag `vX.Y.Z` or a manually approved `workflow_dispatch` on the canonical repository. Only maintainers with release permission can run it; no release job on pull requests from forks.
2. **Preflight:** verify tag points to the expected commit, clean tree, version agreement in `package.json`/`CHANGELOG.md`/release notes, and matching license/notice files.
3. **Build and test:** clean checkout, `npm ci`, `npm audit`, Electron install, build, Node tests and documented E2E/smoke checks; record tool versions and UTC timestamps.
4. **Sign:** if a certificate exists, sign final Windows executables and installer with SHA-256 and RFC 3161 timestamp using a protected key (see [code signing](CODE-SIGNING.md)).
5. **Package:** create final archives in a clean environment; ensure no personal profiles, logs, local models or unapproved binaries are included. Sign executables before zipping.
6. **Manifest:** compute byte size and SHA-256 on the exact final assets; generate `release-manifest.json` and `SHA256SUMS.txt` with commit, tag, version, build/publication dates, workflow run, environment, changelog and provenance.
7. **Attest/provenance (optional where supported):** use GitHub Artifact Attestations or an equivalent signed provenance record tied to the workflow identity; record the attestation identifier in the manifest.
8. **Draft release:** upload assets, manifest and notes to a draft release; download them again from GitHub into a clean folder and recompute hashes. Publish only after owner approval, with immutable release protection if available.
9. **Least privilege:** `contents: read` for verification jobs; separately scoped, manually approved release environment for signing/publishing; no long-lived signing secrets in ordinary pull-request workflows.

The publication checklist in [PUBLISH.md](PUBLISH.md) must be updated when this pipeline is authorized and implemented.

## Dependencies, licenses and external components

- Every bundled npm package comes from the lockfile tree with integrity verification; `docs/dependencies.csv` and [LICENSES.md](LICENSES.md) document versions and licenses.
- The source repository contains no Electron runtime, model weights, Vosk models, Piper runtime/voices, FreeLLMAPI or native DLLs from local folders. Optional components downloaded separately are outside the source commit and must be verified by the user from their own upstream sources.
- If an official package bundles any optional component, its exact version, source URL, SHA-256 and license/notice must be added to the manifest and release review. Do not bundle a developer's local model or gateway folder.
- `scripts/pack.cjs` copies dependency license texts into the portable build; release review must confirm that Electron/Chromium, Koffi, Vosk native libraries, unpdf/PDF.js and optional components have their notices in the final package.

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
