# Where your data goes

[Italiano](PRIVACY.it.md)

## On your PC

IRIS uses `%APPDATA%\IRIS 2.0 Personale` by default. Conversations and shared thread history (`Chat/iris_memory.json`, `living-memory.json`), memories, operational knowledge (`operational-knowledge.json`), per-request timing records (`telemetry.json`), notes, preferences, agenda and diagnostic logs can persist after exit. Timing and error records may reveal details of activity. Files created through tools can live elsewhere, including `C:\IRIS\Attivita` for task outputs. Treat backups and screenshots as private.

Electron `safeStorage` protects saved provider keys, Telegram configuration, identity data and the permanent-facts store where written. Notes, chat history, some exports and older plaintext files remain readable by your Windows account. `safeStorage` does not encrypt the entire directory or protect data used by an active session. Never send anyone the profile; revoke exposed credentials at the issuing service.

IRIS does not run a remote analytics or telemetry service: timing diagnostics are written locally to the profile. External requests happen only through the features and providers you configure.

## Outside your PC

- **Local inference** uses the configured endpoint. A remote Ollama address sends requests to another machine. Local vision uses local OCR and a local model.
- **Cloud providers and fallbacks:** in free or hybrid routing, the selected provider or fallback can receive your prompt, prior exchanges not marked local-only, operational context and tool output. The standard cloud message builder excludes the local profile and personal memory context, but anything you paste into a prompt can still be sent. Descriptions of active tools are part of the catalog sent to an authorized online provider.
- **Web and map tools:** web searches transmit queries; `web_lookup` queries the public DuckDuckGo HTML page; `weather` sends the location to Open-Meteo for geocoding and current conditions.
- **Speech:** cloud speech providers receive the text to synthesize. Telegram handles messages and can carry files or screenshots. Extensions and MCP servers have their own destinations and permissions. The recipient’s retention rules apply.

For sensitive work, verify endpoint and fallback, keep network tools, screen access, Telegram and autonomy off, and review **Memoria**. Local inference alone does not guarantee offline operation. Use fictional data when testing. You can delete individual notes/memories in the app or remove the profile folder after closing IRIS.
