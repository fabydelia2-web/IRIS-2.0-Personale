# Installing on Windows

[Italiano](INSTALL.it.md)

## Official installer (Windows 10/11 x64)

Download **[IRIS-Setup.exe](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/download/v3.2.0/IRIS-Setup.exe)** from the [v3.2.0 release page](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.2.0). Before running it, verify origin, size and SHA-256 with [official distributions and download verification](DISTRIBUTION.md). Release 3.2.0 also publishes `SHA256SUMS.txt`, `release-manifest.json` and a source archive; the previous v3.1.1 release remains source-only.

**The installer is not digitally signed.** Windows may show "unknown publisher" or a SmartScreen warning. That is expected without a code-signing certificate; do not disable Defender, SmartScreen or UAC. Compare the SHA-256 with `SHA256SUMS.txt` and read [code signing](CODE-SIGNING.md).

Requirements: 64-bit Windows 10/11 and, for optional first-run downloads, Internet access. No Node.js, Python, Git or terminal is required: the installer bundles the app, Electron and the Python 3.11.9 runtime with the libraries it needs.

1. Double-click `IRIS-Setup.exe`.
2. Choose the installer language (Italian or English), accept the MIT license and choose the installation folder (the default is `%LOCALAPPDATA%\Programs\IRIS 2.0 Personale` for a per-user install without administrator privileges).
3. Choose whether to create the desktop shortcut. The installer always creates Start Menu shortcuts and the uninstaller.
4. When setup finishes you can leave the option to launch IRIS selected.

On first launch the bilingual wizard shows detected CPU, cores, RAM and GPU and lets you choose Italian or English, download the Vosk speech models (`vosk-model-small-it-0.22` and `vosk-model-small-en-us-0.15`, Apache-2.0, about 50 and 41 MB) and the Piper Paola voice (about 64 MB) only on request. Model weights are not bundled in the setup to avoid a huge installer; downloads and configuration require network access. Ollama is not bundled: if it is already installed, the wizard can download a free Qwen2.5 model (`qwen2.5:1.5b`, `3b` or `7b`) through its local API. Alternatively configure a compatible cloud provider or install Ollama from the official website. You can also skip configuration and complete it later in **Motori e API** and **Impostazioni**.

### Updates and uninstallation

- **Update:** run the new `IRIS-Setup.exe` over the existing version. The installer detects the previous folder and replaces application files; `%APPDATA%\IRIS 2.0 Personale` (memory, notes, configuration, protected keys, preferences) is not touched. Downloaded speech models and voices remain in the profile folder.
- **Uninstall:** use **Settings → Apps → Installed apps → IRIS 2.0 Personale → Uninstall** or the Start Menu shortcut. The uninstaller removes the app, shortcuts and registry entry, but **does not delete** `%APPDATA%\IRIS 2.0 Personale` or other personal data. If you want a clean start, delete that folder manually only after making a backup.
- There is no automatic background updater: download new versions from the official Releases page and verify their checksums.

### Installation check

After installation you can check version and integrity:

```powershell
(Get-Item "$env:LOCALAPPDATA\Programs\IRIS 2.0 Personale\IRIS 2.0 Personale.exe").VersionInfo |
  Format-List FileVersion, ProductVersion, ProductName
```

The expected file version is `3.2.0.0`. On a personal profile, data stays in `%APPDATA%\IRIS 2.0 Personale`; see [privacy](PRIVACY.md), [troubleshooting](FAQ.md) and [release notes](RELEASE.md).

## Start from source on Windows

You can still build from source. The [v3.2.0 release](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.2.0) and the previous [v3.1.1](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.1.1) publish source code; clone [github.com/fabydelia2-web/IRIS-2.0-Personale](https://github.com/fabydelia2-web/IRIS-2.0-Personale) or use the source archive. Git contains no AI model weights. For a stronger source check, clone the tagged commit and compare `git rev-parse HEAD` with the release manifest as described in [verifiable builds](BUILD-VERIFICATION.md).

### Source requirements

- Windows x64 with PowerShell.
- Node.js with npm. The verified reference and CI version is **26.2.0**; newer releases may work but are untested.
- Network access for npm dependencies, native Vosk libraries and the Electron runtime.
- To rebuild the installer: Python 3.11 for the embedded runtime dependencies and Inno Setup 6.7.4 with `ISCC.exe`. Details in [verifiable builds](BUILD-VERIFICATION.md).
- Optional: Ollama at `http://127.0.0.1:11434` with a compatible model, a microphone, Vosk models, Piper voice. Python 3.11 is also needed for the optional Playwright E2E scripts and some document checks.

### Build and launch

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

### Optional verification

On a disposable Windows profile run `npm.cmd test` (243 Node tests in the audited revision). With Python 3.11 and Playwright installed, run `python scripts/check.py --voice --italiano` to exercise the desktop app with simulated audio devices. See [development](DEVELOPMENT.md) for extra checks.

Close the app and terminal when done. Your Windows profile retains data between runs; see [privacy](PRIVACY.md), [troubleshooting](FAQ.md) and [release notes](RELEASE.md). To remove the app, delete the folder; review and optionally delete `%APPDATA%\IRIS 2.0 Personale` only if you do not need its memories, notes or keys.

Windows may warn that a locally built package is unsigned ("unknown publisher"). That is expected without a code-signing certificate; do not disable Defender, SmartScreen or UAC. See [code signing](CODE-SIGNING.md).
