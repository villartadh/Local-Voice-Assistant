# OpenJarvis integration decision record (proposed)
Reviewed upstream: https://github.com/open-jarvis/OpenJarvis/tree/9c03f6c9a37f0131f2c11272e48a68aed8840bc3 (Apache-2.0). Do not assume upstream desktop v1.0.5 has main's fixes. No upstream package is added by this record.
 
## Existing contracts
Local Voice Assistant uses native whisper-rs, cpal, Tauri/Rust/React, Ollama, loopback OpenAI-compatible Chatterbox, bounded local SQLite knowledge, explicit one-use desktop tool approvals. Retain these and the Windows-first baseline; do not transplant the upstream UI, agent executor, installers or unrestricted shell.
 
## Adapter sequencing and acceptance
| Candidate | First implementation | Gate |
| --- | --- | --- |
| Inference | Keep existing Ollama path; assess optional local OpenAI-compatible provider with explicit capability and model selection | Literal loopback only, no proxy/redirect, bounded response, cancellation, mock error/timeout tests |
| Voice | Optional local Kokoro-compatible TTS behind existing sentence queue; keep Chatterbox default | Mock HTTP contract, no external fallback, cancel/no duplicate playback, physical voice UAT |
| Agent | Read-only capability registry, deterministic bounded planning, existing one-use approval boundary | Reject unknown tools, malformed arguments, prompt injection, repeated consent, permission escalation |
| Memory | Explicit opt-in local history separated from knowledge; retention and deletion policy | No raw audio, screen, clipboard, secrets; bounded SQLite data, migration and rollback tests |
| CI companion | Read-only GitHub status adapter separately authorized, not part of offline default | No token exposure in model prompts, no writes, exact commit correlation; no claim of ChatGPT event delivery |
| Learning | Offline sanitized trace metrics only initially | No external analytics, retraining or private prompt upload |
 
## Exclusions
No cryptocurrency mining, cloud model fallback, PostHog, third-party skill import, shell execution, unrestricted filesystem, arbitrary browser automation, background monitoring, or automatic installation of upstream packages. Do not expose an unauthenticated local backend to LAN. Prefer native Rust adapter code when compatible; if reuse upstream code, preserve copyright/license notices, document provenance and dependency/model licenses, and pin reviewed versions. No claim of runtime compatibility until tested.
 
## Release evidence
Implement each increment independently with local tests, Windows/Linux hosted CI and LDC evidence. Preserve protected main integration and candidate artifacts. Real Windows installation, microphone, local model latency and actual voice quality remain physical UAT. No stable promotion until accepted.
 
## Current reconciliation
PR #17 already implements strict manifest validation and support archives; PR #18 independently hardens manifest validation. Compare their exact heads and CI, retain the stronger checks, avoid merging conflicting or duplicated implementations, and document the resolution in HANDOFF. Neither PR constitutes physical acceptance.
