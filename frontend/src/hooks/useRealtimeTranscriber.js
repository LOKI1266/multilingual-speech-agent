import { useCallback, useEffect, useRef, useState } from "react";

function detectScriptBadge(text) {
  const hasHi = /[\u0900-\u097F]/.test(text);
  const hasEn = /[A-Za-z]/.test(text);
  if (hasHi && hasEn) return "hi+en (Hinglish)";
  if (hasHi) return "hi";
  if (hasEn) return "en";
  return "auto";
}

export function useRealtimeTranscriber() {
  const [status, setStatus] = useState("idle"); // idle | connecting | listening | stopping | error
  const [statusMessage, setStatusMessage] = useState("Ready to transcribe");
  const [finalText, setFinalText] = useState("");
  const [interimText, setInterimText] = useState("");
  const [detectedLanguage, setDetectedLanguage] = useState("auto");
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [error, setError] = useState("");

  const wsRef = useRef(null);
  const audioCtxRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const processorRef = useRef(null);
  const analyserRef = useRef(null);
  const speechRecRef = useRef(null);
  const timerRef = useRef(null);
  const startTsRef = useRef(0);

  const cleanupAudio = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {}
      processorRef.current = null;
    }
    if (analyserRef.current) {
      try {
        analyserRef.current.disconnect();
      } catch {}
      analyserRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    setStatus("stopping");
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {}
      speechRecRef.current = null;
      cleanupAudio();
      setStatus("idle");
      setStatusMessage("Stopped");
      return;
    }

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({ action: "stop" }));
      } catch {}
      setTimeout(() => {
        if (wsRef.current) {
          wsRef.current.close();
          wsRef.current = null;
        }
        cleanupAudio();
        setStatus("idle");
        setStatusMessage("Session stopped");
      }, 600);
    } else {
      cleanupAudio();
      setStatus("idle");
      setStatusMessage("Stopped");
    }
  }, [cleanupAudio]);

  const start = useCallback(
    async ({ engine = "faster-whisper", languageMode = "hinglish", geminiKey = "" }) => {
      setError("");
      setInterimText("");
      setStatus("connecting");

      // Option A: Browser Web Speech API fallback
      if (engine === "web-speech") {
        const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRec) {
          setStatus("error");
          setError("Browser Web Speech API is unavailable in this browser. Use Self-Hosted Whisper or Gemini Live.");
          return;
        }
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          const ctx = new AudioContext();
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 128;
          src.connect(analyser);
          audioCtxRef.current = ctx;
          mediaStreamRef.current = stream;
          analyserRef.current = analyser;
        } catch (err) {
          setStatus("error");
          setError(`Microphone access denied: ${err.message}`);
          return;
        }

        const rec = new SpeechRec();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = languageMode === "hi" ? "hi-IN" : languageMode === "en" ? "en-US" : "en-IN";
        speechRecRef.current = rec;

        startTsRef.current = Date.now();
        timerRef.current = setInterval(() => {
          setDurationSeconds(Math.round((Date.now() - startTsRef.current) / 100) / 10);
        }, 200);

        rec.onstart = () => {
          setStatus("listening");
          setStatusMessage("Listening via Browser Speech API...");
        };
        rec.onresult = (event) => {
          let interim = "";
          let addedFinal = "";
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const transcript = event.results[i][0].transcript;
            if (event.results[i].isFinal) {
              addedFinal += `${transcript.trim()} `;
            } else {
              interim += transcript;
            }
          }
          if (addedFinal.trim()) {
            setFinalText((prev) => {
              const combined = `${prev} ${addedFinal.trim()}`.trim();
              setDetectedLanguage(detectScriptBadge(combined));
              return combined;
            });
          }
          setInterimText(interim);
        };
        rec.onerror = (ev) => {
          setError(`Speech recognition error: ${ev.error}`);
        };
        rec.onend = () => {
          if (speechRecRef.current) {
            try {
              rec.start();
            } catch {}
          }
        };
        rec.start();
        return;
      }

      // Option B: WebSocket streaming to FastAPI (Self-Hosted Whisper OR Gemini Live 3.8)
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            sampleRate: 16000,
            echoCancellation: true,
            noiseSuppression: true,
          },
        });
        mediaStreamRef.current = stream;

        const audioCtx = new AudioContext({ sampleRate: 16000 });
        audioCtxRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 128;
        analyserRef.current = analyser;
        source.connect(analyser);

        const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
        const qs = new URLSearchParams({
          engine,
          language_mode: languageMode,
        });
        if (geminiKey.trim()) {
          qs.set("gemini_key", geminiKey.trim());
        }
        const ws = new WebSocket(`${proto}//${window.location.host}/ws/transcribe?${qs.toString()}`);
        ws.binaryType = "arraybuffer";
        wsRef.current = ws;

        ws.onopen = () => {
          setStatusMessage("Initializing transcription engine...");
        };

        ws.onmessage = (event) => {
          let msg;
          try {
            msg = JSON.parse(event.data);
          } catch {
            return;
          }

          if (msg.type === "status") {
            setStatusMessage(msg.message || "Loading...");
          } else if (msg.type === "ready") {
            setStatus("listening");
            setStatusMessage(msg.message || "Listening...");
            startTsRef.current = Date.now();
            timerRef.current = setInterval(() => {
              setDurationSeconds(Math.round((Date.now() - startTsRef.current) / 100) / 10);
            }, 200);

            const processor = audioCtx.createScriptProcessor(4096, 1, 1);
            processorRef.current = processor;
            processor.onaudioprocess = (e) => {
              if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
              const input = e.inputBuffer.getChannelData(0);
              const pcm16 = new Int16Array(input.length);
              for (let i = 0; i < input.length; i++) {
                const s = Math.max(-1, Math.min(1, input[i]));
                pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
              }
              wsRef.current.send(pcm16.buffer);
            };
            source.connect(processor);
            processor.connect(audioCtx.destination);
          } else if (msg.type === "interim") {
            setInterimText(msg.text || "");
            if (msg.language) setDetectedLanguage(msg.language);
          } else if (msg.type === "final") {
            const chunkText = (msg.text || "").trim();
            if (chunkText) {
              setFinalText((prev) => {
                const merged = prev ? `${prev} ${chunkText}` : chunkText;
                setDetectedLanguage(msg.language || detectScriptBadge(merged));
                return merged;
              });
            }
            setInterimText("");
          } else if (msg.type === "error") {
            setError(msg.message || "Transcription error");
            setStatus("error");
            cleanupAudio();
          } else if (msg.type === "stopped") {
            setInterimText("");
          }
        };

        ws.onerror = () => {
          setError("WebSocket connection error. Verify the backend server is running.");
          setStatus("error");
          cleanupAudio();
        };

        ws.onclose = () => {
          cleanupAudio();
          setStatus((prev) => (prev === "error" ? "error" : "idle"));
        };
      } catch (err) {
        cleanupAudio();
        setStatus("error");
        setError(err.message || "Could not access microphone");
      }
    },
    [cleanupAudio]
  );

  const reset = useCallback(() => {
    setFinalText("");
    setInterimText("");
    setDetectedLanguage("auto");
    setDurationSeconds(0);
    setError("");
  }, []);

  useEffect(() => {
    return () => {
      if (wsRef.current) wsRef.current.close();
      if (speechRecRef.current) {
        try {
          speechRecRef.current.stop();
        } catch {}
      }
      cleanupAudio();
    };
  }, [cleanupAudio]);

  return {
    status,
    statusMessage,
    finalText,
    setFinalText,
    interimText,
    detectedLanguage,
    setDetectedLanguage,
    durationSeconds,
    error,
    analyserRef,
    start,
    stop,
    reset,
  };
}
