# Publication checklist

[Italiano](PUBLISH.it.md)

**Current state:** public repository [github.com/fabydelia2-web/IRIS-2.0-Personale](https://github.com/fabydelia2-web/IRIS-2.0-Personale) with release [v3.2.0](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.2.0) (official unsigned `IRIS-Setup.exe`, `SHA256SUMS.txt`, `release-manifest.json` and sources) and the previous source-only [v3.1.1](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.1.1) release unchanged. The private engineering history was archived separately and is not part of the public repository. Publication was explicitly authorized by the owner; keep the checklist below for future releases and settings changes. Distribution rules, manifest fields and verification steps are defined in [official distributions](DISTRIBUTION.md) and [build verification](BUILD-VERIFICATION.md); signing requirements are in [code signing](CODE-SIGNING.md).

1. **Freeze and authority.** Confirm the [license review](LICENSES.md): ownership of personal changes, artwork and documentation, approval of the collective credit in [LICENSE](../LICENSE) and of the [NOTICE](../NOTICE.txt). Review the exact commit and author identity. Keep private engineering records, personal profiles, models, logs and old binaries out of the public tree; this copy excludes them.

2. **Verify the public tree.** Require `git status --porcelain` empty and record `git rev-parse HEAD`. Run `python .github/check.py`, `npm.cmd ci`, `npm.cmd audit --audit-level=moderate`, `node node_modules/electron/install.js`, `npm.cmd run build`, `npm.cmd test` and the relevant E2E checks from [development](DEVELOPMENT.md). CI must pass on the exact public `main` commit. A pattern scan is a guardrail, not a complete security audit.

3. **GitHub repository settings.** Only with authorization create an empty repository and push `main` (never overwrite or blindly push to an existing private remote). Record the chosen canonical repository URL in README and [official distributions](DISTRIBUTION.md) before the first release. Suggested About description:

   > **Your PC. Your AI. Your Rules.** — IRIS 2.0 Personale: local-first Windows AI assistant with persistent memory, voice, Ollama/cloud providers, approved desktop tools, agents, plugins and MCP. Italian UI; English/Italian docs; MIT license.

   Suggested topics: `ai-assistant`, `windows`, `electron`, `local-ai`, `ollama`, `voice-assistant`, `desktop-tools`, `privacy`, `typescript`, `react`, `mcp`, `plugins`, `italian`, `open-source`.

   Enable Issues, private vulnerability reporting (Security → Advisories), Dependabot and branch protection on `main` requiring the Windows verification workflow. Import [labels](../.github/labels.json) under Issues → Labels after checking existing ones: `good first issue`, `help wanted`, `bug`, `enhancement`, `security`, `documentation`, `performance`, `memory`, `installer`.

4. **Push and checks.** After the separate authorization:
   ```powershell
   git remote add origin <approved-repository-url>
   git push -u origin main
   ```
   Wait for the `Windows verification / Verifica Windows` workflow to pass on that SHA.

5. **Release and draft.** For a new `vX.Y.Z` tag, workflow `.github/workflows/installer.yml` (or the local procedure in [build verification](BUILD-VERIFICATION.md)) builds the installer from the verified commit, runs an install/uninstall test, generates `release-manifest.json` and `SHA256SUMS.txt` on the **final files after packaging/signing**, and uploads assets to the tag release. Use the bilingual [release notes](RELEASE.md) and [template](../.github/RELEASE_TEMPLATE.md). Do not upload unverified local EXE/ZIPs. A public release must state tests actually performed and gaps (for 3.2.0: no clean VM/Windows test, unsigned installer, graphical flow not manually clicked). Download published assets again from GitHub and recompute size/hash; publish only if they match. If a binary is signed, follow [code signing](CODE-SIGNING.md) and declare signer identity; otherwise mark it `unsigned`. Do not modify releases for previous tags.

6. **Source asset.** If an archive is attached, generate it from the verified commit with `git archive --format=zip -o ../IRIS-<version>-source.zip HEAD`, inspect it, compute `Get-FileHash -Algorithm SHA256 -LiteralPath <file>` and recheck after download. Keep any unverified asset out.

7. **Final approval.** Check links and downloads as a signed-out visitor. The initial publication of the repository, the 3.1.1 source release and the 3.2.0 installer was explicitly authorized by the owner on 2026-12-24. For future visibility changes or releases, verify private reporting and publish only after assets match the manifest.
