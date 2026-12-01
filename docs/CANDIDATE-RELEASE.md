# Windows candidate packaging gate

Version identity must match package.json, both npm lock fields, Tauri configuration, both
Rust manifests and the three workspace-package entries in Cargo lockfiles. The Node regression
suite checks this without changing version numbers.

Candidate packaging procedure:
1. Integrate all intended feature PRs only after their required CI checks pass.
2. Preserve previous candidate commit and installer artifact IDs/digests; never overwrite stable tags.
3. Update all eight version locations together (plus the primary package.json version). Do not
   change dependency versions as part of version synchronization.
4. Run the full engineering gate on the exact candidate SHA. Windows smoke evidence includes the
   checked-out source revision, Actions run ID and attempt, installer SHA-256, executable SHA-256,
   version, native startup and uninstall results. A PR checkout may be a merge-test SHA, so the
   final candidate artifact must come from a run on the exact integrated candidate revision.
5. Record verified artifact IDs, source revision and digest in HANDOFF. Keep the previous package
   and a backup of user data available. Do not publish a stable release.
6. Perform the separate physical Windows 11 tests in UAT.md before any promotion.

The v0.7.0 candidate consolidates optional local inference and speech, runtime hardening, and text/DOCX/PDF knowledge import. Fresh CI and exact integrated installer evidence are required before engineering acceptance. The v0.6.0 source and artifacts remain separate; do not promote either candidate to stable before real device UAT.
The installer smoke test is engineering evidence only, not proof of actual microphone,
hotkeys, playback, local models or hardware acceptance.

## v0.8.0 candidate (not yet engineering accepted)
Consolidates the post-v0.7.0 hosted live-model tests, recovery and real knowledge checks, lightweight profile, model-cache work and explicitly armed wake sessions. Preserve v0.7.0 at 6d727690 and its recorded artifact. The new version is not a stable release; acquire exact integrated-main engineering and installer evidence after PR #51 passes, then follow the expanded UAT checklist. No physical acceptance is inferred from hosted CI.
