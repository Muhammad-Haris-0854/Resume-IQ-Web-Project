import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Download,
  Eye,
  FilePlus2,
  FileText,
  Play,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { EmptyState, ErrorState, Loading, PageHeader } from "@/components/shared";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/field";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/useToast";
import { ApiError } from "@/lib/api";
import { cn, formatBytes, formatDateTime } from "@/lib/utils";
import { analysesApi } from "@/services/analyses";
import { catalogApi } from "@/services/catalog";
import { resumesApi } from "@/services/resumes";

const statusTone = {
  extracted: "success",
  uploaded: "info",
  extracting: "info",
  failed: "danger",
  archived: "neutral",
} as const;

export function ResumesPage() {
  const { me } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get("id");
  const versionInputRef = useRef<HTMLInputElement>(null);

  const [editTitle, setEditTitle] = useState("");
  const [editDomainId, setEditDomainId] = useState("");
  const [analysisDomainId, setAnalysisDomainId] = useState("");
  const [showPreview, setShowPreview] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const resumesQuery = useQuery({
    queryKey: ["resumes", 0],
    queryFn: () => resumesApi.list(50, 0),
  });
  const domainsQuery = useQuery({
    queryKey: ["domains"],
    queryFn: catalogApi.domains,
  });

  const activeId = selectedId ?? resumesQuery.data?.items[0]?.id ?? null;

  const detailQuery = useQuery({
    queryKey: ["resume", activeId],
    queryFn: () => resumesApi.get(activeId!),
    enabled: Boolean(activeId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "uploaded" || status === "extracting" ? 2000 : false;
    },
  });

  const previewQuery = useQuery({
    queryKey: ["resume-preview", activeId],
    queryFn: () => resumesApi.preview(activeId!),
    enabled: Boolean(activeId) && showPreview && detailQuery.data?.status === "extracted",
  });

  useEffect(() => {
    if (detailQuery.data) {
      setEditTitle(detailQuery.data.title);
      setEditDomainId(detailQuery.data.career_domain_id ?? "");
      setAnalysisDomainId(
        detailQuery.data.career_domain_id ??
          me?.profile.career_domain_id ??
          domainsQuery.data?.[0]?.id ??
          "",
      );
    }
  }, [detailQuery.data, me?.profile.career_domain_id, domainsQuery.data]);

  const updateMutation = useMutation({
    mutationFn: () =>
      resumesApi.update(activeId!, {
        title: editTitle.trim() || undefined,
        career_domain_id: editDomainId || null,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["resumes"] });
      await queryClient.invalidateQueries({ queryKey: ["resume", activeId] });
      toast.push("Resume details updated", "success");
    },
    onError: (err) => toast.push(err instanceof ApiError ? err.message : "Could not update resume", "error"),
  });

  const addVersionMutation = useMutation({
    mutationFn: (file: File) => resumesApi.addVersion(activeId!, file),
    onSuccess: async () => {
      setShowPreview(false);
      await queryClient.invalidateQueries({ queryKey: ["resumes"] });
      await queryClient.invalidateQueries({ queryKey: ["resume", activeId] });
      toast.push("New version uploaded. Extracting text…", "success");
    },
    onError: (err) => toast.push(err instanceof ApiError ? err.message : "Could not upload version", "error"),
  });

  const reprocessMutation = useMutation({
    mutationFn: () => resumesApi.reprocess(activeId!),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["resume", activeId] });
      toast.push("Re-extraction queued", "success");
    },
    onError: (err) => toast.push(err instanceof ApiError ? err.message : "Could not reprocess", "error"),
  });

  const analyseMutation = useMutation({
    mutationFn: () =>
      analysesApi.create({
        resume_version_id: detailQuery.data!.current_version_id!,
        career_domain_id: analysisDomainId,
      }),
    onSuccess: async (analysis) => {
      await queryClient.invalidateQueries({ queryKey: ["analyses"] });
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      toast.push("Analysis queued", "success");
      navigate(`/analyses/${analysis.id}`);
    },
    onError: (err) => toast.push(err instanceof ApiError ? err.message : "Could not start analysis", "error"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => resumesApi.remove(id),
    onSuccess: async (_data, deletedId) => {
      setConfirmDeleteId(null);
      if (selectedId === deletedId) setSearchParams({});
      await queryClient.invalidateQueries({ queryKey: ["resumes"] });
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      toast.push("Resume deleted", "success");
    },
    onError: (err) => toast.push(err instanceof ApiError ? err.message : "Could not delete resume", "error"),
  });

  const handleDownload = async () => {
    if (!activeId) return;
    try {
      const { url } = await resumesApi.downloadUrl(activeId);
      window.open(url, "_blank", "noopener");
    } catch (err) {
      toast.push(err instanceof ApiError ? err.message : "Could not create download link", "error");
    }
  };

  const items = resumesQuery.data?.items ?? [];
  const detail = detailQuery.data;

  return (
    <div>
      <PageHeader
        eyebrow="Library"
        title="Your resumes"
        description="Inspect extracted text, upload new versions, re-analyse against another domain, or delete files."
        actions={
          <Link to="/resumes/upload">
            <Button>
              <Upload className="h-4 w-4" /> Upload new resume
            </Button>
          </Link>
        }
      />

      {resumesQuery.isLoading && <Loading label="Loading resumes" />}
      {resumesQuery.isError && (
        <ErrorState error={resumesQuery.error as Error} onRetry={() => void resumesQuery.refetch()} />
      )}

      {!resumesQuery.isLoading && items.length === 0 && (
        <EmptyState
          icon={<FileText className="h-5 w-5" />}
          title="No resumes uploaded yet"
          description="Upload a PDF or DOCX resume to extract its sections and run your first analysis."
          action={
            <Link to="/resumes/upload">
              <Button>
                <FilePlus2 className="h-4 w-4" /> Upload resume
              </Button>
            </Link>
          }
        />
      )}

      {items.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-[0.9fr_1.3fr]">
          <Card className="h-fit">
            <CardHeader>
              <CardTitle>Resumes ({resumesQuery.data?.total ?? items.length})</CardTitle>
              <span className="text-xs text-slate-500">
                {me?.entitlements.max_resumes && me.entitlements.max_resumes >= 10000
                  ? "Unlimited storage"
                  : `Max ${me?.entitlements.max_resumes ?? "—"}`}
              </span>
            </CardHeader>
            <ul className="divide-y divide-line">
              {items.map((resume) => {
                const isSelected = resume.id === activeId;
                return (
                  <li key={resume.id} className="py-2 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      onClick={() => {
                        setShowPreview(false);
                        setConfirmDeleteId(null);
                        setSearchParams({ id: resume.id });
                      }}
                      className={cn(
                        "flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors",
                        isSelected
                          ? "bg-emerald-500/15 ring-1 ring-emerald-400/35"
                          : "hover:bg-white/[0.04]",
                      )}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">{resume.title}</p>
                        <p className="text-xs text-slate-500">{formatDateTime(resume.created_at)}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {resume.latest_score !== null && (
                          <Badge tone="brand">{resume.latest_score}</Badge>
                        )}
                        <Badge tone={statusTone[resume.status] ?? "neutral"}>{resume.status}</Badge>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>

          <div className="space-y-4">
            {detailQuery.isLoading && <Loading label="Loading resume details" />}
            {detailQuery.isError && (
              <ErrorState error={detailQuery.error as Error} onRetry={() => void detailQuery.refetch()} />
            )}

            {detail && (
              <>
                <Card>
                  <CardHeader>
                    <div>
                      <div className="flex items-center gap-2">
                        <CardTitle>{detail.title}</CardTitle>
                        <Badge tone={statusTone[detail.status] ?? "neutral"}>{detail.status}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {detail.versions.length} version{detail.versions.length === 1 ? "" : "s"} · created{" "}
                        {formatDateTime(detail.created_at)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => void handleDownload()}>
                        <Download className="h-3.5 w-3.5" /> Download
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => versionInputRef.current?.click()}
                        loading={addVersionMutation.isPending}
                      >
                        <Upload className="h-3.5 w-3.5" /> New version
                      </Button>
                      <input
                        ref={versionInputRef}
                        type="file"
                        accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                        className="hidden"
                        onChange={(event) => {
                          const picked = event.target.files?.[0];
                          if (picked) addVersionMutation.mutate(picked);
                          event.target.value = "";
                        }}
                      />
                    </div>
                  </CardHeader>

                  {detail.status === "failed" && (
                    <Alert tone="danger" className="mb-4" title="Extraction failed">
                      <p>We could not read text from the latest file. Upload a clean PDF/DOCX or retry extraction.</p>
                      <Button
                        size="sm"
                        variant="outline"
                        className="mt-2"
                        onClick={() => reprocessMutation.mutate()}
                        loading={reprocessMutation.isPending}
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Reprocess
                      </Button>
                    </Alert>
                  )}

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="resumeTitle">Title</Label>
                      <Input
                        id="resumeTitle"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        maxLength={120}
                      />
                    </div>
                    <div>
                      <Label htmlFor="resumeDomain">Default career domain</Label>
                      <Select
                        id="resumeDomain"
                        value={editDomainId}
                        onChange={(e) => setEditDomainId(e.target.value)}
                      >
                        <option value="">Not set</option>
                        {domainsQuery.data?.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => updateMutation.mutate()}
                      loading={updateMutation.isPending}
                    >
                      Save changes
                    </Button>
                    {detail.status === "extracted" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setShowPreview((v) => !v)}
                      >
                        <Eye className="h-3.5 w-3.5" /> {showPreview ? "Hide extracted text" : "Preview extracted text"}
                      </Button>
                    )}
                    {detail.current_version_id && detail.status === "extracted" && (
                      <Link to={`/builder?importVersionId=${detail.current_version_id}`}>
                        <Button size="sm" variant="ghost">
                          <Sparkles className="h-3.5 w-3.5" /> Open in builder
                        </Button>
                      </Link>
                    )}
                  </div>
                </Card>

                {showPreview && (
                  <Card>
                    <CardHeader>
                      <CardTitle>Extracted text preview</CardTitle>
                      {previewQuery.data && (
                        <Badge tone="neutral">
                          {previewQuery.data.method ?? "text"} · {previewQuery.data.page_count ?? 1} page(s)
                        </Badge>
                      )}
                    </CardHeader>
                    {previewQuery.isLoading && <Loading label="Loading preview" />}
                    {previewQuery.data && (
                      <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-xl border border-white/[0.08] bg-[#090e0c] p-3 text-xs leading-relaxed text-slate-300">
                        {previewQuery.data.text || "No text extracted."}
                      </pre>
                    )}
                  </Card>
                )}

                <Card>
                  <CardHeader>
                    <CardTitle>Run analysis</CardTitle>
                  </CardHeader>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                    <div className="flex-1">
                      <Label htmlFor="analyseDomain">Target career domain</Label>
                      <Select
                        id="analyseDomain"
                        value={analysisDomainId}
                        onChange={(e) => setAnalysisDomainId(e.target.value)}
                      >
                        <option value="">Select a domain</option>
                        {domainsQuery.data?.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <Button
                      disabled={detail.status !== "extracted" || !detail.current_version_id || !analysisDomainId}
                      loading={analyseMutation.isPending}
                      onClick={() => analyseMutation.mutate()}
                    >
                      <Play className="h-4 w-4" /> Analyse latest version
                    </Button>
                  </div>
                  {detail.status !== "extracted" && (
                    <p className="mt-2 text-xs text-slate-500">
                      Analysis unlocks as soon as text extraction finishes.
                    </p>
                  )}
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Version history</CardTitle>
                  </CardHeader>
                  <ul className="divide-y divide-line">
                    {detail.versions.map((v) => (
                      <li key={v.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-ink">
                            v{v.version} · {v.file_name}
                          </p>
                          <p className="text-xs text-slate-500">
                            {formatBytes(v.size_bytes)}
                            {v.extraction_method ? ` · ${v.extraction_method}` : ""} · {formatDateTime(v.created_at)}
                          </p>
                        </div>
                        {v.id === detail.current_version_id && <Badge tone="brand">current</Badge>}
                      </li>
                    ))}
                  </ul>
                </Card>

                <Card className="border-rose-500/30">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-rose-400">Delete this resume</p>
                      <p className="text-xs text-slate-400">
                        Removes all uploaded versions and private storage files permanently.
                      </p>
                    </div>
                    {confirmDeleteId === detail.id ? (
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="danger"
                          loading={deleteMutation.isPending}
                          onClick={() => deleteMutation.mutate(detail.id)}
                        >
                          Confirm delete
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setConfirmDeleteId(null)}>
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-rose-600"
                        onClick={() => setConfirmDeleteId(detail.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Delete resume
                      </Button>
                    )}
                  </div>
                </Card>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
