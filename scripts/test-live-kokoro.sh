#!/usr/bin/env bash
set -euo pipefail
[[ "${RUNNER_ENVIRONMENT:-}" = github-hosted && "$(uname -s)" = Linux ]] || { echo 'Disposable hosted Linux required'; exit 1; }
image='ghcr.io/remsky/kokoro-fastapi-cpu@sha256:9f68713fb42c9ef31c876eb57150f7e7be37855c3ccdda7287dc8b7376525142'
container="voice-kokoro-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
result=FAIL
finish() {
  docker rm -f "$container" >/dev/null 2>&1 || true
  mkdir -p evidence
  printf '{"schema":1,"source_revision":"%s","run_id":"%s","image":"%s","result":"%s","physical_playback":"NOT_TESTED","windows_server":"NOT_TESTED"}\n' "$(git rev-parse HEAD)" "$GITHUB_RUN_ID" "$image" "$result" > evidence/live-kokoro.json
  cat evidence/live-kokoro.json
}
trap finish EXIT
docker pull "$image"
docker run -d --name "$container" -p 127.0.0.1:18880:8880 "$image"
export VOICE_UAT_TTS_URL=http://127.0.0.1:18880
ready=false
for i in $(seq 1 120); do
  if curl -fsS --max-time 2 "$VOICE_UAT_TTS_URL/openapi.json" >/dev/null; then ready=true; break; fi
  sleep 2
done
[[ "$ready" = true ]] || { echo 'Kokoro readiness timed out'; exit 1; }
cargo test --locked --manifest-path core/Cargo.toml --test live_tts live_kokoro_audio -- --ignored --nocapture
result=PASS
