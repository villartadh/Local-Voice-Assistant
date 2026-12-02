# Local Voice Assistant
**v0.5.0 · Engineering candidate · Windows 11 x64 priority · NOT production accepted**

A privacy-first local desktop voice assistant built with Tauri 2, Rust, React 19, whisper-rs, cpal, Ollama, and an OpenAI-compatible local Chatterbox TTS endpoint.

## Features
- System-tray app with a floating, frameless orb; no main window on routine launch. First launch opens a guided setup checklist with read-only local model discovery and an explicitly approved Windows download console.
- Push-to-talk: hold **Ctrl+Alt+Z**, release to transcribe. **Ctrl+Alt+X** dismisses and cancels the turn by default. Settings → Voice & hotkeys supports an alternate F9/F10 profile (save, quit and restart). On-screen hold-to-talk and text input are alternatives.
- CPU-native Whisper STT, local Ollama chat/tool planning, sentence-based TTS streaming and an ordered cancellable audio queue.
- Settings for model path, chat/embedding/vision models, local endpoints, voice, language, prompt and tool permissions.
- Tool execution: time, knowledge search, clipboard, visible apps, primary-screen vision and HTTP(S) URL opening. Sensitive tools default off and request one-time approval. Browser access requires a separate opt-in.
- Local SQLite knowledge management: UTF-8 text ingestion, revision-checked replacement/deletion, model-fingerprint validation, re-indexing, search preview and retrieved source references.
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

## Voice reliability (v0.3.0)
Settings → Voice & hotkeys can refresh and choose a system-default or uniquely named microphone without recording. Named devices that disappear or have ambiguous names fail closed, rather than switching to a different microphone. The app checks the Whisper file before capture, signals the real stream-ready state, bounds device-open waiting to ten seconds and discards recordings after 60 seconds without a release. Pointer cancellation, focus loss during on-screen hold, failed streams and cancelled turns do not submit partial audio. Only the matching input origin can finish a capture; repeated releases are ignored. Capture PCM is downmixed in the callback; at most one capture worker and one blocking Whisper inference can run in this process. Cancel suppresses stale turn results immediately, but an already-running blocking Whisper inference may continue until it returns. If Windows loses a global release event, the safety timeout discards the recording; release the shortcut (or press/release once) before trying again. On-screen recording and text remain available. Shortcut registration status is shown rather than assumed.

## Knowledge base (v0.5.0)
- Install the configured local embedding model, e.g. `ollama pull nomic-embed-text`, and save Settings → Config.
- Settings → Knowledge: paste text or select UTF-8 text (.txt, .md, .csv, .json). Limits: 1 MB, 2,048 chunks/source, 4,096 total chunks. PDF/DOCX parsing is deferred.
- Run Test knowledge search to inspect up to five matches and cosine similarity (not confidence). An AI turn can display retrieved source + chunk references; these are search matches, not proof that the answer is correct.
- Model tags, dimensions, and Ollama-reported model digests must match. Legacy sources and incompatible models are skipped rather than blended. Re-index explicitly from existing stored chunks after model changes or migration; source text is preserved. Failed replacement/re-index leaves the existing source intact. Stale revisions cannot replace/delete a source.
- Database migration is additive to the original chunks table. Back up your local database before upgrading or rolling back; older candidates do not enforce new digest checks. Indexed text and vectors are local plaintext. Delete removes rows with SQLite secure deletion enabled, not a guarantee of forensic erasure or backup removal.

## Desktop tools and approvals (v0.4.0)
Only six known intents can be executed; argument objects are validated before permission prompts. Clipboard, visible applications, primary-display capture and browser opening require one-time approval, expire after 60 seconds, and are limited to four prompts per turn. Declined or expired tools cannot re-prompt in the same turn. The exact canonical HTTP(S) URL and requested screen analysis are shown. A saved permission change or cancellation is checked before and during local subprocesses; cancelled/failed output is discarded. The latest tool outcome is displayed independently of model-generated wording. Windows commands use the fixed OS PowerShell executable, bounded output and 12-second text / 20-second screenshot deadlines. Screen analysis scales locally to at most 1600 pixels on either side; screenshots stay in memory and go only to the configured local vision model. No unrestricted shell, arbitrary application launch, background screen tracking or new desktop permissions are introduced. Browser launch cannot be undone after the OS accepts it. Physical clipboard, display scaling, browser and vision UAT are still required.

## Windows installer candidate
GitHub Actions run [46142813151](https://github.com/villartadh/Local-Voice-Assistant/actions/runs/46142813151) produced the v0.4.0 NSIS installer, passed all five CI jobs, and merged via PR #5. The v0.5.0 candidate needs a fresh engineering gate. Installers are unsigned and require local models; automated runner checks are not Windows 11 hardware acceptance. Download the build artifact, extract the setup executable, install it and follow Settings → Setup.

## Limits
- Full model weights, native installer and model services are not bundled in source.
- Native OS interaction needs microphone permission, supported desktop session and documented local models. Shortcut registration logs a failure if it conflicts with another app.
- Two configurable hotkey profiles are supported, with restart required; arbitrary custom key mappings are not supported yet. Automatic service startup, measured hardware benchmarks, PDF/DOCX ingestion, persistent conversation history and complete LDC session/archive integration remain roadmap items.
- Whisper recognition of Filipino/Cebuano and Chatterbox non-English TTS are model-dependent; Nano is English-only.
- A model may misunderstand or hallucinate. Confirm sensitive actions, especially browsing. Do not add private data unless you trust the local services.
- RAG sources are plaintext in the local SQLite database, not encrypted. The application does not record raw audio or write screen images to persistent user data.
- Full desktop native validation, live AI and hardware acceptance are **PENDING**, even when mock tests pass.

See [HANDOFF.md](HANDOFF.md), [v0.1.1 engineering evidence](docs/ENGINEERING-v0.1.1.md), [security and privacy](docs/SECURITY.md), and [manual UAT](docs/UAT.md).

### One-shot wake phrase (experimental)

On the native assistant, tap **Hey Jarvis · listen once (up to 8s)** and say “Hey Jarvis” followed by your command. The microphone closes after sustained activity followed by 1.5 seconds of quiet, or after eight seconds at most; the energy heuristic is experimental and may end early on a long pause. local Whisper checks the leading phrase before sending only the command to the local model. Stop or Dismiss cancels the session. Nothing is armed at startup, and ordinary push-to-talk is unchanged. This is not background or always-on wake-word detection; physical microphone accuracy still requires validation.

**Hands-free wait (30s)** is an optional longer one-shot session. It closes after the first sustained sound candidate, or at 30 seconds. Only up to eight seconds around the candidate are transcribed; silence without sustained activity is discarded without Whisper inference. A visible red orb and Stop/Dismiss remain available. Background always-on detection is not enabled.

Whisper now reuses at most one CPU model context for closely spaced voice turns, with fresh inference state for every recording. The context is released after 60 seconds of inactivity; changed model identity (path, file length or modified time) triggers a reload. No automatic model loading at startup and no retained transcript or audio in the cache.

### Experimental dedicated wake detector gate

The separate Windows wake detector workflow evaluates the installed offline System.Speech recognition engine on synthetic wake and non-wake recordings only. It does not open a microphone, activate Jarvis, or change the production runtime. A missing recognizer or misclassification fails the experiment. The built-in grammar is a candidate, not a validated always-on detector; real-device false activation, accent, and CPU testing remain required. No third-party pretrained wake model is downloaded or bundled.

In explicitly armed wake mode, saying only "Hey Jarvis" opens exactly one additional eight-second command window. Wait for the visible command prompt before speaking; no command is sent for the wake phrase alone. Stop/Dismiss cancels both stages. Continuous background microphone activation remains disabled.

### Experimental five-minute Windows wake session

With a Whisper model configured, explicitly choose **Wake session (5 min · beta)** in the visible assistant window. Say “Hey Jarvis” alone, then wait for the command prompt. Silence and rejected speech candidates rearm within the original five-minute wait. The local Windows offline English recognizer filters candidates before independent Whisper confirmation. A verified phrase opens one eight-second command window, then the session ends. Stop or Dismiss cancels the session; it never starts automatically. Recognition temporarily pauses microphone capture while checking a candidate. Physical microphone accuracy and resource consumption still require real-device acceptance.

### Optional Windows portable Ollama

In Settings → Models, use the portable runtime controls to install the pinned Ollama runtime, start it on loopback port 11435, then save the selected endpoint and download supported models. Installation requires explicit consent and Internet access; normal inference stays local. The runtime uses app-local storage and does not change PATH, require elevation, or configure automatic startup. Stop controls only the process launched by Jarvis. Chatterbox still requires its own running service.


### Private Python setup (Windows)
In Models, check the Chatterbox runtime. If Python 3.11 is missing, choose **Install Python 3.11 runtime** and confirm. The app uses the official Python Install Manager, installing it for the current Windows user if needed, then downloads a private x64 runtime into the app's local runtime directory. This does not request replacement of existing Python or PATH changes. Windows App Installer, internet connectivity and storage are required. A failed partial download is retained on retry. Then install the Chatterbox environment separately. The provisioning path must pass hosted and physical Windows acceptance before release.
