# IRIS 2.0 Personale 3.2.0 · Release notes

[Italiano](RELEASE.it.md)

**Your PC. Your AI. Your Rules.**

**Status: 3.2.0 release with official unsigned installer.** Official repository: [github.com/fabydelia2-web/IRIS-2.0-Personale](https://github.com/fabydelia2-web/IRIS-2.0-Personale) · Release: [v3.2.0](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.2.0) · Direct download: [IRIS-Setup.exe](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/download/v3.2.0/IRIS-Setup.exe).

Version 3.2.0 introduces a Windows 10/11 x64 installer that sets up IRIS and the necessary dependencies without requiring Node.js, Python, Git or a terminal. The previous [v3.1.1](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.1.1) release remains unchanged as a source-only release. See [official distributions and download verification](DISTRIBUTION.md), [installation](INSTALL.md), [verifiable builds](BUILD-VERIFICATION.md), [Windows code signing](CODE-SIGNING.md) and [known security issues](KNOWN-VULNERABILITIES.md).

## What's new in 3.2.0

- **Official `IRIS-Setup.exe` installer:** Inno Setup 6.7.4 setup for Windows 10/11 x64, per-user and without administrator rights, with installation folder selection, desktop and Start Menu shortcuts, launch at finish and an uninstaller.
- **Italian/English installer:** setup language can be Italian or English. The application interface remains in Italian.
- **Embedded Python runtime:** Python 3.11.9 with dependencies pinned in `requirements-runtime.txt` (Piper voice, OCR/vision, Windows automation and utilities) under `resources/python`, with a license inventory in `Licenze/Python-runtime.txt`.
- **Guided first run:** CPU/cores/RAM/GPU detection, language choice, on-demand download of Italian/English Vosk models (Apache-2.0, size and SHA-256 verification) and the Piper Paola voice; local model configuration.
- **Ollama is not bundled:** the wizard detects an existing Ollama installation, offers the official download link and can pull free Qwen2.5 models (`qwen2.5:1.5b`, `3b`, `7b`) through the local API, showing progress and selecting the model when done. No paid model or model with incompatible license is downloaded.
- **Updates and data:** reinstalling over the previous version replaces only application files and preserves `%APPDATA%\IRIS 2.0 Personale` (memory, notes, configuration, protected keys, preferences) and downloaded models. The uninstaller removes the app, shortcuts and registry entry but keeps the profile.
- **Automated release:** GitHub Actions workflow `.github/workflows/installer.yml` builds and publishes the installer for future tagged releases with checksums and manifest; the `windows.yml` verification workflow remains active.

## What the app includes

- Personal Windows desktop assistant with Italian UI: chat, persistent facts with version history, shared PC/HUD/Telegram thread, notes, agenda and reminders.
- Local and cloud model routing: Ollama/Qwen local models, OpenAI-compatible providers, Gemini REST, Groq fallback and brain selection with explicit errors for incompatible blocks.
- Voice: Vosk speech recognition, Piper neural speech with catalog checks, Windows SAPI fallback and microphone/output controls.
- Tools with main-process permissions and approval codes: file search/read/write within allowed roots, verified window opening and typing checks, weather, web lookup/search, document reading (PDF/DOCX), local screen vision/OCR.
- 17 agent roles with a tool loop, automatic delegation for multi-step/background work, approval pauses, task queue and cancellation.
- Extensions: separate-process plugins with manifest permissions and stdio MCP servers with reduced environment; self-development proposals on an isolated copy with diff, build/test and backup/rollback.
- Local diagnostics: persistent operational knowledge (`system_knowledge`), per-request timing telemetry stored in the profile, bilingual documentation, issue/PR templates and Windows CI.

## Requirements and installation

- 64-bit Windows 10/11. The installer needs no Node.js, Python, Git or terminal.
- Internet access is required for first-run optional downloads. A local AI model (Ollama) or a compatible cloud provider is needed to use the assistant; weights are not bundled in the setup.
- Download [IRIS-Setup.exe](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/download/v3.2.0/IRIS-Setup.exe), verify its SHA-256 against `SHA256SUMS.txt` and follow the [guide](INSTALL.md). Building from source remains possible.

## Verification performed on this snapshot

The following checks were performed on the public repository copy and this Windows x64 machine, using dedicated test profiles:

- **Build and Node suite:** build completed; `npm test` **243/243 passed**, 0 failed, 0 skipped.
- **Audit and tree check:** `npm audit --audit-level=moderate` **0 known vulnerabilities**; `python .github/check.py` passed.
- **Embedded Python runtime:** built and verified with library imports and bridges; package includes `resources/python`.
- **Installer compilation:** `IRIS-Setup.exe` generated with Inno Setup 6.7.4; app file version verified as `3.2.0.0`; installer metadata consistent with 3.2.0.
- **Installation:** silent install to a custom path containing spaces; files, desktop and Start Menu shortcuts and uninstall registry entry verified.
- **First run:** wizard verified on the installed app with a temporary profile; IT/EN switching, real Italian Vosk model download with integrity verification, real Piper Paola voice download through the embedded Python runtime (reported as `Python locale`), completion state saved.
- **Ollama:** local installation detected, real download of the free `qwen2.5:1.5b` model through the local API, progress and automatic model selection; rejection of models outside the catalog. Progress events were confirmed with a temporary test log not included in the package.
- **Update:** reinstall over the installed version; application files restored and profile data (notes, settings, user memory, first-run state) preserved; wizard did not reappear.
- **Uninstallation:** silent uninstall succeeded; install folder, created shortcuts and registry entry removed; profile data and test data preserved.
- **Signature:** `Get-AuthenticodeSignature` on `IRIS-Setup.exe` and the app executable reports `NotSigned`.
- **Signing/clean installer:** no signing certificate could be purchased and no paid service was activated; the installer is explicitly published as **unsigned**.

### Not performed or not verified

- Clean virtual machine or clean Windows installation test: **not performed**; tests ran on this Windows machine with a dedicated test path and profile.
- Interactive clicks on the graphical installer and on the final "Launch IRIS" checkbox: installation was tested silently and the app launched and driven with Playwright; the full graphical flow was not clicked manually.
- Bit-for-bit installer reproducibility and Authenticode signature: not guaranteed/not present.
- Full clean-machine E2E with real microphone/webcam, real cloud/Telegram credentials, human perceptual listening: not performed.

## Known limitations

- Application interface in Italian; installer and first-run wizard are bilingual Italian/English. Single maintainer; community contributions welcome.
- **Unsigned installer:** Windows may show "unknown publisher" or SmartScreen. Do not disable Defender, SmartScreen or UAC; always verify SHA-256 and origin.
- No automatic background updater: install updates by running the new setup over the existing version; data is preserved.
- AI model weights, Vosk models and Piper voices are not bundled in the setup: first run requires network access to download them. Ollama and cloud providers remain external.
- Desktop verification is partial: window detection and text verification are app-dependent (Notepad is verified); UWP/launcher detection and multi-monitor scaling need further physical tests.
- Plugins, MCP servers and self-development are not an OS sandbox; use trusted components and review diffs/logs.
- Full autonomy broadens automatic model-proposed actions. In that mode file-tool path checks are relaxed and some sensitive/system path restrictions are skipped; enable it only with trusted inputs and backups.
- Some legacy memory/notes IPC handlers in `src/main/logic` register directly rather than through the main sender-validation wrapper. Renderer sandbox, preload allowlist and main window checks remain in place; hardening is tracked in the [roadmap](../ROADMAP.md).
- The profile folder is not fully encrypted: `safeStorage` protects keys/config/permanent facts where implemented, while chat history, notes, telemetry and manual exports can be readable. Review [privacy](PRIVACY.md).
- Python dependency `pillow==13.0.0` has one open medium advisory with no patched version (`GHSA-rr9w-vmjp-9cg9` / `CVE-2026-137940`); IRIS does not use `ImageMath`. Details in [known security issues](KNOWN-VULNERABILITIES.md).

## Privacy

IRIS runs no remote analytics/telemetry service. Data stays in `%APPDATA%\IRIS 2.0 Personale` unless you enable a cloud provider, web tool, Telegram, plugin or MCP destination. First-run downloads contact model servers (Vosk, Hugging Face/Piper, Ollama) only when requested by the user. See [where your data goes](PRIVACY.md) before enabling network or autonomy features.

## Credits and licenses

Developed by one person with AI tools from the public [IRIS AI v1.2.3](https://github.com/FlowShift-in/IRIS-AI/tree/v1.2.3) base. MIT License ([LICENSE](../LICENSE)); upstream notice preserved in [LICENSE-IRIS.txt](../LICENSE-IRIS.txt); third-party notices in [NOTICE.txt](../NOTICE.txt), [licenses](LICENSES.md) and the [changelog](../CHANGELOG.md).
