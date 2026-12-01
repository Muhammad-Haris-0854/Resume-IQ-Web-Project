import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, DollarSign, Plus, Search, Users } from "lucide-react";
import { useState } from "react";

import { ErrorState, Loading, PageHeader, StatCard } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/field";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/hooks/useToast";
import { ApiError } from "@/lib/api";
import { formatDate, formatDateTime, formatMoney } from "@/lib/utils";
import { adminApi } from "@/services/admin";
import { catalogApi } from "@/services/catalog";

const WEIGHT_LABELS: Record<string, string> = {
  keyword_match: "Keyword match",
  technical_skills: "Technical skills",
  ats_compatibility: "ATS compatibility",
  content_quality: "Content quality",
  grammar: "Grammar",
  formatting: "Formatting",
  experience_relevance: "Experience relevance",
};

export function AdminPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState("overview");
  const [search, setSearch] = useState("");
  const [weights, setWeights] = useState<Record<string, number> | null>(null);
  const [domainSlug, setDomainSlug] = useState("");
  const [domainName, setDomainName] = useState("");
  const [domainDesc, setDomainDesc] = useState("");

  const metricsQuery = useQuery({ queryKey: ["admin-metrics"], queryFn: adminApi.metrics });
  const usersQuery = useQuery({ queryKey: ["admin-users", search], queryFn: () => adminApi.users(search) });
  const healthQuery = useQuery({ queryKey: ["admin-health"], queryFn: adminApi.health });
  const analysesQuery = useQuery({
    queryKey: ["admin-analyses"],
    queryFn: () => adminApi.analyses(25, 0),
    enabled: tab === "analyses",
  });
  const domainsQuery = useQuery({
    queryKey: ["domains"],
    queryFn: catalogApi.domains,
    enabled: tab === "domains",
  });
  const scoringQuery = useQuery({
    queryKey: ["admin-scoring"],
    queryFn: adminApi.scoring,
    enabled: weights === null,
  });

  const currentWeights = weights ?? scoringQuery.data ?? null;
  const total = currentWeights ? Object.values(currentWeights).reduce((sum, value) => sum + value, 0) : 0;

  const updateUser = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: { role?: "user" | "administrator"; plan?: "free" | "pro" | "premium" } }) =>
      adminApi.updateUser(id, patch),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      await queryClient.invalidateQueries({ queryKey: ["admin-metrics"] });
      toast.push("User updated", "success");
    },
    onError: (error) => toast.push(error instanceof ApiError ? error.message : "Update failed", "error"),
  });

  const saveWeights = useMutation({
    mutationFn: (payload: Record<string, number>) => adminApi.updateScoring(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin-scoring"] });
      setWeights(null);
      toast.push("Scoring weights saved", "success");
    },
    onError: (error) => toast.push(error instanceof ApiError ? error.message : "Weights must sum to 100", "error"),
  });

  const createDomain = useMutation({
    mutationFn: () =>
      adminApi.createDomain({
        slug: domainSlug.trim(),
        name: domainName.trim(),
        description: domainDesc.trim() || undefined,
      }),
    onSuccess: async () => {
      setDomainSlug("");
      setDomainName("");
      setDomainDesc("");
      await queryClient.invalidateQueries({ queryKey: ["domains"] });
      toast.push("Career domain created", "success");
    },
    onError: (error) => toast.push(error instanceof ApiError ? error.message : "Could not create domain", "error"),
  });

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="Platform overview"
        description="Users, revenue, analysis volume, career domains and scoring configuration."
      />

      {metricsQuery.isLoading && <Loading label="Loading metrics" />}
      {metricsQuery.isError && <ErrorState error={metricsQuery.error as Error} onRetry={() => void metricsQuery.refetch()} />}

      {metricsQuery.data && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Total users" value={metricsQuery.data.total_users} hint={`${metricsQuery.data.free_users} free`} icon={<Users className="h-4 w-4" />} tone="brand" />
          <StatCard label="Paid users" value={metricsQuery.data.paid_users} hint={`${metricsQuery.data.active_subscriptions} active subscriptions`} icon={<DollarSign className="h-4 w-4" />} tone="success" />
          <StatCard label="MRR" value={formatMoney(metricsQuery.data.mrr_cents)} hint="Normalised to monthly" />
          <StatCard label="Analyses this month" value={metricsQuery.data.analyses_this_month} hint={`${metricsQuery.data.failed_analyses_this_month} failed`} icon={<Activity className="h-4 w-4" />} tone="warning" />
        </div>
      )}

      <div className="mt-6">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { id: "overview", label: "Users & scoring" },
            { id: "analyses", label: "Recent analyses" },
            { id: "domains", label: "Career domains" },
          ]}
        />
      </div>

      {tab === "overview" && (
        <div className="mt-4 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <Card>
            <CardHeader>
              <CardTitle>Users</CardTitle>
              <div className="flex items-center gap-2">
                <Search className="h-4 w-4 text-slate-400" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search email or name"
                  className="h-9 w-52"
                />
              </div>
            </CardHeader>
            {usersQuery.isError && <ErrorState error={usersQuery.error as Error} />}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-xs uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-3 font-medium">User</th>
                    <th className="py-2 pr-3 font-medium">Plan</th>
                    <th className="py-2 pr-3 font-medium">Role</th>
                    <th className="py-2 font-medium">Joined</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {usersQuery.data?.items.map((user) => (
                    <tr key={user.id}>
                      <td className="py-2.5 pr-3">
                        <p className="font-medium text-ink">{user.full_name ?? "—"}</p>
                        <p className="text-xs text-slate-500">{user.email}</p>
                      </td>
                      <td className="py-2.5 pr-3">
                        <Select
                          value={user.plan}
                          className="h-8 w-24 text-xs"
                          onChange={(event) =>
                            updateUser.mutate({ id: user.id, patch: { plan: event.target.value as "free" | "pro" | "premium" } })
                          }
                        >
                          <option value="free">free</option>
                          <option value="pro">pro</option>
                          <option value="premium">premium</option>
                        </Select>
                      </td>
                      <td className="py-2.5 pr-3">
                        <Select
                          value={user.role}
                          className="h-8 w-32 text-xs"
                          onChange={(event) =>
                            updateUser.mutate({ id: user.id, patch: { role: event.target.value as "user" | "administrator" } })
                          }
                        >
                          <option value="user">user</option>
                          <option value="administrator">administrator</option>
                        </Select>
                      </td>
                      <td className="py-2.5 text-xs text-slate-500">{formatDate(user.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {usersQuery.data?.items.length === 0 && <p className="py-4 text-sm text-slate-500">No users match that search.</p>}
          </Card>

          <div className="space-y-4">
            <Card>
              <CardHeader><CardTitle>Scoring weights</CardTitle></CardHeader>
              {currentWeights ? (
                <div className="space-y-2">
                  {Object.entries(currentWeights).map(([key, value]) => (
                    <div key={key} className="flex items-center justify-between gap-3">
                      <Label className="mb-0 text-xs text-slate-300">{WEIGHT_LABELS[key] ?? key}</Label>
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        value={value}
                        className="h-8 w-20 text-right text-xs"
                        onChange={(event) =>
                          setWeights({ ...currentWeights, [key]: Number(event.target.value) })
                        }
                      />
                    </div>
                  ))}
                  <p className={total === 100 ? "text-xs text-emerald-600" : "text-xs text-rose-600"}>Total: {total} / 100</p>
                  <Button
                    size="sm"
                    disabled={total !== 100}
                    loading={saveWeights.isPending}
                    onClick={() => currentWeights && saveWeights.mutate(currentWeights)}
                  >
                    Save weights
                  </Button>
                </div>
              ) : (
                <p className="text-sm text-slate-500">Loading weights…</p>
              )}
            </Card>

            <Card>
              <CardHeader><CardTitle>System health</CardTitle></CardHeader>
              {healthQuery.data ? (
                <dl className="space-y-1.5 text-sm">
                  {Object.entries(healthQuery.data).map(([key, value]) => (
                    <div key={key} className="flex items-center justify-between gap-3">
                      <dt className="text-slate-500">{key.replace(/_/g, " ")}</dt>
                      <dd className="font-mono text-xs text-ink">{String(value)}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-sm text-slate-500">Loading…</p>
              )}
              <Badge tone="success" className="mt-3">Admin access verified server-side</Badge>
            </Card>
          </div>
        </div>
      )}

      {tab === "analyses" && (
        <Card className="mt-4">
          <CardHeader><CardTitle>Platform analyses</CardTitle></CardHeader>
          {analysesQuery.isLoading && <Loading label="Loading analyses" />}
          {analysesQuery.isError && <ErrorState error={analysesQuery.error as Error} />}
          {analysesQuery.data && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-xs uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-3 font-medium">ID</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Score</th>
                    <th className="py-2 pr-3 font-medium">Model</th>
                    <th className="py-2 font-medium">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {analysesQuery.data.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2 pr-3 font-mono text-xs text-slate-300">{item.id.slice(0, 8)}</td>
                      <td className="py-2 pr-3">
                        <Badge tone={item.status === "ready" ? "success" : item.status === "failed" ? "danger" : "info"}>
                          {item.status}
                        </Badge>
                      </td>
                      <td className="py-2 pr-3 font-medium">{item.overall_score ?? "—"}</td>
                      <td className="py-2 pr-3 text-xs text-slate-500">{item.ai_model ?? "—"}</td>
                      <td className="py-2 text-xs text-slate-500">{formatDateTime(item.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {analysesQuery.data.items.length === 0 && (
                <p className="py-4 text-sm text-slate-500">No analyses recorded yet.</p>
              )}
            </div>
          )}
        </Card>
      )}

      {tab === "domains" && (
        <div className="mt-4 grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
          <Card>
            <CardHeader><CardTitle>Active career domains</CardTitle></CardHeader>
            {domainsQuery.isLoading && <Loading label="Loading domains" />}
            {domainsQuery.isError && <ErrorState error={domainsQuery.error as Error} />}
            {domainsQuery.data && (
              <ul className="divide-y divide-line">
                {domainsQuery.data.map((domain) => (
                  <li key={domain.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div>
                      <p className="font-medium text-ink">{domain.name}</p>
                      <p className="text-xs text-slate-500">
                        <span className="font-mono">{domain.slug}</span> · {domain.description ?? "No description"}
                      </p>
                    </div>
                    <Badge tone="neutral">{domain.skill_count} skills</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="h-fit">
            <CardHeader><CardTitle>Add domain</CardTitle></CardHeader>
            <div className="space-y-3">
              <div>
                <Label htmlFor="dSlug">Slug (lowercase + hyphens)</Label>
                <Input
                  id="dSlug"
                  placeholder="ml-engineer"
                  value={domainSlug}
                  onChange={(e) => setDomainSlug(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="dName">Name</Label>
                <Input
                  id="dName"
                  placeholder="ML Engineer"
                  value={domainName}
                  onChange={(e) => setDomainName(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="dDesc">Description</Label>
                <Textarea
                  id="dDesc"
                  rows={2}
                  placeholder="Production ML pipelines, training and deployment."
                  value={domainDesc}
                  onChange={(e) => setDomainDesc(e.target.value)}
                />
              </div>
              <Button
                disabled={!/^[a-z0-9-]{2,60}$/.test(domainSlug.trim()) || domainName.trim().length < 2}
                loading={createDomain.isPending}
                onClick={() => createDomain.mutate()}
              >
                <Plus className="h-4 w-4" /> Create domain
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
