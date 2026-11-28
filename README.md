# Local Voice Assistant
**v0.2.0 · Engineering candidate · Windows 11 x64 priority · NOT production accepted**

A privacy-first local desktop voice assistant built with Tauri 2, Rust, React 19, whisper-rs, cpal, Ollama, and an OpenAI-compatible local Chatterbox TTS endpoint.

## Features
- System-tray app with a floating, frameless orb; no main window on routine launch. First launch opens a guided setup checklist with read-only local model discovery and an explicitly approved Windows download console.
- Push-to-talk: hold **Ctrl+Alt+Z**, release to transcribe. **Ctrl+Alt+X** dismisses and cancels the turn. On-screen hold-to-talk and text input are alternatives.
- CPU-native Whisper STT, local Ollama chat/tool planning, sentence-based TTS streaming and an ordered cancellable audio queue.
- Settings for model path, chat/embedding/vision models, local endpoints, voice, language, prompt and tool permissions.
- Tool execution: time, knowledge search, clipboard, visible apps, primary-screen vision and HTTP(S) URL opening. Sensitive tools default off and request one-time approval. Browser access requires a separate opt-in.
- Local SQLite knowledge management: text/file ingestion, vector search, source list/delete.
- Memory is short-lived (last six completed text turns) and clears on restart or Clear conversation.
- Loopback-only service endpoints, no network access from model code except configured local HTTP servers. Opening an approved external website is a separate opt-in.
- Diagnostics, unit tests, local mock API integration, preview workflow tests, and Windows installer CI including automated clean install, first-run native window, and silent uninstall checks on a disposable Windows runner.

## Preview

The screenshots in [orb](docs/preview-orb.png) and [settings](docs/preview-settings.png) are the functional UI preview, not a live native AI session.

## Windows setup (development)
1. Install Node.js 24, Rust stable through rustup, Visual Studio C++ Build Tools ("Desktop development with C++"), CMake, 64-bit LLVM (including libclang.dll), Windows SDK, and WebView2. In PowerShell, run `./scripts/prepare-windows-build.ps1` before Cargo/Tauri; it checks for Windows-native headers and configures libclang for the session.
2. Install Ollama, disable cloud features with the documented `OLLAMA_NO_CLOUD=1` user environment setting, and restart it. See https://docs.ollama.com/faq#how-do-i-disable-ollama-s-cloud-features. Open Settings → Setup → Scan local models → Open Windows model setup, or run `powershell -File scripts/setup-models.ps1 -Embeddings` from this directory. Each download requires confirmation. The optional `-Vision` flag includes a higher-memory model; `-ChatModel qwen3:4b` chooses the larger chat model. The script uses the standard local Ollama endpoint; custom endpoints require manual setup.
3. In Settings → Setup, scan again, explicitly select the detected managed GGML file and installed chat tag (or enter your own paths/models). Save and check services to verify the file, Ollama model tags, and optional voice endpoint. Use a multilingual GGML model for non-English recognition, not an English-only checkpoint.
4. Start an existing compatible Chatterbox server, or see [server/README.md](server/README.md). You can turn TTS off until the server is installed.
5. `npm ci`; `npm run tauri -- dev`. The first launch opens Setup; reopen it any time through the tray Settings menu.
6. `npm run tauri -- build --bundles nsis` creates an installer candidate. Windows packaging and device UAT are required before general use.

Suggested initial settings for a Ryzen 7 5700G / 16 GB RAM / GTX 1050 Ti 4 GB:
Whisper Base on CPU, Qwen3 1.7B first (4B if latency is acceptable), Chatterbox Nano CPU, short chat context (4096 tokens). The optional vision model is slower and may evict other models. This is a hardware recommendation, not a measured benchmark.

## Engineering checks
```sh
npm ci
npm test
npm run build
cargo test --locked --manifest-path core/Cargo.toml
npx playwright install chromium
npx playwright test
cargo test --locked --manifest-path src-tauri/Cargo.toml
node scripts/gate.mjs --browser --native
```
The web UI can be opened via `npm run dev` for design review; it is explicitly labeled preview and does not implement actual voice/AI flows. Windows 11 x64 is the current release target: native microphone, real models, playback, hotkeys, privacy, and device UAT remain required. Other native platform acceptance is deferred; portable core regressions remain active. macOS and Linux adapters are preliminary, with Linux screen capture unavailable in this candidate.

## Windows model provisioning (v0.2.0)
The built application offers a Windows PowerShell console from Settings → Setup, after scanning local models. The console does not install system software or alter execution policy. If blocked by organizational PowerShell policy, use your administrator-approved manual setup rather than bypassing it. Ollama and Chatterbox still require separate installation and startup. Use the default loopback endpoint in the console, disable Ollama cloud features, and confirm each model download. Whisper Base multilingual is pinned to the upstream revision and SHA-256, downloaded to a unique staged file, then moved into `%LOCALAPPDATA%\LocalVoiceAssistant\models\ggml-base.bin` only after verification. Existing files are never overwritten. The read-only scan checks file presence and tags, not whether the model can actually transcribe or generate. The `-CheckOnly` flag probes the managed file and Ollama executable without downloading or creating directories.

## Windows installer candidate
GitHub Actions run [46132768031](https://github.com/villartadh/Local-Voice-Assistant/actions/runs/46132768031) produced the first v0.1.1 NSIS installer (previous candidate). v0.2.0 needs a fresh Windows engineering gate and installer. It is unsigned and requires local model services; automated runner checks are not Windows 11 hardware acceptance. Download the build artifact, extract the setup executable, install it and follow Settings → Setup.

## Limits
- Full model weights, native installer and model services are not bundled in source.
- Native OS interaction needs microphone permission, supported desktop session and documented local models. Shortcut registration logs a failure if it conflicts with another app.
- The app has a fixed pair of hotkeys at present. Automatic model downloads, startup orchestration, automatic hardware benchmark, custom hotkey settings, PDF/DOCX ingestion, persistent conversation history and complete LDC session/archive integration are roadmap items.
- Whisper recognition of Filipino/Cebuano and Chatterbox non-English TTS are model-dependent; Nano is English-only.
- A model may misunderstand or hallucinate. Confirm sensitive actions, especially browsing. Do not add private data unless you trust the local services.
- RAG sources are plaintext in the local SQLite database, not encrypted. The application does not record raw audio or write screen images to persistent user data.
- Full desktop native validation, live AI and hardware acceptance are **PENDING**, even when mock tests pass.

See [HANDOFF.md](HANDOFF.md), [v0.1.1 engineering evidence](docs/ENGINEERING-v0.1.1.md), [security and privacy](docs/SECURITY.md), and [manual UAT](docs/UAT.md).
