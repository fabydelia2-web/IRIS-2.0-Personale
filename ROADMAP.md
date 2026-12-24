# Roadmap

[Italiano](ROADMAP.it.md)

Proposed priorities, without committed dates. Track each item with a reproducible acceptance check. This roadmap is a shared starting point, not a boundary: new directions, forks and experiments are welcome, and anyone can propose or build something that is not listed here.

1. **Public source line.** Keep the copyright credit and redistribution rights reviewed, keep sensitive engineering records and profiles out of the public tree, and keep Windows CI green on the exact public `main` commit.

2. **Portable release.** Verify notices and clean-machine startup, test voice and desktop permissions, and record byte sizes and SHA-256 hashes on final artifacts. Publish a release manifest tied to the source commit and build date, and evaluate code signing before recommending official binaries. Evaluate a separate installer only after dedicated install and uninstall tests.

3. **Community on-ramp.** Improve first-run guidance, collect onboarding problems in both languages, and reproduce memory, accessibility and performance reports with synthetic data.

4. **Hardening and coverage.** Review the permission and autonomy boundaries found during the independent audit, add regression tests for IPC sender validation and path checks, and broaden E2E coverage where optional resources are available. Known open security items are listed in [known security issues](docs/KNOWN-VULNERABILITIES.md).
