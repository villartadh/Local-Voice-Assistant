# v0.1.1 engineering evidence

Candidate only; **not promoted**. The previous v0.1.0 evidence is kept in ENGINEERING.md and engineering-results/.

## Executed gates (Linux development workspace)

| Gate | Result |
|---|---|
| Frontend unit tests | 10 passed |
| React / TypeScript / Vite production build | PASS |
| Rust core and local HTTP mock integration | 14 passed |
| Browser preview flows and viewport tests | 7 passed |
| Full Tauri desktop Rust type-check | PASS |

The new tests verify exact installed-model tags, `:latest` aliases, missing and disabled services, proof-based readiness, and the first-run setup flow in preview mode. The native startup logic is type-checked but still requires real Windows launch and persistence tests. The independent native audio smoke test was executed in the previous v0.1.0 candidate; it was not re-run here. The audio source was unchanged.

See [gate report](engineering-results-v0.1.1/gate.json) and associated SHA-256 digests/logs. These results do not establish an installed or live AI assistant. Full Windows CI, native installer, and device acceptance remain pending.
