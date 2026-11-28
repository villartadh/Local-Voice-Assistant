# Local Voice Assistant development instructions

Read [HANDOFF.md](HANDOFF.md), [gate contract](docs/GATES.md),
[release and recovery](docs/RELEASE.md), [LDC contract](docs/LDC.md) and
[manual UAT](docs/UAT.md) before making changes. Operating reference:
[Project Handoff and Continuation Playbook v1.0](https://chatgpt.com/space/page_81715760d6148191b146cb71cd9950df).

- Canonical repository: https://github.com/villartadh/Local-Voice-Assistant.
- Windows 11 x64 first. Preserve portable core regressions; defer native
  macOS/Linux acceptance unless authorized. Never claim real hardware tests from CI.
- Integrate tested changes through PRs into `develop`. `main` is frozen at the
  historical pre-alignment checkpoint until owner-authorized release; it does
  **not** currently represent an accepted baseline. No force pushes, branch
  deletion, stable tags, release publication, or real-device/data changes without
  authorization. Verify actual GitHub rules separately; documentation is not enforcement.
- Preserve loopback-only AI endpoints, explicit tool consent, transient screen/audio
  data, cancellation, ordered bounded playback, safe settings backup, revision-safe
  local knowledge, and text fallback. Never send private data to CI or logs.
- Resume by checking remote PR head/base SHAs, current gate jobs and artifacts.
  Inspect scripts before use. Run targeted regression checks, then the full relevant
  integrated gate. Record failures, limitations, exact evidence and next executable
  action. A development merge is never production approval.
- No automatic installation of model weights, self-hosted runners, secrets, or
  production settings changes. Use hosted Windows CI and synthetic fixtures.
