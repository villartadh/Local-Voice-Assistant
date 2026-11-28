# Project handoff — Local Voice Assistant

## Identity and authority
- Purpose: Windows-first privacy-first offline voice assistant (Tauri 2/Rust/React, Whisper/Ollama/Chatterbox).
- Canonical repository: https://github.com/villartadh/Local-Voice-Assistant (public).
- Operating reference: [Project Handoff and Continuation Playbook v1.0](https://chatgpt.com/space/page_81715760d6148191b146cb71cd9950df).
- Scope: authorized reversible engineering and development integration. Real device/data acceptance and release promotion require explicit owner authorization.
- Last checkpoint: 2026-11-29T05:36:07+08:00; verify live refs and runs at resume.
- Instructions: [AGENTS.md](AGENTS.md), [G0–G7](docs/GATES.md), [release/recovery](docs/RELEASE.md).
- Milestone: v0.8.0 Windows UI refinement candidate, NOT PROMOTED.

## Source of truth
- Accepted baseline: **NONE**. The historical main commit
  `71b97e063bd6b9253cb3e888af050e645e84f1b7` (v0.5.0) is frozen, **not accepted**.
- Integration: `develop`; v0.7.0 PR #8 merged at
  `c14a106d5b0564b3be804d3a45c877ce5a4dd1ca` with tree
  `95fb40e3ecdf16980115de968e2390d33dcf4702`, matching corrected PR run
  [46188310757](https://github.com/villartadh/Local-Voice-Assistant/actions/runs/46188310757)
  (5/5 PASS; manifest and installer bytes verified). Integrated push
  [46191932079](https://github.com/villartadh/Local-Voice-Assistant/actions/runs/46191932079)
  requires final status/package reconciliation. [Integration checkpoint](docs/checkpoints/2026-11-29-v0.7-integrated.md).
- Candidate branch: `feat/windows-ui-refinement` based on the exact integrated
  tree above; resolve live PR head/base and CI before integration.
- Local working tree at start: `c36692229254feb7e95b73c4581ee90455b1b80b`
  matches the integrated remote tree. Connector commit IDs may differ; verify
  exact tree equivalence before publication.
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
  and dedicated non-overlaying save footer corrected. Fresh gate required.
- Playbook migration: dedicated develop, standardized handoff, gate mapping,
  candidate manifest/checksum generation and rollback policy.
- [Prior handoff and detailed history](docs/handoff-history/2026-11-29-pre-alignment.md).
  [Verified CI and artifact ledger](docs/checkpoints/2026-11-29-v0.6-v0.7.md).

## Outstanding work
1. Reconcile v0.7 integrated push and fresh v0.8 exact head/base CI on
   `feat/windows-ui-refinement`. Verify all five required jobs and the
   Windows installer manifest, smoke and download checksums before merging.
2. **Completed:** [active ruleset #28307741](https://github.com/villartadh/Local-Voice-Assistant/rules/28307741)
   protects main/develop with PRs, all five checks, no force push or deletion,
   no bypass; exact-base/head review remains required.
3. Real Windows 11 display scaling and accessibility verification: 100/125/150%,
   taskbar locations, multiple monitors, permission details and keyboard.
4. v0.9 pilot; Windows real models, microphone, hotkeys, privacy, performance,
   upgrade/rollback. PDF/DOCX import and multilingual refinement later.

## Gate ledger
Verified v0.7 integration: [checkpoint evidence](docs/checkpoints/2026-11-29-v0.7-integrated.md).
v0.8 local: 25 JS tests PASS, TypeScript/Vite build PASS; 27 Playwright cases
discovered (8 new). Local Chromium launcher fails because its actual binary
is missing, Windows/Rust native toolchains unavailable. No fresh browser or
Rust PASS claimed locally; hosted full gate required. Synthetic browser DPR
fixtures and physical-pixel math do not prove Windows native DPI UAT.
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
1. Read live PR for `feat/windows-ui-refinement` into develop; verify the
   exact parent, head/tree and the five expected GitHub Actions jobs.
2. Confirm synthetic browser display evidence and Windows installer artifacts
   from the same run. If errors, diagnose first failure and patch narrowly;
   if pending, resume checking on the unchanged head.
3. Merge into develop only on exact fresh green evidence; verify the resulting
   integrated commit before continuing v0.9. No routine work into main.
4. Stop at real-device UAT or release authorization boundaries.
