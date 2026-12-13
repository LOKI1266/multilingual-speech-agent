import { useEffect, useRef, useState } from "react";
import { Download, Loader2, Play, Volume2 } from "lucide-react";
import { synthesizeSpeech } from "../api";

export default function TTSPanel({ text, setText, onNotify }) {
  const [engine, setEngine] = useState("auto");
  const [lang, setLang] = useState("auto");
  const [speed, setSpeed] = useState(1.0);
  const [loading, setLoading] = useState(false);
  const [audioUrl, setAudioUrl] = useState("");
  const [engineLabel, setEngineLabel] = useState("");
  const audioRef = useRef(null);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  const handleSpeak = async () => {
    const clean = text.trim();
    if (!clean) {
      onNotify("Enter or select text to synthesize.", "warn");
      return;
    }

    if (engine === "browser") {
      if (!("speechSynthesis" in window)) {
        onNotify("Browser SpeechSynthesis is not available.", "error");
        return;
      }
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(clean);
      utter.rate = speed;
      utter.lang = lang === "hi" ? "hi-IN" : /[\u0900-\u097F]/.test(clean) ? "hi-IN" : "en-IN";
      window.speechSynthesis.speak(utter);
      setEngineLabel("Browser Web SpeechSynthesis");
      return;
    }

    setLoading(true);
    try {
      const { blob, engineUsed } = await synthesizeSpeech({
        text: clean,
        engine,
        lang,
        speed,
      });
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      const url = URL.createObjectURL(blob);
      setAudioUrl(url);
      setEngineLabel(engineUsed);
      setTimeout(() => {
        audioRef.current?.play().catch(() => {});
      }, 60);
    } catch (err) {
      onNotify(err.message, "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-800/80 bg-slate-900/70 p-5 shadow-xl backdrop-blur-xl">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3.5">
        <div className="flex items-center gap-2">
          <Volume2 className="h-5 w-5 text-emerald-400" />
          <div>
            <h2 className="text-base font-semibold text-white">Open-Source Text-to-Speech (TTS)</h2>
            <p className="text-xs text-slate-400">
              Self-hosted Kokoro-82M ONNX with multilingual Hindi &amp; English neural voice fallback.
            </p>
          </div>
        </div>
        {engineLabel && (
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
            Active: {engineLabel}
          </span>
        )}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <textarea
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Type or click 'Speak (TTS)' on any transcription below..."
            className="w-full rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-emerald-500/70"
          />
        </div>

        <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-950/60 p-3.5">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">TTS Engine</label>
              <select
                value={engine}
                onChange={(e) => setEngine(e.target.value)}
                className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-xs text-slate-200 outline-none"
              >
                <option value="auto">Auto (Kokoro → Edge)</option>
                <option value="kokoro">Kokoro-82M (Open-Source)</option>
                <option value="edge-tts">Edge Neural TTS</option>
                <option value="browser">Browser Speech</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">Voice Language</label>
              <select
                value={lang}
                onChange={(e) => setLang(e.target.value)}
                className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-xs text-slate-200 outline-none"
              >
                <option value="auto">Auto Detect</option>
                <option value="hi">Hindi (हिन्दी)</option>
                <option value="en">English</option>
              </select>
            </div>
          </div>

          <div>
            <div className="mb-1 flex justify-between text-[11px] text-slate-400">
              <span>Playback Speed</span>
              <span className="font-mono text-slate-200">{speed.toFixed(1)}x</span>
            </div>
            <input
              type="range"
              min="0.7"
              max="1.5"
              step="0.1"
              value={speed}
              onChange={(e) => setSpeed(parseFloat(e.target.value))}
              className="w-full accent-emerald-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading || !text.trim()}
              onClick={handleSpeak}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-40"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              {loading ? "Synthesizing..." : "Generate Speech"}
            </button>
            {audioUrl && (
              <a
                href={audioUrl}
                download="bhashascribe-tts.wav"
                className="inline-flex items-center justify-center rounded-xl border border-slate-700 bg-slate-800 p-2 text-slate-200 hover:bg-slate-700"
                title="Download audio"
              >
                <Download className="h-4 w-4" />
              </a>
            )}
          </div>
        </div>
      </div>

      {audioUrl && (
        <div className="mt-3">
          <audio ref={audioRef} controls src={audioUrl} className="h-9 w-full" />
        </div>
      )}
    </section>
  );
}
