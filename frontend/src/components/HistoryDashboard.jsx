import { useState } from "react";
import {
  Check,
  Copy,
  Download,
  Edit3,
  FileText,
  Filter,
  Pin,
  Plus,
  Search,
  Trash2,
  Volume2,
  X,
} from "lucide-react";

export default function HistoryDashboard({
  records,
  stats,
  loading,
  filters,
  setFilters,
  onCreateManual,
  onUpdate,
  onDelete,
  onSpeak,
  onNotify,
}) {
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState({ title: "", text: "", tags: "", language_mode: "hinglish" });
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newDraft, setNewDraft] = useState({
    title: "",
    text: "",
    language_mode: "hinglish",
    tags: "manual",
  });

  const startEdit = (item) => {
    setEditingId(item.id);
    setEditDraft({
      title: item.title,
      text: item.text,
      tags: item.tags,
      language_mode: item.language_mode,
    });
  };

  const submitEdit = async (id) => {
    if (!editDraft.text.trim()) {
      onNotify("Transcript text cannot be empty.", "warn");
      return;
    }
    await onUpdate(id, editDraft);
    setEditingId(null);
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (!newDraft.text.trim()) {
      onNotify("Text is required.", "warn");
      return;
    }
    await onCreateManual({
      ...newDraft,
      title: newDraft.title.trim() || null,
      stt_engine: "manual",
      detected_language: /[\u0900-\u097F]/.test(newDraft.text) ? "hi+en (Hinglish)" : "en",
      duration_seconds: 0,
      is_pinned: false,
    });
    setNewDraft({ title: "", text: "", language_mode: "hinglish", tags: "manual" });
    setShowCreateModal(false);
  };

  const exportTxt = (item) => {
    const content = `Title: ${item.title}\nEngine: ${item.stt_engine}\nLanguage: ${item.detected_language}\nCreated: ${item.created_at}\nTags: ${item.tags}\n\n${item.text}\n`;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `transcription-${item.id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="rounded-2xl border border-slate-800/80 bg-slate-900/70 p-5 shadow-2xl backdrop-blur-xl sm:p-6">
      {/* KPI Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Transcription History Dashboard</h2>
          <p className="text-xs text-slate-400">
            SQLite-backed persistent records with full Create, Read, Update, Delete &amp; TTS playback.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-1.5 text-xs">
            <span className="text-slate-400">Total: </span>
            <span className="font-semibold text-white">{stats.total}</span>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-1.5 text-xs">
            <span className="text-slate-400">Words: </span>
            <span className="font-semibold text-emerald-300">{stats.total_words}</span>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-1.5 text-xs">
            <span className="text-slate-400">Pinned: </span>
            <span className="font-semibold text-amber-300">{stats.pinned_count}</span>
          </div>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            New Note
          </button>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={filters.q}
            onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
            placeholder="Search transcripts by title, text, or tags..."
            className="w-full rounded-xl border border-slate-800 bg-slate-950/80 py-2 pl-9 pr-3 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-indigo-500"
          />
        </div>

        <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/80 px-2.5 py-1.5 text-xs">
          <Filter className="h-3.5 w-3.5 text-slate-400" />
          <select
            value={filters.engine}
            onChange={(e) => setFilters((f) => ({ ...f, engine: e.target.value }))}
            className="bg-transparent text-slate-200 outline-none"
          >
            <option value="all" className="bg-slate-900">All Engines</option>
            <option value="faster-whisper" className="bg-slate-900">Self-Hosted Whisper</option>
            <option value="gemini-3.8-live" className="bg-slate-900">Gemini 3.8 Live</option>
            <option value="gemini-transcribe-live-1" className="bg-slate-900">Gemini Transcribe</option>
            <option value="web-speech" className="bg-slate-900">Web Speech API</option>
            <option value="manual" className="bg-slate-900">Manual Notes</option>
          </select>
        </div>

        <select
          value={filters.language}
          onChange={(e) => setFilters((f) => ({ ...f, language: e.target.value }))}
          className="rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs text-slate-200 outline-none"
        >
          <option value="all" className="bg-slate-900">All Languages</option>
          <option value="hinglish" className="bg-slate-900">Hinglish</option>
          <option value="multilingual" className="bg-slate-900">Multilingual</option>
          <option value="hi" className="bg-slate-900">Hindi</option>
          <option value="en" className="bg-slate-900">English</option>
        </select>

        <button
          type="button"
          onClick={() => setFilters((f) => ({ ...f, pinned_only: !f.pinned_only }))}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
            filters.pinned_only
              ? "border-amber-500/50 bg-amber-500/15 text-amber-200"
              : "border-slate-800 bg-slate-950/80 text-slate-300 hover:bg-slate-900"
          }`}
        >
          <Pin className="h-3.5 w-3.5" />
          Pinned
        </button>
      </div>

      {/* Records List */}
      <div className="mt-4 space-y-3">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-400">Loading transcriptions...</div>
        ) : records.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 py-12 text-center">
            <FileText className="mx-auto h-8 w-8 text-slate-600" />
            <p className="mt-2 text-sm font-medium text-slate-300">No transcriptions saved yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Record a live Hindi/English sentence above and click &ldquo;Save to DB&rdquo;, or add a manual note.
            </p>
          </div>
        ) : (
          records.map((item) => {
            const isEditing = editingId === item.id;
            return (
              <article
                key={item.id}
                className={`rounded-2xl border p-4 transition ${
                  item.is_pinned
                    ? "border-amber-500/35 bg-slate-950/80"
                    : "border-slate-800/90 bg-slate-950/60 hover:border-slate-700"
                }`}
              >
                {isEditing ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={editDraft.title}
                        onChange={(e) => setEditDraft((d) => ({ ...d, title: e.target.value }))}
                        className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm font-medium text-white outline-none focus:border-indigo-500"
                        placeholder="Title"
                      />
                      <select
                        value={editDraft.language_mode}
                        onChange={(e) =>
                          setEditDraft((d) => ({ ...d, language_mode: e.target.value }))
                        }
                        className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 outline-none"
                      >
                        <option value="hinglish">Hinglish</option>
                        <option value="multilingual">Multilingual</option>
                        <option value="hi">Hindi</option>
                        <option value="en">English</option>
                      </select>
                    </div>
                    <textarea
                      rows={3}
                      value={editDraft.text}
                      onChange={(e) => setEditDraft((d) => ({ ...d, text: e.target.value }))}
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 p-3 text-sm text-slate-100 outline-none focus:border-indigo-500"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <input
                        type="text"
                        value={editDraft.tags}
                        onChange={(e) => setEditDraft((d) => ({ ...d, tags: e.target.value }))}
                        placeholder="Tags"
                        className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 outline-none"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                        >
                          <X className="h-3.5 w-3.5" />
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => submitEdit(item.id)}
                          className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Save Changes
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-white">{item.title}</h3>
                          <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-medium text-indigo-300">
                            {item.stt_engine}
                          </span>
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                            {item.detected_language}
                          </span>
                        </div>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                          {new Date(item.created_at).toLocaleString()} · {item.word_count} words ·{" "}
                          {item.duration_seconds.toFixed(1)}s
                        </p>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onSpeak(item.text)}
                          title="Speak via TTS"
                          className="rounded-lg p-1.5 text-emerald-300 transition hover:bg-emerald-500/15"
                        >
                          <Volume2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard.writeText(item.text);
                            onNotify("Copied to clipboard!", "success");
                          }}
                          title="Copy text"
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => exportTxt(item)}
                          title="Export .txt"
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
                        >
                          <Download className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdate(item.id, { is_pinned: !item.is_pinned })}
                          title={item.is_pinned ? "Unpin" : "Pin"}
                          className={`rounded-lg p-1.5 transition ${
                            item.is_pinned
                              ? "text-amber-400 hover:bg-amber-500/15"
                              : "text-slate-400 hover:bg-slate-800 hover:text-white"
                          }`}
                        >
                          <Pin className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => startEdit(item)}
                          title="Edit"
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-indigo-300"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        {confirmDeleteId === item.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              onDelete(item.id);
                              setConfirmDeleteId(null);
                            }}
                            className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-500"
                          >
                            Confirm?
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            title="Delete"
                            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="mt-2.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
                      {item.text}
                    </p>

                    {item.tags && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {item.tags
                          .split(",")
                          .map((t) => t.trim())
                          .filter(Boolean)
                          .map((tag) => (
                            <span
                              key={tag}
                              className="rounded-md bg-slate-800/80 px-2 py-0.5 text-[11px] text-slate-400"
                            >
                              #{tag}
                            </span>
                          ))}
                      </div>
                    )}
                  </>
                )}
              </article>
            );
          })
        )}
      </div>

      {/* Create Manual Note Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleCreateSubmit}
            className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-semibold text-white">Create Transcription Entry</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <input
                type="text"
                value={newDraft.title}
                onChange={(e) => setNewDraft((d) => ({ ...d, title: e.target.value }))}
                placeholder="Title (optional)"
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-indigo-500"
              />
              <textarea
                rows={4}
                required
                value={newDraft.text}
                onChange={(e) => setNewDraft((d) => ({ ...d, text: e.target.value }))}
                placeholder="Enter multilingual Hindi / English text..."
                className="w-full rounded-xl border border-slate-800 bg-slate-950 p-3 text-sm text-white outline-none focus:border-indigo-500"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={newDraft.language_mode}
                  onChange={(e) => setNewDraft((d) => ({ ...d, language_mode: e.target.value }))}
                  className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200 outline-none"
                >
                  <option value="hinglish">Hinglish (Mix)</option>
                  <option value="hi">Hindi</option>
                  <option value="en">English</option>
                  <option value="multilingual">Multilingual Auto</option>
                </select>
                <input
                  type="text"
                  value={newDraft.tags}
                  onChange={(e) => setNewDraft((d) => ({ ...d, tags: e.target.value }))}
                  placeholder="Tags (e.g. notes, hindi)"
                  className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200 outline-none"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-xl border border-slate-700 px-4 py-2 text-xs text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                Save Entry
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
