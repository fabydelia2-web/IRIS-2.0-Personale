# Known security issues and limitations

[Italiano](KNOWN-VULNERABILITIES.it.md)

This page records security-relevant limitations and known issues for IRIS 2.0 Personale. It is not a certification of safety. **No software is 100% secure**, and IRIS is no exception.

**Snapshot date:** 2026-12-24 · **Current line:** 3.1.1 (published source-only release).

## Confirmed advisories and dependency audit

At the preparation of this snapshot:

- no public security advisory or CVE has been assigned or registered in this repository for IRIS 2.0 Personale 3.1.1;
- GitHub private vulnerability reporting is enabled at https://github.com/fabydelia2-web/IRIS-2.0-Personale/security/advisories/new;
- `npm audit --audit-level=moderate` on the locked dependency tree reported **0 known vulnerabilities**;
- the Python CI/test dependency `pillow==13.0.0` has one open advisory with no patched version, `GHSA-rr9w-vmjp-9cg9` / `CVE-2026-137940` (medium): a division or modulo by `-1` through `ImageMath` on a crafted mode-`I` TIFF can raise a hardware exception. IRIS uses only `Image`, `ImageDraw`, `ImageFont` and `ImageGrab` and does not call `ImageMath`, so that path is not exercised by the current code; update the pin when a patched Pillow release is available;
- this absence of other findings is not proof that the code or future dependency versions contain no vulnerabilities.

Confirmed advisories, fixes and affected versions will be published through GitHub Security Advisories, release notes and `CHANGELOG.md`. Older lines have no guaranteed maintenance window.

## Known security-relevant limitations

These are unresolved hardening items or design limits, not necessarily remotely exploitable vulnerabilities. They are documented so users and contributors can make informed decisions.

| Area | Current limitation | Mitigation / status |
| --- | --- | --- |
| Legacy IPC handlers | 16 memory/notes handlers in `src/main/logic/iris-memory-save.ts`, `notes-manager.ts` and `permanent-memory.ts` register directly with `ipcMain.handle` instead of the main sender-validation wrapper used in `src/main/index.ts`. | Renderer sandbox, context isolation, CSP, preload allowlist and window/navigation restrictions remain active. Hardening and regression tests are tracked in the [roadmap](../ROADMAP.md). |
| Full autonomy | Enabling full autonomy broadens automatic model-proposed actions; file-tool path checks are relaxed and some sensitive/system path restrictions are skipped. | Default mode keeps normal approvals. Enable only with trusted inputs, reviewed backups and explicit intent; disable before untrusted work. |
| Plugins, MCP and self-development | Plugins run in a separate process with restricted Node flags, MCP servers are local child processes and self-development works on an isolated copy, but none is an operating-system sandbox. | They run with the user's privileges and can access what the user can access. Install only trusted extensions/servers, review manifests, diffs and logs, and keep backups. Static checks cannot prove arbitrary code safe. |
| Profile data at rest | `safeStorage` protects saved provider keys, Telegram configuration, identity data and permanent facts where implemented, but the profile folder is not fully encrypted. Chat history, notes, telemetry, some exports and older files may be readable by the Windows account. | Protect the Windows account and disk encryption, keep backups private, never share the profile, and remove or revoke credentials at the provider if exposed. See [privacy](PRIVACY.md). |
| Untrusted content and prompt injection | Documents, web lookup results, OCR/screenshots, plugin/MCP output and model responses are untrusted inputs. A model response does not prove an action succeeded. | Keep approval gates enabled, verify target files/windows, avoid processing hostile content in full autonomy, and use tools with least necessary access. |
| Signed official binaries | There is no code-signing certificate, signed installer or official binary for 3.1.1. The official release is source-only; local executables/ZIPs are unsigned and not release assets. | Build from source and verify commit/hash; follow [official distributions](DISTRIBUTION.md). Future binary releases should follow [code signing](CODE-SIGNING.md). |
| Release automation | The 3.1.1 source archive, release manifest and checksum file were generated manually from the tagged commit and verified before publication. Automated release publishing, signing and provenance attestation remain documented proposals, not implemented in the CI workflow. | CI must pass on the published commit; future releases require manifest hashes calculated on final uploaded assets. See [build verification](BUILD-VERIFICATION.md). |
| Optional third-party components | Ollama models, Vosk/Piper resources, FreeLLMAPI, MCP servers and plugins are external or user-supplied and are not security-audited or bundled in the source repository. | Obtain them from trusted upstream sources, check their licenses and hashes, and remember they have their own security and privacy behavior. |
| Desktop automation verification | Window detection and text verification depend on the target application; UWP/launcher detection and multi-monitor scaling need further physical testing. | Review actions and target windows; stop the session on unexpected behavior. This is a safety limitation, not a guarantee of accurate automation. |

## What users should do

1. Download only from the official Releases page described in [DISTRIBUTION.md](DISTRIBUTION.md); never disable Defender, SmartScreen or UAC to run IRIS.
2. Verify hashes and, when available, signatures before running binaries; for now use source verification.
3. Keep sensitive data, API keys and profiles private; use synthetic data in tests and reports.
4. Keep autonomy, network tools, screen access and Telegram off for sensitive work; review [privacy](PRIVACY.md).
5. Use the latest supported line and read release notes before upgrading.
6. Report suspected vulnerabilities privately as described in [SECURITY.md](../SECURITY.md), without public details or real secrets.

## How issues are updated

When a security issue is confirmed, the maintainers will aim to document affected versions, impact, severity, mitigations and fixes in a GitHub Security Advisory and release notes, and credit reporters when desired and appropriate. Response and fix times are best-effort; there is no bug bounty or guaranteed SLA.
