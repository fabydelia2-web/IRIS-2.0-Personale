# Architecture and verification

[Italiano](DEVELOPMENT.it.md)

## From a message to an action

The React UI in `src/renderer/src/main.tsx` uses the allowlist in `src/preload.cjs`. The Electron main process (`src/main/index.ts`) validates IPC senders, selects context and invokes `model.ts`. Check `brain-router.ts` for provider routing and fallback. Keep secrets and approval state out of the renderer.

Trace tool requests through `tools.ts`, `permissions.ts` and `pc-tools.ts`. Cover both denied and allowed requests. Check `living-memory.ts` for prior exchanges, `operational-knowledge.ts` for task context, `telemetry.ts` for local timing records and `memory-store.ts` for versioned facts. A model response never proves an action succeeded: desktop tools return verified evidence or an error.

Key boundaries:

- `src/preload.cjs` exposes explicit invocations only; new channels must be registered in the main process, added to the preload allowlist, used through the renderer helper and covered by a test.
- Renderer isolation, sandbox, `webSecurity`, CSP and navigation blocking must not be weakened.
- Tool approval is owned by the main process (`ApprovalStore` in `permissions.ts`). Plugins run in a separate process and MCP servers are local child processes, but neither is an operating-system sandbox.
- Self-development proposals operate on an isolated copy with build/test checks and backup/rollback; static checks cannot prove arbitrary code safe.

See [security policy](../SECURITY.md) for known limits and private reporting.

## Checks on a disposable Windows profile

Follow [setup](INSTALL.md) through Electron installation. Keep `IRIS_ISOLATED_BUILD=1` set. Install the Python test dependencies with `python -m pip install -r requirements-ci.txt` and the browser with `python -m playwright install chromium`, then run `npm.cmd run build` and `npm.cmd test`. Require exit code zero and inspect counts and skips. The audited 3.2.0 snapshot passed **243/243** Node tests. Use synthetic data and avoid live scripts or UI benchmarks on personal profiles.

For manual E2E use Python 3.11 with Playwright, a graphical session, suitable speech resources and a configured test engine. The audited snapshot passed:

- `python scripts/check.py --voice --italiano` (desktop flows with simulated audio devices, local model, vision, Piper, plugins, MCP, agents);
- `python scripts/check.py --extra` (simulated camera/voice and extra provider paths);
- `python scripts/check_docs.py` (PDF/DOCX worker fixtures);
- `node scripts/check_conversation.cjs` (Piper generation and SAPI fallback; perceptual listening not performed).

Other available scripts: `python scripts/check.py --ricerca`, `--packed --fast --voice --italiano` after `node scripts/pack.cjs`, and live checks `node scripts/check_live.cjs`. `--api` requires a local FreeLLMAPI test fixture (`gateway/`) that is not distributed in this repository. `--live` uses the real webcam and must only run with consent. Live scripts need Ollama, models, network or GPU and are not part of the offline suite. Missing resources mean blocked coverage, not success.

Documentation-only changes can be checked with `python .github/check.py` after `git add`; it validates dependency inventory, bilingual links, blocked paths and secret patterns across Git objects. It is a guardrail, not a full security audit. For release provenance, reproducibility limits and final artifact verification, see [verifiable builds](BUILD-VERIFICATION.md); for official download checks see [official distributions](DISTRIBUTION.md).
