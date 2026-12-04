import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, Briefcase, Check, ExternalLink, GitCompare, MapPin, Pencil, RefreshCw, Sparkles, Video, X } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { EmptyState, ErrorState, Loading, PageHeader, ScoreRing, SkillPill } from "@/components/shared";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Tabs } from "@/components/ui/tabs";
import { Label, Select, Textarea } from "@/components/ui/field";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/useToast";
import { ApiError } from "@/lib/api";
import { formatDateTime, scoreTone, scoreToneClass } from "@/lib/utils";
import { analysesApi } from "@/services/analyses";

const severityTone = { high: "danger", medium: "warning", low: "neutral" } as const;

export function AnalysisPage() {
  const { analysisId } = useParams<{ analysisId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { me } = useAuth();
  const [tab, setTab] = useState("issues");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [compareId, setCompareId] = useState("");

  const analysisQuery = useQuery({
    queryKey: ["analysis", analysisId],
    queryFn: () => analysesApi.get(analysisId!),
    enabled: Boolean(analysisId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "queued" || status === "running" ? 2500 : false;
    },
  });

  const issueMutation = useMutation({
    mutationFn: ({ issueId, status, userEdit }: { issueId: string; status: "accepted" | "rejected" | "edited"; userEdit?: string }) =>
      analysesApi.updateIssue(analysisId!, issueId, status, userEdit),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["analysis", analysisId] });
      setEditing(null);
      toast.push("Suggestion updated", "success");
    },
    onError: (error) => toast.push(error instanceof ApiError ? error.message : "Could not update", "error"),
  });

  const rerunMutation = useMutation({
    mutationFn: () => analysesApi.rerun(analysisId!),
    onSuccess: async (analysis) => {
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      await queryClient.invalidateQueries({ queryKey: ["analyses"] });
      toast.push("New analysis queued", "success");
      navigate(`/analyses/${analysis.id}`);
    },
    onError: (error) => toast.push(error instanceof ApiError ? error.message : "Could not rerun", "error"),
  });

  const canCompare = Boolean(me?.entitlements.features.version_compare);
  const listQuery = useQuery({
    queryKey: ["analyses", 0],
    queryFn: () => analysesApi.list(20, 0),
    enabled: canCompare,
  });

  const compareQuery = useQuery({
    queryKey: ["analysis-compare", analysisId, compareId],
    queryFn: () => analysesApi.compare(compareId, analysisId!),
    enabled: canCompare && Boolean(analysisId) && Boolean(compareId) && compareId !== analysisId,
  });

  const jobPostsQuery = useQuery({
    queryKey: ["analysis-job-posts", analysisId],
    queryFn: () => analysesApi.jobPosts(analysisId!, 6),
    enabled: Boolean(analysisId) && analysisQuery.data?.status === "ready",
    staleTime: 5 * 60 * 1000,
  });

  if (analysisQuery.isLoading) return <Loading label="Loading report" />;
  if (analysisQuery.isError) {
    return <ErrorState error={analysisQuery.error as Error} onRetry={() => void analysisQuery.refetch()} />;
  }

  const analysis = analysisQuery.data;
  if (!analysis) return null;

  if (analysis.status === "queued" || analysis.status === "running") {
    return (
      <div className="mx-auto max-w-xl py-16 text-center">
        <div className="surface p-8">
          <RefreshCw className="mx-auto h-6 w-6 animate-spin text-brand-600" />
          <h1 className="mt-4 text-xl font-semibold">Analysing your resume</h1>
          <p className="mt-2 text-sm text-slate-600">
            Extracting evidence, matching the domain taxonomy and computing your scores. This page refreshes itself.
          </p>
          <Progress value={45} className="mt-6" />
        </div>
      </div>
    );
  }

  if (analysis.status === "failed") {
    return (
      <div className="mx-auto max-w-xl py-16">
        <Alert tone="danger" title="Analysis failed">
          {analysis.error_message ?? "The analysis could not be completed."}
        </Alert>
        <Button className="mt-4" onClick={() => rerunMutation.mutate()} loading={rerunMutation.isPending}>
          Try again
        </Button>
      </div>
    );
  }

  const tone = scoreTone(analysis.overall_score ?? 0);
  const palette = scoreToneClass[tone];
  const openIssues = analysis.issues.filter((issue) => issue.status === "open");
  const accepted = analysis.issues.filter((issue) => issue.status === "accepted" || issue.status === "edited");

  const relatedJobs = jobPostsQuery.data?.items ?? [];
  const searchLinks = jobPostsQuery.data?.search_links ?? [];

  const renderRelatedJobsCard = () => (
    <Card id="related-jobs">
      <CardHeader className="flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <Briefcase className="h-4 w-4 text-emerald-400" />
          <CardTitle>Related job posts</CardTitle>
          {jobPostsQuery.data?.query && (
            <Badge tone="neutral">{jobPostsQuery.data.query}</Badge>
          )}
        </div>
        {relatedJobs.length > 0 && (
          <Badge tone="brand">{relatedJobs.length} matched</Badge>
        )}
      </CardHeader>

      {jobPostsQuery.isLoading ? (
        <Loading label="Finding job posts matching your resume" />
      ) : jobPostsQuery.isError ? (
        <ErrorState error={jobPostsQuery.error as Error} onRetry={() => void jobPostsQuery.refetch()} />
      ) : (
        <div className="space-y-4">
          {relatedJobs.length > 0 ? (
            <div className="grid gap-3 md:grid-cols-2">
              {relatedJobs.map((job) => (
                <div
                  key={job.id}
                  className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#0b100e] p-4 transition hover:border-emerald-400/35"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-white">{job.title}</h3>
                        <p className="mt-0.5 text-xs font-medium text-slate-300">{job.company}</p>
                      </div>
                      <Badge tone={job.match_score >= 60 ? "success" : "brand"}>
                        {job.match_score}% match
                      </Badge>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3 text-emerald-400" />
                        {job.location}
                      </span>
                      {job.job_type && <span>· {job.job_type}</span>}
                      {job.salary && <span>· {job.salary}</span>}
                      <Badge tone="neutral">{job.source}</Badge>
                    </div>
                    {job.snippet && (
                      <p className="mt-2.5 line-clamp-3 text-xs leading-relaxed text-slate-300">
                        {job.snippet}
                      </p>
                    )}
                    {job.matched_skills.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1">
                        {job.matched_skills.slice(0, 5).map((skill) => (
                          <SkillPill key={skill} name={skill} status="found" />
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/[0.07] pt-3">
                    <a
                      href={job.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-[#070b09] transition hover:bg-emerald-50"
                    >
                      View & apply
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        navigate("/job-match", {
                          state: {
                            resumeVersionId: analysis.resume_version_id,
                            title: job.title,
                            company: job.company,
                            rawText: job.description || job.snippet,
                          },
                        })
                      }
                    >
                      Tailor in Job Match
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-400">
              No live remote postings matched closely right now. Use the tailored search links below to browse open roles matching your skills.
            </p>
          )}

          {searchLinks.length > 0 && (
            <div className="rounded-xl border border-white/[0.07] bg-[#080d0b] px-4 py-3">
              <p className="text-xs font-medium text-slate-300">
                Search open positions for “{searchLinks[0].query}”
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {searchLinks.map((link) => (
                  <a
                    key={link.platform}
                    href={link.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.03] px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:border-emerald-400/40 hover:text-white"
                  >
                    {link.platform}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );

  return (
    <div>
      <div className="mb-4">
        <Link to="/dashboard" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-400 hover:text-white">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to dashboard
        </Link>
      </div>

      <PageHeader
        eyebrow="Analysis report"
        title={`${analysis.overall_score}/100 overall`}
        description={`Generated ${formatDateTime(analysis.completed_at ?? analysis.created_at)}${analysis.ai_model ? ` · reviewed by ${analysis.ai_model}` : ""}`}
        actions={
          <>
            <Button variant="outline" onClick={() => rerunMutation.mutate()} loading={rerunMutation.isPending}>
              <RefreshCw className="h-4 w-4" /> Re-analyse
            </Button>
            <Button
              variant="secondary"
              onClick={() => navigate("/interview", { state: { resumeId: analysis.resume_id } })}
            >
              <Video className="h-4 w-4" /> Mock interview
            </Button>
            <Link to={`/builder?importVersionId=${analysis.resume_version_id}`}>
              <Button><Sparkles className="h-4 w-4" /> Build improved resume</Button>
            </Link>
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
        <div className="space-y-4">
          <Card className="text-center">
            <div className="flex justify-center">
              <ScoreRing score={analysis.overall_score ?? 0} size={148} />
            </div>
            <p className={`mt-3 text-sm font-semibold capitalize ${palette.text}`}>{tone.replace("-", " ")}</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">{analysis.summary}</p>
          </Card>

          <Card>
            <CardHeader><CardTitle>Score breakdown</CardTitle></CardHeader>
            <div className="space-y-3">
              {analysis.scores.map((score) => (
                <div key={score.key}>
                  <div className="flex items-center justify-between text-xs font-medium text-slate-300">
                    <span>{score.label}</span>
                    <span className="font-mono text-white">{score.score} · {score.weight}%</span>
                  </div>
                  <Progress
                    value={score.score}
                    className="mt-1"
                    tone={score.score >= 85 ? "success" : score.score >= 60 ? "brand" : score.score >= 40 ? "warning" : "danger"}
                  />
                  <p className="mt-1 text-[0.7rem] leading-relaxed text-slate-400">{score.explanation}</p>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader><CardTitle>At a glance</CardTitle></CardHeader>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-slate-400">Skills detected</dt><dd className="font-mono font-medium text-white">{analysis.detected_skills.length}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-400">Missing keywords</dt><dd className="font-mono font-medium text-white">{analysis.missing_keywords.length}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-400">Open issues</dt><dd className="font-mono font-medium text-white">{openIssues.length}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-400">Accepted</dt><dd className="font-mono font-medium text-white">{accepted.length}</dd></div>
            </dl>
          </Card>
        </div>

        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Card>
              <CardHeader><CardTitle className="text-emerald-400">Strengths</CardTitle></CardHeader>
              <ul className="space-y-2 text-sm text-slate-300">
                {analysis.strengths.length ? analysis.strengths.map((item) => (
                  <li key={item} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />{item}</li>
                )) : <li className="text-slate-400">No standout strengths detected yet.</li>}
              </ul>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-rose-400">Needs work</CardTitle></CardHeader>
              <ul className="space-y-2 text-sm text-slate-300">
                {analysis.weaknesses.length ? analysis.weaknesses.map((item) => (
                  <li key={item} className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />{item}</li>
                )) : <li className="text-slate-400">Nothing major flagged.</li>}
              </ul>
            </Card>
          </div>

          <Tabs
            value={tab}
            onChange={setTab}
            items={[
              { id: "issues", label: "Recommendations", count: analysis.issues.length },
              { id: "skills", label: "Skills", count: analysis.skill_breakdown.length },
              { id: "keywords", label: "Missing keywords", count: analysis.missing_keywords.length },
              { id: "jobs", label: "Related jobs", count: relatedJobs.length },
              ...(canCompare ? [{ id: "compare", label: "Compare" }] : []),
            ]}
          />

          {tab === "issues" && (
            <div className="space-y-3">
              {analysis.issues.length === 0 && (
                <EmptyState title="No issues found" description="This resume passed every check for the selected domain." />
              )}
              {analysis.issues.map((issue) => (
                <Card key={issue.id} className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge tone={severityTone[issue.severity]}>{issue.severity}</Badge>
                        <Badge tone="neutral">{issue.category}</Badge>
                        {issue.status !== "open" && <Badge tone="success">{issue.status}</Badge>}
                      </div>
                      <h4 className="mt-2 text-sm font-semibold text-white">{issue.title}</h4>
                      {issue.detail && <p className="mt-1 text-sm leading-relaxed text-slate-300">{issue.detail}</p>}
                    </div>
                    {issue.status === "open" && (
                      <div className="flex gap-1">
                        <Button size="icon" variant="ghost" aria-label="Accept suggestion" onClick={() => issueMutation.mutate({ issueId: issue.id, status: "accepted" })}>
                          <Check className="h-4 w-4 text-emerald-400" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Edit suggestion"
                          onClick={() => {
                            setEditing(issue.id);
                            setDraft(issue.user_edit ?? issue.suggestion ?? "");
                          }}
                        >
                          <Pencil className="h-4 w-4 text-slate-400" />
                        </Button>
                        <Button size="icon" variant="ghost" aria-label="Reject suggestion" onClick={() => issueMutation.mutate({ issueId: issue.id, status: "rejected" })}>
                          <X className="h-4 w-4 text-rose-400" />
                        </Button>
                      </div>
                    )}
                  </div>

                  {issue.evidence && (
                    <div className="mt-3 rounded-xl border border-white/[0.07] bg-[#0a0f0d] p-3">
                      <p className="text-[0.7rem] font-semibold uppercase tracking-wide text-slate-400">In your resume</p>
                      <p className="mt-1 text-sm italic text-slate-200">“{issue.evidence}”</p>
                    </div>
                  )}
                  {issue.suggestion && (
                    <div className="mt-2 rounded-xl border border-emerald-400/20 bg-emerald-500/10 p-3">
                      <p className="text-[0.7rem] font-semibold uppercase tracking-wide text-emerald-300">Suggested</p>
                      <p className="mt-1 text-sm text-emerald-100">{issue.user_edit ?? issue.suggestion}</p>
                    </div>
                  )}

                  {editing === issue.id && (
                    <div className="mt-3">
                      <Textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows={3} />
                      <div className="mt-2 flex gap-2">
                        <Button
                          size="sm"
                          loading={issueMutation.isPending}
                          onClick={() => issueMutation.mutate({ issueId: issue.id, status: "edited", userEdit: draft })}
                        >
                          Save edit
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                      </div>
                    </div>
                  )}
                </Card>
              ))}
            </div>
          )}

          {tab === "skills" && (
            <Card>
              <CardHeader><CardTitle>Skill evidence</CardTitle></CardHeader>
              <div className="space-y-3">
                {(["required", "preferred", "optional"] as const).map((level) => {
                  const items = analysis.skill_breakdown.filter((skill) => skill.requirement === level);
                  if (!items.length) return null;
                  return (
                    <div key={level}>
                      <p className="label">{level}</p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {items.map((skill) => (
                          <SkillPill key={skill.skill} name={skill.skill} status={skill.status} />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="mt-4 text-xs text-slate-400">
                Green means the resume shows evidence. Amber means it is only listed. Red means it is absent.
              </p>
            </Card>
          )}

          {tab === "keywords" && (
            <Card>
              <CardHeader><CardTitle>Missing keywords</CardTitle></CardHeader>
              {analysis.missing_keywords.length ? (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {analysis.missing_keywords.map((keyword) => (
                      <SkillPill key={keyword} name={keyword} status="missing" />
                    ))}
                  </div>
                  <p className="mt-4 text-xs leading-relaxed text-slate-400">
                    Add only the ones you genuinely have, with one line of evidence each. Listing a skill you cannot
                    discuss is worse than omitting it.
                  </p>
                </>
              ) : (
                <p className="text-sm text-slate-300">Every tracked keyword for this domain is evidenced.</p>
              )}
            </Card>
          )}

          {tab === "jobs" && renderRelatedJobsCard()}

          {tab === "compare" && canCompare && (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <GitCompare className="h-4 w-4 text-emerald-400" />
                  <CardTitle>Compare against an earlier report</CardTitle>
                </div>
              </CardHeader>
              <div className="max-w-md">
                <Label htmlFor="compareSelect">Baseline report</Label>
                <Select
                  id="compareSelect"
                  value={compareId}
                  onChange={(e) => setCompareId(e.target.value)}
                >
                  <option value="">Select a completed report</option>
                  {(listQuery.data?.items ?? [])
                    .filter((item) => item.id !== analysis.id && item.status === "ready")
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.overall_score ?? 0}/100 · {formatDateTime(item.created_at)}
                      </option>
                    ))}
                </Select>
              </div>
              {compareQuery.isLoading && <Loading label="Computing deltas" />}
              {compareQuery.isError && <ErrorState error={compareQuery.error as Error} />}
              {compareQuery.data && (
                <div className="mt-4 space-y-3">
                  <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#0a0f0d] px-4 py-3">
                    <span className="text-sm font-semibold text-white">Overall change</span>
                    <Badge
                      tone={
                        compareQuery.data.overall_delta > 0
                          ? "success"
                          : compareQuery.data.overall_delta < 0
                            ? "danger"
                            : "neutral"
                      }
                    >
                      {compareQuery.data.overall_delta > 0 ? "+" : ""}
                      {compareQuery.data.overall_delta} pts
                    </Badge>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {Object.entries(compareQuery.data.deltas).map(([key, delta]) => (
                      <div
                        key={key}
                        className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#0a0f0d] px-3 py-2 text-sm"
                      >
                        <span className="capitalize text-slate-300">{key.replace(/_/g, " ")}</span>
                        <span
                          className={
                            delta > 0
                              ? "font-mono font-semibold text-emerald-400"
                              : delta < 0
                                ? "font-mono font-semibold text-rose-400"
                                : "font-mono text-slate-400"
                          }
                        >
                          {delta > 0 ? "+" : ""}
                          {delta}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          )}

          {me?.entitlements.features.version_compare && (
            <p className="text-xs text-slate-400">
              Tip: re-analyse after editing and open both reports to compare dimension deltas.
            </p>
          )}
        </div>
      </div>

      {tab !== "jobs" && (
        <div className="mt-6">
          {renderRelatedJobsCard()}
        </div>
      )}
    </div>
  );
}
