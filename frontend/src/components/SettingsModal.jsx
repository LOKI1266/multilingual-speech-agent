import { useState } from "react";
import { Cpu, KeyRound, Loader2, X } from "lucide-react";
import { warmupWhisperModel } from "../api";

export default function SettingsModal({
  open,
  onClose,
  geminiKey,
  setGeminiKey,
  health,
  onRefreshHealth,
  onNotify,
}) {
  const [warming, setWarming] = useState(false);

  if (!open) return null;

  const handleWarmup = async () => {
    setWarming(true);
    try {
      await warmupWhisperModel();
      await onRefreshHealth();
      onNotify("Self-hosted Whisper model loaded and ready!", "success");
    } catch (err) {
      onNotify(`Warmup failed: ${err.message}`, "error");
    } finally {
      setWarming(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h3 className="text-base font-semibold text-white">Engine &amp; API Settings</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {/* Gemini Live Key */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-white">
              <KeyRound className="h-4 w-4 text-indigo-400" />
              <span>Gemini Live 3.8 Free API Key (Optional)</span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Stored locally in your browser only. Required only when using{" "}
              <code className="text-indigo-300">gemini-3.8-live</code> or{" "}
              <code className="text-indigo-300">gemini-transcribe-live-1</code>.
            </p>
            <input
              type="password"
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
              placeholder="AIza... (from Google AI Studio free tier)"
              className="mt-2.5 w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
            />
          </div>

          {/* Self-Hosted Open-Source Whisper Status */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-medium text-white">
                <Cpu className="h-4 w-4 text-emerald-400" />
                <span>Self-Hosted Open-Source Whisper</span>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  health?.whisper?.loaded
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-slate-800 text-slate-400"
                }`}
              >
                {health?.whisper?.loaded ? "Loaded in RAM" : "Lazy-Load Ready"}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Backend: <code className="text-slate-200">{health?.whisper?.backend || "auto"}</code> ·
              Model: <code className="text-slate-200">{health?.whisper?.model || "small"}</code>
            </p>
            <button
              type="button"
              disabled={warming}
              onClick={handleWarmup}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
            >
              {warming && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {warming ? "Downloading / Warming Model..." : "Preload Whisper Model Now"}
            </button>
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
