# Security policy

[Italiano](SECURITY.it.md)

Report suspected unauthorized actions, exposed data, permission failures and unsafe releases privately. The current development line is 3.1.1. No older line has a guaranteed maintenance window.

On GitHub open **Security → Advisories → Report a vulnerability** if available. If absent, ask the owner to enable private reporting without disclosing details. Wait for a private channel. Do not use a public issue or PR for vulnerability details.

Include the revision, Windows version, affected component, impact, permissions and a minimal reproduction with dummy data. Never attach credentials, unfiltered logs or profiles. Stop affected integrations and rotate exposed keys immediately. Coordinate disclosure after review.

## Security model and limits

- The renderer runs with `contextIsolation`, sandbox and `webSecurity` enabled; the preload exposes only an allowlist of IPC channels, and the main process validates the sender for IPC calls.
- Tool actions are evaluated in the main process; risky operations require approval from the main-process store. Provider keys and configured secrets are encrypted at rest with Electron `safeStorage` where implemented, but the profile folder is not fully encrypted.
- Plugins run in a separate process with Node permission flags, and MCP servers run as local processes. Neither is an operating-system sandbox; install only trusted extensions and servers.
- Self-development works on an isolated copy with build/test checks and backup/rollback, but static checks and tests cannot prove arbitrary code safe.
- Full autonomy broadens which model-proposed actions can run and should be used only with trusted inputs and reviewed backups. Review [privacy](docs/PRIVACY.md) and [known limits](docs/RELEASE.md) before enabling network, screen or autonomy features.
