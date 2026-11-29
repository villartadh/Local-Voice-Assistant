# Local Development Companion — v0.14.0
This Windows-first adapter follows the shared LDC distinction between engineering gates and manual UAT. Develop is the active integration branch. Main is a frozen historical checkpoint, not an accepted baseline.

## Runtime (Settings → Diagnostics)
- Run explicit local service checks; no inference or capture. Unavailable or unconfirmed is not a failed device acceptance case.
- Refresh the structural journal (256 events maximum, relative elapsed time and turn ID, no arbitrary payload text). Clear removes the in-memory journal and probe, not exported files. Restart begins a new session.
- Export support ZIP on demand: exactly report.json + report.sha256. ZIP remains on the PC under the app settings directory/support. SHA-256 covers exact JSON bytes; review and share manually if desired.
- Restore settings backup only after operator approval and backend validation. Current file moved aside in a unique settings-write directory, valid backup retained. Any in-flight turn cancelled; hotkey changes require restart. If recovery fails, keep all staging/backup files; prefer manual file inspection with the app closed. Never include those private configuration files in support ZIP.

## Development
Run one targeted profile (frontend, core, browser, native) or full. The legacy flags --browser, --native-check and --native work with the default core profile. Native builds require platform prerequisites. Every check executes sequentially even if the previous one failed, except a gate infrastructure failure.
```sh
node scripts/gate.mjs --profile frontend
node scripts/gate.mjs --profile full
node scripts/verify-gate.mjs evidence/gate-SESSION
```
Each invocation has a new evidence directory. The manifest declares version, git commit/dirty flag, profile, duration, status, log checksums and manual_uat=PENDING. Verification proves only evidence integrity, not authentic provenance or acceptance. See [G0–G7 gate contract](GATES.md) and [release/recovery policy](RELEASE.md). Hosted Windows CI additionally binds installer and smoke report SHA-256, source head/base/checkout tree, and run/attempt in a verified candidate manifest. Raw test logs remain local unless reviewed and deliberately shared. Performance tab now exposes payload-free stage timings and profiles; support exports include the latest eight latency samples. Audio-ready, actual UI-reported playback start, emitted-queue drain and backend completion are distinct. Real Ryzen/GTX hardware UAT and RAM/VRAM benchmarking remain pending.

Browser CI stores synthetic orb and Settings screenshots at simulated 100/125/150% density as a finite-retention preview artifact. Native monitor positioning, OS DPI and assistive-technology UAT are still pending; no real user data is captured by this CI fixture.

Pilot preparation adds the independent offline candidate verifier and blank exact-candidate UAT ledger (37 scenarios), same-version synthetic installer state checks and portable isolated backup rehearsal. See [PILOT.md](PILOT.md). Operator observations are never inferred from the CI results or uploaded automatically.

The native gate now binds the prior package pin and synthetic cross-version
upgrade/rollback checks into the candidate smoke manifest. No fixture DB,
backup, settings, or personal evidence is uploaded. The manual UAT ledger
remains blank and independent of this gate. See [rehearsal](UPGRADE-REHEARSAL.md).

The v0.11 Word import browser tests use synthetic files only. The preview
runs in the webview, no new native capability or runtime diagnostic data
is introduced. The existing LDC evidence, privacy and gate contracts
remain unchanged.

The v0.12 reply-language preference adds no diagnostic payload, capture,
capabilities or telemetry. Local settings retain the existing backup
contract; browser fixtures remain synthetic. Human speech/model adherence
is not inferred from prompt construction or preview tests.

The v0.13 recent replies view is a separate explicit in-memory UI projection,
not diagnostic data. It adds no text, transcript history, screenshots, raw
tool output or history export to the structural journal or support archive.

The explicit v0.14 stored-chunk inspector does not add text, source names,
vectors or read events to diagnostics or support archives. Local test
fixtures are synthetic; no private database is processed in CI.
