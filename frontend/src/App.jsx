import { useCallback, useEffect, useState } from "react";
import { AudioWaveform, Settings } from "lucide-react";
import {
  createTranscription,
  deleteTranscription,
  fetchHealth,
  listTranscriptions,
  updateTranscription,
} from "./api";
import HistoryDashboard from "./components/HistoryDashboard";
import LiveStudio from "./components/LiveStudio";
import SettingsModal from "./components/SettingsModal";
import TTSPanel from "./components/TTSPanel";
import { useRealtimeTranscriber } from "./hooks/useRealtimeTranscriber";

export default function App() {
  const transcriber = useRealtimeTranscriber();

  const [engine, setEngine] = useState("faster-whisper");
  const [languageMode, setLanguageMode] = useState("hinglish");
  const [geminiKey, setGeminiKey] = useState(
    () => localStorage.getItem("bhashascribe_gemini_key") || ""
  );
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [health, setHealth] = useState(null);
  const [records, setRecords] = useState([]);
  const [stats, setStats] = useState({ total: 0, total_words: 0, pinned_count: 0 });
  const [loadingList, setLoadingList] = useState(true);
  const [filters, setFilters] = useState({
    q: "",
    engine: "all",
    language: "all",
    pinned_only: false,
  });

  const [ttsText, setTtsText] = useState(
    "नमस्ते! Welcome to BhashaScribe. Speak in Hindi or English in real time."
  );
  const [toast, setToast] = useState(null);

  const notify = useCallback((message, type = "info") => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 3500);
  }, []);

  useEffect(() => {
    localStorage.setItem("bhashascribe_gemini_key", geminiKey);
  }, [geminiKey]);

  const loadHealth = useCallback(async () => {
    try {
      const h = await fetchHealth();
      setHealth(h);
    } catch {
      // backend may still be starting
    }
  }, []);

  const loadRecords = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await listTranscriptions(filters);
      setRecords(res.items);
      setStats({
        total: res.total,
        total_words: res.total_words,
        pinned_count: res.pinned_count,
      });
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setLoadingList(false);
    }
  }, [filters, notify]);

  useEffect(() => {
    loadHealth();
  }, [loadHealth]);

  useEffect(() => {
    const t = setTimeout(loadRecords, 150);
    return () => clearTimeout(t);
  }, [loadRecords]);

  const handleCreate = async (payload) => {
    try {
      await createTranscription(payload);
      notify("Saved transcription to database!", "success");
      await loadRecords();
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const handleUpdate = async (id, payload) => {
    try {
      await updateTranscription(id, payload);
      notify("Updated transcription!", "success");
      await loadRecords();
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const handleDelete = async (id) => {
    try {
      await deleteTranscription(id);
      notify("Deleted transcription.", "info");
      await loadRecords();
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const handleSendToTTS = (text) => {
    setTtsText(text);
    notify("Loaded text into TTS Studio below.", "info");
  };

  return (
    <div className="min-h-screen pb-14 text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-emerald-500 shadow-lg shadow-indigo-500/20">
              <AudioWaveform className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-white">BhashaScribe</h1>
              <p className="text-[11px] text-slate-400">
                Real-Time Multilingual STT &amp; Open-Source TTS Dashboard
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden rounded-full border border-slate-800 bg-slate-900 px-3 py-1 text-[11px] text-slate-300 sm:inline-block">
              {health?.status === "ok" ? "● Backend Connected" : "○ Connecting..."}
            </span>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-700 hover:bg-slate-800"
            >
              <Settings className="h-4 w-4 text-indigo-400" />
              Settings
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto mt-6 max-w-6xl space-y-6 px-4 sm:px-6">
        <LiveStudio
          transcriber={transcriber}
          engine={engine}
          setEngine={setEngine}
          languageMode={languageMode}
          setLanguageMode={setLanguageMode}
          geminiKey={geminiKey}
          onOpenSettings={() => setSettingsOpen(true)}
          onSaveTranscript={handleCreate}
          onSendToTTS={handleSendToTTS}
          onNotify={notify}
        />

        <TTSPanel text={ttsText} setText={setTtsText} onNotify={notify} />

        <HistoryDashboard
          records={records}
          stats={stats}
          loading={loadingList}
          filters={filters}
          setFilters={setFilters}
          onCreateManual={handleCreate}
          onUpdate={handleUpdate}
          onDelete={handleDelete}
          onSpeak={handleSendToTTS}
          onNotify={notify}
        />
      </main>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        geminiKey={geminiKey}
        setGeminiKey={setGeminiKey}
        health={health}
        onRefreshHealth={loadHealth}
        onNotify={notify}
      />

      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 rounded-xl border px-4 py-2.5 text-xs font-medium shadow-2xl backdrop-blur-md ${
            toast.type === "error"
              ? "border-rose-500/50 bg-rose-950/90 text-rose-100"
              : toast.type === "warn"
              ? "border-amber-500/50 bg-amber-950/90 text-amber-100"
              : "border-emerald-500/50 bg-emerald-950/90 text-emerald-100"
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
