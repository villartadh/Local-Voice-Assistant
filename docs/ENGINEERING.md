# v0.1.0 engineering evidence
Date: 2026-11-28 (Asia/Manila). Candidate only; **not promoted**.

## Executed gates (Linux development environment)
| Gate | Results |
|---|---|
| JavaScript unit tests | 7 passed |
| React/TypeScript + Vite production build | PASS |
| Rust core unit and local HTTP mock integration | 14 passed |
| Browser preview workflows and layouts | 6 passed |
| Full Tauri Rust desktop type-check | PASS |
| Independent actual native audio module compilation (CPAL and whisper-rs) | 1 resampling test passed |

The local desktop type-check used rootless development libraries extracted from Debian packages. It was not a Windows binary build or a microphone/AI live test. The native audio smoke compile used the system ALSA runtime library and the same audio source. Browser acceptance used Chromium installed in the test workspace after the standard browser distribution download was unavailable. The browser preview deliberately has no real AI services. See [gate report](engineering-results/gate.json) and its accompanying test logs and SHA-256 digest.

## Pending
- GitHub remote repository creation/initial push; workflow execution after push.
- Native Windows installer, live microphone, actual Ollama and Chatterbox model round trips, screenshot, permissions, display scaling, and offline acceptance.
- Python Chatterbox adapter syntax checked only; real model weights not installed or tested.
- No accepted baseline or production-ready label.
