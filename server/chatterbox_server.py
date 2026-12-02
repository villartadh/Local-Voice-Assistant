"""Optional loopback-only Chatterbox server for the desktop client.

Run after installing model weights and a consented/default reference WAV.
No request accepts arbitrary paths or external URLs.
"""
import io
import os
import threading
import sys
import wave

# Managed mode exits when the owning desktop process closes its stdin pipe.
# Start this watchdog before expensive imports so even startup is bounded by owner lifetime.
MANAGED_SESSION = os.getenv("CHATTERBOX_MANAGED_SESSION", "")
if __name__ == "__main__" and MANAGED_SESSION:
    def watch_owner():
        try:
            if os.name == "nt":
                import ctypes
                import msvcrt
                import time
                from ctypes import wintypes
                peek = ctypes.WinDLL("kernel32", use_last_error=True).PeekNamedPipe
                peek.argtypes = [wintypes.HANDLE, wintypes.LPVOID, wintypes.DWORD,
                                 ctypes.POINTER(wintypes.DWORD), ctypes.POINTER(wintypes.DWORD),
                                 ctypes.POINTER(wintypes.DWORD)]
                peek.restype = wintypes.BOOL
                handle = msvcrt.get_osfhandle(sys.stdin.fileno())
                while peek(handle, None, 0, None, None, None):
                    time.sleep(0.2)
            else:
                sys.stdin.buffer.read()
        finally:
            os._exit(0)
    threading.Thread(target=watch_owner, daemon=True).start()

from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field

app = FastAPI(title="Local Chatterbox speech")
VOICES = Path(os.getenv("VOICE_DIRECTORY", "voices")).resolve()
DEVICE = os.getenv("CHATTERBOX_DEVICE", "cpu")
VARIANT = os.getenv("CHATTERBOX_VARIANT", "nano").lower()
MODEL_DIRECTORY = os.getenv("CHATTERBOX_MODEL_DIRECTORY")
ALLOW_BUILTIN = os.getenv("CHATTERBOX_ALLOW_BUILTIN_VOICE") == "1"
lock = threading.Lock()
model = None


class Speech(BaseModel):
    input: str = Field(min_length=1, max_length=3000)
    voice: str = "default"
    model: str = "chatterbox"
    response_format: str = "wav"


def get_model():
    global model
    if model is None:
        import torch
        if DEVICE == "cpu":
            torch.set_num_threads(min(4, os.cpu_count() or 1))
        if MODEL_DIRECTORY and VARIANT in ("nano", "turbo"):
            from chatterbox.tts_turbo import ChatterboxTurboTTS
            model = ChatterboxTurboTTS.from_local(MODEL_DIRECTORY, DEVICE, nano=VARIANT == "nano")
        elif MODEL_DIRECTORY:
            from chatterbox.tts import ChatterboxTTS
            model = ChatterboxTTS.from_local(MODEL_DIRECTORY, DEVICE)
        elif VARIANT == "nano":
            from chatterbox.tts_turbo import ChatterboxTurboTTS
            model = ChatterboxTurboTTS.from_pretrained(device=DEVICE, nano=True)
        elif VARIANT == "turbo":
            from chatterbox.tts_turbo import ChatterboxTurboTTS
            model = ChatterboxTurboTTS.from_pretrained(device=DEVICE)
        else:
            from chatterbox.tts import ChatterboxTTS
            model = ChatterboxTTS.from_pretrained(device=DEVICE)
    return model


@app.get("/health")
def health():
    return {"status": "server_running", "model_loaded": model is not None, "variant": VARIANT, "managed_session": MANAGED_SESSION}


@app.post("/v1/audio/speech")
def speak(request: Speech):
    if request.response_format != "wav":
        raise HTTPException(400, "Only WAV is supported")
    if not request.voice or not all(c.isalnum() or c in "-_" for c in request.voice):
        raise HTTPException(400, "Invalid voice identifier")
    ref = (VOICES / (request.voice + ".wav")).resolve()
    builtin = ALLOW_BUILTIN and VARIANT == "original" and request.voice == "default" and not ref.exists()
    if ref.parent != VOICES or (not builtin and not ref.is_file()):
        raise HTTPException(400, "Voice reference is not installed")
    with lock:
        try:
            import torch
            current = get_model()
            with torch.inference_mode():
                samples = current.generate(request.input, audio_prompt_path=str(ref) if not builtin else None).detach().cpu().flatten()
            if not bool(torch.isfinite(samples).all()):
                raise ValueError("Nonfinite audio")
            pcm = (samples.clamp(-1, 1) * 32767).to(torch.int16).numpy().astype("<i2").tobytes()
            output = io.BytesIO()
            with wave.open(output, "wb") as wav:
                wav.setnchannels(1)
                wav.setsampwidth(2)
                wav.setframerate(current.sr)
                wav.writeframes(pcm)
            return Response(output.getvalue(), media_type="audio/wav")
        except Exception:
            raise HTTPException(503, "Local speech generation failed. Check model installation and CPU/GPU support.")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=int(os.getenv("CHATTERBOX_PORT", "8000")), access_log=False)
