"""Optional loopback-only Chatterbox server for the desktop client.

Run after installing model weights and a consented/default reference WAV.
No request accepts arbitrary paths or external URLs.
"""
import io
import os
import threading
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field
import torchaudio

app = FastAPI(title="Local Chatterbox speech")
VOICES = Path(os.getenv("VOICE_DIRECTORY", "voices")).resolve()
DEVICE = os.getenv("CHATTERBOX_DEVICE", "cpu")
VARIANT = os.getenv("CHATTERBOX_VARIANT", "nano").lower()
MODEL_DIRECTORY = os.getenv("CHATTERBOX_MODEL_DIRECTORY")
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
    return {"status": "server_running", "model_loaded": model is not None, "variant": VARIANT}


@app.post("/v1/audio/speech")
def speak(request: Speech):
    if request.response_format != "wav":
        raise HTTPException(400, "Only WAV is supported")
    if not request.voice or not all(c.isalnum() or c in "-_" for c in request.voice):
        raise HTTPException(400, "Invalid voice identifier")
    ref = (VOICES / (request.voice + ".wav")).resolve()
    if ref.parent != VOICES or not ref.is_file():
        raise HTTPException(400, "Voice reference is not installed")
    with lock:
        try:
            current = get_model()
            wave = current.generate(request.input, audio_prompt_path=str(ref))
            output = io.BytesIO()
            torchaudio.save(output, wave.cpu(), current.sr, format="wav")
            return Response(output.getvalue(), media_type="audio/wav")
        except Exception:
            raise HTTPException(503, "Local speech generation failed. Check model installation and CPU/GPU support.")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=int(os.getenv("CHATTERBOX_PORT", "8000")), access_log=False)
