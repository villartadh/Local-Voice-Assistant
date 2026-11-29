# Local Voice Assistant
**v0.11.0 · Engineering candidate · Windows 11 x64 priority · NOT production accepted**

A privacy-first local desktop voice assistant built with Tauri 2, Rust, React 19, whisper-rs, cpal, Ollama, and an OpenAI-compatible local Chatterbox TTS endpoint.

## Features
- System-tray app with a floating, frameless orb; no main window on routine launch. First launch opens a guided setup checklist with read-only local model discovery and an explicitly approved Windows download console.
- Push-to-talk: hold **Ctrl+Alt+Z**, release to transcribe. **Ctrl+Alt+X** dismisses and cancels the turn by default. Settings → Voice & hotkeys supports an alternate F9/F10 profile (save, quit and restart). On-screen hold-to-talk and text input are alternatives.
- CPU-native Whisper STT, local Ollama chat/tool planning, sentence-based TTS streaming and an ordered cancellable audio queue.
- Settings for model path, chat/embedding/vision models, local endpoints, voice, separate recognition and reply languages, prompt and tool permissions.
- Tool execution: time, knowledge search, clipboard, visible apps, primary-screen vision and HTTP(S) URL opening. Sensitive tools default off and request one-time approval. Browser access requires a separate opt-in.
- Local SQLite knowledge management: UTF-8 text ingestion, revision-checked replacement/deletion, model-fingerprint validation, re-indexing, explicit read-only stored-chunk inspection, search preview and retrieved source references.
- Memory is short-lived (last six completed text exchanges). **Recent replies** explicitly displays these exchanges; dismissing the orb or starting a new turn returns to the current reply. Clear conversation clears the retained context and visible reply. Quit/restart removes in-process history. There is no disk history or automatic export.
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
Whisper Base on CPU, Qwen3 1.7B first (4B if latency is acceptable), Chatterbox Nano CPU. Start with the Responsive profile (3072 context and 384 reply tokens), or Low memory if memory pressure is high. The optional vision model is slower and may evict other models. These are tuning suggestions, not measured benchmarks.

## Engineering checks
```sh
npm ci
npm test
npm run build
cargo test --locked --manifest-path core/Cargo.toml
npx playwright install chromium
npx playwright test
cargo test --locked --manifest-path src-tauri/Cargo.toml
node scripts/gate.mjs --profile full
```
The web UI can be opened via `npm run dev` for design review; it is explicitly labeled preview and does not implement actual voice/AI flows. Windows 11 x64 is the current release target: native microphone, real models, playback, hotkeys, privacy, and device UAT remain required. Other native platform acceptance is deferred; portable core regressions remain active. macOS and Linux adapters are preliminary, with Linux screen capture unavailable in this candidate.

## Performance settings (v0.7.0)
Settings → Performance provides three explicit profiles. They apply to the next turn, do not pull or change your selected models, and request Ollama limits (server-level scheduling and resource behavior are outside the app's control).

| Profile | Context / output token budget | Whisper threads / cache | Ollama keep-alive | Speech bound (chunks / encoded MiB) |
|---|---|---|---|---|
| Balanced (default) | 4096 / 768 | up to 6 / one model | 5m | 16 / 32 |
| Responsive | 3072 / 384 | up to 6 / one model | 5m | 12 / 24 |
| Low memory | 2048 / 256 | up to 4 / none | 0 (unload) | 8 / 16 |

CPU Whisper initializes only on actual recognition. The single model cache uses the configured path, file size, modification time and config generation; save settings to explicitly invalidate it. Each recognition uses a fresh inference state. The low-memory profile may be slower due to model reload. The output budget and TTS limits can shorten spoken replies; full generated text remains visible if speech is limited. Tool-planning separation and approvals remain unchanged.

Measurements: latest eight turns, release-to-transcript, first response token emitted by backend, chat generation including planning, first WAV ready, first playback start reported by the webview, emitted audio finished, backend completion, cache hit and chunk count. Voice measurements begin at release, text ones at submission. Absent events are not measured, not zero. No persistence without explicit support ZIP export; no content, model path/name or device identifier included. An emitted-audio completion is not proof that the full text was spoken or sound was audible. No benchmark has been measured on your actual hardware.

## Diagnostics and recovery (v0.6.0)
Open Settings → Diagnostics to check saved services, see plain-language remediation, inspect the in-memory journal (latest 256 structural events), and export a local support ZIP. The ZIP contains only `report.json` and `report.sha256`: no config values, paths, model/device names, raw errors, transcripts, recordings, knowledge content, or screenshots. It is saved under the application's settings directory in `support`; nothing is uploaded. The report distinguishes service availability from manual device UAT.
- A validated prior settings backup can be restored only by explicit action. Current settings are preserved in a unique `settings-write-…/previous.json` directory, the backup stays intact, and the current turn is cancelled. Restart if the shortcut profile changes. Recovery does not change knowledge data. Do not share these settings-write directories or config files.
- Invalid or oversized settings cannot poison the last valid backup. Setup remains available when recovery is not possible. Startup never automatically restores a backup.
- Developer test gates: `node scripts/gate.mjs --profile frontend|core|browser|native|full` (choose one). Use the Windows native preflight for native/full on Windows. Each run writes a unique evidence directory, manifest with commit/dirty state, per-check duration/result and SHA-256 log digests. Verify with `node scripts/verify-gate.mjs evidence/gate-SESSION`. Raw test logs may contain developer paths; review before sharing. Checksums are not signatures. Use CI and manual UAT for acceptance.

## Windows model provisioning (v0.2.0)
The built application offers a Windows PowerShell console from Settings → Setup, after scanning local models. The console does not install system software or alter execution policy. If blocked by organizational PowerShell policy, use your administrator-approved manual setup rather than bypassing it. Ollama and Chatterbox still require separate installation and startup. Use the default loopback endpoint in the console, disable Ollama cloud features, and confirm each model download. Whisper Base multilingual is pinned to the upstream revision and SHA-256, downloaded to a unique staged file, then moved into `%LOCALAPPDATA%\LocalVoiceAssistant\models\ggml-base.bin` only after verification. Existing files are never overwritten. The read-only scan checks file presence and tags, not whether the model can actually transcribe or generate. The `-CheckOnly` flag probes the managed file and Ollama executable without downloading or creating directories.

## Voice reliability (v0.3.0)
Settings → Voice & hotkeys can refresh and choose a system-default or uniquely named microphone without recording. Named devices that disappear or have ambiguous names fail closed, rather than switching to a different microphone. The app checks the Whisper file before capture, signals the real stream-ready state, bounds device-open waiting to ten seconds and discards recordings after 60 seconds without a release. Pointer cancellation, focus loss during on-screen hold, failed streams and cancelled turns do not submit partial audio. Only the matching input origin can finish a capture; repeated releases are ignored. Capture PCM is downmixed in the callback; at most one capture worker and one blocking Whisper inference can run in this process. Cancel suppresses stale turn results immediately, but an already-running blocking Whisper inference may continue until it returns. If Windows loses a global release event, the safety timeout discards the recording; release the shortcut (or press/release once) before trying again. On-screen recording and text remain available. Shortcut registration status is shown rather than assumed.

## Knowledge base (v0.5.0)
- Install the configured local embedding model, e.g. `ollama pull nomic-embed-text`, and save Settings → Config.
- Settings → Knowledge: paste text or select UTF-8 text (.txt, .md, .csv, .json) or a Word .docx file. Word archives are limited to 10 MB; local main-body extraction is previewed as editable text before you select Add to knowledge. Extracted text limit 1 MB, 2,048 chunks/source, 4,096 total chunks. [Supported Word features and safety](docs/DOCUMENT-IMPORT.md). PDF/OCR and legacy DOC are deferred.
- Select Inspect chunks for a source to read its stored text in eight-chunk pages without Ollama or any write to the index. This is an index snapshot, not a reconstruction of the original file. Refresh, replacement, deletion, re-indexing, leaving the tab and hiding Settings close the view.
- Run Test knowledge search to inspect up to five matches and cosine similarity (not confidence). An AI turn can display retrieved source + chunk references; these are search matches, not proof that the answer is correct.
- Model tags, dimensions, and Ollama-reported model digests must match. Legacy sources and incompatible models are skipped rather than blended. Re-index explicitly from existing stored chunks after model changes or migration; source text is preserved. Failed replacement/re-index leaves the existing source intact. Stale revisions cannot replace/delete a source.
- Database migration is additive to the original chunks table. Back up your local database before upgrading or rolling back; older candidates do not enforce new digest checks. Indexed text and vectors are local plaintext. Delete removes rows with SQLite secure deletion enabled, not a guarantee of forensic erasure or backup removal.

## Desktop tools and approvals (v0.4.0)
Only six known intents can be executed; argument objects are validated before permission prompts. Clipboard, visible applications, primary-display capture and browser opening require one-time approval, expire after 60 seconds, and are limited to four prompts per turn. Declined or expired tools cannot re-prompt in the same turn. The exact canonical HTTP(S) URL and requested screen analysis are shown. A saved permission change or cancellation is checked before and during local subprocesses; cancelled/failed output is discarded. The latest tool outcome is displayed independently of model-generated wording. Windows commands use the fixed OS PowerShell executable, bounded output and 12-second text / 20-second screenshot deadlines. Screen analysis scales locally to at most 1600 pixels on either side; screenshots stay in memory and go only to the configured local vision model. No unrestricted shell, arbitrary application launch, background screen tracking or new desktop permissions are introduced. Browser launch cannot be undone after the OS accepts it. Physical clipboard, display scaling, browser and vision UAT are still required.

## Windows UI refinement (v0.8.0)
The orb fits the monitor's physical working area, with a DPI-scaled edge
margin and pointer-monitor selection when opening; already-visible conversations
stay on their monitor. Settings is resizable and re-fits on open if off-screen.
Compact Settings navigation reflows, long permission descriptions scroll
separately from the decision buttons, Deny gets initial focus and Escape denies,
and keyboard skip links, high contrast and reduced motion are supported.
Browser tests simulate 100/125/150% density and compact viewports; portable
geometry tests cover taskbar offsets and negative monitor origins. This
does not prove actual native Windows 11 scaling or screen-reader acceptance.

## Windows pilot preparation (v0.9.0)
The offline verifier checks an extracted installer, manifest and smoke evidence
against a separately pinned manifest digest, checkout SHA and run ID. The
local pilot ledger creates 37 stable, initially pending manual scenarios;
unresolved failures cannot be hidden by an unrelated PASS. Hosted Windows
CI adds same-version reinstall state preservation and startup liveness on a
fresh disposable runner, plus portable synthetic backup/restore rehearsal.
These are engineering checks, not physical upgrade, rollout or UAT. See
[the pilot guide](docs/PILOT.md).

## Synthetic cross-version rehearsal (v0.10.0)
The hosted Windows job pins the independently verified v0.9 PR installer
and verifies its exact manifest, source, EXE and installed-binary hashes
before execution. On a disposable runner, it starts the prior version,
seeds a synthetic SQLite record, verifies a backup copy, upgrades directly
to the new version, and rolls back by uninstalling then reinstalling the
prior exact package without overwriting state. It verifies settings hashes,
SQLite integrity and revision/fingerprint, and startup liveness. The
eighteen-check gate fails closed if the prior package expires or differs.
No real-device data, actual model, backup restore or UAT is implied.
See [upgrade rehearsal](docs/UPGRADE-REHEARSAL.md).

## Local Word knowledge import (v0.11.0)
Choose a DOCX file in Settings → Knowledge. Only the main Word body is
extracted locally into editable text; paragraphs, Unicode, tabs and table
cell text are retained, not document layout. No external relationships,
embedded objects, images, macros or other document parts are processed.
The parser limits ZIP entries, decompressed size, CRC, XML structure and
final UTF-8 length. A failed import leaves the existing draft and all
indexed sources unchanged. Review the text and explicitly add it.
See [document import](docs/DOCUMENT-IMPORT.md).

## Windows installer candidate
[v0.13.0 PR gate](https://github.com/villartadh/Local-Voice-Assistant/actions/runs/46209213344)
passed all five jobs; PR #14 integrated into develop after exact-tree and
artifact verification. [Checkpoint](docs/checkpoints/2026-11-29-v0.13-integrated.md).
The v0.14 candidate requires a fresh full gate including the exact v0.13
upgrade fixture. Installers are unsigned and require separately installed
local models. No accepted baseline or release exists.

## Development continuity
Use `develop` for verified development PRs; the historical `main` is frozen pending an owner-approved release. See [AGENTS.md](AGENTS.md), the [handoff](HANDOFF.md), [G0–G7 gates](docs/GATES.md), and [release/recovery policy](docs/RELEASE.md).

## Limits
- Full model weights, native installer and model services are not bundled in source.
- Native OS interaction needs microphone permission, supported desktop session and documented local models. Shortcut registration logs a failure if it conflicts with another app.
- Two configurable hotkey profiles are supported, with restart required; arbitrary custom key mappings are not supported yet. Automatic service startup, measured hardware benchmarks, PDF/OCR and legacy DOC ingestion, persistent conversation history and complete LDC session/archive integration remain roadmap items.
- [Reply language preferences](docs/REPLY-LANGUAGE.md) request English, Filipino, Cebuano, or input-language matching from the local chat model. They do not guarantee recognition or speech synthesis. Filipino needs a multilingual Whisper model; Cebuano recognition is best effort. Chatterbox non-English speech is model-dependent; Nano is English-only.
- A model may misunderstand or hallucinate. Confirm sensitive actions, especially browsing. Do not add private data unless you trust the local services.
- RAG sources are plaintext in the local SQLite database, not encrypted. The application does not record raw audio or write screen images to persistent user data.
- Full desktop native validation, live AI and hardware acceptance are **PENDING**, even when mock tests pass.

See [HANDOFF.md](HANDOFF.md), [v0.1.1 engineering evidence](docs/ENGINEERING-v0.1.1.md), [security and privacy](docs/SECURITY.md), and [manual UAT](docs/UAT.md).
