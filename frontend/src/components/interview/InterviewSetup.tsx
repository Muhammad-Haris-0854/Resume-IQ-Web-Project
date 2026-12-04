import { Brain, Camera, FileText, Mic, Play, ShieldCheck, Sparkles } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/field";
import type { InterviewType, Resume } from "@/types";

interface InterviewSetupProps {
  resumes: Resume[];
  resumesLoading: boolean;
  defaultRole?: string;
  defaultResumeId?: string;
  isStarting: boolean;
  error: string | null;
  onStart: (payload: {
    resume_id?: string;
    resume_text?: string;
    target_role: string;
    interview_type: InterviewType;
  }) => void;
}

export function InterviewSetup({
  resumes,
  resumesLoading,
  defaultRole = "",
  defaultResumeId = "",
  isStarting,
  error,
  onStart,
}: InterviewSetupProps) {
  const readyResumes = resumes.filter((r) => r.status === "extracted");
  const [resumeId, setResumeId] = useState(defaultResumeId || readyResumes[0]?.id || "");
  const [customResumeText, setCustomResumeText] = useState("");
  const [targetRole, setTargetRole] = useState(defaultRole);
  const [interviewType, setInterviewType] = useState<InterviewType>("mixed");

  const hasContext = Boolean(resumeId || customResumeText.trim().length >= 20);
  const canStart = hasContext && targetRole.trim().length >= 2 && !isStarting;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canStart) return;
    onStart({
      resume_id: resumeId || undefined,
      resume_text: customResumeText.trim() || undefined,
      target_role: targetRole.trim(),
      interview_type: interviewType,
    });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Configure your mock interview</CardTitle>
            <p className="mt-1 text-sm text-slate-400">
              Select an analysed resume or paste your background so the interviewer probes your real projects and gaps.
            </p>
          </div>
          <Badge tone="brand">100% Free</Badge>
        </CardHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          {error && (
            <Alert tone="danger" title="Could not start interview">
              {error}
            </Alert>
          )}

          <div>
            <Label htmlFor="interview-resume">Resume from your library</Label>
            <Select
              id="interview-resume"
              value={resumeId}
              onChange={(e) => setResumeId(e.target.value)}
              disabled={resumesLoading}
            >
              <option value="">
                {readyResumes.length > 0 ? "Optional — select an extracted resume" : "No extracted resumes yet"}
              </option>
              {resumes.map((resume) => (
                <option key={resume.id} value={resume.id} disabled={resume.status !== "extracted"}>
                  {resume.title} ({resume.status}
                  {resume.latest_score !== null ? ` · ${resume.latest_score}/100` : ""})
                </option>
              ))}
            </Select>
            {readyResumes.length === 0 && (
              <p className="mt-1.5 text-xs text-slate-400">
                No processed resume found yet.{" "}
                <Link to="/resumes/upload" className="text-emerald-400 hover:underline">
                  Upload one
                </Link>{" "}
                or paste your resume summary below.
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="target-role">Target job role</Label>
              <Input
                id="target-role"
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                placeholder="e.g. Senior React Developer"
                required
              />
            </div>

            <div>
              <Label htmlFor="interview-type">Interview focus</Label>
              <Select
                id="interview-type"
                value={interviewType}
                onChange={(e) => setInterviewType(e.target.value as InterviewType)}
              >
                <option value="mixed">Mixed (Technical + Behavioral)</option>
                <option value="technical">Technical Deep-Dive</option>
                <option value="behavioral">Behavioral & Leadership</option>
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="custom-resume-text">
              {resumeId ? "Extra focus notes or projects (optional)" : "Paste resume text or skills/projects summary"}
            </Label>
            <Textarea
              id="custom-resume-text"
              rows={5}
              value={customResumeText}
              onChange={(e) => setCustomResumeText(e.target.value)}
              placeholder="Paste key skills, recent projects, experience bullets, or weak areas you want to be grilled on..."
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-slate-400">
              Camera and mic permissions are requested on the next screen. Text fallback is always available.
            </p>
            <Button type="submit" size="lg" loading={isStarting} disabled={!canStart}>
              <Play className="h-4 w-4" />
              Start Mock Interview
            </Button>
          </div>
        </form>
      </Card>

      <div className="space-y-4">
        <Card className="border-emerald-400/20 bg-emerald-500/[0.04]">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Zero-Cost Privacy Architecture
            </CardTitle>
          </CardHeader>
          <ul className="space-y-3.5 text-sm text-slate-300">
            <li className="flex items-start gap-3">
              <span className="mt-0.5 rounded-lg bg-white/10 p-2 text-emerald-300">
                <Camera className="h-4 w-4" />
              </span>
              <div>
                <p className="font-semibold text-white">Local MediaPipe Vision</p>
                <p className="text-xs text-slate-400">
                  Eye contact, posture stability, and facial engagement run locally in your browser. Zero video ever
                  leaves your device.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 rounded-lg bg-white/10 p-2 text-emerald-300">
                <Mic className="h-4 w-4" />
              </span>
              <div>
                <p className="font-semibold text-white">Browser Web Speech API</p>
                <p className="text-xs text-slate-400">
                  Free real-time speech transcription, speaking pace (WPM), hesitation pauses, filler word detection, and
                  spoken AI interviewer voice.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 rounded-lg bg-white/10 p-2 text-emerald-300">
                <Brain className="h-4 w-4" />
              </span>
              <div>
                <p className="font-semibold text-white">Resume-Aware Gemini Engine</p>
                <p className="text-xs text-slate-400">
                  Adaptive one-question-at-a-time interviewing tailored to your projects, skills, and identified resume
                  gaps.
                </p>
              </div>
            </li>
          </ul>
        </Card>

        <Card>
          <div className="flex items-start gap-3">
            <span className="rounded-xl bg-white/[0.06] p-2.5 text-slate-200">
              <Sparkles className="h-4 w-4 text-emerald-400" />
            </span>
            <div>
              <p className="text-sm font-semibold text-white">Tips for best results</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Use Chrome or Edge for live Web Speech transcription, sit in front of good lighting, and look toward
                your webcam lens while answering.
              </p>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-xs text-slate-400">
            <FileText className="h-3.5 w-3.5 text-emerald-400" />
            End anytime to generate your complete Readiness &amp; Behavioral Scorecard.
          </div>
        </Card>
      </div>
    </div>
  );
}
