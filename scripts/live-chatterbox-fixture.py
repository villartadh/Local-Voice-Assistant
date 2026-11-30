"""Test-only loopback adapter for the upstream Chatterbox model (not shipped)."""
import argparse
import io
import json
import wave
from http.server import BaseHTTPRequestHandler, HTTPServer

REVISION = "5bb1f6ee58e50c3b8d408bc82a6d3740c2db6e18"
FILES = ["ve.safetensors", "t3_cfg.safetensors", "s3gen.safetensors", "tokenizer.json", "conds.pt"]
parser = argparse.ArgumentParser()
parser.add_argument("mode", choices=["download", "serve"])
parser.add_argument("directory")
args = parser.parse_args()
if args.mode == "download":
    from huggingface_hub import snapshot_download
    snapshot_download(repo_id="ResembleAI/chatterbox", revision=REVISION,
                      local_dir=args.directory, allow_patterns=FILES)
else:
    import torch
    from chatterbox.tts import ChatterboxTTS
    torch.set_num_threads(4)
    model = ChatterboxTTS.from_local(args.directory, "cpu")

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(200 if self.path == "/health" else 404)
            self.end_headers()

        def do_POST(self):
            try:
                n = int(self.headers.get("Content-Length", "0"))
                if self.path != "/v1/audio/speech" or not 0 < n <= 4096:
                    raise ValueError("invalid request")
                request = json.loads(self.rfile.read(n))
                if request.get("input") not in ("The local voice assistant is ready.", "42", "42.") or request != {"model": "chatterbox", "voice": "default",
                               "input": request.get("input"), "response_format": "wav"}:
                    raise ValueError("unexpected synthetic request")
                with torch.inference_mode():
                    samples = model.generate(request["input"]).detach().cpu().flatten()
                if not bool(torch.isfinite(samples).all()):
                    raise ValueError("nonfinite audio")
                pcm = (samples.clamp(-1, 1) * 32767).to(torch.int16).numpy().astype("<i2").tobytes()
                output = io.BytesIO()
                with wave.open(output, "wb") as wav:
                    wav.setnchannels(1)
                    wav.setsampwidth(2)
                    wav.setframerate(model.sr)
                    wav.writeframes(pcm)
                body = output.getvalue()
                self.send_response(200)
                self.send_header("Content-Type", "audio/wav")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            except Exception as error:
                print(type(error).__name__, flush=True)
                self.send_error(500, "synthetic speech generation failed")

    HTTPServer(("127.0.0.1", 18881), Handler).serve_forever()
