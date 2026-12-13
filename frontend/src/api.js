const JSON_HEADERS = { "Content-Type": "application/json" };

async function handleJson(res) {
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      detail = err.detail || detail;
    } catch {
      // ignore non-json error body
    }
    throw new Error(detail);
  }
  return res.json();
}

export async function fetchHealth() {
  const res = await fetch("/api/health");
  return handleJson(res);
}

export async function warmupWhisperModel() {
  const res = await fetch("/api/models/warmup", { method: "POST" });
  return handleJson(res);
}

export async function listTranscriptions(params = {}) {
  const query = new URLSearchParams();
  if (params.q) query.set("q", params.q);
  if (params.engine && params.engine !== "all") query.set("engine", params.engine);
  if (params.language && params.language !== "all") query.set("language", params.language);
  if (params.pinned_only) query.set("pinned_only", "true");
  const qs = query.toString();
  const res = await fetch(`/api/transcriptions${qs ? `?${qs}` : ""}`);
  return handleJson(res);
}

export async function createTranscription(payload) {
  const res = await fetch("/api/transcriptions", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function updateTranscription(id, payload) {
  const res = await fetch(`/api/transcriptions/${id}`, {
    method: "PATCH",
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function deleteTranscription(id) {
  const res = await fetch(`/api/transcriptions/${id}`, { method: "DELETE" });
  return handleJson(res);
}

export async function transcribeAudioFile(file, languageMode = "hinglish") {
  const form = new FormData();
  form.append("file", file);
  form.append("language_mode", languageMode);
  const res = await fetch("/api/transcribe-file", {
    method: "POST",
    body: form,
  });
  return handleJson(res);
}

export async function synthesizeSpeech({ text, engine = "auto", voice = null, lang = "auto", speed = 1.0 }) {
  const res = await fetch("/api/tts", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ text, engine, voice, lang, speed }),
  });
  if (!res.ok) {
    let detail = `TTS failed (${res.status})`;
    try {
      const err = await res.json();
      detail = err.detail || detail;
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  const engineUsed = res.headers.get("X-TTS-Engine") || engine;
  const blob = await res.blob();
  return { blob, engineUsed };
}
