# Contributing

[Italiano](CONTRIBUTING.it.md)

Participation is free, in Italian or English. Contributions are accepted under the [MIT license](LICENSE). Start with a confusing instruction, a reproducible bug or a task marked `good first issue`; help with translations, tests and documentation is just as valuable as code. Open an issue to discuss large changes before writing them.

1. Read the [conduct rules](CODE_OF_CONDUCT.md) and [developer guide](docs/DEVELOPMENT.md). Fork the repository and create a focused topic branch from `main`.

2. Keep changes small and reviewable. Add regression tests for behavior, preserve the permission and approval model, and update both language versions of affected documentation. Do not weaken `contextIsolation`, `sandbox`, `webSecurity` or the preload allowlist.

3. Run the relevant checks on a disposable Windows profile: `npm.cmd run build`, `npm.cmd test`, and when possible `python scripts/check.py --voice --italiano`. Never adjust a test just to make it pass.

4. Review `git diff --cached`. Exclude personal data, logs, models, keys and binaries. Document origins and third-party licenses. Open a pull request listing checks performed, failures and untested areas. Use [private reporting](SECURITY.md) for security issues.
