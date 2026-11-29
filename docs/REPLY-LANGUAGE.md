# Reply language — v0.12.0

Settings → Config → Speech recognition now distinguishes the **recognition
language** (Whisper) from the **reply language** (the local conversation
model). Save settings to apply the preference to the next typed or voice turn.

| Reply preference | Behavior |
|---|---|
| Model default (unchanged) | No extra language instruction; previous configurations migrate to this choice |
| Match my input language | Ask the model to prefer the language of the latest message, including mixed input |
| English | Request English final answers |
| Filipino / Tagalog | Request Filipino final answers |
| Cebuano / Bisaya | Request Cebuano final answers |

These are fixed system-prompt preferences, not guaranteed language
detection, translation, or a speech engine. The existing personality
prompt, tool consent, local endpoint policy, knowledge citations, and
original recognition selection remain intact. The backend rejects unknown
reply-language values, including arbitrary prompt-like strings. Old settings
without the new field deserialize to model default; no database migration,
auto-download or new network endpoint is introduced.

Whisper recognition retains Auto-detect, English and Filipino/Tagalog.
A previously manually configured recognition value is shown without
silently replacing it. Known English-only GGML filename patterns show a
warning: the filename is only a hint, not a verified model inspection.
Choose a multilingual model for Filipino. Cebuano has no dedicated
recognition switch; try multilingual Auto-detect or typed Cebuano instead.

The final text is still sent to the configured local speech endpoint when
spoken responses are enabled. Chatterbox language/voice capabilities depend
on the installed model and server. No language parameter is invented or
model capability asserted. For unsupported speech, disable spoken responses
to use text-only replies. Real audio recognition, model adherence,
pronunciation and mixed-language behavior remain actual-device UAT.

Regression coverage: fixed language preference validation and exact prior
default prompt, legacy settings, settings round-trip, frontend choices,
filename hint, independently saved/restored recognition and reply language,
and TTS toggle. Browser workflows use the UI preview only.
