# Project handoff — Local Voice Assistant

## Identity and authority
- Purpose: Windows-first privacy-first offline voice assistant (Tauri 2/Rust/React, Whisper/Ollama/Chatterbox).
- Canonical repository: https://github.com/villartadh/Local-Voice-Assistant (public).
- Operating reference: [Project Handoff and Continuation Playbook v1.0](https://chatgpt.com/space/page_81715760d6148191b146cb71cd9950df).
- Scope: authorized reversible engineering and development integration. Real device/data acceptance and release promotion require explicit owner authorization.
- Last checkpoint: 2026-11-29T06:57:30+08:00; verify live refs and runs at resume.
- Instructions: [AGENTS.md](AGENTS.md), [G0–G7](docs/GATES.md), [release/recovery](docs/RELEASE.md).
- Milestone: v0.10.0 synthetic Windows upgrade/rollback rehearsal candidate, NOT PROMOTED.

## Source of truth
- Accepted baseline: **NONE**. The historical main commit
  `71b97e063bd6b9253cb3e888af050e645e84f1b7` (v0.5.0) is frozen, **not accepted**.
- Integration: `develop`; v0.9.0 PR #10 merged at
  `9de52a59f1ff726b3d2970ac141dfc61bb21103d` with tree
  `be7effede881b1dcb57b63286561fabb63e08ead`, matching PR run
  [46195286181](https://github.com/villartadh/Local-Voice-Assistant/actions/runs/46195286181)
  (5/5 PASS; all ZIPs, 11 smoke checks, 37 blank UAT cases and screenshots verified).
  Integrated push [46198705691](https://github.com/villartadh/Local-Voice-Assistant/actions/runs/46198705691)
  4/5 PASS at checkpoint, native Windows in progress. Reconcile final artifacts.
  [Checkpoint](docs/checkpoints/2026-11-29-v0.9-integrated.md).
- Candidate branch: `feat/windows-upgrade-rehearsal` based on exact v0.9
  integrated source; resolve live PR head/base and gate before merging.
- Local start commit `14f0f11c29e9c6defd7295c10d7b0b8fda68a9ac` matches
  integrated remote tree. Connector commit IDs may differ; verify tree.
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
  backup checksum, binary identity and observed startup checks. Native gate
  still required; no real device or actual data touched.
- Playbook migration: dedicated develop, standardized handoff, gate mapping,
  candidate manifest/checksum generation and rollback policy.
- [Prior handoff and detailed history](docs/handoff-history/2026-11-29-pre-alignment.md).
  [Verified CI and artifact ledger](docs/checkpoints/2026-11-29-v0.6-v0.7.md).

## Outstanding work
1. Reconcile final v0.9 integrated push and v0.10 exact head/base CI on
   `feat/windows-upgrade-rehearsal`. Verify prior artifact pin, 18 smoke
   checks, installer/manifest/ledger SHA-256, synthetic upgrade and rollback
   evidence. The prior fixture expires 2027-02-26; do not skip the gate or
   substitute unreviewed bytes. A later version needs its own reviewed pin.
2. **Completed:** [active ruleset #28307741](https://github.com/villartadh/Local-Voice-Assistant/rules/28307741)
   protects main/develop; PRs and all five required checks, no force pushes
   or deletion, no bypass. Exact-base/head review remains mandatory.
3. [Pilot preparation](docs/PILOT.md): physical Windows 11, real models,
   native DPI, microphone, hotkeys, privacy/performance, actual upgrade and
   rollback remain G7 PENDING HUMAN. No test results invented.
4. PDF/DOCX import and multilingual refinement are later optional milestones.

## Gate ledger
Verified v0.9 PR and v0.8 integrated candidate evidence:
[checkpoint](docs/checkpoints/2026-11-29-v0.9-integrated.md).
v0.10 local: 40 JS tests PASS, TypeScript/Vite build PASS; actual v0.9
prior package verified offline; portable SQLite fixture regression PASS.
Rust/native PowerShell unavailable locally; full hosted gate required.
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
1. Resolve live PR for `feat/windows-upgrade-rehearsal` into develop; verify
   exact parent/head/tree and each of five required jobs.
2. Verify prior package pin and all eighteen native smoke checks, including
   populated synthetic cross-version upgrade and rollback; independently
   download and compare installer/manifest/smoke/blank ledger, inspect
   screenshots. Diagnose failures and retest; never waive the test for expiry.
3. Merge into develop only on fresh exact evidence; verify integrated commit
   and post-merge gate. Real Windows 11 pilot and release still require owner
   authorization, actual UAT and durable approved archive.
