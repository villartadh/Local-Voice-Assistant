# Windows cross-version rehearsal — v0.10+ (engineering only)

The native Windows job uses the exact independently verified prior PR
package whose tree matches its merged development checkpoint.

| Candidate | Prior fixture | Run | Artifact expiry (UTC) |
|---|---|---|---|
| v0.10.0 | v0.9.0 | [46195286181](https://github.com/villartadh/Local-Voice-Assistant/actions/runs/46195286181) | 2027-02-26T22:10:17Z |
| v0.11.0 | v0.10.0 | [46199329247](https://github.com/villartadh/Local-Voice-Assistant/actions/runs/46199329247) | 2027-02-26T22:59:06Z |
| v0.12.0 | v0.11.0 | [46204488500](https://github.com/villartadh/Local-Voice-Assistant/actions/runs/46204488500) | 2027-02-27T00:02:55Z |
| v0.13.0 | v0.12.0 | [46206838307](https://github.com/villartadh/Local-Voice-Assistant/actions/runs/46206838307) | 2027-02-27T00:32:00Z |
| v0.14.0 | v0.13.0 | [46209213344](https://github.com/villartadh/Local-Voice-Assistant/actions/runs/46209213344) | 2027-02-27T01:01:36Z |

The versioned
`scripts/prior-candidates.json` pin includes the manifest, source tree,
checkout, run, installer and installed executable identity. The package is
unsigned and not an accepted baseline.

## Engineering sequence
1. Download the exact three prior artifact IDs from the pinned run using only
   repository Actions read and contents read permissions. Reconstruct the
   manifest offline against the independently recorded digest and check
   the pinned identities. Verify again before running the installers.
2. On a disposable GitHub-hosted Windows runner, refuse preexisting app
   data or assistant processes. Run the original 11 native checks with
   fresh settings/SQLite. Never execute this smoke script on a live device.
3. Stop and uninstall the current test version. Install the prior version
   into the isolated path; verify its installed binary/version and liveness.
   Populate the stopped synthetic SQLite fixture with a single nonpersonal
   record and matching model/fingerprint/revision/vector. Start and stop
   the actual prior version with this state. Verify exact rows and integrity.
4. Copy the three synthetic state files to a unique runner-temp backup and
   verify byte equality. Install the current setup directly over the prior
   version. Verify x64 binary identity, file hashes while stopped, then
   startup liveness, unchanged settings and exact SQLite contents.
5. Uninstall the newer version, reinstall only the exact prior package and
   verify unchanged state, original backup hashes, binary version and
   startup. No in-place downgrade, no state overwrite, no real restore.
6. Cleanup the disposable installation. Bind the seven additional checks
   and prior identity into the existing manifest. Each of 18 smoke checks
   must be PASS; missing or different prior identity fails verification.
   Generate a separate entirely pending 37-scenario manual ledger.

The checks compare bytes across installer operations; during application
startup SQLite can legitimately update transactional metadata, so the
started/stopped database is additionally validated semantically. No actual
AI model is used; a synthetic vector is not a real embedding. The test
does not exercise model inference, actual backup restoration, user data,
a physical Windows 11 device or an automatic rollback scheduler.

## Pin availability
The fixture artifacts have finite retention (see table). CI fails closed if a
download is unavailable or any hash/identity differs. Do not bypass the
test or use an unreviewed latest artifact. To extend availability, obtain
an owner-approved durable copy of the exact verified prior package and
update the reviewed retrieval mechanism. Future version changes require
a new version-keyed pin and reviewed workflow run/artifact IDs; retain previous pins
for historical manifest verification. Record exact source and evidence,
including failed upgrade/rollback observations and fresh retests.

Physical-device UAT, durable approved distribution and promotion remain
separate owner-authorized gates according to [release policy](RELEASE.md).
