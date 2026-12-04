import { CheckCircle2, Eye, Gauge, MessageSquareQuote, Mic, Printer, RotateCcw, Sparkles, TrendingUp } from "lucide-react";

import { ScoreRing, StatCard } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import type { InterviewScorecard } from "@/types";

interface InterviewScorecardProps {
  scorecard: InterviewScorecard;
  targetRole: string;
  onRestart: () => void;
}

export function InterviewScorecardView({ scorecard, targetRole, onRestart }: InterviewScorecardProps) {
  const { telemetry_summary: tel } = scorecard;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/20 bg-emerald-500/[0.05] px-5 py-4">
        <div>
          <p className="label text-emerald-300">Final Interview Scorecard</p>
          <h2 className="mt-1 font-display text-xl font-bold text-white">{targetRole}</h2>
          <p className="mt-1 text-sm text-slate-300">{scorecard.executive_summary}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            Print Scorecard
          </Button>
          <Button size="sm" onClick={onRestart}>
            <RotateCcw className="h-4 w-4" />
            New Interview
          </Button>
        </div>
      </div>

      {/* Top 3 Readiness & Pillar Rings */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="flex items-center gap-4">
          <ScoreRing score={scorecard.overall_readiness_score} size={108} label="Readiness" />
          <div>
            <p className="label">Overall Readiness</p>
            <p className="mt-1 text-sm font-semibold text-white">Combined Interview Score</p>
            <p className="mt-1 text-xs text-slate-400">Weighted blend of technical depth (65%) and delivery (35%).</p>
          </div>
        </Card>

        <Card className="flex items-center gap-4">
          <ScoreRing score={scorecard.technical_content_score} size={108} label="Content" />
          <div>
            <p className="label">Technical &amp; Content</p>
            <p className="mt-1 text-sm font-semibold text-white">Answer Depth &amp; Fit</p>
            <p className="mt-1 text-xs text-slate-400">Evaluated against your resume projects, skills, and role.</p>
          </div>
        </Card>

        <Card className="flex items-center gap-4">
          <ScoreRing score={scorecard.body_language_confidence_score} size={108} label="Delivery" />
          <div>
            <p className="label">Body Language &amp; Voice</p>
            <p className="mt-1 text-sm font-semibold text-white">Presence &amp; Fluency</p>
            <p className="mt-1 text-xs text-slate-400">Aggregated from MediaPipe vision and local speech telemetry.</p>
          </div>
        </Card>
      </div>

      {/* Telemetry Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Avg Eye Contact"
          value={tel.camera_used ? `${tel.avg_eye_contact_pct}%` : "N/A"}
          hint={tel.camera_used ? "Target: 70%+ at lens" : "Webcam disabled"}
          icon={<Eye className="h-4 w-4" />}
          tone={tel.avg_eye_contact_pct >= 70 ? "success" : "warning"}
        />
        <StatCard
          label="Posture &amp; Stability"
          value={tel.camera_used ? `${tel.avg_posture_score}/100` : "N/A"}
          hint={tel.camera_used ? `Engagement: ${tel.avg_engagement_score}/100` : "Webcam disabled"}
          icon={<Gauge className="h-4 w-4" />}
          tone="brand"
        />
        <StatCard
          label="Speaking Pace"
          value={tel.avg_wpm > 0 ? `${tel.avg_wpm} WPM` : "Text"}
          hint="Ideal range: 120–155 WPM"
          icon={<Mic className="h-4 w-4" />}
        />
        <StatCard
          label="Filler Words"
          value={tel.total_filler_words}
          hint={`${tel.total_pauses} hesitation pause(s) · ${tel.total_speaking_seconds}s`}
          icon={<TrendingUp className="h-4 w-4" />}
          tone={tel.total_filler_words <= 4 ? "success" : "warning"}
        />
      </div>

      {/* Strengths & Improvements */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              Top Strengths
            </CardTitle>
          </CardHeader>
          <ul className="space-y-2.5 text-sm text-slate-300">
            {scorecard.top_strengths.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4 text-amber-400" />
              Priority Improvements
            </CardTitle>
          </CardHeader>
          <ul className="space-y-2.5 text-sm text-slate-300">
            {scorecard.priority_improvements.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {/* Question-by-Question Breakdown */}
      <div className="space-y-4">
        <h3 className="font-display text-lg font-bold text-white">Question-by-Question Breakdown</h3>
        {scorecard.question_breakdowns.map((item, idx) => (
          <Card key={`${idx}-${item.question.slice(0, 24)}`} className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="label text-emerald-300">Question {idx + 1}</p>
                <p className="mt-1 text-base font-semibold text-white">{item.question}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Badge tone={item.content_score >= 7 ? "success" : "warning"}>
                  Content {item.content_score}/10
                </Badge>
                <Badge tone={item.confidence_score >= 7 ? "brand" : "warning"}>
                  Confidence {item.confidence_score}/10
                </Badge>
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Your Answer</p>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-200">{item.candidate_answer}</p>
            </div>

            <p className="text-sm leading-relaxed text-slate-300">
              <span className="font-semibold text-white">Interviewer Feedback: </span>
              {item.feedback}
            </p>

            <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/[0.06] p-4">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                <MessageSquareQuote className="h-3.5 w-3.5" />
                Stronger Sample Answer (Tailored to Your Resume)
              </p>
              <p className="mt-2 text-sm leading-relaxed text-emerald-50">{item.stronger_sample_answer}</p>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
