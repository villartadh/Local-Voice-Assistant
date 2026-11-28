# Project handoff — Local Voice Assistant
## Objective and contract
Windows-first offline desktop assistant using Tauri 2 + Rust + React. Preserve user-facing phases, explicit permission prompts, loopback-only endpoints, short-lived conversation history, ordered reply playback, local SQLite knowledge, and text fallback. Maintain future macOS support with platform adapters.

## Candidate identity
- Version: 0.1.1 (foundation engineering candidate; no accepted baseline).
- Repository: villartadh/Local-Voice-Assistant (public; source published on main at 5402243).
- Evidence: docs/ENGINEERING-v0.1.1.md; previous candidate remains in Git history and separate source archive.
- Development environment: Node 24, Rust stable; Linux UI/core test environment. Real user Windows 11 hardware acceptance is separate.
- Do not promote or tag stable until Windows installation, microphone, actual STT/LLM/TTS, global hotkeys, screen capture, DPI scaling, and restart tests pass.

## Next work
1. Source publication completed at 5402243. Do not include user secrets, weights, transcripts, configuration or local databases.
2. First CI run 46132219804: browser and all three core matrix jobs passed; Windows native compilation failed because bundled Linux Whisper bindings were forced. The fix/windows-whisper-bindgen branch removes that flag and adds a Windows compiler/header preflight. Native CI remains pending; no release promoted.
3. Produce unsigned installer candidate; label technical results vs hardware UAT accurately.
4. First-run setup checklist implemented; validate on Windows. Next: local model provisioning, dynamic shortcuts, robust device selection and low-resource benchmarks.
5. Extend LDC using the existing project handoff discipline: sanitized sessions, diagnostics, targeted/full gates, immutable evidence manifests, checksums, archive/support ZIP, protected accepted baseline.
6. Expand tool adapter tests, PDF/DOCX import, multilingual speech, macOS/Linux manual acceptance.

## Branch & release policy
Use short-lived feature branches and reviewed PRs. Main is the integration branch, not a guaranteed accepted release. Protect accepted tags and release manifests; never force-push a baseline. CI reports and real device UAT are different gates. Record limitations, regressions and rollback path in every candidate handoff. Archive prior candidate before modifying installer/data schema. Avoid deleting unmerged branches without explicit approval.
