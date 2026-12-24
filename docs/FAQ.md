# Frequently asked questions

[Italiano](FAQ.it.md)

### Is there an installer or a download?

No installer, signed binary or official executable is available for 3.1.1. The official [v3.1.1 source release](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.1.1) publishes a source archive, `release-manifest.json` and `SHA256SUMS.txt`. Build from source with [the guide](INSTALL.md). Unverified local executables or old ZIPs are not release assets. Only files on the canonical repository's Releases page with a matching manifest are official; see [official distributions and download verification](DISTRIBUTION.md).

### How do I know a build is official?

Check the repository owner, release page, tag/commit, version, release manifest and SHA-256 of the downloaded file; if signed, check the Authenticode signer identity. Forks and modified builds are independent and must be labeled as unofficial. For 3.1.1 the official release is source-only; no official binary exists. See [official distributions](DISTRIBUTION.md).

### Why does Windows show a warning for a local build?

A locally packaged executable has no trusted code-signing certificate, so Windows may show "unknown publisher" or SmartScreen warnings. That is expected; do not disable Defender, SmartScreen or UAC. Verify the source/hash and see [code signing](CODE-SIGNING.md).

### Is IRIS 100% secure?

No. No software is. Review the [security policy](../SECURITY.md), [known security issues](KNOWN-VULNERABILITIES.md) and [privacy guide](PRIVACY.md), keep approvals enabled and verify downloads.

### What license applies?

The project is distributed under the [MIT License](../LICENSE); derived parts preserve the upstream MIT notice of IRIS AI v1.2.3 in [LICENSE-IRIS.txt](../LICENSE-IRIS.txt). Third-party notices are in [NOTICE.txt](../NOTICE.txt) and [docs/LICENSES.md](LICENSES.md).

### Can I fork IRIS or publish my own version?

Yes. The [MIT License](../LICENSE) lets you study, modify, fork, rewrite and distribute the project, including custom or experimental versions, as long as copyright and license notices are preserved. You do not need permission from the maintainer to start. Pull requests to the official repository are reviewed before merging; see [Contributing](../CONTRIBUTING.md).

### Can I use English?

The interface is Italian. Reply languages depend on your model. Speech depends on installed language resources. Documentation and issue reports are welcome in English and Italian.

### Must I pay or share a key?

Contributing and using the project are free. Cloud providers can have quotas or costs. Never share keys in an issue or PR. A local model through Ollama is an alternative.

### Why is the model list empty?

Check the service, address and existing model selection in **Motori e API**. For a cloud service check quota and key privately. Try text before diagnosing audio.

### Who built IRIS?

One person built IRIS 2.0 Personale with support from AI tools, starting from the credited IRIS AI v1.2.3 project. There is no company or team behind it; community contributions are welcome.

### Did a desktop action succeed?

Check the target window or file before retrying. Some launchers expose a window late and input verification varies by app (Notepad is verified in the current checks). For unexpected actions stop the session and follow [security guidance](../SECURITY.md).

### Where can I find known limitations?

Read the [release notes](RELEASE.md) and the limits summarized in [SECURITY.md](../SECURITY.md). Optional speech/model components must be supplied locally and most live/provider checks require your own credentials and network.
