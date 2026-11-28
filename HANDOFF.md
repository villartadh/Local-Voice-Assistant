# Project handoff — Local Voice Assistant
## Objective and contract
Windows 11 x64 is the primary release target for this milestone. Windows-first offline desktop assistant using Tauri 2 + Rust + React. Preserve user-facing phases, explicit permission prompts, loopback-only endpoints, short-lived conversation history, ordered reply playback, local SQLite knowledge, and text fallback. Preserve macOS/Linux platform adapters and core regressions, but defer native packaging and device acceptance on those platforms.

## Candidate identity
- Version: 0.1.1 (foundation engineering candidate; no accepted baseline).
- Repository: villartadh/Local-Voice-Assistant (public; source initially published at 5402243; Windows build fix merged at f6a928b).
- Evidence: docs/ENGINEERING-v0.1.1.md; previous candidate remains in Git history and separate source archive.
- Development environment: Node 24, Rust stable; Linux UI/core test environment. Real user Windows 11 hardware acceptance is separate.
- Do not promote or tag stable until Windows installation, microphone, actual STT/LLM/TTS, global hotkeys, screen capture, DPI scaling, and restart tests pass.

## Next work
1. Source publication completed at 5402243. Do not include user secrets, weights, transcripts, configuration or local databases.
2. First CI run 46132219804: browser and all three core matrix jobs passed; Windows native compilation failed because bundled Linux Whisper bindings were forced. The fix/windows-whisper-bindgen branch removes that flag and adds a Windows compiler/header preflight. Corrected PR #1 passed all five jobs in run 46132768031, including Windows native tests, NSIS packaging and artifact upload; merged into main. No release promoted.
3. Verified unsigned Windows v0.1.1 installer from run 46132768031 (artifact 15258756221, SHA-256 of ZIP 3cb9f3683bd4f81fb35f8fda9360ea46e7a1d1066bc7ad77bc700c043895677e). New Windows installer smoke gate tests installed x64 binary, initial Settings window and uninstall on an isolated Actions runner; real Windows 11 UAT remains pending.
4. First-run setup checklist implemented; validate on Windows. Next: local model provisioning, dynamic shortcuts, robust device selection and low-resource benchmarks.
5. Extend LDC using the existing project handoff discipline: sanitized sessions, diagnostics, targeted/full gates, immutable evidence manifests, checksums, archive/support ZIP, protected accepted baseline.
6. Expand tool adapter tests, PDF/DOCX import, multilingual speech, macOS/Linux manual acceptance.

## Branch & release policy
Use short-lived feature branches and reviewed PRs. Main is the integration branch, not a guaranteed accepted release. Protect accepted tags and release manifests; never force-push a baseline. CI reports and real device UAT are different gates. Record limitations, regressions and rollback path in every candidate handoff. Archive prior candidate before modifying installer/data schema. Avoid deleting unmerged branches without explicit approval.
