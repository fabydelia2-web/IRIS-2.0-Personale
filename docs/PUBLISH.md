# Publication checklist

[Italiano](PUBLISH.it.md)

**Current state:** this folder is a prepared, isolated public copy on a clean `main` branch. Nothing has been pushed, published, released or made public. No GitHub remote has been added by the preparation. Publication requires the owner’s explicit approval.

1. **Freeze and authority.** Confirm the [license review](LICENSES.md): ownership of personal changes, artwork and documentation, approval of the collective credit in [LICENSE](../LICENSE) and of the [NOTICE](../NOTICE.txt). Review the exact commit and author identity. Keep private engineering records, personal profiles, models, logs and old binaries out of the public tree; this copy excludes them.

2. **Verify the public tree.** Require `git status --porcelain` empty and record `git rev-parse HEAD`. Run `python .github/check.py`, `npm.cmd ci`, `npm.cmd audit --audit-level=moderate`, `node node_modules/electron/install.js`, `npm.cmd run build`, `npm.cmd test` and the relevant E2E checks from [development](DEVELOPMENT.md). CI must pass on the exact public `main` commit. A pattern scan is a guardrail, not a complete security audit.

3. **GitHub repository settings.** Only with authorization create an empty repository and push `main` (never overwrite or blindly push to an existing private remote). Suggested About description:

   > **Your PC. Your AI. Your Rules.** — IRIS 2.0 Personale: local-first Windows AI assistant with persistent memory, voice, Ollama/cloud providers, approved desktop tools, agents, plugins and MCP. Italian UI; English/Italian docs; MIT license.

   Suggested topics: `ai-assistant`, `windows`, `electron`, `local-ai`, `ollama`, `voice-assistant`, `desktop-tools`, `privacy`, `typescript`, `react`, `mcp`, `plugins`, `italian`, `open-source`.

   Enable Issues, private vulnerability reporting (Security → Advisories), Dependabot and branch protection on `main` requiring the Windows verification workflow. Import [labels](../.github/labels.json) under Issues → Labels after checking existing ones: `good first issue`, `help wanted`, `bug`, `enhancement`, `security`, `documentation`, `performance`, `memory`, `installer`.

4. **Push and checks.** After the separate authorization:
   ```powershell
   git remote add origin <approved-repository-url>
   git push -u origin main
   ```
   Wait for the `Windows verification / Verifica Windows` workflow to pass on that SHA.

5. **First release draft.** In Releases → Draft a new release choose an unused `v3.1.1` tag targeting the verified SHA. Use the bilingual [release notes](RELEASE.md) and [template](../.github/RELEASE_TEMPLATE.md). No installer or binary may be attached unless built from the verified commit, tested on a clean Windows x64 machine, checked for notices/license texts and accompanied by byte size and SHA-256. Do not upload the old local release EXE/ZIPs.

6. **Source asset.** If an archive is attached, generate it from the verified commit with `git archive --format=zip -o ../IRIS-3.1.1-source.zip HEAD`, inspect it, compute `Get-FileHash -Algorithm SHA256 -LiteralPath <file>` and recheck after download. Keep any unverified asset out.

7. **Final approval.** Check links and downloads as a signed-out visitor. Obtain separate explicit approvals for repository visibility and release publication. Only then change visibility, verify private reporting and publish the draft.
