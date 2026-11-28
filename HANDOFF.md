# Project handoff — Local Voice Assistant
## Objective and contract
Windows 11 x64 is the primary release target for this milestone. Windows-first offline desktop assistant using Tauri 2 + Rust + React. Preserve user-facing phases, explicit permission prompts, loopback-only endpoints, short-lived conversation history, ordered reply playback, local SQLite knowledge, and text fallback. Preserve macOS/Linux platform adapters and core regressions, but defer native packaging and device acceptance on those platforms.

## Candidate identity
- Version: 0.6.0 (Windows diagnostics and recovery candidate; no accepted baseline).
- Repository: villartadh/Local-Voice-Assistant (public; source initially published at 5402243; Windows build fix merged at f6a928b; installer smoke merged at 0cfbc4a).
- Evidence: docs/ENGINEERING-v0.1.1.md; previous candidate remains in Git history and separate source archive.
- Development environment: Node 24, Rust stable; Linux UI/core test environment. Real user Windows 11 hardware acceptance is separate.
- Do not promote or tag stable until Windows installation, microphone, actual STT/LLM/TTS, global hotkeys, screen capture, DPI scaling, and restart tests pass.

## Next work
1. Source publication completed at 5402243. Do not include user secrets, weights, transcripts, configuration or local databases.
2. First CI run 46132219804: browser and all three core matrix jobs passed; Windows native compilation failed because bundled Linux Whisper bindings were forced. The fix/windows-whisper-bindgen branch removes that flag and adds a Windows compiler/header preflight. Corrected PR #1 passed all five jobs in run 46132768031, including Windows native tests, NSIS packaging and artifact upload; merged into main. No release promoted.
3. Verified unsigned Windows v0.1.1 installer from run 46132768031 (artifact 15258756221, SHA-256 of ZIP 3cb9f3683bd4f81fb35f8fda9360ea46e7a1d1066bc7ad77bc700c043895677e). New Windows installer smoke gate tests installed x64 binary, initial Settings window and uninstall on an isolated Actions runner; real Windows 11 UAT remains pending.
4. PR #2 installer smoke passed all five jobs in run 46133749291 (seven installer checks); merged at 0cfbc4a. Windows 11 real-device acceptance remains pending.
5. v0.2.0 provisioning PR #3 passed all five CI jobs in run 46139066502 and merged at af7fdf52043bb13cc17f4c948d809d4b511e1e28. Unsigned installer artifact 15261606888, ZIP digest ca6b1469c764ca47d2b53f243afc9a6c7cc2f61f0546f1bfbe9fdd24623f9ba4; smoke evidence artifact 15261477427. Real-device UAT remains pending.
6. v0.3.0 voice reliability PR #4 passed all five CI jobs in run 46140933727 and merged at 96c92d10833ad06aa7aef5ae33b2b0db044cc208. Installer artifact 15261942099, ZIP digest 56f0e763bf5158f4634138e1edce2f64febfb90da46883c8d2053f88a9580f6b; smoke artifact 15261927164. Device selection, capture ownership, timeout, and shortcut profiles are engineering verified. Physical microphone tests and measured latency on Ryzen 7 5700G/16 GB/GTX 1050 Ti remain pending.
7. v0.4.0 validates the six tool intents and exact arguments, binds one-use approvals to turn/nonce/main window, limits prompts and repeat denials, rechecks saved permissions, bounds native commands and screenshot input, and exposes transient tool outcomes. All five CI jobs passed in run 46142813151; PR #5 merged at 1c95d2f313e4924f18ffdc96dc20418af43ce110. Installer artifact 15263255029, ZIP digest e2fc4668ab2269a089b95069b0fce32489e1737df438fe766af1cf1d12bbd848; smoke artifact 15263052431. Physical desktop, clipboard, screenshot and vision UAT remain pending.
8. v0.5.0 adds model fingerprints, safe atomic revision-checked writes, migration, re-indexing and direct search inspection. All five CI jobs passed in run 46145971664; PR #6 merged at 71b97e063bd6b9253cb3e888af050e645e84f1b7. Installer artifact 15263966596, ZIP digest bdb0c1776cec9f9d48647b4c79197aacfb93668d0230d96144f9eebecf511af8; smoke artifact 15263836802. Actual embeddings and grounded answers require live UAT.
9. v0.6.0 extends the common LDC contracts: bounded in-memory structural journal, typed safe support ZIP with SHA-256, Settings-only recovery of validated backup preserving current bytes, bounded service probes, targeted/full development gates with unique checksum-verified evidence sessions. Await fresh CI and manual Windows UAT; report exports do not include raw logs or configuration.
10. Next v0.7.0: performance/latency instrumentation and optimization for Ryzen 7 5700G / 16 GB / GTX 1050 Ti 4 GB, without inventing measured user-machine performance.
11. Expand tool adapter tests, PDF/DOCX import, multilingual speech, macOS/Linux manual acceptance.

## Branch & release policy
Use short-lived feature branches and reviewed PRs. Main is the integration branch, not a guaranteed accepted release. Protect accepted tags and release manifests; never force-push a baseline. CI reports and real device UAT are different gates. Record limitations, regressions and rollback path in every candidate handoff. Archive prior candidate before modifying installer/data schema. Avoid deleting unmerged branches without explicit approval.
