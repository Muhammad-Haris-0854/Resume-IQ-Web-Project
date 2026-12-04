import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  Bell,
  Briefcase,
  FileText,
  FolderOpen,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Sparkles,
  Upload,
  Video,
  X,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { cn, formatDateTime, initials } from "@/lib/utils";
import { accountApi } from "@/services/account";

const nav = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/resumes", label: "My resumes", icon: FolderOpen },
  { to: "/resumes/upload", label: "Upload resume", icon: Upload },
  { to: "/career", label: "Career domain", icon: Briefcase },
  { to: "/job-match", label: "Job match", icon: BarChart3 },
  { to: "/interview", label: "Mock interview", icon: Video },
  { to: "/builder", label: "Resume builder", icon: FileText },
  { to: "/templates", label: "Templates", icon: Sparkles },
  { to: "/subscription", label: "Plan & billing", icon: ShieldCheck },
  { to: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { me, signOut } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const isAdmin = me?.entitlements.role === "administrator";

  const notificationsQuery = useQuery({
    queryKey: ["notifications"],
    queryFn: () => accountApi.notifications(15),
    enabled: Boolean(me),
    staleTime: 30_000,
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => accountApi.markNotificationRead(id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const notifications = notificationsQuery.data?.items ?? [];
  const unreadCount = notifications.filter((n) => !n.read_at).length;

  const handleSignOut = async () => {
    await signOut();
    navigate("/login", { replace: true });
  };

  return (
    <div className="min-h-screen bg-canvas text-ink lg:grid lg:grid-cols-[260px_1fr]">
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-[260px] flex-col border-r border-white/[0.07] bg-[#080d0b] text-slate-300 transition-transform lg:static lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-5">
          <Link to="/" className="flex items-center gap-2.5 text-white">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-white text-sm font-extrabold text-[#070b09]">
              R
            </span>
            <span className="font-display text-base font-bold tracking-tight">resumeiq</span>
          </Link>
          <button type="button" className="lg:hidden" onClick={() => setOpen(false)} aria-label="Close navigation">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all",
                  isActive
                    ? "bg-white text-[#070b09] font-semibold shadow-sm"
                    : "text-slate-400 hover:bg-white/[0.05] hover:text-white",
                )
              }
            >
              <item.icon className="h-4 w-4" aria-hidden />
              {item.label}
            </NavLink>
          ))}
          {isAdmin && (
            <NavLink
              to="/admin"
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all",
                  isActive
                    ? "bg-white text-[#070b09] font-semibold shadow-sm"
                    : "text-slate-400 hover:bg-white/[0.05] hover:text-white",
                )
              }
            >
              <ShieldCheck className="h-4 w-4" aria-hidden />
              Admin
            </NavLink>
          )}
        </nav>

        <div className="border-t border-white/[0.07] p-3">
          <div className="flex items-center gap-3 rounded-xl bg-white/[0.03] px-2.5 py-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-emerald-500/20 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-400/30">
              {initials(me?.profile.full_name ?? me?.profile.email)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-white">{me?.profile.full_name ?? "Your account"}</p>
              <p className="truncate text-xs text-slate-400">{me?.profile.email}</p>
            </div>
            <button type="button" onClick={handleSignOut} aria-label="Sign out" className="text-slate-400 hover:text-white">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {open && <div className="fixed inset-0 z-30 bg-black/70 backdrop-blur-sm lg:hidden" onClick={() => setOpen(false)} aria-hidden />}

      <div className="flex min-h-screen flex-col obsidian-glow">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-white/[0.07] bg-[#070b09]/80 px-4 py-3.5 backdrop-blur-xl lg:px-8">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setOpen(true)} aria-label="Open navigation">
              <Menu className="h-5 w-5" />
            </Button>
            <div className="hidden text-xs font-medium tracking-wide text-slate-400 sm:block">
              {me
                ? me.entitlements.analysis_quota >= 10000
                  ? "Unlimited CV analyses · All features unlocked free"
                  : `${me.entitlements.analyses_remaining} of ${me.entitlements.analysis_quota} analyses left this month`
                : ""}
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            {me && (
              <div className="relative">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Notifications"
                  onClick={() => setNotifOpen((v) => !v)}
                  className="relative"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-emerald-400" />
                  )}
                </Button>
                {notifOpen && (
                  <div className="absolute right-0 z-50 mt-2 w-80 rounded-2xl border border-white/10 bg-[#101613] p-3 shadow-lift">
                    <div className="mb-2 flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                        Notifications
                      </p>
                      <button
                        type="button"
                        className="text-xs text-slate-400 hover:text-white"
                        onClick={() => setNotifOpen(false)}
                      >
                        Close
                      </button>
                    </div>
                    {notifications.length === 0 ? (
                      <p className="py-4 text-center text-xs text-slate-400">No notifications yet.</p>
                    ) : (
                      <ul className="max-h-72 divide-y divide-white/[0.07] overflow-y-auto">
                        {notifications.map((n) => (
                          <li key={n.id} className="py-2 first:pt-0 last:pb-0">
                            <button
                              type="button"
                              className={cn(
                                "w-full rounded-lg p-2 text-left transition-colors hover:bg-white/[0.05]",
                                !n.read_at && "bg-emerald-500/10",
                              )}
                              onClick={() => {
                                if (!n.read_at) markReadMutation.mutate(n.id);
                                setNotifOpen(false);
                                if (n.link) navigate(n.link);
                              }}
                            >
                              <p className="text-xs font-semibold text-white">{n.title}</p>
                              {n.body && <p className="mt-0.5 text-xs text-slate-300">{n.body}</p>}
                              <p className="mt-1 text-[0.65rem] text-slate-500">{formatDateTime(n.created_at)}</p>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}
            {me && (
              <Badge tone={me.entitlements.plan === "free" && me.entitlements.analysis_quota < 10000 ? "neutral" : "brand"}>
                {me.entitlements.analysis_quota >= 10000 ? "FREE · FULL ACCESS" : `${me.entitlements.plan.toUpperCase()} plan`}
              </Badge>
            )}
            <Button size="sm" onClick={() => navigate("/resumes/upload")}>
              <Upload className="h-4 w-4" />
              New analysis
            </Button>
          </div>
        </header>
        <main className="flex-1 px-4 py-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
