# Local Development Companion — evidence foundation
This is a development-only adapter for the voice assistant, not an installer feature.
Run from a clean checkout with Node 24, dependencies installed, and Rust available:

- `npm run ldc -- run targeted`: frontend regression tests.
- `npm run ldc -- run core`: frontend tests/build and Rust core.
- `npm run ldc -- run full`: core plus browser and native desktop tests; prepare native toolchain first.
- `npm run ldc -- verify SESSION_UUID`: check an isolated session's evidence checksum.

Each run creates a new directory under evidence/sessions, with a manifest and SHA-256 sidecar.
A failed or unavailable gate fails the session; later checks continue. Only allowlisted result
metadata is exported, not raw logs, audio, prompts, settings, clipboard, filenames, or model data.
The checksum detects accidental changes, not malicious replacement of both files.
A clean checkout and exact commit are recorded; dirty source must not be treated as release evidence.
An interrupted process may leave an incomplete directory, which cannot verify.
Manual UAT stays PENDING regardless of automated success. The accepted baseline is still unset.
Do not archive raw application folders. Interactive graphical diagnostic monitor, native
runtime session events and signed/protected baseline manifests remain future LDC increments.

## Diagnostic history and support export
- `npm run ldc -- list`: session history, including incomplete or invalid sessions.
- `npm run ldc -- inspect SESSION_UUID`: verified per-gate status, duration, failure category and separate UAT state.
- `npm run ldc -- archive SESSION_UUID`: create a non-overwriting ZIP under evidence/support, with printed SHA-256.
- ZIP contains only canonical manifest.json and manifest.sha256; no arbitrary paths, raw logs, transcripts, settings, models, or screenshots.
- Strict schema validation rejects unexpected fields even when their checksum is valid. A checksum is not a signature or proof of CI authenticity.

PR #18 acceptance-boundary regression cases are retained in the consolidated implementation.

## Offline graphical diagnostic monitor
Run `npm run ldc -- report` to generate a uniquely named HTML report under evidence/reports.
Open it locally in a browser. Expand sessions for per-gate details, version, revision and source state.
No server, external assets, scripts, raw diagnostics, or automatic release promotion.
This is a snapshot; regenerate it for refreshed results. Live runtime telemetry is separate future work.

## Native runtime counters
Settings → Diagnostics → Refresh runtime counts displays process-local, saturating counts of
allowlisted event kinds. No payload, turn ID, raw error, transcript or audio is collected.
Counters are event counts, not distinct successful turns or playback confirmation. They reset
on restart, are not persisted, and are not included in the engineering support ZIP.
The browser preview is explicitly simulated. Native compilation and physical UAT are separate.
