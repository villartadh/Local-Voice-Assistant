# Optional Chatterbox adapter
You can use an existing compatible self-hosted server or this adapter. Use Python 3.11 in an isolated venv. Install the Chatterbox version supporting the variant you choose (Nano needs the current Nano implementation; Turbo and original are fallbacks). Review the upstream installation instructions at https://github.com/resemble-ai/chatterbox.
```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install chatterbox-tts -r server/requirements.txt
New-Item -ItemType Directory -Force voices
# Place a WAV reference you have permission to use at voices/default.wav.
$env:CHATTERBOX_DEVICE="cpu"
$env:CHATTERBOX_VARIANT="nano"
.\.venv\Scripts\python.exe server/chatterbox_server.py
```
If the installed release does not provide Nano, select `turbo` or install a pinned upstream revision that does. Generation may download model weights on first use; after caching them, configure an offline model environment (HF_HUB_OFFLINE=1) and test with networking disabled. The service binds only to 127.0.0.1. This server is a development adapter and has not been benchmarked with the actual Chatterbox weights. Never expose it on a public interface.
