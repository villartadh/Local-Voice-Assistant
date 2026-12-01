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

### Weights downloaded in the Windows app
In Settings > Models, Chatterbox Original downloads the pinned upstream original model files into the managed model folder. The app downloads the weights natively without Python or a terminal; Python and the Chatterbox package are required only to run the speech service. In the speech-server environment, set `CHATTERBOX_MODEL_DIRECTORY` to that folder (normally `%LOCALAPPDATA%\LocalVoiceAssistant\models\chatterbox`) before starting the adapter. For Nano or Turbo, select the corresponding download and set CHATTERBOX_VARIANT to nano or turbo, with the matching managed folder (chatterbox-nano or chatterbox-turbo). For Original, set CHATTERBOX_VARIANT to original. Nano and Turbo require an upstream package supporting the chosen variant. The server still requires its dependencies and a consented voice reference.

Kokoro CPU downloads the pinned container image using an already-installed Docker Desktop. Start the compatible speech container separately and configure its loopback endpoint in Settings. Download success does not prove speech generation.

For the pinned Original CPU runtime, use scripts/setup-chatterbox-runtime.ps1 with an explicit Python 3.11 executable and isolated root. The optional CHATTERBOX_ALLOW_BUILTIN_VOICE=1 enables the upstream Original built-in conditioning only for the default voice if no reference WAV exists. Other voice identifiers still require an authorized reference file. The production adapter emits mono PCM16 WAV and rejects nonfinite audio. Nano and Turbo playback are not covered by this pinned runtime acceptance.

Windows Settings → Models now offers a separate Chatterbox Original runtime installation action. It discovers an existing standard Python 3.11 installation, creates an isolated CPU environment, and preserves incomplete installations instead of overwriting them. The model weights remain separately downloadable. After downloading Original weights, use Start speech to start the loopback-only adapter on port 18881 with the built-in voice. The endpoint is selected in draft settings; save to apply. Stop speech or quit Jarvis to shut down the owned adapter. Readiness does not imply successful generation.
