# Frequently asked questions

[Italiano](FAQ.it.md)

### Is there an installer or a download?

Yes. For version **3.2.0** download **[IRIS-Setup.exe](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/download/v3.2.0/IRIS-Setup.exe)** from the [v3.2.0 release page](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.2.0). It is a Windows 10/11 x64 installer that bundles the app and the required Python runtime: no Node.js, Python, Git or terminal is needed. Always verify size and SHA-256 against `SHA256SUMS.txt` and the instructions in [official distributions and download verification](DISTRIBUTION.md). The previous v3.1.1 release remains source-only; to build from source see [installation](INSTALL.md).

### How do I know a build is official?

Check the repository owner, release page, tag/commit, version, release manifest (`release-manifest.json`) and SHA-256 of the downloaded file. For 3.2.0 the installer is **unsigned**: Windows reports `NotSigned`/"unknown publisher", which is expected. Forks and modified builds are independent and must be labeled unofficial. Only files on the canonical repository's Releases page are official; see [official distributions](DISTRIBUTION.md).

### Why does Windows show a warning for the installer or a local build?

An executable without a trusted code-signing certificate shows "unknown publisher" and may trigger SmartScreen. The 3.2.0 installer is published without a certificate (no purchase was made). That is expected; do not disable Defender, SmartScreen or UAC. Verify the SHA-256 hash, size and origin from the canonical Releases page and see [code signing](CODE-SIGNING.md).

### Can I update or uninstall without losing data?

Yes. Run the new `IRIS-Setup.exe` over the installed version: application files are replaced and `%APPDATA%\IRIS 2.0 Personale` (memory, notes, configuration, protected keys, preferences) is untouched, as are downloaded speech models and voices. The uninstaller removes the app, shortcuts and Windows registry entry but does not delete the profile. There is no automatic background updater: download new versions from the Releases page. See [installation](INSTALL.md).

### What is needed for first run and which models are downloaded?

The first-run wizard (Italian/English) shows CPU, RAM and GPU and offers optional downloads: Italian and English Vosk speech models (Apache-2.0, about 50 and 41 MB, SHA-256 verified) and the Piper Paola voice (about 64 MB). Ollama is not bundled; if it is already installed, the wizard can download a free Qwen2.5 model (`qwen2.5:1.5b`, `3b` or `7b`). No paid model or model with incompatible license is downloaded. Weights are not included in the setup: these downloads require Internet access. You can skip the wizard and configure everything later.

### Is IRIS 100% secure?

No. No software is. Review the [security policy](../SECURITY.md), [known security issues](KNOWN-VULNERABILITIES.md) and [privacy guide](PRIVACY.md), keep approvals enabled and verify downloads.

### What license applies?

The project is distributed under the [MIT License](../LICENSE); derived parts preserve the upstream MIT notice of IRIS AI v1.2.3 in [LICENSE-IRIS.txt](../LICENSE-IRIS.txt). Third-party notices are in [NOTICE.txt](../NOTICE.txt) and [docs/LICENSES.md](LICENSES.md).

### Can I fork IRIS or publish my own version?

Yes. The [MIT License](../LICENSE) lets you study, modify, fork, rewrite and distribute the project, including custom or experimental versions, as long as copyright and license notices are preserved. You do not need permission from the maintainer to start. Pull requests to the official repository are reviewed before merging; see [Contributing](../CONTRIBUTING.md).

### Can I use English?

The installer and first-run wizard let you choose Italian or English; the application interface is Italian. Reply languages depend on your model. Speech depends on installed language resources (Vosk and Piper voice). Documentation and issue reports are welcome in English and Italian.

### Must I pay or share a key?

Contributing and using the project are free. Cloud providers can have quotas or costs. Never share keys in an issue or PR. A local model through Ollama is an alternative.

### Why is the model list empty?

Check the service, address and existing model selection in **Motori e API**. For a cloud service check quota and key privately. Try text before diagnosing audio.

### Who built IRIS?

One person built IRIS 2.0 Personale with support from AI tools, starting from the credited IRIS AI v1.2.3 project. There is no company or team behind it; community contributions are welcome.

### Did a desktop action succeed?

Check the target window or file before retrying. Some launchers expose a window late and input verification varies by app (Notepad is verified in the current checks). For unexpected actions stop the session and follow [security guidance](../SECURITY.md).

### Where can I find known limitations?

Read the [release notes](RELEASE.md), [known security issues](KNOWN-VULNERABILITIES.md) and the limits summarized in [SECURITY.md](../SECURITY.md). The 3.2.0 installer is unsigned and there is no automatic updater yet; optional speech/model components require network access or local configuration, and most live/provider checks require your own credentials.
