# IRIS 2.0 Personale

[Italiano](README.it.md)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Release v3.2.0](https://img.shields.io/badge/release-v3.2.0-blue.svg)](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.2.0)
[![Windows verification](https://github.com/fabydelia2-web/IRIS-2.0-Personale/actions/workflows/windows.yml/badge.svg)](https://github.com/fabydelia2-web/IRIS-2.0-Personale/actions/workflows/windows.yml)

![IRIS 2.0 Personale](assets/social-preview.png)

**Your PC. Your AI. Your Rules.**

IRIS is a personal AI assistant for Windows with persistent memory, local voice interaction, multiple AI providers and tools that can act on your computer. The desktop interface is in Italian. The current version is **3.2.0**.

## Download and install IRIS

**[Download IRIS-Setup.exe (Windows 10/11 x64)](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/download/v3.2.0/IRIS-Setup.exe)** · [v3.2.0 release page](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.2.0) · [SHA-256 checksums](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/download/v3.2.0/SHA256SUMS.txt)

No Node.js, Python, Git or terminal is required: the installer bundles the app and the Python runtime it needs. Double-click `IRIS-Setup.exe`, choose the language (Italian or English) and installation folder, and optionally the desktop shortcut. You can launch IRIS at the end. The installer creates Start Menu shortcuts and an uninstaller; updates and uninstallation do not remove memory, configuration or personal data in `%APPDATA%\IRIS 2.0 Personale`.

**The installer is not digitally signed** (no code-signing certificate was purchased): Windows may show "unknown publisher" or a SmartScreen warning. Do not disable Defender, SmartScreen or UAC; verify origin, size and SHA-256 using [official distributions and download verification](docs/DISTRIBUTION.md) and [code signing](docs/CODE-SIGNING.md).

On first launch a bilingual wizard checks hardware and lets you choose the language, download Vosk speech models and the Piper Paola voice only if desired, and configure a local model. Model weights are not bundled in the setup to avoid a huge installer: network access and on-demand downloads are required. Ollama is not bundled; if it is already installed, the wizard can download a free Qwen2.5 model. Only files listed on the canonical repository's Releases page with matching checksums are official; forks and copies are independent unless explicitly stated. To build from source, see the [Windows guide](docs/INSTALL.md). IRIS is released under the [MIT license](LICENSE), preserving the upstream [IRIS AI](LICENSE-IRIS.txt) notice in [NOTICE.txt](NOTICE.txt). IRIS is not claimed to be 100% secure; review the [security policy](SECURITY.md) and [known security issues](docs/KNOWN-VULNERABILITIES.md).

## What IRIS does

- **Assistant and memory:** local Ollama models or OpenAI-compatible and Gemini cloud providers, persistent facts with version history, a shared conversation thread, and local operational knowledge (`system_knowledge`).
- **Voice:** Vosk speech recognition, Piper neural voices and Windows SAPI fallback, with microphone and output controls in **Impostazioni**.
- **Tools and permissions:** file search and reading, weather, web lookup, notes, agenda, reminders, document reading (PDF/DOCX), plugins in a separate process and MCP servers over stdio. Risky actions pass through a main-process approval store.
- **Desktop and agents:** verified window opening and typing checks, screen vision with local OCR, 17 agent roles, automatic delegation for background work, task queue and cancellation.
- **Development and safety:** isolated self-development proposals on a copy, backup/rollback, per-request local diagnostics and 243 Node tests plus Playwright E2E scripts in the source tree.
- **Guided installation:** bilingual Italian/English Windows 10/11 x64 installer, embedded Python 3.11.9 runtime, uninstaller, profile-preserving updates and a first-run wizard for models and voice.

## Try a small task

1. Download [IRIS-Setup.exe](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/download/v3.2.0/IRIS-Setup.exe), install it and complete the first-run wizard (or build from [source](docs/INSTALL.md)).
2. If you configured Ollama or a cloud provider in the wizard, open **Motori e API** and check the selected model. Keep autonomous actions and Telegram off for the first session.
3. In **Assistente**, try “Suggest three titles for a travel journal.” Save one in **Note**. Open **Memoria** to review remembered details.

You can also organize tasks in **Agenda**, try speech with compatible voice resources or ask IRIS to interact with files. Review the target and permissions first: some actions can run automatically. [Data and privacy](docs/PRIVACY.md) explains what may leave your PC.

## How this edition began

One person wanted to build an ambitious personal assistant. The starting point was [IRIS AI v1.2.3](https://github.com/FlowShift-in/IRIS-AI/tree/v1.2.3), credited in [NOTICE.txt](NOTICE.txt). With free AI tools as support for programming, development and analysis, the author tried ideas, learned from mistakes and refined this edition one step at a time.

There is no company or team behind IRIS: curiosity and persistence sustained the project. Development is open to people around the world: you do not need permission to study, fork, experiment, rewrite or share your own version under the MIT license. Feedback and contributions in English or Italian are welcome, and participation is free.

## Find your way

- [Discussions](https://github.com/fabydelia2-web/IRIS-2.0-Personale/discussions) · [Issues](https://github.com/fabydelia2-web/IRIS-2.0-Personale/issues) · [Good first issues](https://github.com/fabydelia2-web/IRIS-2.0-Personale/labels/good%20first%20issue) · [Contributing](CONTRIBUTING.md)
- [FAQ](docs/FAQ.md) · [Support](SUPPORT.md) · [Report a vulnerability privately](SECURITY.md) · [Known security issues](docs/KNOWN-VULNERABILITIES.md)
- [Official distributions and download verification](docs/DISTRIBUTION.md) · [Verifiable builds](docs/BUILD-VERIFICATION.md) · [Windows code signing](docs/CODE-SIGNING.md) · [Release notes](docs/RELEASE.md)
- [Architecture and tests](docs/DEVELOPMENT.md) · [Contributing](CONTRIBUTING.md) · [Conduct](CODE_OF_CONDUCT.md)
- [Roadmap](ROADMAP.md) · [Changes](CHANGELOG.md) · [Release notes](docs/RELEASE.md) · [Licensing](docs/LICENSES.md) · [Publication process](docs/PUBLISH.md) · [Promotion kit](docs/PROMOTION.md)
