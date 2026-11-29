# Project handoff — Local Voice Assistant

## Identity and authority
- Purpose: Windows-first privacy-first offline voice assistant (Tauri 2/Rust/React, Whisper/Ollama/Chatterbox).
- Canonical repository: https://github.com/villartadh/Local-Voice-Assistant (public).
- Operating reference: [Project Handoff and Continuation Playbook v1.0](https://chatgpt.com/space/page_81715760d6148191b146cb71cd9950df).
- Scope: authorized reversible engineering and development integration. Real device/data acceptance and release promotion require explicit owner authorization.
- Last checkpoint: 2026-11-29 Asia/Manila; verify live refs and runs at resume.
- Instructions: [AGENTS.md](AGENTS.md), [G0–G7](docs/GATES.md), [release/recovery](docs/RELEASE.md).
- Milestone: v0.12.0 multilingual reply preference candidate, NOT PROMOTED.

## Source of truth
- Accepted baseline: **NONE**. The historical main commit
  `71b97e063bd6b9253cb3e888af050e645e84f1b7` (v0.5.0) is frozen, **not accepted**.
- Integration: `develop`; v0.11.0 PR #12 merged at
  `4b87b51e4fac2f684915a33047c44fef5868b91c`. Exact two parents
  and 25 changed-file blobs matched; PR tree
  `fbe21c4154d06011bff3da78b28b0cda023aef4a`.
  [PR run 46204488500](https://github.com/villartadh/Local-Voice-Assistant/actions/runs/46204488500)
  5/5 PASS, 33 browser tests, 18 installer checks, all five ZIPs and
  blank 37-case ledger verified. [Integrated run 46206054181](https://github.com/villartadh/Local-Voice-Assistant/actions/runs/46206054181)
  started; verify final manifest tree and artifacts.
  [Checkpoint](docs/checkpoints/2026-11-29-v0.11-integrated.md).
- Candidate branch: `feat/reply-language` based on exact v0.11
  integrated source; resolve live PR head/base and gate before merging.
- Local start commit `a5518c809e417c285a21a25b508a778a1a35dfd8`
  has the same reviewed v0.11 source tree. Connector commit IDs may differ.
- Protected behavior: local loopback AI, explicit sensitive-tool consent,
  bounded transient audio/screen/diagnostics, cancellation, ordered speech,
  settings backup preserving previous bytes, revision-safe SQLite, text fallback.
- Non-goals: no production promotion, no user-data manipulation, no stable
  baseline until Windows 11 UAT, no native macOS/Linux acceptance claim.

## Environment and first run
- Windows 11 x64 release priority; Linux local build/preview, hosted Linux,
  macOS and Windows core regression matrix; hosted Windows NSIS packaging.
- Node 24 / npm; Rust stable, C++ Windows SDK/LLVM preflight (see scripts).
  Lockfiles: package-lock.json, core/Cargo.lock, src-tauri/Cargo.lock.
- `npm ci`; `npm run tauri -- dev` (stop with Ctrl+C, or Quit tray);
  `npm run tauri -- build --bundles nsis` on prepared Windows.
- Actual local AI services are optional for preview and synthetic tests. Use
  Settings → Setup, explicit model download, saved loopback API settings.
  Never commit config, weights, recordings, credentials or DB. No mandatory
  secret environment variables. Local models/config are user-managed.
- Target hardware: Ryzen 7 5700G, 16 GB RAM, GTX 1050 Ti 4 GB; actual
  microphone, WebView2, local models and display scaling 100/125/150% UAT pending.

## Work completed
- v0.1.1–v0.5.0: source publication, native installer smoke, model provisioning,
  voice reliability, consent-based desktop tools and revision-safe RAG.
- v0.6.0: LDC structural journal, privacy-safe ZIP, validated settings recovery,
  service probes and checksum-verifiable developer gates. PR #7 integrated.
- v0.7.0: hardware profiles, bounded Whisper cache and TTS, actual playback
  signals and latency; corrected 5/5 PR gate and integrated into develop.
- v0.8.0: work-area-aware orb and Settings geometry, compact layout, keyboard
  navigation, safer consent focus, reduced-motion/high-contrast handling;
  new portable geometry and synthetic browser DPI regression fixtures.
- Visual QA of the first v0.8 hosted screenshots revealed clipped helper text
  at simulated 125% and overlaying save controls at 150%; compact breakpoint
  and dedicated non-overlaying save footer corrected, re-reviewed and passed.
- v0.9.0: offline candidate verification, 37 exact-version manual scenarios,
  synthetic settings+knowledge backup/restore and hosted same-version
  reinstall preservation fixtures. PR #10 integrated, no acceptance/release.
- v0.10.0: adds exact prior package pin, hosted direct upgrade and
  uninstall/reinstall rollback with a populated synthetic knowledge fixture,
  backup checksum, binary identity and observed startup checks. PR #11
  integrated; all 18 native smoke checks PASS. Real device/data untouched.
- v0.11.0: local bounded Word DOCX main-body text extraction, editable draft
  review and explicit ingestion. No document rendering or external links
  resolved. PR #12 integrated, 47 JS/33 browser/18 smoke checks PASS.
- v0.12.0: independent recognition/reply preferences, unchanged default
  behavior, fixed backend allowlist, model/TTS limitations and local
  settings backup/restore. 50 JS tests/build PASS; hosted gate required.
- Playbook migration: dedicated develop, standardized handoff, gate mapping,
  candidate manifest/checksum generation and rollback policy.
- [Prior handoff and detailed history](docs/handoff-history/2026-11-29-pre-alignment.md).
  [Verified CI and artifact ledger](docs/checkpoints/2026-11-29-v0.6-v0.7.md).

## Outstanding work
1. Reconcile final v0.11 integrated push and v0.12 exact head/base CI on
   `feat/reply-language`. Verify 35 browser scenarios, new language
   settings screenshot, 18 native smoke checks and blank 37-case ledger.
   Exact v0.11 fixture pin expires 2027-02-27; never bypass or substitute.
2. **Completed:** [active ruleset #28307741](https://github.com/villartadh/Local-Voice-Assistant/rules/28307741)
   protects main/develop; PRs and all five required checks, no force pushes
   or deletion, no bypass. Exact-base/head review remains mandatory.
3. [Pilot preparation](docs/PILOT.md): physical Windows 11, real models,
   native DPI, microphone, hotkeys, privacy/performance, actual upgrade and
   rollback remain G7 PENDING HUMAN. No test results invented.
4. PDF/OCR and legacy DOC remain deferred; actual multilingual behavior needs UAT.

## Gate ledger
Verified v0.11 PR and v0.10 integrated candidate evidence:
[checkpoint](docs/checkpoints/2026-11-29-v0.11-integrated.md).
v0.12 local: 50 JS tests PASS, TypeScript/Vite build PASS; exact prior
package independently verified offline; 35 browser tests discovered.
Local Chromium executable missing (no browser assertions run).
Rust/native PowerShell unavailable locally; fresh hosted gate required.
Browser display and synthetic runner evidence do not substitute for G7.
G7: PENDING HUMAN. [Gate definitions and commands](docs/GATES.md).
Local targeted: `npm test && npm run build`; developer full:
`node scripts/gate.mjs --profile full`.
Evidence verifier: `node scripts/verify-gate.mjs evidence/gate-SESSION`.

## Manual UAT ledger
All scenarios in [docs/UAT.md](docs/UAT.md) pending on physical Windows 11.
No operator, date, PASS result, performance measurement or acceptance invented.
Use exact candidate SHA and executable SHA-256; individual scenario records required.

## Release and recovery
- Unsigned Windows candidate artifact ZIP sizes/digests, run IDs and finite
  expiry recorded in checkpoint. Executable digest belongs to smoke report;
  post-alignment manifests bind it to CI source/build identity.
- No durable accepted distribution, signed release, verified real upgrade/
  rollback or accepted baseline. Do not replace previous artifacts in place.
- [Release/backup/rollback policy](docs/RELEASE.md) and [privacy](docs/SECURITY.md).
  Preserve existing settings/database; no exports to GitHub.
- Promotion only after exact integrated engineering gate, physical UAT,
  durable verified archive and owner approval.

## Resume here
1. Resolve live PR for `feat/reply-language` into develop; verify
   exact parent/head/tree and all five required jobs.
2. Check 35 browser scenarios, including 2 multilingual reply workflows,
   screenshot review, 18 smoke checks, exact prior pin and candidate package
   SHA-256. Verify blank 37-case ledger; diagnose failures and retest.
3. Merge into develop only on fresh exact evidence; verify integrated commit
   and post-merge gate. Physical Windows 11 pilot and production promotion
   require owner authorization, actual UAT and durable approved archive.
