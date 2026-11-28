# Privacy and threat model
- Model API endpoints are literal HTTP loopback addresses only (127.0.0.1 or IPv6 ::1), validated in the Rust backend. Proxy and redirects disabled. Cloud-tagged model names are also rejected. Configure Ollama itself with `OLLAMA_NO_CLOUD=1` and restart it; the assistant cannot enforce external-service configuration. An untrusted service running locally can still see payloads and should not be used.
- No web browsing by default. URL opening requires both a configuration toggle and a user-approved action, with exact destination displayed.
- Clipboard, screenshot and running application tools require explicit one-time approval after enabling each tool. Data goes to the model only on the local endpoint. Tool calls are allowlisted; no arbitrary shell/script input from LLM.
- The Windows screen tool uses a fixed PowerShell command, no user-string interpolation. macOS screenshot uses temporary storage released at function return.
- Raw microphone samples held in process memory; no stored recordings. Conversation text is in process memory only. Stored knowledge is local plaintext SQLite; it may contain sensitive data. Restrict OS user permissions and back it up appropriately.
- App source and installer must not include actual model data, user config, knowledge DB, captured screenshots or real AI transcripts.
- The LLM may be prompt-injected by documents, screen or clipboard. Tool results are untrusted context, not authorization. Even with safe tool settings the assistant cannot guarantee factual accuracy.
- Service setup/install may use the internet to download dependencies and model weights. Complete offline UAT is still required.
- No encryption-at-rest implementation in this release candidate. Use OS-level disk encryption if appropriate. No admin-level automation, destructive file actions or background surveillance.
