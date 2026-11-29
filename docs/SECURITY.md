# Privacy and threat model
- Model API endpoints are literal HTTP loopback addresses only (127.0.0.1 or IPv6 ::1), validated in the Rust backend. Proxy and redirects disabled. Cloud-tagged model names are also rejected. Configure Ollama itself with `OLLAMA_NO_CLOUD=1` and restart it; the assistant cannot enforce external-service configuration. An untrusted service running locally can still see payloads and should not be used.
- No web browsing by default. URL opening requires both a configuration toggle and a user-approved action, with exact destination displayed.
- Clipboard, screenshot and running application tools require explicit one-time approval after enabling each tool. Approvals are bound to the current turn/nonce and assistant window, expire in 60 seconds, and cannot be replayed. A declined/expired tool cannot re-prompt that turn, and at most four prompts are allowed. Tool arguments and exact URL are validated before consent. Saved permission changes are checked before native launch and during subprocess execution; output is discarded on cancellation or revocation. Already transmitted local-model data or an accepted external browser launch cannot be recalled. Data goes to the model only on the local endpoint. Tool calls are allowlisted; no arbitrary shell/script input from LLM.
- Windows tool subprocesses use the absolute OS PowerShell executable, no user-string interpolation, no stderr capture, bounded stdout, and deadlines of 12 seconds for text and 20 seconds for screen capture; cancellation terminates the running child. Only one native desktop action is allowed at once. Windows primary-display capture is resized in memory to at most 1600 pixels per dimension and bounded by PNG header/length checks; macOS screenshot uses temporary storage released at function return. The UI displays only the latest tool name and completion status beyond the generated answer; it does not persist raw tool outputs or an audit log.
- Raw microphone samples held in process memory; no stored recordings. Startup wait is bounded, recording cannot proceed without a configured Whisper file, and timeout/disconnect/cancellation discard captured audio. Device enumeration does not open a stream. Named microphone selection fails closed when absent or ambiguous. Shortcut registration does not silently fall back to another profile. Conversation text is in process memory only. Stored knowledge is local plaintext SQLite; it may contain sensitive data. Restrict OS user permissions and back it up appropriately.
- App source and installer must not include actual model data, user config, knowledge DB, captured screenshots or real AI transcripts.
- The LLM may be prompt-injected by documents, screen or clipboard. Tool results are untrusted context, not authorization. Even with safe tool settings the assistant cannot guarantee factual accuracy.
- Service setup/install may use the internet to download dependencies and model weights. The Windows setup console launches only a fixed packaged script from Settings, with user confirmation, no arbitrary CLI arguments from the model or webview, no execution-policy bypass, no elevation, and confirmation before each external model download. Whisper uses a pinned revision, bounded download size and SHA-256 verification before a no-overwrite move. The read-only scan and check-only probe never download models. Ollama is a separate service; disable its cloud features yourself. Complete offline UAT is still required.
- No encryption-at-rest implementation in this release candidate. Use OS-level disk encryption if appropriate. No admin-level automation, destructive file actions or background surveillance.

- Knowledge management is restricted to the Settings window; the AI can request retrieval only. All writes use bounded text/vector sizes and atomic SQLite transactions. Replacement/deletion/re-indexing require the exact current source revision; a concurrent stale action fails rather than overriding newer data. Local Ollama-reported model digest and dimension checks prevent mixing incompatible vector indexes, but do not authenticate an untrusted local server. Legacy rows/older-client mutations invalidate fingerprints; explicit re-index is required. SQLite secure deletion is enabled for new operations; older copies, backups, filesystem remnants and SSD behavior are outside its guarantees. Source references in the orb are transient search matches, not proof of answer accuracy.

- Diagnostics journal is in-memory and bounded to 256 structural events. Fixed enum codes and boolean/check status fields prevent raw content and arbitrary strings from entering support reports. No user text, source/model/device names, endpoints, paths, screenshots, audio or raw errors are serialized. Explicit export from Settings creates a non-overwriting local ZIP of the typed report and its SHA-256 checksum, with exactly two fixed entry names; it never enumerates user files or uploads. Diagnostic summaries contain relative timing and turn numbers; review before sharing. Developer test logs are separate and may contain paths.
- Current settings and backups are bounded and validated; a corrupt configuration cannot overwrite the most recent valid backup. Explicit backup recovery preserves the previous file under a unique settings-write directory and never alters the knowledge store. Recovery directories and config backups are plaintext private configuration, not support artifacts; restrict file access. A crash during a Windows rename can leave staged files for manual recovery; automatic restoration is intentionally not performed. Use one running app instance when changing settings.

- Performance profiles limit requested chat context and answer budget and TTS emitted audio count/encoded bytes; server resource allocation remains outside application enforcement. Balanced/Responsive retain at most one CPU Whisper context, not audio or transcription state, keyed by path/size/modification time and config generation. Low memory does not retain it; settings changes invalidate the cache. The frontend queue independently enforces fixed maximum count and encoded bytes. Diagnostic latency samples contain at most eight turns' mode, outcome, durations, cache status and counters only; no payloads. No playback success is inferred from WAV receipt, and emitted-chunk completion is not full-text speech validation.

- Local document preview (v0.11): only explicitly chosen TXT/MD/CSV/JSON
  and DOCX are read. The WebView validates bounded ZIP headers, entry count,
  main document part sizes, compression, CRC and XML; DTDs, entity
  declarations, processing instructions, encrypted/unsupported archives
  and oversize text are rejected. It does not resolve external relationships,
  render document HTML or execute macros. Only editable user-reviewed text
  is sent to the local embedding pipeline on explicit Add to knowledge.
  Complex Word hidden-style semantics are not interpreted; inspect the draft
  before indexing. No document bytes, text or filenames are added to logs,
  CI or support archives by this importer. See [format limits](DOCUMENT-IMPORT.md).

### Reply language (v0.12)
Reply preferences are fixed backend-validated values. Only fixed prompt
clauses are added, never arbitrary language instructions from the settings
field. Tool consent, knowledge citation rules and loopback-only services
are unchanged. No transcript or language preference is added to the
structural diagnostics export. No language-specific cloud service is used.


### Recent conversation (v0.13)
The retained model context is already limited to six completed pairs.
The new main-window command returns only bounded user and final assistant
text and a current turn ID, never raw tool messages, tool calls, images,
source metadata or audio. Answers themselves may contain sensitive details:
the user must explicitly open the view. New turns, cancel, dismiss and clear
close it; a stale IPC snapshot is discarded. Clear invalidates the active
turn and clears context under the same lock ordering as turn commit.
No new persistence, clipboard/export action, logging, or network access
is introduced. Clear/quit is logical deletion, not a guarantee against
OS paging, crash dumps, memory recovery or copies retained by a local model
server. Keep the desktop private while reading conversation text.


### Indexed source inspection (v0.14)
Only Settings can request an explicit inspection of a listed source revision.
A read-only SQLite transaction checks that revision, total count and contiguous
ordinals; a page contains at most eight valid 512-character/2,048-byte text
chunks and no vectors. It makes no model request and does not modify the
index. A changed revision, malformed stored row or invalid page fails closed.
The webview also validates the exact source, revision and returned bounds.
Text is displayed as inert text, not HTML, and is not a reconstruction of
the original document. Close, refresh, source mutations, tab changes and Settings hide clear
the visible snapshot and invalidate pending inspection replies. Previously rendered content may remain in OS/browser
memory, screenshots or captures; protect the desktop. No new persistent
copy, support-report payload or automatic export is created.
