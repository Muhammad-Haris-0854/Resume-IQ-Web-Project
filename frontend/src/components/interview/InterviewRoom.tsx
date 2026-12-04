import {
  AlertTriangle,
  Bot,
  Camera,
  CameraOff,
  CheckCircle2,
  Eye,
  Flag,
  Gauge,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Sparkles,
  User,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useRef } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/field";
import type { CameraState, LiveBehavioralMetrics, ModelState } from "@/hooks/useBehavioralTracker";
import { cn } from "@/lib/utils";
import type { InterviewCompletedTurn } from "@/types";

export interface ChatTurnMessage {
  id: string;
  role: "interviewer" | "candidate";
  text: string;
  contentScore?: number;
  confidenceScore?: number;
  behavioralRemark?: string;
  telemetryBadge?: string;
}

interface InterviewRoomProps {
  targetRole: string;
  focusArea: string;
  modelName: string;
  currentQuestion: string;
  messages: ChatTurnMessage[];
  completedTurns: InterviewCompletedTurn[];
  // Webcam / MediaPipe
  videoRef: React.RefObject<HTMLVideoElement>;
  cameraState: CameraState;
  modelState: ModelState;
  cameraError: string | null;
  liveMetrics: LiveBehavioralMetrics;
  onToggleCamera: () => void;
  // Speech
  speechSupported: boolean;
  isListening: boolean;
  isAiSpeaking: boolean;
  ttsMuted: boolean;
  micError: string | null;
  transcript: string;
  speakingDurationSec: number;
  wpm: number;
  pauseCount: number;
  fillerCount: number;
  onToggleMic: () => void;
  onToggleMute: () => void;
  onReplayQuestion: () => void;
  onStopAiVoice: () => void;
  onTranscriptChange: (value: string) => void;
  // Actions
  isSubmittingTurn: boolean;
  isGeneratingScorecard: boolean;
  turnError: string | null;
  onSubmitAnswer: () => void;
  onEndInterview: () => void;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, "0")}`;
}

export function InterviewRoom({
  targetRole,
  focusArea,
  modelName,
  currentQuestion,
  messages,
  completedTurns,
  videoRef,
  cameraState,
  modelState,
  cameraError,
  liveMetrics,
  onToggleCamera,
  speechSupported,
  isListening,
  isAiSpeaking,
  ttsMuted,
  micError,
  transcript,
  speakingDurationSec,
  wpm,
  pauseCount,
  fillerCount,
  onToggleMic,
  onToggleMute,
  onReplayQuestion,
  onStopAiVoice,
  onTranscriptChange,
  isSubmittingTurn,
  isGeneratingScorecard,
  turnError,
  onSubmitAnswer,
  onEndInterview,
}: InterviewRoomProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isSubmittingTurn]);

  const cameraActive = cameraState === "active";

  return (
    <div className="space-y-5">
      {/* Top session status bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#101513]/90 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Badge tone="brand">
            <Sparkles className="h-3 w-3" />
            {targetRole}
          </Badge>
          <Badge tone="neutral">Focus: {focusArea}</Badge>
          <Badge tone="info">Question #{completedTurns.length + 1}</Badge>
          <span className="hidden text-xs text-slate-500 sm:inline">Model: {modelName}</span>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={onToggleMute}
            title={ttsMuted ? "Unmute AI interviewer voice" : "Mute AI interviewer voice"}
          >
            {ttsMuted ? <VolumeX className="h-4 w-4 text-slate-400" /> : <Volume2 className="h-4 w-4 text-emerald-400" />}
            <span className="hidden sm:inline">{ttsMuted ? "Voice Muted" : "AI Voice On"}</span>
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={onEndInterview}
            loading={isGeneratingScorecard}
            disabled={isSubmittingTurn || isGeneratingScorecard}
          >
            <Flag className="h-3.5 w-3.5" />
            {completedTurns.length > 0 ? "End Interview & View Scorecard" : "Exit Interview"}
          </Button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.05fr_1.15fr]">
        {/* LEFT: Webcam + Live Behavioral HUD + Voice Input */}
        <div className="space-y-4">
          <Card className="overflow-hidden p-0">
            <div className="relative aspect-video w-full bg-[#070b09]">
              <video
                ref={videoRef}
                muted
                playsInline
                className={cn(
                  "h-full w-full -scale-x-100 object-cover transition-opacity duration-300",
                  cameraActive ? "opacity-100" : "opacity-0",
                )}
              />

              {!cameraActive && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center">
                  <span className="rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-slate-300">
                    {cameraState === "initializing" ? (
                      <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
                    ) : (
                      <CameraOff className="h-6 w-6 text-slate-400" />
                    )}
                  </span>
                  <p className="text-sm font-medium text-white">
                    {cameraState === "initializing" ? "Starting webcam & MediaPipe..." : "Webcam is off"}
                  </p>
                  <p className="max-w-xs text-xs text-slate-400">
                    Enable your camera for real-time local eye contact, posture, and engagement tracking.
                  </p>
                </div>
              )}

              {/* Subtle Top HUD */}
              <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between gap-2">
                <div className="pointer-events-auto flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/65 px-2.5 py-1 text-[0.7rem] font-medium text-slate-200 backdrop-blur-md">
                    <span
                      className={cn(
                        "h-2 w-2 rounded-full",
                        cameraActive && liveMetrics.faceDetected
                          ? "animate-pulse bg-emerald-400"
                          : cameraActive
                            ? "bg-amber-400"
                            : "bg-slate-500",
                      )}
                    />
                    {cameraActive
                      ? modelState === "loading"
                        ? "Loading FaceLandmarker..."
                        : modelState === "ready"
                          ? "Local MediaPipe Active"
                          : "Camera Active"
                      : "Camera Paused"}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={onToggleCamera}
                  className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/70 px-3 py-1 text-xs font-medium text-white backdrop-blur-md transition hover:border-emerald-400/50 hover:bg-black/85"
                >
                  {cameraActive ? <CameraOff className="h-3.5 w-3.5" /> : <Camera className="h-3.5 w-3.5" />}
                  {cameraActive ? "Turn Off" : "Enable Camera"}
                </button>
              </div>

              {/* Subtle Bottom Behavioral Status Pills */}
              {cameraActive && modelState === "ready" && (
                <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-wrap items-center gap-2">
                  <Badge
                    tone={liveMetrics.eyeContactTone}
                    className="bg-black/75 backdrop-blur-md"
                  >
                    <Eye className="h-3 w-3" />
                    {liveMetrics.eyeContactLabel} ({liveMetrics.eyeContactPct}%)
                  </Badge>
                  <Badge
                    tone={liveMetrics.postureStatus === "Stable" ? "success" : "warning"}
                    className="bg-black/75 backdrop-blur-md"
                  >
                    Posture: {liveMetrics.postureStatus}
                  </Badge>
                  <Badge
                    tone={
                      liveMetrics.engagementLabel === "Confident & Engaged"
                        ? "brand"
                        : liveMetrics.engagementLabel === "Attentive"
                          ? "neutral"
                          : "warning"
                    }
                    className="bg-black/75 backdrop-blur-md"
                  >
                    {liveMetrics.engagementLabel}
                  </Badge>
                </div>
              )}
            </div>

            {/* Speech Telemetry Strip */}
            <div className="grid grid-cols-4 divide-x divide-white/[0.07] border-t border-white/[0.07] bg-[#0b100e] text-center">
              <div className="px-2 py-2.5">
                <p className="text-[0.65rem] font-semibold uppercase tracking-wider text-slate-400">Duration</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-white">{formatClock(speakingDurationSec)}</p>
              </div>
              <div className="px-2 py-2.5">
                <p className="text-[0.65rem] font-semibold uppercase tracking-wider text-slate-400">Pace</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-white">
                  {wpm} <span className="text-[0.65rem] font-normal text-slate-400">WPM</span>
                </p>
              </div>
              <div className="px-2 py-2.5">
                <p className="text-[0.65rem] font-semibold uppercase tracking-wider text-slate-400">Fillers</p>
                <p
                  className={cn(
                    "mt-0.5 font-mono text-sm font-semibold",
                    fillerCount > 3 ? "text-amber-300" : "text-emerald-300",
                  )}
                >
                  {fillerCount}
                </p>
              </div>
              <div className="px-2 py-2.5">
                <p className="text-[0.65rem] font-semibold uppercase tracking-wider text-slate-400">Pauses</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-white">{pauseCount}</p>
              </div>
            </div>
          </Card>

          {cameraError && (
            <Alert tone="warning" title="Camera notice">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{cameraError}</span>
                <Button variant="outline" size="sm" onClick={onToggleCamera}>
                  Retry Camera
                </Button>
              </div>
            </Alert>
          )}

          {micError && (
            <Alert tone="warning" title="Microphone notice">
              {micError}
            </Alert>
          )}

          {!speechSupported && (
            <Alert tone="info" title="Browser voice transcription unavailable">
              Your browser does not support the Web Speech API. Use Chrome or Edge for live voice-to-text, or type your
              answer directly below.
            </Alert>
          )}

          {/* Answer Input & Mic Controls */}
          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-white">Your Answer</span>
                {isListening && (
                  <Badge tone="danger" className="animate-pulse">
                    <Mic className="h-3 w-3" /> Listening live
                  </Badge>
                )}
              </div>
              <Button
                type="button"
                variant={isListening ? "danger" : "secondary"}
                size="sm"
                onClick={onToggleMic}
                disabled={!speechSupported || isSubmittingTurn}
              >
                {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                {isListening ? "Pause Mic" : "Start Speaking"}
              </Button>
            </div>

            <Textarea
              rows={4}
              value={transcript}
              onChange={(e) => onTranscriptChange(e.target.value)}
              placeholder={
                speechSupported
                  ? "Click 'Start Speaking' to transcribe in real time, or type/edit your answer here..."
                  : "Type your answer here..."
              }
              disabled={isSubmittingTurn}
            />

            {turnError && (
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
                <span>{turnError}</span>
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-400">
                Metrics are bundled locally and sent only as lightweight text telemetry.
              </span>
              <Button
                type="button"
                onClick={onSubmitAnswer}
                loading={isSubmittingTurn}
                disabled={transcript.trim().length < 2 || isSubmittingTurn || isGeneratingScorecard}
              >
                <Send className="h-4 w-4" />
                Submit Answer
              </Button>
            </div>
          </Card>
        </div>

        {/* RIGHT: AI Interviewer & Transcript */}
        <div className="flex flex-col gap-4">
          {/* Active Question Card */}
          <Card className="border-emerald-400/25 bg-gradient-to-br from-emerald-500/[0.08] via-[#101513] to-[#101513]">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30">
                  <Bot className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                    Resume IQ Interviewer
                  </p>
                  <p className="text-xs text-slate-400">
                    {isAiSpeaking ? "Speaking aloud..." : "Waiting for your response"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {isAiSpeaking ? (
                  <Button variant="outline" size="sm" onClick={onStopAiVoice}>
                    Stop Voice
                  </Button>
                ) : (
                  <Button variant="ghost" size="sm" onClick={onReplayQuestion} disabled={ttsMuted}>
                    <RotateCcw className="h-3.5 w-3.5" />
                    Speak Question
                  </Button>
                )}
              </div>
            </div>

            <p className="mt-4 text-[0.98rem] leading-relaxed text-white">{currentQuestion}</p>
          </Card>

          {/* Transcript History */}
          <Card className="flex flex-1 flex-col">
            <div className="mb-3 flex items-center justify-between border-b border-white/[0.07] pb-3">
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-slate-300">
                Interview Transcript
              </h2>
              <span className="text-xs text-slate-400">{completedTurns.length} evaluated</span>
            </div>

            <div ref={scrollRef} className="max-h-[430px] flex-1 space-y-3.5 overflow-y-auto pr-1">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={cn(
                    "rounded-2xl border p-3.5 text-sm",
                    msg.role === "interviewer"
                      ? "border-white/[0.08] bg-white/[0.03] text-slate-200"
                      : "ml-4 border-emerald-400/20 bg-emerald-500/[0.06] text-slate-100",
                  )}
                >
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                      {msg.role === "interviewer" ? (
                        <>
                          <Bot className="h-3.5 w-3.5 text-emerald-400" /> AI Interviewer
                        </>
                      ) : (
                        <>
                          <User className="h-3.5 w-3.5 text-sky-400" /> You
                        </>
                      )}
                    </span>

                    {msg.telemetryBadge && (
                      <span className="text-[0.7rem] font-mono text-slate-400">{msg.telemetryBadge}</span>
                    )}
                  </div>

                  <p className="leading-relaxed">{msg.text}</p>

                  {msg.role === "interviewer" &&
                    (msg.contentScore !== undefined || msg.behavioralRemark) && (
                      <div className="mt-3 space-y-2 border-t border-white/[0.07] pt-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          {msg.contentScore !== undefined && (
                            <Badge tone={msg.contentScore >= 7 ? "success" : "warning"}>
                              <CheckCircle2 className="h-3 w-3" />
                              Content {msg.contentScore}/10
                            </Badge>
                          )}
                          {msg.confidenceScore !== undefined && (
                            <Badge tone={msg.confidenceScore >= 7 ? "brand" : "warning"}>
                              <Gauge className="h-3 w-3" />
                              Confidence {msg.confidenceScore}/10
                            </Badge>
                          )}
                        </div>
                        {msg.behavioralRemark && (
                          <p className="text-xs leading-relaxed text-emerald-200/90">
                            <span className="font-semibold text-emerald-300">Coaching tip:</span> {msg.behavioralRemark}
                          </p>
                        )}
                      </div>
                    )}
                </div>
              ))}

              {isSubmittingTurn && (
                <div className="flex items-center gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 text-sm text-slate-300">
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                  Evaluating your answer &amp; behavioral delivery...
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
