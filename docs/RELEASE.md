# Candidate, release and recovery policy

## Branches and authority
- `develop`: active integration branch. Short-lived `feat/*` / `fix/*` branches
  enter it through exact-head reviewed PRs after all required checks.
- `main`: frozen historical development checkpoint until the first approved
  release. It is **not an accepted release line yet**. Preserve its existing history.
- No accepted `baseline/<version>` or stable `v<version>` tag exists. Establish
  one only after required device UAT and explicit owner authorization.
- GitHub [ruleset #28307741](https://github.com/villartadh/Local-Voice-Assistant/rules/28307741)
  is active as of 2026-11-29 04:44 Asia/Manila, owner-authorized and verified
  by ruleset metadata. It requires PRs and all five GitHub Actions checks for
  main/develop; deletion and non-fast-forward updates are blocked, with no
  bypass actors. Human approving-review count is zero; strict up-to-date
  policy is not enabled. The G0 exact-head/base reconciliation and reviewed
  diff remain mandatory procedural gates. No direct development pushes to main.
- Do not remove active or unmerged refs. For cleanup, verify ancestry or
  patch equivalence, open PRs, and obtain deletion authorization.

## Candidate record
The hosted Windows job produces an unsigned versioned NSIS executable,
installer smoke JSON and a versioned candidate manifest/checksum. The
manifest binds the exact installed package and smoke report to a checked-out
commit/tree, PR head/base (when available), run/attempt and environment.
The artifact ZIP digest reported by GitHub is distinct from the setup EXE
digest inside the manifest. Download the exact artifact; verify both the
published ZIP digest and extracted executable SHA-256 as applicable. Hashes
detect accidental changes, but are not digital signatures.
Actions retention is finite: copy approved candidate packages and sanitized
evidence to an owner-approved durable location before expiry. Never replace
a distributed artifact in place; keep source and evidence packages separate.
No automatic publication or uploads of local diagnostics.

On Windows, compare the extracted files with their published digests using
`Get-FileHash -Algorithm SHA256 -LiteralPath <file>` (replace the placeholder
with the downloaded ZIP, EXE, manifest or smoke JSON path). Manifest checksum
is in windows-candidate-manifest.sha256; manifest smoke.sha256 verifies the
exact smoke JSON bytes. Verify hashes **before** installing. A mismatch is a
failed gate, not a warning to bypass.

For v0.9 onward use [the pilot guide](PILOT.md) to reconstruct the candidate
manifest from bytes with independently pinned digest, checkout and run ID;
init or validate the local 37-scenario ledger. The hosted same-version reinstall,
isolated synthetic backup rehearsal and [v0.10 upgrade/rollback](UPGRADE-REHEARSAL.md)
do not establish real-device acceptance or actual backup restore. Never upload a filled ledger or private test data.

## Promotion checklist (all required)
- [ ] Final integrated SHA and exact installer pass G0–G6; confirm current run.
- [ ] Package filename, bytes, SHA-256, source SHA/tree, PR/run and expiry recorded.
- [ ] Source snapshot, handoff/evidence package and digests archived separately;
      version-specific changelog, limitations and install/recovery instructions included.
- [ ] Back up settings and SQLite from a stopped test application; validate restore.
- [ ] Record native install, upgrade/rollback, microphone, hotkeys, real local AI,
      playback, privacy, 100/125/150% DPI, restart and performance UAT on Windows 11.
- [ ] All required UAT signed against exact version/SHA/installer digest.
- [ ] Obtain explicit owner release authorization, label any limited pilot.
- [ ] Preserve prior accepted source, build, evidence and backup; create immutable
      accepted tag/ref and release assets only within promotion authority.
- [ ] Verify downloaded release assets and update handoff.
No production release, accepted baseline, or owner sign-off has occurred.

## Backup and rollback
1. Stop the assistant from the tray before copying state. Identify the exact
   installed version, its source SHA and package digest, and the active local
   data directory. The default Windows Tauri application storage is described
   by Tauri app_config_dir() and identifier com.localvoice.assistant
   (typically %APPDATA%\com.localvoice.assistant). Confirm the actual path;
   never assume a personal path or copy data into a repository.
2. Preserve **all** current application state (including config.json, settings
   backup/previous files, knowledge.sqlite3 and any SQLite WAL/SHM if present).
   With the app stopped, make an isolated, permission-restricted, timestamped
   backup; record file sizes and SHA-256 locally. Keep it separate from GitHub.
   Do not share config, database, private logs or model data.
3. Rehearse restore on an isolated test copy. Validate checksums, settings schema,
   SQLite integrity and source counts. A rollback may lose new data if schema
   compatibility is not verified; v0.5.0 introduced knowledge fingerprint and
   revision checks, and older versions are not equivalent.
4. Use Settings → Diagnostics → validated settings recovery for a settings-only
   issue (confirmation required, previous bytes preserved; knowledge unchanged).
   For app rollback select a previously verified installer; never label a mere
   engineering candidate as an approved baseline. Confirm data compatibility,
   preserve the current version, and get explicit approval before replacing
   user data. Never automatically restore or overwrite a live database.
5. Reinstall only the previously verified candidate/build in a disposable
   environment first; run launch, service checks, knowledge counts and core
   workflows. Reconcile any new data before applying approved recovery.
6. Record operator, time, build and package hashes, backup/restore verification,
   incident and retest results. Fix forward on a new feature/fix branch.

Physical rollback/upgrade and complete user-data restore rehearsal are not yet
verified; the release remains blocked on real-device acceptance.
