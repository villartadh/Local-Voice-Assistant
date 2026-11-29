# Engineering gate contract (G0–G7)

Aligned to the Project Handoff and Continuation Playbook v1.0 on 2026-11-29
(Asia/Manila). A row applies to the exact candidate SHA and environment named
in its checkpoint, not to every future commit. Never carry a PASS forward to
changed source without a fresh relevant gate. CI tests a checked-out merge ref on
PR events; distinguish its SHA/tree from PR head and base.

| Gate | Required evidence / command | Exit condition |
|---|---|---|
| G0 Identity and scope | `git status --short --branch`, `git rev-parse HEAD HEAD^{tree}`, remote PR head/base, protected contracts, accepted baseline or explicit none | Clean or safeguarded tree; approved target and scope |
| G1 Environment | Node 24, Rust stable and Cargo lockfiles; `npm ci`; Windows preflight `./scripts/prepare-windows-build.ps1` | Locked install and relevant platform prerequisites succeed |
| G2 Static/build | `npm run build` (TypeScript and Vite); inspect diffs, workflow permissions, privacy, configuration and lock changes | Build and relevant review pass; explicitly record any additional security audit not run |
| G3 Unit/regression | `npm test`; `cargo test --locked --manifest-path core/Cargo.toml` on Linux/Windows/macOS | All targeted and matrix regression tests pass |
| G4 Integration | Core local mock and SQLite tests; native `cargo test --locked --manifest-path src-tauri/Cargo.toml` on Windows | Relevant local mock/service failure, migration/recovery and cancellation contracts pass; actual model/peripheral tests remain human UAT |
| G5 Platform acceptance (automated) | `npx playwright test`; Windows native tests and installed startup smoke | Browser workflows and hosted native install/startup pass; native DPI and actual hardware remain manual |
| G6 Package/recovery | Windows NSIS build, isolated install/uninstall, installer SHA-256, candidate manifest + checksum, smoke evidence, rollback and backup instructions | Exact candidate package smoke passes; record untested upgrade/rollback scenarios separately |
| G7 Human acceptance/promotion | [UAT ledger](UAT.md) and [release checklist](RELEASE.md) | Required actual Windows 11 UAT completed on exact installer; explicit owner authorization |

Statuses: PASS, FAIL, BLOCKED, NOT RUN, PENDING HUMAN, N/A (reason required).
Partial automated evidence is not a PASS for the aggregate release gate.
Fresh integrated CI comprises five expected jobs (three core OS jobs,
browser-preview, windows-desktop). A failed, missing, in-progress, or skipped
required job prevents the engineering merge. Reconcile the run's PR head/base
and checkout tree before treating results as current. After a base change with
a different tree, rerun the checks; PR retargeting and ready-for-review events
also request a fresh gate. Push-triggered CI is limited to main/develop;
feature PRs receive their required gate through the pull_request event.
Conflicting outcomes for the same head are investigated, not cherry-picked.
The active GitHub ruleset requires the five checks and pull requests on main/develop;
this contract additionally requires exact-head/base reconciliation.

## v0.9 pilot preparation extension
The native job now requires both same-version synthetic reinstall checks in
addition to the original nine; manifest verification and blank manual UAT
template creation are mandatory. Portable backup/restore rehearsal uses only
isolated fixtures. Prior versions retain their original nine-check contract.
Cross-version upgrade/rollback and actual UAT are not inferred from these tests.

## v0.10 synthetic upgrade and rollback extension
The native gate must first download and verify the pinned prior package, then
pass seven additional checks (18 total). Real prior/current executables,
stopped-state byte checks, synthetic populated SQLite integrity and metadata,
backup-copy verification and startup liveness are required. Rollback uses
uninstall/reinstall, not an assumed in-place downgrade. Actual backup restore,
physical UAT and release remain separate. [Rehearsal details](UPGRADE-REHEARSAL.md).

## v0.11 local Word import extension
Add seven portable document parser regressions and six actual Chromium
knowledge workflows (33 browser scenarios total): local preview, Unicode,
table text, explicit indexing, malformed/over-budget files, draft
preservation, unsupported XML declarations, escaped markup and UTF-8
compatibility. The existing 18 native installer smoke checks remain; the
versioned prior fixture advances to the exact verified v0.10 package.
Physical WebView2 extraction/model ingestion remain WIN-022 UAT.

## v0.12 multilingual reply preference extension
Add two core regression cases for default migration, fixed language prompt
construction, safety instructions, round-trip and rejection of unsupported
values; three JS regressions and two browser workflows (35 total).
Recognition remains independent of reply language, with filename-only
Whisper guidance and TTS limitations. Existing 18 native smoke checks,
37-case blank ledger and pinned prior candidate verification remain.
Actual language adherence, recognition and pronunciation remain G7.

## v0.13 recent conversation extension
Add two core projection regressions, three JS transport-boundary regressions
and three browser workflows (38 total): explicit recent reply view, order,
six-pair retention, dismiss/reset, clear, canceled approval exclusion,
compact keyboard scroll and absence of browser storage. Inspect the new
synthetic recent-conversation screenshot and existing scaling screenshots.
Native command is main-window-only and returns a turn-bound text projection,
not raw messages or tool outputs. Preserve all 18 native installer checks
and the blank 37-case ledger; physical WebView2 and privacy UAT remain G7.

## v0.14 indexed source inspection extension
Add two core SQLite source-inspection regressions (read-only transaction,
byte-preserving reads, exact revision, bounded pages and corrupt rows), three
JS projection/chunking regressions and two actual browser workflows (40 total).
Review the synthetic source-inspection screenshot, draft preservation,
pagination, hidden Settings reset and privacy/no-network assertions. The native command is
Settings-only; no AI call, vectors, original file or source writes.
The 18 native smoke checks and 37-case blank ledger remain; pin verified
v0.13 package. Physical Windows WebView2 and private-text handling remain G7.

## Developer evidence
Use `node scripts/gate.mjs --profile frontend|core|browser|native|full` (one
profile per invocation). This is a local aid, not a replacement for Windows
packaging CI. Verify the generated local evidence with
`node scripts/verify-gate.mjs evidence/gate-SESSION`. Raw logs stay local and
must be reviewed before sharing. Record command, environment, date/time,
commit/dirty flag, exit status, counts where available, logs/digests, and gaps.
Use the checkpoint ledger for actual run/PR/artifact IDs and results.

## Checkpoints
- [Pre-alignment history](handoff-history/2026-11-29-pre-alignment.md)
- [Verified v0.6.0 / v0.7.0 historical candidates](checkpoints/2026-11-29-v0.6-v0.7.md)
- [Alignment recovery, protection and byte verification](checkpoints/2026-11-29-v0.7-alignment-recovery.md)
- [v0.7 integrated exact-tree and candidate evidence](checkpoints/2026-11-29-v0.7-integrated.md)
- [v0.8 integrated exact-source checkpoint](checkpoints/2026-11-29-v0.8-integrated.md)
- [v0.9 integrated exact-source checkpoint](checkpoints/2026-11-29-v0.9-integrated.md)
- [v0.10 integrated exact-source checkpoint](checkpoints/2026-11-29-v0.10-integrated.md)
- [v0.11 integrated exact-source checkpoint](checkpoints/2026-11-29-v0.11-integrated.md)
- [v0.12 integrated exact-source checkpoint](checkpoints/2026-11-29-v0.12-integrated.md)
- [v0.13 integrated exact-source checkpoint](checkpoints/2026-11-29-v0.13-integrated.md)
- [UAT](UAT.md) remains PENDING HUMAN; no baseline accepted.
