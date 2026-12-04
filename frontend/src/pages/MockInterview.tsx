import { useMutation, useQuery } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { useLocation } from "react-router-dom";

import { PageHeader } from "@/components/shared";
import { InterviewRoom, type ChatTurnMessage } from "@/components/interview/InterviewRoom";
import { InterviewScorecardView } from "@/components/interview/InterviewScorecard";
import { InterviewSetup } from "@/components/interview/InterviewSetup";
import { useAuth } from "@/hooks/useAuth";
import { useBehavioralTracker } from "@/hooks/useBehavioralTracker";
import { useSpeechInterview } from "@/hooks/useSpeechInterview";
import { useToast } from "@/hooks/useToast";
import { ApiError } from "@/lib/api";
import { interviewApi } from "@/services/interview";
import { resumesApi } from "@/services/resumes";
import type {
  InterviewCompletedTurn,
  InterviewScorecard,
  InterviewStartResponse,
  InterviewTelemetry,
  InterviewType,
} from "@/types";

interface InterviewPrefillState {
  resumeId?: string;
  targetRole?: string;
}

export function MockInterviewPage() {
  const { me } = useAuth();
  const toast = useToast();
  const location = useLocation();
  const prefill = (location.state as InterviewPrefillState | null) ?? null;

  const [session, setSession] = useState<InterviewStartResponse | null>(null);
  const [currentQuestion, setCurrentQuestion] = useState("");
  const [messages, setMessages] = useState<ChatTurnMessage[]>([]);
  const [completedTurns, setCompletedTurns] = useState<InterviewCompletedTurn[]>([]);
  const [scorecard, setScorecard] = useState<InterviewScorecard | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [turnError, setTurnError] = useState<string | null>(null);

  const resumesQuery = useQuery({
    queryKey: ["resumes", 0],
    queryFn: () => resumesApi.list(50, 0),
  });

  const tracker = useBehavioralTracker();
  const speech = useSpeechInterview();

  const startMutation = useMutation({
    mutationFn: (payload: {
      resume_id?: string;
      resume_text?: string;
      target_role: string;
      interview_type: InterviewType;
    }) => interviewApi.start(payload),
    onSuccess: (data) => {
      setStartError(null);
      setTurnError(null);
      setScorecard(null);
      setCompletedTurns([]);
      setSession(data);
      setCurrentQuestion(data.opening_question);
      setMessages([
        {
          id: `ai-0-${Date.now()}`,
          role: "interviewer",
          text: data.opening_question,
        },
      ]);
      speech.resetTranscript();
      tracker.resetAnswerMetrics();
      void tracker.startCamera();
      void speech.speakText(data.opening_question);
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : "Could not start the mock interview.";
      setStartError(msg);
      toast.push(msg, "error");
    },
  });

  const turnMutation = useMutation({
    mutationFn: async (answerText: string) => {
      if (!session) throw new Error("No active interview session");
      speech.stopListening();
      speech.stopSpeaking();

      const camSummary = tracker.getAnswerSummary();
      const telemetry: InterviewTelemetry = {
        ...camSummary,
        speaking_duration_sec: Number(speech.speakingDurationSec.toFixed(1)),
        wpm: speech.wpm,
        pause_count: speech.pauseCount,
        filler_count: speech.fillerCount,
        filler_words_found: speech.fillerWordsFound,
      };

      const history = messages.slice(-8).map((m) => ({
        role: m.role,
        text: m.text,
      }));

      const res = await interviewApi.submitTurn({
        target_role: session.target_role,
        resume_summary: session.resume_summary,
        question_asked: currentQuestion,
        transcript: answerText,
        telemetry,
        history,
        turn_number: completedTurns.length + 1,
        interview_type: session.interview_type,
      });

      return { res, telemetry, answerText };
    },
    onSuccess: ({ res, telemetry, answerText }) => {
      setTurnError(null);
      const telemetryBadge = telemetry.camera_active
        ? `Eye ${Math.round(telemetry.eye_contact_pct)}% · ${telemetry.wpm} WPM · ${telemetry.filler_count} fillers`
        : `${telemetry.wpm} WPM · ${telemetry.filler_count} fillers`;

      setCompletedTurns((prev) => [
        ...prev,
        {
          question: currentQuestion,
          answer: answerText,
          content_score: res.content_score,
          confidence_score: res.confidence_score,
          behavioral_remark: res.behavioral_remark,
          telemetry,
        },
      ]);

      setMessages((prev) => [
        ...prev,
        {
          id: `cand-${Date.now()}`,
          role: "candidate",
          text: answerText,
          telemetryBadge,
        },
        {
          id: `ai-${Date.now() + 1}`,
          role: "interviewer",
          text: res.spoken_response,
          contentScore: res.content_score,
          confidenceScore: res.confidence_score,
          behavioralRemark: res.behavioral_remark,
        },
      ]);

      setCurrentQuestion(res.spoken_response);
      speech.resetTranscript();
      tracker.resetAnswerMetrics();
      void speech.speakText(res.spoken_response);
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : "Failed to evaluate answer. Please try submitting again.";
      setTurnError(msg);
      toast.push(msg, "error");
    },
  });

  const scorecardMutation = useMutation({
    mutationFn: () => {
      if (!session) throw new Error("No active interview session");
      return interviewApi.generateScorecard({
        target_role: session.target_role,
        resume_summary: session.resume_summary,
        turns: completedTurns,
      });
    },
    onSuccess: (data) => {
      speech.stopListening();
      speech.stopSpeaking();
      tracker.stopCamera();
      setScorecard(data);
      toast.push("Interview scorecard ready", "success");
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : "Could not generate scorecard.";
      toast.push(msg, "error");
    },
  });

  const handleToggleCamera = useCallback(() => {
    if (tracker.cameraState === "active") {
      tracker.stopCamera();
    } else {
      void tracker.startCamera();
    }
  }, [tracker]);

  const handleToggleMic = useCallback(() => {
    if (speech.isListening) {
      speech.stopListening();
    } else {
      speech.startListening();
    }
  }, [speech]);

  const handleSubmitAnswer = useCallback(() => {
    const trimmed = speech.transcript.trim();
    if (trimmed.length < 2) return;
    turnMutation.mutate(trimmed);
  }, [speech.transcript, turnMutation]);

  const handleEndInterview = useCallback(() => {
    if (completedTurns.length === 0) {
      speech.stopListening();
      speech.stopSpeaking();
      tracker.stopCamera();
      setSession(null);
      setMessages([]);
      return;
    }
    scorecardMutation.mutate();
  }, [completedTurns.length, scorecardMutation, speech, tracker]);

  const handleRestart = useCallback(() => {
    speech.stopListening();
    speech.stopSpeaking();
    tracker.stopCamera();
    setSession(null);
    setScorecard(null);
    setCompletedTurns([]);
    setMessages([]);
    setCurrentQuestion("");
    setStartError(null);
    setTurnError(null);
  }, [speech, tracker]);

  return (
    <div>
      <PageHeader
        eyebrow="Free AI Mock Interview"
        title="Mock interview &amp; behavioral coach"
        description="Practice resume-tailored technical and behavioral questions with 100% client-side MediaPipe eye contact, posture, and Web Speech delivery tracking."
      />

      {scorecard && session ? (
        <InterviewScorecardView
          scorecard={scorecard}
          targetRole={session.target_role}
          onRestart={handleRestart}
        />
      ) : session ? (
        <InterviewRoom
          targetRole={session.target_role}
          focusArea={session.focus_area}
          modelName={session.model}
          currentQuestion={currentQuestion}
          messages={messages}
          completedTurns={completedTurns}
          videoRef={tracker.videoRef}
          cameraState={tracker.cameraState}
          modelState={tracker.modelState}
          cameraError={tracker.errorMessage}
          liveMetrics={tracker.liveMetrics}
          onToggleCamera={handleToggleCamera}
          speechSupported={speech.speechSupported}
          isListening={speech.isListening}
          isAiSpeaking={speech.isAiSpeaking}
          ttsMuted={speech.ttsMuted}
          micError={speech.micError}
          transcript={speech.transcript}
          speakingDurationSec={speech.speakingDurationSec}
          wpm={speech.wpm}
          pauseCount={speech.pauseCount}
          fillerCount={speech.fillerCount}
          onToggleMic={handleToggleMic}
          onToggleMute={speech.toggleMute}
          onReplayQuestion={() => void speech.speakText(currentQuestion)}
          onStopAiVoice={speech.stopSpeaking}
          onTranscriptChange={speech.setManualTranscript}
          isSubmittingTurn={turnMutation.isPending}
          isGeneratingScorecard={scorecardMutation.isPending}
          turnError={turnError}
          onSubmitAnswer={handleSubmitAnswer}
          onEndInterview={handleEndInterview}
        />
      ) : (
        <InterviewSetup
          resumes={resumesQuery.data?.items ?? []}
          resumesLoading={resumesQuery.isLoading}
          defaultRole={prefill?.targetRole ?? me?.profile.headline ?? ""}
          defaultResumeId={prefill?.resumeId ?? ""}
          isStarting={startMutation.isPending}
          error={startError}
          onStart={(payload) => startMutation.mutate(payload)}
        />
      )}
    </div>
  );
}
