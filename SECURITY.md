# Security policy

[Italiano](SECURITY.it.md)

Report suspected unauthorized actions, exposed data, permission failures, unsafe builds and suspicious downloads privately. The current line is **3.2.0**. No older line has a guaranteed maintenance window.

IRIS is not claimed to be 100% secure. No software is. Use defense in depth, verify downloads, keep backups and limit access to what you need.

Related documents: [official distributions and download verification](docs/DISTRIBUTION.md) · [known security issues](docs/KNOWN-VULNERABILITIES.md) · [code signing status](docs/CODE-SIGNING.md) · [verifiable builds](docs/BUILD-VERIFICATION.md) · [privacy](docs/PRIVACY.md).

## Reporting a vulnerability

Open [GitHub private vulnerability reporting](https://github.com/fabydelia2-web/IRIS-2.0-Personale/security/advisories/new) (**Security → Advisories → Report a vulnerability**). Do not use a public issue or PR for vulnerability details.

Include the revision, Windows version, affected component, impact, permissions and a minimal reproduction with dummy data. Never attach credentials, unfiltered logs or profiles. Stop affected integrations and rotate exposed keys immediately. Coordinate disclosure after review; acknowledgment/credit is offered only with consent. Response and fix times are best-effort; no bug bounty or SLA is guaranteed.

## Downloads and official releases

- Only releases on the [canonical repository's GitHub Releases page](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases), with matching commit/tag and manifest hashes, are official. The [v3.2.0 release](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.2.0) publishes the official **unsigned** installer `IRIS-Setup.exe` with `SHA256SUMS.txt` and `release-manifest.json`; v3.1.1 remains source-only. Always verify origin and SHA-256 before use; see the [Windows guide](docs/INSTALL.md).
- Verify SHA-256, byte size, version and—when available—Authenticode signature before running a binary. See [official distributions](docs/DISTRIBUTION.md).
- Never disable Defender, SmartScreen, UAC or firewall to run IRIS, and never send API keys, profiles or logs to someone offering support privately.
- A hash or signature proves integrity/publisher identity, not that software is free of bugs or safe for every use.

## Security model and limits

- The renderer runs with `contextIsolation`, sandbox and `webSecurity` enabled; the preload exposes only an allowlist of IPC channels, and the main process validates the sender for IPC calls. Some legacy memory/notes handlers in `src/main/logic` still register directly and are an open hardening item described in [known security issues](docs/KNOWN-VULNERABILITIES.md).
- Tool actions are evaluated in the main process; risky operations require approval from the main-process store. Provider keys and configured secrets are encrypted at rest with Electron `safeStorage` where implemented, but the profile folder is not fully encrypted.
- Plugins run in a separate process with Node permission flags, and MCP servers run as local processes. Neither is an operating-system sandbox; they run with the user's privileges. Install only trusted extensions and servers.
- Self-development works on an isolated copy with build/test checks and backup/rollback, but static checks and tests cannot prove arbitrary code safe.
- Full autonomy broadens which model-proposed actions can run and relaxes some path/sensitive restrictions; use it only with trusted inputs and reviewed backups. The normal approval model remains the default.
- Documents, web results, OCR/screen content, plugin/MCP output and model responses are untrusted input. Do not rely on a model's claim that an action succeeded; verify files, windows and results. Review [privacy](docs/PRIVACY.md) before enabling network, screen or autonomy features.

## Permissions and access

IRIS is a desktop application that runs as the signed-in Windows user. Normal use does not require administrator rights, and IRIS does not bypass UAC. Its capabilities are controlled by configuration and main-process approvals:

- **Files and profile:** stores data under `%APPDATA%\IRIS 2.0 Personale`; file tools operate on user-selected/authorized locations (task outputs may use `C:\IRIS\Attivita`). It does not silently encrypt the whole profile; see [privacy](docs/PRIVACY.md).
- **Network:** uses local models/endpoints such as Ollama; contacts external services only when you enable cloud providers, weather, web lookup, Telegram, plugins/MCP or cloud speech. It runs no remote analytics or telemetry service and has no auto-updater.
- **Microphone, screen and vision:** microphone/voice features need your input and Windows permissions; screen vision/OCR runs locally and sends text to the configured model according to your provider settings. Do not point screen capture at sensitive content.
- **Desktop control:** opening windows, typing, process/tool actions and PowerShell commands can affect the computer. Risky actions require approval in the main process; some actions are automatic according to the documented permission policy. Review each request and do not enable full autonomy for untrusted work.
- **Extensions and self-development:** plugins, MCP servers and generated development changes can execute code with your user privileges. They are not an OS sandbox; install only trusted components, review manifests/diffs/logs and keep backups. IRIS does not download and execute remote code automatically.
- **Installer and source builds:** the 3.2.0 installer is per-user, needs no administrator privileges and is unsigned; it contains an embedded Python 3.11.9 runtime. `npm.cmd ci` and Electron installation download dependencies/runtime and run package install scripts. Build in a clean folder/profile from the reviewed lockfile.

## Known issues

Confirmed advisories and unresolved security-relevant limitations are tracked in [known security issues](docs/KNOWN-VULNERABILITIES.md) and summarized in [release notes](docs/RELEASE.md). Check that page and the release notes before enabling sensitive features.
