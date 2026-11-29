# Project handoff — Local Voice Assistant

## Identity and authority
- Purpose: Windows-first privacy-first offline voice assistant (Tauri 2/Rust/React, Whisper/Ollama/Chatterbox).
- Canonical repository: https://github.com/villartadh/Local-Voice-Assistant (public).
- Operating reference: [Project Handoff and Continuation Playbook v1.0](https://chatgpt.com/space/page_81715760d6148191b146cb71cd9950df).
- Scope: authorized reversible engineering and development integration. Real device/data acceptance and release promotion require explicit owner authorization.
- Last checkpoint: 2026-11-29 Asia/Manila; verify live refs and runs at resume.
- Instructions: [AGENTS.md](AGENTS.md), [G0–G7](docs/GATES.md), [release/recovery](docs/RELEASE.md).
- Milestone: v0.14.0 indexed source inspection candidate, NOT PROMOTED.

## Source of truth
- Accepted baseline: **NONE**. The historical main commit
  `71b97e063bd6b9253cb3e888af050e645e84f1b7` (v0.5.0) is frozen, **not accepted**.
- Integration: `develop`; v0.13.0 PR #14 merged at
  `ceecd8bd88c609731deb39078d0fb827b6518ded`. Exact two parents
  and tree `239dcf550090d8628d108499d197375ccfad2585` verified by Git fetch.
  [PR run 46209213344](https://github.com/villartadh/Local-Voice-Assistant/actions/runs/46209213344)
  5/5 PASS, 38 browser, all 18 native checks and all five artifact ZIPs
  independently verified; blank 37-case ledger. [Integrated run 46213751052](https://github.com/villartadh/Local-Voice-Assistant/actions/runs/46213751052)
  in progress at checkpoint. v0.12 integrated run 46208239331 reconciled 5/5.
  [Checkpoint](docs/checkpoints/2026-11-29-v0.13-integrated.md).
- Candidate branch: `feat/knowledge-maintenance` on exact integrated v0.13.
  Resolve live PR head, base, merge checkout and gate.
- Local checkout recovered from GitHub (old scratch pruned). Exact remote
  merge commit and tree are the local start; no source reconstruction needed.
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
  settings backup/restore. PR #13 integrated; 50 JS/35 browser/18 smoke PASS.
- v0.13.0: explicit recent reply view over the existing six-pair transient
  context, text-only turn-bound projection, atomic clear, reset/cancel guards,
  no disk persistence or export. PR #14 integrated; 53 JS/38 browser/18 smoke PASS.
- v0.14.0: explicit Settings-only stored source inspection, read-only snapshot
  bound to revision, eight-chunk text pages, no AI, writes, vector projection
  or export. 56 JS/build PASS; fresh hosted gate required.
- Playbook migration: dedicated develop, standardized handoff, gate mapping,
  candidate manifest/checksum generation and rollback policy.
- [Prior handoff and detailed history](docs/handoff-history/2026-11-29-pre-alignment.md).
  [Verified CI and artifact ledger](docs/checkpoints/2026-11-29-v0.6-v0.7.md).

## Outstanding work
1. Reconcile v0.13 integrated push and v0.14 exact-head/base CI on
   `feat/knowledge-maintenance`. Verify 40 browser scenarios, source inspector
   screenshot, all 18 native checks and blank 37-case ledger. Exact v0.13
   fixture pin expires 2027-02-27T01:01:36Z; do not substitute.
2. **Completed:** [active ruleset #28307741](https://github.com/villartadh/Local-Voice-Assistant/rules/28307741)
   protects main/develop; PRs and all five required checks, no force pushes
   or deletion, no bypass. Exact-base/head review remains mandatory.
3. [Pilot preparation](docs/PILOT.md): physical Windows 11, real models,
   native DPI, microphone, hotkeys, privacy/performance, actual upgrade and
   rollback remain G7 PENDING HUMAN. No test results invented.
4. PDF/OCR, legacy DOC and persistent history remain deferred. Actual
   multilingual behavior, recent-reply and source-inspection privacy need UAT.

## Gate ledger
Verified v0.13 PR and v0.12 integrated evidence:
[checkpoint](docs/checkpoints/2026-11-29-v0.13-integrated.md).
v0.14 local: 56 JS tests PASS, TypeScript/Vite build PASS; exact prior
package verified offline; 40 browser tests discovered. Local Playwright
browser installation returned HTTP 403; no local browser assertions.
Rust/native PowerShell unavailable; fresh hosted gate required.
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
1. Resolve live PR for `feat/knowledge-maintenance` into develop; verify
   exact parent/head/tree and all five required jobs. Reconcile v0.13
   integrated push artifacts and exact source.
2. Check 40 browser scenarios, including two indexed-source inspection
   workflows and screenshot review, 18 smoke checks, exact prior pin
   and candidate package SHA-256. Verify blank 37-case ledger; diagnose
   failures and retest.
3. Merge into develop only on fresh exact evidence; verify integrated commit
   and post-merge gate. Physical Windows 11 pilot and production promotion
   require owner authorization, actual UAT and durable approved archive.
