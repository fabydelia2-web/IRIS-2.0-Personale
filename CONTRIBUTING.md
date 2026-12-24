# Contributing

[Italiano](CONTRIBUTING.it.md)

**Your PC. Your AI. Your Rules.**

Thank you for being part of IRIS. This is a free, open project born from one person's idea with the support of AI tools and opened to people everywhere. You do not need permission to study the code, fork the repository, rewrite major parts, try a new architecture or build your own version. Bring your ideas and experiment freely.

## What you can do

- Study, modify and improve IRIS.
- Create forks and personalized versions.
- Try new architectures, features and AI models.
- Rewrite parts of the code, even important ones.
- Propose completely new ideas.
- Use AI and automated tools to contribute.
- Share and distribute your versions under the MIT license.

You do not need to open an issue, ask a maintainer or wait for approval before starting. Issues and discussions are there to exchange ideas, ask questions and find collaborators when you want them, not as a required step. Small and large contributions, experimental and unconventional ones, are welcome. Other people can also build on your fork: that is part of the freedom of open source.

## Pull requests and review

The official repository reviews pull requests before merging. This protects users and project quality; it does not limit your freedom to develop or publish your own fork. Pull requests are judged by their real improvement to the project, not by strict conformity to one vision. Maintainers may ask questions, suggest changes or take time to review; feedback is meant to help the contribution and the people using IRIS.

## Essential requirements

We keep only what is needed to protect users, contributors and the project:

- **Safety and privacy:** do not collect or expose personal data without consent. Keep the desktop security model intact: the interface stays isolated and sandboxed, navigation remains restricted, new IPC channels use the main-process allowlist and sender checks, and risky actions keep asking for approval. Report vulnerabilities privately through [SECURITY.md](SECURITY.md).
- **License and credits:** contributions are accepted under the [MIT license](LICENSE). Respect upstream and third-party licenses and keep attribution notices intact (see [NOTICE.txt](NOTICE.txt) and the [licensing guide](docs/LICENSES.md)). Do not add code or assets you cannot redistribute.
- **No malware or harmful code:** no hidden payloads, destructive behavior or code that bypasses user consent.
- **Tests and checks:** add or update tests when behavior changes. Run the checks that make sense for your change and describe what you ran, what passed and what you could not test. Never disable or alter a test just to hide a failure. Tests and CI are here to catch problems, not to make contributing difficult.
- **Respect:** follow the [Code of Conduct](CODE_OF_CONDUCT.md). Be kind, curious and patient; help newcomers and respect different languages and levels of experience.

## Getting started

1. Read the [developer guide](docs/DEVELOPMENT.md) and [setup guide](docs/INSTALL.md). Fork [github.com/fabydelia2-web/IRIS-2.0-Personale](https://github.com/fabydelia2-web/IRIS-2.0-Personale) and create a branch from `main`; forks and direct experiments are welcome too. Look for [good first issues](https://github.com/fabydelia2-web/IRIS-2.0-Personale/labels/good%20first%20issue) or start a thread in [Discussions](https://github.com/fabydelia2-web/IRIS-2.0-Personale/discussions).
2. Make your change. Small, focused changes are easier to review, but ambitious and experimental work is welcome. Open a draft pull request or an issue whenever you want early feedback, not as a requirement.
3. On a disposable Windows profile, run `npm.cmd run build`, `npm.cmd test` and, when possible, `python scripts/check.py --voice --italiano`. See [development](docs/DEVELOPMENT.md) for more checks. Use synthetic data and keep keys, profiles, logs, models and binaries out of commits.
4. Update documentation in English and Italian when your change affects users or contributors. If you are not comfortable in both languages, write in the one you know and say so; someone can help with the other version.
5. Open a pull request with a short description of what changed, why, and the checks performed. Include failures and untested areas honestly. For security issues use [private reporting](SECURITY.md).
