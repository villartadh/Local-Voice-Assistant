# Real device acceptance (not passed yet)
Primary release gate: run all cases against the precise packaged version, Windows 11 x64 and real local model services. CI installer smoke verifies package integrity, x64 payload, version, native Settings window, startup liveness, and uninstall on a disposable Windows runner. It does not count as Windows 11 client UAT. Record version, model identifiers, hardware, DPI and pass/fail/blocked. Redact sensitive data in screenshots/evidence.

- [ ] Clean install and uninstall; verify source adapter and installer version.
- [ ] First launch opens Setup; save local settings, check service readiness, close Settings, and relaunch without auto-opening it. Test corrupt config recovery and text-only setup.
- [ ] Scan models with no configured Whisper path; confirm no saved settings changed. Select the managed model and installed chat tag; save explicitly.
- [ ] In the packaged setup console, decline all downloads and verify no files created. Approve Whisper once, verify SHA-256, retry and verify reuse. Existing invalid file must remain unchanged; interrupted download must not become a valid final model.
- [ ] Missing Ollama, stopped Ollama, existing model, custom endpoint, restricted PowerShell policy, and optional embedding/vision downloads; confirm no automatic service start or system-policy change.
- [ ] Routine launch with no taskbar main window; tray Settings and Show assistant.
- [ ] Default Ctrl+Alt+Z / Ctrl+Alt+X and alternate Ctrl+Alt+F9 / Ctrl+Alt+F10 profiles; save, quit/restart, verify actual registration, conflict status and fallback to on-screen input.
- [ ] Hold/release across applications, repeat keydown, mixed keyboard/on-screen input, late release, on-screen blur/pointer cancel. Only matched release submits; loss of release for 60 seconds discards audio, clears listening state and never submits; release before retry.
- [ ] Refresh inputs without recording; system-default, named USB microphone, unavailable/duplicate names, device permission denied and unplug during capture; explicit failures without silent fallback. Test startup timeout with a faulty/slow driver; ensure only one capture worker.
- [ ] Cancel during Whisper inference; confirm stale output is ignored and new inference waits for previous blocking inference to return.
- [ ] On-screen microphone; no audio written to disk; disable microphone permission and recover gracefully.
- [ ] Whisper recognition in English and attempted Filipino/Cebuano; check language choice.
- [ ] Ollama responsive; missing model, stopped service and restart recovery.
- [ ] First spoken sentence plays before full reply when streaming; ordering and no duplicates.
- [ ] Cancel while recording, transcribing, thinking and speaking; next turn works.
- [ ] TTS unavailable shows text + warning, no false speaking success.
- [ ] Sensitive tools off by default; deny, allow once, timeout, cancel approval; screen image stays local.
- [ ] Browser disabled by default; verify exact approved HTTP(S) URL, no file/shell schemes.
- [ ] Knowledge ingest one small text source, search answer, delete and verify absent. Re-ingest after model change.
- [ ] Change settings, quit, relaunch; persistence and safe loading after corrupt config.
- [ ] Strict local URLs reject remote addresses, redirect and proxy routing; enable Ollama local-only mode and confirm cloud model tags are rejected.
- [ ] 100%, 125%, 150% display scaling; primary/secondary monitor positioning; no clipped controls.
- [ ] Test with real network disconnected after model caching; no unexpected outbound traffic.
- [ ] Measure time to transcript, first displayed token, first spoken sentence, full playback, peak RAM and VRAM.
