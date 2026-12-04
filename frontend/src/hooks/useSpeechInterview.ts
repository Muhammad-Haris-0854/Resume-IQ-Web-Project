import { useCallback, useEffect, useMemo, useRef, useState } from "react";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

const FILLER_REGEX = /\b(um+|uh+|er+|erm+|like|actually|basically|literally|you know|sort of|kind of)\b/gi;

function analyzeSpeechText(text: string, durationSec: number) {
  const cleaned = text.trim();
  const words = cleaned ? cleaned.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const effectiveMinutes = Math.max(durationSec, 3) / 60;
  const wpm = wordCount === 0 ? 0 : Math.min(320, Math.round(wordCount / effectiveMinutes));

  const matches = cleaned.match(FILLER_REGEX) ?? [];
  const uniqueFillers = Array.from(new Set(matches.map((m) => m.toLowerCase())));

  return {
    wordCount,
    wpm,
    fillerCount: matches.length,
    fillerWordsFound: uniqueFillers,
  };
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function useSpeechInterview() {
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const keepListeningRef = useRef(false);
  const startTimeRef = useRef<number | null>(null);
  const lastResultTimeRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);

  const speechSupported = useMemo(() => getSpeechRecognitionCtor() !== null, []);
  const ttsSupported = typeof window !== "undefined" && "speechSynthesis" in window;

  const [isListening, setIsListening] = useState(false);
  const [isAiSpeaking, setIsAiSpeaking] = useState(false);
  const [ttsMuted, setTtsMuted] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);

  const [finalTranscript, setFinalTranscript] = useState("");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [speakingDurationSec, setSpeakingDurationSec] = useState(0);
  const [pauseCount, setPauseCount] = useState(0);

  const combinedTranscript = `${finalTranscript}${interimTranscript ? (finalTranscript ? " " : "") + interimTranscript : ""}`.trim();

  const speechStats = useMemo(
    () => analyzeSpeechText(combinedTranscript, speakingDurationSec),
    [combinedTranscript, speakingDurationSec],
  );

  const stopListening = useCallback(() => {
    keepListeningRef.current = false;
    setIsListening(false);
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
  }, []);

  const startListening = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setMicError("Live speech recognition requires Chrome or Edge. You can type your answer below.");
      return;
    }
    if (keepListeningRef.current) return;

    setMicError(null);
    if (ttsSupported) {
      window.speechSynthesis.cancel();
      setIsAiSpeaking(false);
    }

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = "en-US";

    if (startTimeRef.current === null) {
      startTimeRef.current = Date.now();
    }
    lastResultTimeRef.current = Date.now();

    if (timerRef.current === null) {
      timerRef.current = window.setInterval(() => {
        if (startTimeRef.current !== null) {
          setSpeakingDurationSec((Date.now() - startTimeRef.current) / 1000);
        }
      }, 500);
    }

    rec.onresult = (event) => {
      const now = Date.now();
      if (lastResultTimeRef.current !== null && now - lastResultTimeRef.current > 2000) {
        setPauseCount((p) => p + 1);
      }
      lastResultTimeRef.current = now;

      let newlyFinal = "";
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const piece = res[0]?.transcript ?? "";
        if (res.isFinal) newlyFinal += piece;
        else interim += piece;
      }

      if (newlyFinal.trim()) {
        setFinalTranscript((prev) => `${prev ? prev + " " : ""}${newlyFinal.trim()}`.trim());
      }
      setInterimTranscript(interim.trim());
    };

    rec.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setMicError("Microphone permission denied. Allow mic access or type your response below.");
        stopListening();
      } else if (event.error === "audio-capture") {
        setMicError("No microphone found. Check your audio input or type your answer.");
        stopListening();
      } else if (event.error !== "no-speech" && event.error !== "aborted") {
        setMicError(`Speech recognition notice: ${event.error}.`);
      }
    };

    rec.onend = () => {
      if (keepListeningRef.current) {
        try {
          rec.start();
        } catch {
          keepListeningRef.current = false;
          setIsListening(false);
        }
      } else {
        setIsListening(false);
      }
    };

    try {
      keepListeningRef.current = true;
      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
    } catch {
      keepListeningRef.current = false;
      setIsListening(false);
      setMicError("Could not start microphone recognition. You can type your response instead.");
    }
  }, [stopListening, ttsSupported]);

  const stopSpeaking = useCallback(() => {
    if (!ttsSupported) return;
    window.speechSynthesis.cancel();
    setIsAiSpeaking(false);
  }, [ttsSupported]);

  const speakText = useCallback(
    (text: string): Promise<void> => {
      return new Promise((resolve) => {
        if (!ttsSupported || ttsMuted || !text.trim()) {
          resolve();
          return;
        }
        // Pause mic so TTS output isn't captured as user speech
        stopListening();
        window.speechSynthesis.cancel();

        const utterance = new SpeechSynthesisUtterance(text);
        const voices = window.speechSynthesis.getVoices();
        const preferred =
          voices.find((v) => v.lang.startsWith("en") && /natural|google|microsoft|aria|samantha/i.test(v.name)) ??
          voices.find((v) => v.lang.startsWith("en"));
        if (preferred) utterance.voice = preferred;
        utterance.rate = 1.02;
        utterance.pitch = 1.0;

        utterance.onstart = () => setIsAiSpeaking(true);
        utterance.onend = () => {
          setIsAiSpeaking(false);
          resolve();
        };
        utterance.onerror = () => {
          setIsAiSpeaking(false);
          resolve();
        };
        window.speechSynthesis.speak(utterance);
      });
    },
    [stopListening, ttsMuted, ttsSupported],
  );

  const resetTranscript = useCallback(() => {
    setFinalTranscript("");
    setInterimTranscript("");
    setSpeakingDurationSec(0);
    setPauseCount(0);
    startTimeRef.current = isListening ? Date.now() : null;
    lastResultTimeRef.current = isListening ? Date.now() : null;
  }, [isListening]);

  const setManualTranscript = useCallback((value: string) => {
    setFinalTranscript(value);
    setInterimTranscript("");
  }, []);

  const toggleMute = useCallback(() => {
    setTtsMuted((prev) => {
      const next = !prev;
      if (next && ttsSupported) {
        window.speechSynthesis.cancel();
        setIsAiSpeaking(false);
      }
      return next;
    });
  }, [ttsSupported]);

  useEffect(() => {
    return () => {
      stopListening();
      if (ttsSupported) window.speechSynthesis.cancel();
    };
  }, [stopListening, ttsSupported]);

  return {
    speechSupported,
    ttsSupported,
    isListening,
    isAiSpeaking,
    ttsMuted,
    micError,
    transcript: combinedTranscript,
    speakingDurationSec,
    pauseCount,
    wpm: speechStats.wpm,
    wordCount: speechStats.wordCount,
    fillerCount: speechStats.fillerCount,
    fillerWordsFound: speechStats.fillerWordsFound,
    startListening,
    stopListening,
    speakText,
    stopSpeaking,
    resetTranscript,
    setManualTranscript,
    toggleMute,
  };
}
