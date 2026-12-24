# Official distributions, downloads and verification

[Italiano](DISTRIBUTION.it.md)

**Your PC. Your AI. Your Rules.**

**Current status (3.1.1):** published on 2026-12-24 as a **source-only release** on the [canonical GitHub repository](https://github.com/fabydelia2-web/IRIS-2.0-Personale) ([release v3.1.1](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.1.1)). No official installer, signed executable or portable binary is published. Build from source using the [Windows guide](INSTALL.md). Release assets are a source archive, `release-manifest.json` and `SHA256SUMS.txt`; unverified local executables or old ZIPs are **not** official release assets.

## Official channels

The only official distribution channel is the **GitHub Releases page of the canonical IRIS 2.0 Personale repository**, together with the Git tags and commits in that repository.

- The canonical repository URL is [github.com/fabydelia2-web/IRIS-2.0-Personale](https://github.com/fabydelia2-web/IRIS-2.0-Personale) and is recorded in the published README, repository metadata and every release manifest. The official 3.1.1 release page is https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.1.1.
- A release is official only when it appears on that Releases page, is built from the tag and commit stated in its release manifest, and includes the files listed there.
- No website, mirror, package store, social account, chat channel or third-party download service is official unless the maintainer explicitly lists it in the canonical repository.
- GitHub's automatic "Source code" archives are generated from the release tag. A separate source archive attached by the project must have its own byte size and SHA-256 in the release manifest.

## How to recognize an official release

Check all applicable points before running a file:

1. **Origin:** the download link starts from the canonical repository's Releases page, not from a mirror, shortened link, message, search advertisement or third-party page.
2. **Version and tag:** the release tag, version in the release notes, `package.json`, application version and Windows file metadata agree.
3. **Commit:** the release manifest and notes name the exact Git commit; the tag points to that commit.
4. **Manifest:** every downloaded artifact appears in `release-manifest.json` and/or `SHA256SUMS.txt` with the exact filename, byte size and SHA-256.
5. **Integrity:** the SHA-256 of the actual downloaded file matches the manifest. Recompute it; never trust only a hash shown in a screenshot, video or chat message.
6. **Signature when available:** if the project publishes signed binaries, check Windows Authenticode status and compare the signer identity with the one declared in the manifest. See [code signing](CODE-SIGNING.md).
7. **Preview status:** if a release is marked draft, pre-release or unverified, treat it as not approved for general use.

For 3.1.1 there is no official binary to recognize: only the source archive, release manifest and checksum file are published as official assets. A build created by a user or a community member from the MIT-licensed source is legitimate, but it is a **local or independent build**, not an official binary release.

## Forks and community versions

The [MIT license](../LICENSE) lets anyone study, modify, fork, rewrite and distribute IRIS, including custom or experimental versions, while preserving copyright and license notices. No permission from the maintainer is required to start.

To keep users safe and avoid confusion:

- A fork or modified build must be clearly labeled as **independent / unofficial**. It must not claim to be an official IRIS release or suggest endorsement by the maintainers without an explicit statement from them.
- A fork should publish its own source revision, changes, license notices, build instructions and SHA-256 hashes, and should state its own security and support policy.
- Forks may keep the same license and attribution required by MIT, but the maintainers of the official repository are not responsible for their code, binaries or support.
- A file named "IRIS" or using the same icon is not necessarily official. Verify the repository owner, release page, commit and manifest.
- If someone presents an unofficial build as official, do not run it; report the misleading page to the hosting platform and, if appropriate, to the maintainer privately.

This separation protects both freedoms: the community can experiment and distribute freely, while users can identify which builds come from the official repository.

## Obsolete, modified or unverified versions

| Signal | What it may mean | What to do |
| --- | --- | --- |
| Older version than the latest approved release | Obsolete build missing fixes | Prefer the latest approved release or build the current source |
| File not listed in the release manifest | Unofficial or modified asset | Do not treat as official; verify origin |
| SHA-256 does not match | Corrupted, replaced or modified download | Delete it and download again only from the official page |
| Version metadata does not match the release | Mixed or rebuilt files | Do not run; report the source |
| "Unknown publisher" or invalid signature | Unsigned build, self-signed build or tampered file | Verify source/hash; never disable Windows protections |
| Tag does not point to the stated commit | Unclear source provenance | Do not trust; ask the maintainer through a private or public non-security channel |
| Old local EXE/ZIP from a development folder | Stale, unsigned preparation artifact | Do not distribute or treat as a release asset |
| Password-protected archive or instructions to disable Defender/UAC | Common suspicious delivery pattern | Do not open; delete and report |
| Download from a mirror, chat, shortened URL or "crack" site | Unknown origin or modified build | Do not use; download only from the canonical Releases page |

A community member may legally publish a modified build under MIT, but it is still an independent build. It becomes misleading only if it is presented as official or hides its differences.

## Integrity manifest for future releases

Every future release must publish a machine-readable `release-manifest.json` and a `SHA256SUMS.txt` generated from the **final files that are actually attached to the release**. Hashes computed before signing, before final packaging or on a different copy are not valid.

Required manifest fields:

| Field | Meaning |
| --- | --- |
| `schema` | Manifest format version |
| `project` | `IRIS 2.0 Personale` |
| `version` | Exact program version, e.g. `3.1.1` |
| `tag` | Release tag, e.g. `v3.1.1` |
| `commit` | Full 40-character Git commit SHA used for the build |
| `build_date_utc` | Build completion timestamp in UTC |
| `publish_date_utc` | Publication timestamp in UTC, filled before publishing |
| `workflow_run` | URL or identifier of the build run, or `manual` with reason |
| `environment` | OS, architecture, Node.js, npm, Python and signing tool versions |
| `dependencies` | Reference to `package-lock.json` digest and dependency audit result |
| `changelog` | Link to the matching `CHANGELOG.md` section or release notes |
| `assets` | Array with `filename`, `type`, `bytes`, `sha256` and `signed` for every attachment |
| `source_archive` | Filename and SHA-256 of any attached source archive |
| `signer` | Certificate subject/identity and timestamp status, or `unsigned` |
| `official` | `true` only for builds published by the canonical repository |

`SHA256SUMS.txt` uses one line per final asset:

```text
<64-hex-sha256>  <exact-filename>
```

The manifest is a release artifact too. Publish it on the Releases page and reference its hash or committed copy from the release notes or tagged repository metadata so it can be tied to the same commit. If the platform offers immutable releases, enable that protection. A manifest stored only next to the binary on an unverified mirror does not establish trust.

### Generation and re-check procedure

1. Build from a clean checkout of the tagged commit; record the full commit SHA, tool versions and UTC build date.
2. Sign the final Windows executable(s) and installer before creating archives; signing changes file bytes.
3. Freeze the final archives. Do not rename, recompress or modify them after hashing.
4. Compute byte size and SHA-256 on each exact file that will be uploaded; write `release-manifest.json` and `SHA256SUMS.txt`.
5. Upload the assets and manifest to a **draft** release.
6. Download the draft assets from GitHub into a clean folder and recompute size and SHA-256. If anything differs, stop and repeat the build/upload; never publish stale hashes.
7. Fill the publication date, obtain explicit owner approval and publish. Verify the public page as a signed-out visitor.

This workflow is a requirement for future releases, including source-only releases when a custom source ZIP is attached. It does not create a release or installer by itself.

## Verify a download on Windows

PowerShell built into Windows can compute hashes and inspect signatures. Run these commands in a folder containing the downloaded file:

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath '.\<filename>'
(Get-Item -LiteralPath '.\<filename>').Length
Get-AuthenticodeSignature -LiteralPath '.\<filename>' |
  Format-List Status, StatusMessage, SignerCertificate, TimeStamperCertificate
(Get-Item -LiteralPath '.\<filename>').VersionInfo |
  Format-List FileVersion, ProductVersion, CompanyName, ProductName
```

Compare the full 64-character SHA-256 and exact byte size with the manifest; letter case does not matter for the hexadecimal hash. For a signed PE file, `Status` should be `Valid` and the signer certificate should match the identity declared in the manifest and the project's signing documentation. With Windows SDK installed, `signtool verify /pa /v <file>` performs a similar check.

For source verification, prefer cloning the tagged commit from the canonical repository:

```powershell
git clone <canonical-repository-url> iris-verify
Set-Location .\iris-verify
git checkout <tag>
git rev-parse HEAD
git status --porcelain
```

The printed commit must match the release manifest. If a source ZIP is attached, compare its SHA-256 with the manifest, extract it into a new empty folder and follow [build verification](BUILD-VERIFICATION.md). Do not build or run unknown executables inside a personal profile or an existing project folder.

## Suspicious downloads and warnings

- Microsoft Defender or SmartScreen may warn about unsigned local builds. Do not disable Defender, SmartScreen, UAC or your firewall to run IRIS.
- Be cautious of any "IRIS setup" that asks for administrator rights during normal use, disables security tools, installs browser extensions or asks for cloud API keys before launching. IRIS's normal desktop use runs as a standard user; risky application actions require user approval in the main process.
- Never send your profile folder, API keys, Telegram configuration, logs or screenshots to someone offering "support" through a private message.
- If a download looks suspicious, keep it quarantined, do not run it, note the URL and file name, and report it privately as described in [SECURITY.md](../SECURITY.md).
- A hash proves only that you obtained the same bytes as the manifest; it does not prove the software is free of bugs or safe for every use. IRIS is not claimed to be 100% secure.

## Related documents

- [Security policy](../SECURITY.md) and [known security issues](KNOWN-VULNERABILITIES.md)
- [Verifiable builds and release provenance](BUILD-VERIFICATION.md)
- [Windows code signing](CODE-SIGNING.md)
- [Publication process](PUBLISH.md)
