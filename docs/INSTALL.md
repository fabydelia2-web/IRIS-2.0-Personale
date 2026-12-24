# Start from source on Windows

[Italiano](INSTALL.it.md)

**No SETUP.exe or installer is available for 3.1.1.** The official [v3.1.1 release](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.1.1) is source-only: use the release source archive or clone [github.com/fabydelia2-web/IRIS-2.0-Personale](https://github.com/fabydelia2-web/IRIS-2.0-Personale). A source ZIP requires a build; no portable ZIP or executable is part of this release. No AI model weights are included in Git.

Before using any archive or executable, check its origin and integrity with [official distributions and download verification](DISTRIBUTION.md). Any executable claiming to be an IRIS installer outside the canonical repository's Releases page is **not** an official release. For a stronger source check, clone the tagged commit and compare `git rev-parse HEAD` with the release manifest as described in [verifiable builds](BUILD-VERIFICATION.md).

## Requirements

- Windows x64 with PowerShell.
- Node.js with npm. The verified reference and CI version is **26.2.0**; newer releases may work but are untested.
- Network access for npm dependencies, native Vosk libraries and the Electron runtime.
- Optional: Ollama at `http://127.0.0.1:11434` with a compatible model, a microphone and Vosk resources, and a Piper runtime/voice for neural speech. Python 3.11 is needed only for the optional Playwright E2E scripts and some document checks.
- No minimum RAM or GPU has been established; model size and quantization dominate requirements.

## Build and launch

1. Extract the reviewed source archive or clone the revision into a **new empty folder** and open PowerShell next to `package.json`. Use a standard Windows account. Do not unpack into a personal project or profile folder.

2. Run each line separately and stop on error. `npm ci` replaces `node_modules`. `IRIS_ISOLATED_BUILD=1` prevents build/pack steps from changing desktop shortcuts.

```powershell
$env:IRIS_ISOLATED_BUILD = '1'
npm.cmd ci
node node_modules/electron/install.js
npm.cmd start
```

Alternatively, after dependencies are installed, double-click `run_build.bat` in the project root to run the build with the isolated flag. It uses `C:\Program Files\nodejs\node.exe` when present, otherwise `node` from `PATH`. It only builds; it does not launch IRIS.

3. In **Motori e API** select local routing. For Ollama, check that your existing service is running at `http://127.0.0.1:11434` and select a model it lists. Send a short message in **Assistente**. An open window alone does not confirm inference.

4. For voice, check microphone permission, input and output in **Impostazioni**. Local recognition needs suitable Vosk resources. Start with text if they are missing.

## Optional verification

On a disposable Windows profile run `npm.cmd test` (243 Node tests in the audited revision). With Python 3.11 and Playwright installed, run `python scripts/check.py --voice --italiano` to exercise the desktop app with simulated audio devices. See [development](DEVELOPMENT.md) for extra checks.

Close the app and terminal when done. Your Windows profile retains data between runs; see [privacy](PRIVACY.md), [troubleshooting](FAQ.md) and [release notes](RELEASE.md). To remove the app, delete the folder; review and optionally delete `%APPDATA%\IRIS 2.0 Personale` only if you do not need its memories, notes or keys.

Windows may warn that a locally built package is unsigned ("unknown publisher"). That is expected without a code-signing certificate; do not disable Defender, SmartScreen or UAC. See [code signing](CODE-SIGNING.md).
