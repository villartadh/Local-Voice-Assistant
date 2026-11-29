# Windows 11 pilot preparation (v0.14.0 — NOT PROMOTED)

The pilot is **not yet accepted or released**. Follow the exact candidate
checkpoint, [gate contract](GATES.md), [release policy](RELEASE.md) and
[UAT procedure](UAT.md). Hosted automation is not your Windows 11 device.

## 1. Select and verify an engineering candidate

Use the final integrated development run only after all five independent jobs
pass. Download the three artifacts from that exact run: installer, candidate
manifest/checksum, smoke report. Compare each downloaded ZIP SHA-256 and size
against the recorded GitHub artifact metadata. Extract the four files into
one new directory outside the source checkout:

- versioned x64 setup EXE
- windows-candidate-manifest.json
- windows-candidate-manifest.sha256
- windows-installer-smoke.json

Never execute an unsigned package on a real device merely because it is
downloadable. Review the checkpoint and obtain owner pilot authorization.
Use Node 24 (no npm install or network required) and the scripts from the
verified source revision. In PowerShell set the following values from the
independently verified checkpoint, **not merely from the downloaded JSON**:

```powershell
$dir = 'C:\Pilot\candidate'
$manifestDigest = 'REPLACE_WITH_VERIFIED_MANIFEST_SHA256'
$checkout = 'REPLACE_WITH_VERIFIED_CHECKOUT_SHA'
$run = 'REPLACE_WITH_VERIFIED_RUN_ID'
$flags = @('--directory',$dir,'--manifest-sha256',$manifestDigest,
           '--checkout-sha',$checkout,'--run-id',$run)
node scripts/verify-candidate.mjs @flags
```

Stop on any error. The verifier reconstructs the manifest from smoke and EXE
bytes, refuses mismatches/unsafe filenames, binds the externally pinned
manifest digest, checkout SHA and run ID, and requires all applicable smoke
checks. It never installs or executes the EXE, reads app settings or calls
network services. Historical v0.8 and older schema-1 candidates have nine
checks; v0.9 requires both additional reinstall checks. v0.10 adds seven
cross-version checks and verified prior package identity (18 total). SHA-256
provides integrity and identity comparison, not a digital signature.
The verifier does not independently determine that the other four GitHub
jobs passed: check the exact run separately.

## 2. Prepare a blank manual ledger

CI generates a blank `windows-pilot-uat-template` artifact on the same run.
Alternatively generate locally from the verified candidate:

```powershell
$ledger = 'C:\Pilot\windows-uat.json'
node scripts/pilot-ledger.mjs init @flags --ledger $ledger
node scripts/pilot-ledger.mjs validate @flags --ledger $ledger
```

The output file must not already exist. Its 37 stable scenario IDs bind to
the version, checkout/tree, run ID, manifest and installer SHA-256. Empty
observation arrays mean PENDING HUMAN, even when every automated job is green.
Keep the ledger and any private evidence outside GitHub. Do not upload a filled
ledger automatically. The validator reads the exact candidate again and reports
counts; it is not a test executor, evidence authenticity verifier or signoff.

For each actual test append a separate observation JSON object to its
scenario's `observations` array. The following is a **format template only**;
replace every placeholder with your actual observation and never use it as
a fake test result:

```json
{
  "status": "PASS",
  "operator": "operator name or local alias",
  "recorded_at": "actual ISO 8601 timestamp with timezone",
  "device": "actual computer and hardware",
  "os": "actual Windows version/build",
  "dpi_percent": 100,
  "model_ids": "actual model IDs or not applicable",
  "expected": "expected scenario behavior",
  "observed": "what actually happened",
  "evidence": "sanitized local evidence reference",
  "issue": "",
  "retest_of": []
}
```

Use PASS, FAIL or BLOCKED as appropriate. FAIL/BLOCKED require an issue
description; preserve earlier records. A passing retest may explicitly
resolve preceding failure/blocker observation index(es), 1-based within
the same scenario. A new PASS alone cannot hide an unresolved failure.
Dedicated scaling cases require their exact 100/125/150 setting. Repeat
observations as necessary for device, display, model and performance trials.
The detailed [UAT checklist](UAT.md) defines the expected coverage. A passing
count does not prove every variant was tested: operator review is mandatory.

## 3. Prepare the isolated Windows device

- Use a test Windows 11 x64 profile or isolated disposable Windows test VM
  for first installation and rollback. Back up any existing app state with
  the assistant fully stopped; verify the backup on a separate test copy.
- Target hardware for later actual acceptance: Ryzen 7 5700G, 16 GB RAM,
  GTX 1050 Ti 4 GB. Begin with Low memory performance profile, a locally
  installed small Ollama chat model, and a verified Whisper GGML model.
  Compare actual RAM/VRAM and latency before selecting other profiles. Do
  not assume GPU acceleration or throughput from hosted test results.
- Begin text-only with sensitive tools disabled and loopback-only AI addresses.
  Enable microphone, actual speech/TTS, embeddings and vision individually
  only after explicitly checking readiness. Model provisioning remains
  operator-approved; no automatic download, firewall or policy change.
- Ensure local model service installation and licensing are separately
  reviewed; do not put weights in the repository. Record the actual model
  identifiers, Windows build and DPI for reproducibility.
- Run the full checklist, including cold/warm latency, disconnected-network
  privacy, native display scaling, keyboard/accessibility, intentional errors,
  backup recovery and isolated prior/new installer upgrade/rollback.

## 4. Stop conditions

Do not proceed past corruption, unexplained network activity, unexpected
microphone/screen access, lost settings/knowledge or manifest mismatch. Preserve
the original state and evidence. Record a FAIL/BLOCKED and resolve it through
a reviewed development PR and fresh gate. Hosted same-version reinstall,
synthetic cross-version upgrade/rollback and portable backup rehearsal are
engineering tests only. They do not prove physical installation, actual
backup restoration, physical cross-version upgrade/rollback or real-model
behavior. No baseline tag, main change, release or accepted UAT may be created
without explicit owner authorization.
