# Project handoff — Local Voice Assistant
## Objective and contract
Windows 11 x64 is the primary release target for this milestone. Windows-first offline desktop assistant using Tauri 2 + Rust + React. Preserve user-facing phases, explicit permission prompts, loopback-only endpoints, short-lived conversation history, ordered reply playback, local SQLite knowledge, and text fallback. Preserve macOS/Linux platform adapters and core regressions, but defer native packaging and device acceptance on those platforms.

## Candidate identity
- Version: 0.7.0 (exact integrated Windows candidate ENGINEERING PASS; physical UAT pending; no accepted stable baseline). Previous 0.5.0 candidate preserved at 7937735.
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
8. v0.5.0 adds model fingerprints, safe atomic revision-checked writes, migration, re-indexing and direct search inspection. PR #6 passed all five CI jobs in run 46145971664 and merged at 71b97e0; actual embeddings and grounded answers require live UAT.
9. Next v0.6.0 (first increment: isolated CLI sessions, fixed targeted/core/full gates, allowlisted manifests and SHA-256 verification; PR #16 passed all five jobs in run 46218038147, merged at 53770b2. PR #18 validation hardening passed all five jobs in run 46223947721, merged at 782e40e. Second increment (reconciles PR #17 and #18, retaining both regression suites): strict manifest validation, diagnostic history and support ZIP; PR #17 passed all five hosted gates in run 46241945829 and merged at 5828875. Offline graphical report passed run 46254376278 and merged at 5511cd0. Native process-local runtime counters passed all five jobs in run 46255726365; OpenJarvis design passed run 46255756669. GitHub required checks remained cancelled after those runs, so both are consolidated with the merged release guard PR #22 (run 46257939102, merge 7937735). Consolidated PR #21 passed all five jobs in run 46351580415, merged at 0503ddb; installer artifact 15346767722 (PR-head ZIP SHA-256 2900efc91806c48ba8a335eafe40bef41783ceea8aae5bed3ffb464bf8fc78be), smoke artifact 15347116511. Exact merged-main artifact not independently verified; physical UAT pending; see docs/LDC.md): extend LDC using the existing project handoff discipline: sanitized sessions, diagnostics, targeted/full gates, immutable evidence manifests, checksums, archive/support ZIP, protected accepted baseline.
10. Expand tool adapter tests, PDF/DOCX import, multilingual speech, macOS/Linux manual acceptance.

## Branch & release policy
Use short-lived feature branches and reviewed PRs. Main is the integration branch, not a guaranteed accepted release. Protect accepted tags and release manifests; never force-push a baseline. CI reports and real device UAT are different gates. Record limitations, regressions and rollback path in every candidate handoff. Archive prior candidate before modifying installer/data schema. Avoid deleting unmerged branches without explicit approval.

## Optional local speech provider increment
Chatterbox remains the default, including legacy settings. Kokoro-compatible servers may be selected explicitly with a server-specific voice and loopback URL; no automatic installation, cloud fallback or live-model compatibility is claimed. Roll back by selecting Chatterbox and restoring its URL/voice. Mock API and UI gates are engineering evidence only.

## Optional local inference increment
Speech provider PR #23 passed all five CI gates (run 46360677342; merged e724484); real speech quality remains unverified. The optional OpenAI-compatible inference adapter is text-only, explicitly selected from Config with a separate loopback URL and model. No tool, image or knowledge execution through that provider, no cloud fallback, and no live server or readiness claim. Ollama remains default; switch back in Config to restore its capabilities. Mock SSE checks cover complete and truncated streams, unsupported tools and remote endpoints. Physical UAT remains pending.

## Optional inference catalog
PR #24 passed all five hosted jobs in run 46364484336 and merged at 3995440. The next increment checks the selected optional server's /v1/models catalog with a five-second deadline and bounded response, using exact model identity (not Ollama aliases). No prompt is sent; readiness is catalog evidence only, not proof of inference or physical UAT.

## Bounded Ollama response increment
Optional provider discovery PR #25 passed all five CI jobs (46366402411; merged 74dc908). This increment limits Ollama wire bytes and model tool calls before accumulation, rejects malformed tool lists and unsolicited calls during final text generation, rejects frames after completion and avoids exposing raw server error strings. Existing permission and approval checks remain in force. Mock regressions target those boundaries; no additional desktop permissions or stable promotion.

## Windows text import compatibility
PR #26 passed all five hosted gates (46368630702, merge 301f3c0). The knowledge importer now accepts strict UTF-8 and BOM-marked UTF-16 LE/BE, including Windows text and Filipino/Philippine peso characters. Raw and decoded UTF-8 size limits both apply. Invalid encoding, binary controls and empty content fail without replacing the draft. Import only previews editable text; indexing still requires the explicit Add action. PDF/DOCX extraction remains pending. No stable promotion.

## DOCX text import increment (stacked on PR #27)
The corrected Windows text-import browser suite passed all 22 workflows in run 46376444550; native Windows verification is still pending at submission. DOCX extraction uses pinned fflate 0.8.3 (MIT), streaming only word/document.xml from archives up to 5 MB, with 2 MB XML/1 MB decoded limits and no disk writes or external requests. Only main-body paragraph text is extracted; images, formatting, headers, OCR, and legacy DOC are excluded. XML DTD/entity declarations are rejected. Preview and explicit indexing remain separate. Local 28 tests, production build and production npm audit passed; hosted DOCX browser workflow pending. Merge after PR #27 is integrated and this branch passes its own full gate.

## PDF knowledge import
PR #27 and #28 passed all five hosted gates (46376444550 and 46376904496; merges 8806f53 and 8cb1465). PDF text extraction uses pinned PDF.js 6.5.438 (Apache-2.0), explicit bundled worker, 5 MB input, 100 pages, 15-second deadline and 1 MB UTF-8 output. External fetch, WASM, XFA and font rendering are not used; no OCR, passwords, annotations or images are supported. No automatic indexing. Local frontend regression and build passed; hosted browser PDF fixture and native installer gate pending. Physical Windows/WebView2 and diverse real document acceptance remain pending.

## v0.7.0 consolidated candidate
PDF import PR #29 passed all five gates (46379914173, merge c56abf2). Candidate version synchronized across frontend, Rust and installer metadata. Features: optional Kokoro speech and local text inference, read-only model discovery, bounded Ollama responses, Windows UTF-16/DOCX/PDF knowledge imports. Preserve v0.6.0 history and artifacts; fresh full CI and exact integrated-main artifact evidence verified below. Physical Windows 11 acceptance remains open; see docs/UAT.md.

## v0.7.0 verified integrated candidate — 2026-11-30
- PR #30 passed five engineering jobs in run 46382575342; merged at 6d727690f550083dd3edd2a5bf46d7b76d7e59ce.
- Exact main push run 46385149726, attempt 1, completed all five engineering jobs successfully. Windows job 141733493738 emitted smoke evidence for that exact source revision, version 0.7.0, nine PASS checks; manual UAT PENDING, NOT_PROMOTED.
- Installer ZIP artifact 15360114942: SHA-256 5242e8960aa581325247a23449b52201f4a45a78d7edc4901633dbf02bb0e95a. Installer filename Local Voice Assistant_0.7.0_x64-setup.exe; runner-reported SHA-256 6d4cd06709971632bf2968aca033e8393753745a78969967512d70c4237e6016 (4853202 bytes). Installed application SHA-256 01e210e3c9cff56b94d75872c4cdcbcce5b71e73ee42ba59a791e27a9a399c5d.
- Smoke evidence artifact 15361066688: ZIP SHA-256 172fdea5513196245b32d209520ca3f9092a2e5ecee6248c38e3163ea37cdc77. Artifact metadata and runner logs agree; independent ZIP byte hashing not performed. Both artifacts expire 2027-02-28.
- Candidate download: https://github.com/villartadh/Local-Voice-Assistant/actions/runs/46385149726/artifacts/15360114942
- Next gate: physical Windows 11 UAT (actual models, microphone, playback, global shortcuts, screen/tools, imports, DPI and restart), using docs/UAT.md. Do not repeatedly rebuild or change candidate source absent a new defect or authorized scope; preserve this exact revision and prior candidate. Documentation-only evidence updates are not the candidate revision. No stable release/tag promotion.

## 2026-12-01 release-readiness audit and continuation
The last independently verified integrated package is still v0.7.0 at 6d727690 (run 46385149726). Later development is not the same candidate; this PR synchronizes version metadata to 0.8.0 as an unverified release candidate. Preserve that package and avoid representing newer feature builds as its accepted installer.

Integrated history after that checkpoint:
- PRs #34–#37: real hosted Ollama, Kokoro, Chatterbox and chained Whisper/Ollama/Chatterbox checks; these are synthetic/hosted evidence, not physical client UAT.
- PRs #38–#39: installed Windows alternate shortcuts and startup recovery, live knowledge indexing/retrieval lifecycle.
- PRs #40–#43: sentence chunk latency, explicit lightweight profile, warm speech benchmarks and preset privacy contract.
- PRs #44–#47: opt-in one-shot wake, early endpoint, bounded 30-second wait, Whisper context cache with timed eviction.
- PRs #48–#50: experimental offline wake grammar, follow-up command window, bounded in-memory native candidate adapter. PR #50 passed engineering 46588574089 and wake detector 46588574010; merged f643732.
- PR #51 (not merged at audit): five-minute explicitly armed listening beta. Wake detector 46591251975 passed; engineering 46591252059 failed only the existing PowerShell subprocess success test on a 12-second timeout; 17 native tests passed and four live tests were ignored by the ordinary unit suite. Browser and all three core jobs passed. Do not merge until corrected engineering and wake gates pass.

Release work order (avoid repetitive small feature branches):
1. Resolve PR #51 and verify the exact new head. Keep the production desktop deadlines; distinguish success, output overflow, process failure and deadline tests.
2. Version metadata is synchronized to v0.8.0 in the corrected PR #51. After passing CI and merge, verify a fresh exact-main artifact and digest. No stable promotion.
3. Use the existing live-model, speech and pipeline workflows against the candidate revision; add synthetic-only wake performance evidence and capture cancellation/visibility cases. Record results under the exact candidate, not a different SHA.
4. Complete every feasible automated installation, model, hotkey, recovery, knowledge, privacy, and UI gate. Remaining physical Windows 11 microphone, audio output, multi-monitor/DPI and real hardware resource measurements must be recorded as blocked until actual evidence exists. Android remains deferred behind Windows-first acceptance.
5. Do not add unrelated features or keep rebuilding unchanged candidates once all feasible engineering acceptance is green; report the actual remaining blockers.

## v0.8.0 exact integrated candidate — ENGINEERING PASS (2026-12-01)
PR #51 corrected head b2fcccd passed engineering 46593763224 and wake detector 46593763185; merged at 8232b0d9988739df1c434a6a94f4f8980c187e69. All five exact-revision workflows (10 jobs) then passed:
- Engineering / native installer: 46597471235; Windows job 142470091665; 11 smoke checks plus both synthetic global-hotkey profiles PASS.
- Local Ollama and knowledge: 46598132576.
- Local Chatterbox (Windows) and Kokoro (Linux): 46598177532.
- Synthetic STT → real LLM → real TTS: 46598092724.
- Two-stage wake detector: 46598226461 (3/3 positive and 4/4 negative fixtures; stricter single-stage threshold failed the fast phrase).
- Independently downloaded and hashed all eight artifact ZIPs; every digest matches GitHub metadata, all report revisions/run IDs/results agree, and the extracted EXE matches the smoke evidence. Full sanitized reports and digests: docs/engineering-results-v0.8.0.json.
- Installer artifact 15462798705: https://github.com/villartadh/Local-Voice-Assistant/actions/runs/46597471235/artifacts/15462798705
- ZIP SHA-256 94811469fc52abd357f05f041f181b056c63ebb26e7df60e404469f0dd23fab0; EXE SHA-256 c188f9f3ccf11d88cbad35018f822b1e0cea437eb98f3571ceab0b4b7f4af042 (4,867,580 bytes). Expiration 2027-03-01.
- Preserve this exact candidate; documentation-only changes do not create a new candidate. No stable release/tag. Real microphone, speakers, DPI/monitor, end-to-end installed UI with actual services and target-machine resource/accuracy acceptance remain unverified. No new source change until an actual defect or authorized milestone requires it.

## Current model setup checkpoint — 2026-12-01
PR #53 at dd02e47: Windows native installer and browser preview passed engineering run 46658135387; Windows live model and pipeline runs 46658135897 and 46658135180 passed. macOS core was cancelled and selectively retried; no full-gate or physical acceptance claim. Next increment shares a pinned CPU speech environment installer with real hosted acceptance of the actual production Chatterbox Original adapter (rather than the synthetic fixture server). It keeps default reference-free speech explicitly opt-in, rejects missing custom voices, and emits mono PCM16. New hosted evidence pending; Python 3.11 prerequisite remains, Nano/Turbo runtime and in-app speech service controls are not yet implemented. Preserve the verified v0.8.0 candidate.

### 2026-12-02 managed speech checkpoint
Prior commit 450e0ff passed all five hosted workflows (engineering 46750293726, speech 46750293688, pipeline 46750293668, models 46750293780, wake 46750294678). This increment implements explicit Start/Stop speech, checks the Original weights exist, selects the loopback endpoint in draft settings, and uses a parent-owned stdin lifetime guard. The production adapter lifecycle is exercised on hosted Windows; updated native and lifecycle gates pending. No physical UAT or stable promotion. Python 3.11 remains a prerequisite.


### 2026-12-02 private Python checkpoint
PR #53 at e670ad1 passed five hosted workflows: engineering 46887074240, speech 46887074352, pipeline 46887074238, models 46887074356, wake 46887074403. The non-destructive Chatterbox retry is verified. This increment adds opt-in installation of a private x64 Python 3.11 runtime via the official Python Install Manager, without replacing an existing system interpreter; a separate hosted Windows job exercises provisioning and venv creation. New CI and physical Windows acceptance are pending. Nano/Turbo and managed Kokoro remain open. Preserve the exact v0.8.0 release candidate.
