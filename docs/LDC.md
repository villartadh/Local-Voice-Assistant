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
Do not archive raw application folders. Support ZIP, interactive diagnostic monitor, native
runtime session events and signed/protected baseline manifests remain future LDC increments.

The verifier also validates the exact allowlisted schema, UUID/session-directory binding,
timestamps, expected ordered gate set, result consistency, and pending manual acceptance
state. Unknown fields, missing files, oversized manifests, symlink session directories
and malformed or rehashed invalid records fail closed. This does not authenticate
a maliciously rewritten but otherwise valid manifest; protected CI evidence is still required.
