import { useEffect, useRef, useState } from "react";
import {
  Copy,
  FileAudio,
  Languages,
  Mic,
  Save,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from "lucide-react";
import { transcribeAudioFile } from "../api";

const ENGINE_OPTIONS = [
  {
    id: "faster-whisper",
    label: "Self-Hosted Whisper",
    badge: "Open Source",
    hint: "Runs locally/on-server with zero API key",
  },
  {
    id: "gemini-3.8-live",
    label: "Gemini 3.8 Live",
    badge: "Live API",
    hint: "Real-time bidirectional audio via Gemini Live 3.8",
  },
  {
    id: "gemini-transcribe-live-1",
    label: "Gemini Transcribe Live",
    badge: "STT Live",
    hint: "Dedicated low-latency Gemini streaming STT",
  },
  {
    id: "web-speech",
    label: "Browser Speech API",
    badge: "Zero Setup",
    hint: "Client-side Chrome/Edge Web Speech fallback",
  },
];

const LANGUAGE_MODES = [
  { id: "hinglish", label: "Hinglish (हिन्दी + English)" },
  { id: "multilingual", label: "Multilingual Auto" },
  { id: "hi", label: "Hindi (हिन्दी)" },
  { id: "en", label: "English" },
];

export default function LiveStudio({
  transcriber,
  engine,
  setEngine,
  languageMode,
  setLanguageMode,
  geminiKey,
  onOpenSettings,
  onSaveTranscript,
  onSendToTTS,
  onNotify,
}) {
  const [title, setTitle] = useState("");
  const [tags, setTags] = useState("hinglish, live");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);

  const isListening = transcriber.status === "listening";
  const isConnecting = transcriber.status === "connecting";

  // Live 60fps audio waveform visualizer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let animId;

    const draw = () => {
      const { width, height } = canvas;
      ctx.clearRect(0, 0, width, height);

      const analyser = transcriber.analyserRef.current;
      if (!isListening || !analyser) {
        // Subtle idle baseline wave
        ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, height / 2);
        ctx.lineTo(width, height / 2);
        ctx.stroke();
        return;
      }

      const bufferLen = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLen);
      analyser.getByteFrequencyData(dataArray);

      const barCount = Math.min(48, bufferLen);
      const barWidth = width / barCount;

      for (let i = 0; i < barCount; i++) {
        const val = dataArray[i] / 255;
        const barH = Math.max(4, val * (height - 8));
        const x = i * barWidth + 2;
        const y = (height - barH) / 2;

        const grad = ctx.createLinearGradient(0, y, 0, y + barH);
        grad.addColorStop(0, "#818cf8");
        grad.addColorStop(1, "#34d399");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(x, y, Math.max(3, barWidth - 4), barH, 4);
        ctx.fill();
      }
      animId = requestAnimationFrame(draw);
    };

    draw();
    return () => {
      if (animId) cancelAnimationFrame(animId);
    };
  }, [isListening, transcriber.analyserRef]);

  const handleToggleMic = () => {
    if (isListening || isConnecting) {
      transcriber.stop();
      return;
    }
    if ((engine === "gemini-3.8-live" || engine === "gemini-transcribe-live-1") && !geminiKey) {
      onNotify("Add your free Gemini API key in Settings first (or use Self-Hosted Whisper).", "warn");
      onOpenSettings();
      return;
    }
    transcriber.start({ engine, languageMode, geminiKey });
  };

  const combinedText = [transcriber.finalText, transcriber.interimText]
    .filter(Boolean)
    .join(" ")
    .trim();

  const wordCount = transcriber.finalText.trim()
    ? transcriber.finalText.trim().split(/\s+/).length
    : 0;

  const handleSave = async () => {
    const textToSave = (transcriber.finalText || transcriber.interimText).trim();
    if (!textToSave) {
      onNotify("Speak or enter some text before saving.", "warn");
      return;
    }
    setSaving(true);
    try {
      await onSaveTranscript({
        title: title.trim() || null,
        text: textToSave,
        language_mode: languageMode,
        detected_language: transcriber.detectedLanguage || "auto",
        stt_engine: engine,
        duration_seconds: transcriber.durationSeconds,
        tags,
        is_pinned: false,
      });
      setTitle("");
      transcriber.reset();
    } finally {
      setSaving(false);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    try {
      const res = await transcribeAudioFile(file, languageMode);
      if (res.text) {
        transcriber.setFinalText((prev) => (prev ? `${prev} ${res.text}` : res.text));
        transcriber.setDetectedLanguage(res.language || "auto");
        onNotify(`Transcribed ${file.name} (${res.language})`, "success");
      } else {
        onNotify("No speech detected in uploaded audio file.", "warn");
      }
    } catch (err) {
      onNotify(err.message, "error");
    } finally {
      setUploading(false);
    }
  };

  const handleCopy = async () => {
    if (!combinedText) return;
    await navigator.clipboard.writeText(combinedText);
    onNotify("Transcript copied to clipboard!", "success");
  };

  return (
    <section className="rounded-2xl border border-slate-800/80 bg-slate-900/70 p-5 shadow-2xl backdrop-blur-xl sm:p-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399]" />
            <h2 className="text-lg font-semibold text-white">Real-Time Speech-to-Text Studio</h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Speak naturally in Hindi, English, or mixed Hinglish — live streaming transcription.
          </p>
        </div>

        {/* Language Mode Selector */}
        <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-1.5">
          <Languages className="h-4 w-4 text-indigo-400" />
          <select
            aria-label="Language mode"
            value={languageMode}
            onChange={(e) => setLanguageMode(e.target.value)}
            disabled={isListening}
            className="bg-transparent text-xs font-medium text-slate-200 outline-none disabled:opacity-60"
          >
            {LANGUAGE_MODES.map((m) => (
              <option key={m.id} value={m.id} className="bg-slate-900">
                {m.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* STT Engine Pills */}
      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {ENGINE_OPTIONS.map((opt) => {
          const active = engine === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              disabled={isListening || isConnecting}
              onClick={() => setEngine(opt.id)}
              title={opt.hint}
              className={`flex flex-col items-start rounded-xl border px-3.5 py-2.5 text-left transition ${
                active
                  ? "border-indigo-500/70 bg-indigo-500/15 text-white shadow-[0_0_20px_rgba(99,102,241,0.15)]"
                  : "border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-700 hover:bg-slate-900"
              } disabled:cursor-not-allowed disabled:opacity-60`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="text-xs font-semibold">{opt.label}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                    active
                      ? "bg-indigo-500/30 text-indigo-200"
                      : "bg-slate-800 text-slate-400"
                  }`}
                >
                  {opt.badge}
                </span>
              </div>
              <span className="mt-1 line-clamp-1 text-[11px] text-slate-400">{opt.hint}</span>
            </button>
          );
        })}
      </div>

      {/* Microphone + Waveform Bar */}
      <div className="mt-5 flex flex-col items-center gap-4 rounded-2xl border border-slate-800/80 bg-slate-950/70 p-4 sm:flex-row">
        <button
          type="button"
          onClick={handleToggleMic}
          className={`relative flex h-14 w-14 shrink-0 items-center justify-center rounded-full font-medium text-white shadow-lg transition-all ${
            isListening
              ? "bg-rose-500 shadow-rose-500/30 hover:bg-rose-600"
              : isConnecting
              ? "animate-pulse bg-amber-500"
              : "bg-indigo-600 shadow-indigo-500/30 hover:bg-indigo-500"
          }`}
          aria-label={isListening ? "Stop recording" : "Start recording"}
        >
          {isListening && (
            <span className="absolute inset-0 animate-ping rounded-full bg-rose-400/40" />
          )}
          {isListening ? <Square className="h-5 w-5 fill-current" /> : <Mic className="h-6 w-6" />}
        </button>

        <div className="w-full flex-1">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-slate-200">
              {isListening
                ? "Listening live..."
                : isConnecting
                ? "Connecting..."
                : transcriber.statusMessage}
            </span>
            <div className="flex items-center gap-2 font-mono text-[11px] text-slate-400">
              <span className="rounded bg-slate-800/90 px-2 py-0.5 text-emerald-300">
                Lang: {transcriber.detectedLanguage}
              </span>
              <span>{transcriber.durationSeconds.toFixed(1)}s</span>
              <span>{wordCount} words</span>
            </div>
          </div>
          <canvas
            ref={canvasRef}
            width={640}
            height={48}
            className="h-12 w-full rounded-lg bg-slate-900/70"
          />
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={handleFileUpload}
        />
        <button
          type="button"
          disabled={uploading || isListening}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 disabled:opacity-50"
          title="Transcribe an audio file using self-hosted Whisper"
        >
          <FileAudio className="h-4 w-4 text-emerald-400" />
          {uploading ? "Transcribing..." : "Upload Audio"}
        </button>
      </div>

      {transcriber.error && (
        <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          {transcriber.error}
        </div>
      )}

      {/* Live Transcript Editor + Interim Preview */}
      <div className="mt-4">
        <label className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-400">
          <span>Live Transcript (Editable)</span>
          {transcriber.interimText && (
            <span className="inline-flex items-center gap-1 text-indigo-300">
              <Sparkles className="h-3.5 w-3.5 animate-pulse" />
              Interim: <em className="not-italic text-slate-200">{transcriber.interimText}</em>
            </span>
          )}
        </label>
        <textarea
          rows={5}
          value={transcriber.finalText}
          onChange={(e) => transcriber.setFinalText(e.target.value)}
          placeholder='Click the microphone and speak e.g. "नमस्ते दोस्तों, today we are testing real-time multilingual speech to text..."'
          className="w-full rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 text-sm leading-relaxed text-slate-100 placeholder-slate-500 outline-none transition focus:border-indigo-500/70"
        />
      </div>

      {/* Save & Quick Actions */}
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Session title (optional — auto-generated if blank)"
            className="min-w-[200px] flex-1 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-indigo-500"
          />
          <input
            type="text"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="Tags (comma-separated)"
            className="w-40 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-indigo-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!combinedText}
            onClick={() => onSendToTTS(combinedText)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-40"
          >
            <Volume2 className="h-4 w-4" />
            Speak (TTS)
          </button>
          <button
            type="button"
            disabled={!combinedText}
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-40"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy
          </button>
          <button
            type="button"
            disabled={!combinedText}
            onClick={transcriber.reset}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-700 disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
          <button
            type="button"
            disabled={saving || !combinedText}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-500/20 transition hover:bg-indigo-500 disabled:opacity-40"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Saving..." : "Save to DB"}
          </button>
        </div>
      </div>
    </section>
  );
}
