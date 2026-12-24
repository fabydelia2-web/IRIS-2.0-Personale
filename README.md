# IRIS 2.0 Personale

[Italiano](README.it.md)

**Your PC. Your AI. Your Rules.**

IRIS is a personal AI assistant for Windows with persistent memory, local voice interaction, multiple AI providers and tools that can act on your computer. The desktop interface is in Italian. The current source version is **3.1.1**.

**Public source edition.** No SETUP.exe, installer or approved binary is available for this revision: build from source using the [Windows guide](docs/INSTALL.md). No AI model weights are included in this repository. IRIS is released under the [MIT license](LICENSE), preserving the upstream [IRIS AI](LICENSE-IRIS.txt) notice in [NOTICE.txt](NOTICE.txt).

## What IRIS does

- **Assistant and memory:** local Ollama models or OpenAI-compatible and Gemini cloud providers, persistent facts with version history, a shared conversation thread, and local operational knowledge (`system_knowledge`).
- **Voice:** Vosk speech recognition, Piper neural voices and Windows SAPI fallback, with microphone and output controls in **Impostazioni**.
- **Tools and permissions:** file search and reading, weather, web lookup, notes, agenda, reminders, document reading (PDF/DOCX), plugins in a separate process and MCP servers over stdio. Risky actions pass through a main-process approval store.
- **Desktop and agents:** verified window opening and typing checks, screen vision with local OCR, 17 agent roles, automatic delegation for background work, task queue and cancellation.
- **Development and safety:** isolated self-development proposals on a copy, backup/rollback, per-request local diagnostics and 243 Node tests plus Playwright E2E scripts in the source tree.

## Try a small task

1. Follow the [Windows source guide](docs/INSTALL.md). No installer is supplied; wait for a tested asset if you prefer one.
2. Open **Motori e API** and select an existing local model. Keep autonomous actions and Telegram off for the first session.
3. In **Assistente**, try “Suggest three titles for a travel journal.” Save one in **Note**. Open **Memoria** to review remembered details.

You can also organize tasks in **Agenda**, try speech with compatible voice resources or ask IRIS to interact with files. Review the target and permissions first: some actions can run automatically. [Data and privacy](docs/PRIVACY.md) explains what may leave your PC.

## How this edition began

One person wanted to build an ambitious personal assistant. The starting point was [IRIS AI v1.2.3](https://github.com/FlowShift-in/IRIS-AI/tree/v1.2.3), credited in [NOTICE.txt](NOTICE.txt). With free AI tools as support for programming, development and analysis, the author tried ideas, learned from mistakes and refined this edition one step at a time.

There is no company or team behind IRIS: curiosity and persistence sustained the project. Development is open to people around the world: you do not need permission to study, fork, experiment, rewrite or share your own version under the MIT license. Feedback and contributions in English or Italian are welcome, and participation is free.

## Find your way

- [FAQ](docs/FAQ.md) · [Support](SUPPORT.md) · [Report a vulnerability privately](SECURITY.md)
- [Architecture and tests](docs/DEVELOPMENT.md) · [Contributing](CONTRIBUTING.md) · [Conduct](CODE_OF_CONDUCT.md)
- [Roadmap](ROADMAP.md) · [Changes](CHANGELOG.md) · [Release notes](docs/RELEASE.md) · [Licensing](docs/LICENSES.md) · [Publication process](docs/PUBLISH.md)
