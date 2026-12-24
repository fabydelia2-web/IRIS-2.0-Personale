# Roadmap

[Italiano](ROADMAP.it.md)

Proposed priorities, without committed dates. Track each item with a reproducible acceptance check. This roadmap is a shared starting point, not a boundary: new directions, forks and experiments are welcome, and anyone can propose or build something that is not listed here.

1. **Public source line.** Keep the copyright credit and redistribution rights reviewed, keep sensitive engineering records and profiles out of the public tree, and keep Windows CI green on the exact public `main` commit.

2. **Installer and signed releases.** The 3.2.0 installer is published unsigned with checksums and manifest; remaining work includes a clean VM/Windows test, controlled reproducibility, code signing and automatic updates. Verify notices, voice and desktop permissions on representative hardware too.

3. **Community on-ramp.** Improve first-run guidance, collect onboarding problems in both languages, and reproduce memory, accessibility and performance reports with synthetic data.

4. **Hardening and coverage.** Review the permission and autonomy boundaries found during the independent audit, add regression tests for IPC sender validation and path checks, and broaden E2E coverage where optional resources are available. Known open security items are listed in [known security issues](docs/KNOWN-VULNERABILITIES.md).
