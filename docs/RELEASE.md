# IRIS 2.0 Personale 3.1.1 · First international release notes

[Italiano](RELEASE.it.md)

**Your PC. Your AI. Your Rules.**

**Status: published on 2026-12-24 as a source-only release.** Official repository: [github.com/fabydelia2-web/IRIS-2.0-Personale](https://github.com/fabydelia2-web/IRIS-2.0-Personale) · Release: [v3.1.1](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.1.1). This release contains a source archive, `release-manifest.json` and `SHA256SUMS.txt`. There is no SETUP.exe, installer, signed binary or approved executable download for 3.1.1. Earlier local executables and ZIPs are not release assets and do not match the current source. See [official distributions and download verification](DISTRIBUTION.md), [verifiable builds](BUILD-VERIFICATION.md), [Windows code signing](CODE-SIGNING.md) and [known security issues](KNOWN-VULNERABILITIES.md).

## What is in 3.1.1

- Personal Windows desktop assistant with Italian UI: chat, persistent facts with version history, shared PC/HUD/Telegram thread, notes, agenda and reminders.
- Local and cloud model routing: Ollama/Qwen local models, OpenAI-compatible providers, Gemini REST, Groq fallback and brain selection with explicit errors for incompatible blocks.
- Voice: Vosk speech recognition, Piper neural speech with catalog checks, Windows SAPI fallback and microphone/output controls.
- Tools with main-process permissions and approval codes: file search/read/write within allowed roots, verified window opening and typing checks, weather, web lookup/search, document reading (PDF/DOCX), local screen vision/OCR.
- 17 agent roles with a tool loop, automatic delegation for multi-step/background work, approval pauses, task queue and cancellation.
- Extensions: separate-process plugins with manifest permissions and stdio MCP servers with reduced environment; self-development proposals on an isolated copy with diff, build/test and backup/rollback.
- Local diagnostics: persistent operational knowledge (`system_knowledge`), per-request timing telemetry stored in the profile, bilingual documentation, issue/PR templates and Windows CI.

## Requirements

- Windows x64 with PowerShell.
- Node.js/npm for source builds (verified reference 26.2.0), network for dependencies and Electron runtime.
- A compatible local or cloud model. No model weights are in the repository.
- Optional: Ollama, microphone, Vosk models, Piper runtime/voices, Python 3.11 + Playwright for E2E and some document checks.

## Installation

Follow the [Windows source guide](INSTALL.md). Clone [github.com/fabydelia2-web/IRIS-2.0-Personale](https://github.com/fabydelia2-web/IRIS-2.0-Personale) at tag `v3.1.1` or download the release source archive, then build in a new folder with `IRIS_ISOLATED_BUILD=1`, `npm.cmd ci`, `node node_modules/electron/install.js` and `npm.cmd start`. No installer is supplied; do not treat an unverified local EXE as a release artifact. A local portable build is unsigned and not an official binary; verify source commit and hashes as described in [build verification](BUILD-VERIFICATION.md).

## Verification performed on this snapshot

- Node suite: **243/243 passed**, 0 failed, 0 skipped (~14.5 s).
- Build: exit 0; `npm audit --audit-level=moderate`: **0 known vulnerabilities**.
- Workspace guard: `python .github/check.py` passed (dependency inventory, bilingual links, blocked paths and secret-pattern scan over Git objects).
- Document worker `python scripts/check_docs.py`: passed; conversation check `node scripts/check_conversation.cjs`: passed (native Piper voices and SAPI fallback; no human listening).
- Desktop Playwright E2E: **blocked in the release environment** because optional Vosk models are not included in the repository. The `--extra` run completed the simulated camera and microphone checks and then stopped at `start-voice` with the explicit message `Modello vocale mancante (it, en)`; the base and `--voice` runs require the same models. This is an optional-resource gap, not a passing result.
- Windows CI (`Windows verification / Verifica Windows`): runs on `main` and pull requests; results for the tagged commit are on the repository Actions page.
- Not performed for this release: clean-machine packaged E2E, signed installer, real webcam `--live`, live cloud/Telegram credentials, human perceptual voice review.

## Known limitations

- Interface in Italian; currently maintained by one person, with development open to community contributions; no installer, auto-updater or code-signing certificate. Existing local packages are unsigned and stale.
- Optional voice/OCR/model resources are not bundled; missing resources block those features with explicit errors.
- Desktop verification is partial: window detection and text verification are app-dependent (Notepad is verified); UWP/launcher detection and multi-monitor scaling need further physical tests.
- Plugins, MCP servers and self-development are not an OS sandbox; use trusted components and review diffs/logs.
- Full autonomy broadens automatic model-proposed actions. In that mode file-tool path checks are relaxed and some sensitive/system path restrictions are skipped; enable it only with trusted inputs and backups. The normal permission model remains the default.
- Some legacy memory/notes IPC handlers in `src/main/logic` register directly rather than through the main sender-validation wrapper. Renderer sandbox, preload allowlist and the main window checks remain in place; hardening is tracked in the [roadmap](../ROADMAP.md).
- The profile folder is not fully encrypted: `safeStorage` protects keys/config/permanent facts where implemented, while chat history, notes, telemetry and manual exports can be readable. Review [privacy](PRIVACY.md).
- Cloud providers, real Telegram bot flows and GPU/resource benchmarks require external credentials/hardware and are covered only by simulated/integration tests in this snapshot.

## Privacy

IRIS runs no remote analytics/telemetry service. Data stays in `%APPDATA%\IRIS 2.0 Personale` unless you enable a cloud provider, web tool, Telegram, plugin or MCP destination. See [where your data goes](PRIVACY.md) before enabling network or autonomy features.

## Credits and licenses

Developed by one person with AI tools from the public [IRIS AI v1.2.3](https://github.com/FlowShift-in/IRIS-AI/tree/v1.2.3) base. MIT License ([LICENSE](../LICENSE)); upstream notice preserved in [LICENSE-IRIS.txt](../LICENSE-IRIS.txt); third-party notices in [NOTICE.txt](../NOTICE.txt), [licenses](LICENSES.md) and the [changelog](../CHANGELOG.md).
