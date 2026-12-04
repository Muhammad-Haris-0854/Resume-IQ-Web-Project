import { api } from "@/lib/api";
import type {
  InterviewCompletedTurn,
  InterviewHistoryItem,
  InterviewScorecard,
  InterviewStartResponse,
  InterviewTelemetry,
  InterviewTurnResponse,
  InterviewType,
} from "@/types";

export const interviewApi = {
  start: (payload: {
    resume_id?: string;
    resume_text?: string;
    target_role: string;
    interview_type: InterviewType;
  }) => api.post<InterviewStartResponse>("/v1/interview/start", payload),

  submitTurn: (payload: {
    target_role: string;
    resume_summary: string;
    question_asked: string;
    transcript: string;
    telemetry: InterviewTelemetry;
    history: InterviewHistoryItem[];
    turn_number: number;
    interview_type: InterviewType;
  }) => api.post<InterviewTurnResponse>("/v1/interview/turn", payload),

  generateScorecard: (payload: {
    target_role: string;
    resume_summary: string;
    turns: InterviewCompletedTurn[];
  }) => api.post<InterviewScorecard>("/v1/interview/scorecard", payload),
};
