# Project handoff — Local Voice Assistant

## Identity and authority
- Purpose: Windows-first privacy-first offline voice assistant (Tauri 2/Rust/React, Whisper/Ollama/Chatterbox).
- Canonical repository: https://github.com/villartadh/Local-Voice-Assistant (public).
- Operating reference: [Project Handoff and Continuation Playbook v1.0](https://chatgpt.com/space/page_81715760d6148191b146cb71cd9950df).
- Scope: authorized reversible engineering and development integration. Real device/data acceptance and release promotion require explicit owner authorization.
- Last checkpoint: 2026-11-29T04:47:01+08:00; verify live refs and runs at resume.
- Instructions: [AGENTS.md](AGENTS.md), [G0–G7](docs/GATES.md), [release/recovery](docs/RELEASE.md).
- Milestone: v0.7.0 performance + playbook alignment candidate, NOT PROMOTED.

## Source of truth
- Accepted baseline: **NONE**. The historical main commit
  `71b97e063bd6b9253cb3e888af050e645e84f1b7` (v0.5.0) is frozen, **not accepted**.
- Integration: `develop`; v0.6.0 PR #7 merged at
  `6427cfbbacf94ea9ad939eb15d531505ade44ee3`. No main updates or ref deletions.
- Candidate branch: `feat/performance-latency`, [PR #8](https://github.com/villartadh/Local-Voice-Assistant/pull/8) retargeted to develop.
  Historical tested head `88a20fc8accb535861a2a550d9420e8ad12624ad`, run
  [46150718010](https://github.com/villartadh/Local-Voice-Assistant/actions/runs/46150718010), 5/5 PASS.
  Alignment head `95cbf7c1d3dc3abc700259da8c97a596919e8a5b` produced
  conflicting CI results (5/5 PASS vs 4/5 with native test timeout). A narrow
  test-fixture correction requires a fresh gate; resolve live head/base and
  run before merging. See [recovery checkpoint](docs/checkpoints/2026-11-29-v0.7-alignment-recovery.md).
- Working-tree status at start: clean local tree at local SHA
  `6468eedb6be5dd7e26b64e569db2931f5369fb24`, verified identical to alignment
  remote tree `6de199a41be2c53ee85683fdebde4fdc2b461b47`; connector-published commit
  IDs may differ from local commit IDs. Reconcile source trees before publication.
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
  signals and latency; historical 5/5 CI pass on pre-alignment head.
- Playbook migration: dedicated develop, standardized handoff, gate mapping,
  candidate manifest/checksum generation and rollback policy.
- [Prior handoff and detailed history](docs/handoff-history/2026-11-29-pre-alignment.md).
  [Verified CI and artifact ledger](docs/checkpoints/2026-11-29-v0.6-v0.7.md).

## Outstanding work
1. Fresh gate on PR #8 after alignment and retarget to develop. Confirm all five
   jobs on exact head/appropriate merge tree, artifact manifest correctness,
   no conflicts, then integrate only into develop.
2. **Completed:** approved [active ruleset #28307741](https://github.com/villartadh/Local-Voice-Assistant/rules/28307741) protects main/develop with required PRs, all five checks, no force push or deletion, and no bypass actors. No required human code-review count; the procedural fresh exact-base/head gate still applies.
3. v0.8.0 Windows UI refinement, scalable Settings/orb, keyboard/accessibility
   and 100/125/150% display checks; regressions required.
4. v0.9 pilot; Windows real models, microphone, hotkeys, privacy, performance,
   upgrade/rollback. PDF/DOCX import and multilingual refinement later.

## Gate ledger
Historical exact candidate results: [checkpoint evidence](docs/checkpoints/2026-11-29-v0.6-v0.7.md).
Local targeted on alignment recovery: 25 JS tests PASS, TypeScript/Vite build
PASS, clean diff check. Fresh hosted G0–G6 pending on the corrected candidate.
Historical package bytes and alignment manifest independently verified; the
competing failure prevents treating the alignment head as a current green gate.
Local native Rust toolchain unavailable; no fresh local native test claimed.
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
1. Fetch current PR #8 metadata and exact head SHA, then its GitHub Actions runs:
   [PR #8 checks](https://github.com/villartadh/Local-Voice-Assistant/pull/8/checks).
   A draft or wrong-base PR is not ready to integrate. Mark ready only after
   reviewed diff; the new gate includes ready-for-review/retarget triggers.
2. Inspect five expected jobs and candidate artifact with manifest/checksum.
   If a job fails, diagnose first failure and patch narrowly on candidate
   branch. If queued/running, preserve checkpoint and check again.
3. Merge into develop only on matching fresh green evidence, then verify the
   resulting integrated commit and continue v0.8 work; stop at human UAT or
   release authorization boundary. Never merge routine work into main.
