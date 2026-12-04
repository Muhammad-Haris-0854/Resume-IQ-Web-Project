import { AlertTriangle, ArrowRight, Loader2 } from "lucide-react";
import { useRef, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { gsap, useGsapScope } from "@/lib/gsap";
import { cn, scoreTone, scoreToneClass } from "@/lib/utils";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-col gap-3 border-b border-white/[0.07] pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && <p className="eyebrow-rule mb-2 uppercase">{eyebrow}</p>}
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-[1.85rem]">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-slate-400">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = "neutral",
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: ReactNode;
  tone?: "neutral" | "brand" | "success" | "warning";
}) {
  const tones = {
    neutral: "bg-white/[0.08] text-slate-200 border-white/10",
    brand: "bg-white text-[#070b09] border-white",
    success: "bg-emerald-500/15 text-emerald-300 border-emerald-400/25",
    warning: "bg-amber-500/15 text-amber-300 border-amber-400/25",
  } as const;
  return (
    <div className="surface-interactive p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="label">{label}</p>
          <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-ink">{value}</p>
          {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
        </div>
        {icon && <span className={cn("rounded-xl border p-2.5", tones[tone])}>{icon}</span>}
      </div>
    </div>
  );
}

export function ScoreRing({ score, size = 132, label }: { score: number; size?: number; label?: string }) {
  const ringRef = useRef<HTMLDivElement>(null);
  const circleRef = useRef<SVGCircleElement>(null);
  const numberRef = useRef<HTMLSpanElement>(null);
  const clamped = Math.max(0, Math.min(100, score));
  const tone = scoreTone(clamped);
  const palette = scoreToneClass[tone];
  const radius = (size - 14) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamped / 100);

  useGsapScope(ringRef, () => {
    if (circleRef.current) {
      gsap.fromTo(
        circleRef.current,
        { strokeDashoffset: circumference },
        { strokeDashoffset: offset, duration: 1.05, ease: "power3.out" },
      );
    }
    if (numberRef.current) {
      const counter = { value: 0 };
      gsap.to(counter, {
        value: clamped,
        duration: 0.95,
        ease: "power2.out",
        onUpdate: () => {
          if (numberRef.current) {
            numberRef.current.textContent = String(Math.round(counter.value));
          }
        },
        onComplete: () => {
          if (numberRef.current) {
            numberRef.current.textContent = String(clamped);
          }
        },
      });
    }
  }, [clamped, circumference, offset]);

  return (
    <div ref={ringRef} className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" role="img" aria-label={`Score ${clamped} out of 100`}>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={10} />
        <circle
          ref={circleRef}
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={palette.stroke}
          strokeWidth={10}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span ref={numberRef} className={cn("font-mono text-3xl font-bold tracking-tight", palette.text)}>{clamped}</span>
        <span className="text-[0.65rem] font-medium uppercase tracking-wider text-slate-400">{label ?? "of 100"}</span>
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="surface flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      {icon && <div className="icon-tile">{icon}</div>}
      <h3 className="mt-1 text-base font-semibold text-ink">{title}</h3>
      {description && <p className="max-w-md text-sm text-slate-400">{description}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  return (
    <div className="surface flex flex-col items-start gap-3 border-rose-500/30 p-5">
      <div className="flex items-center gap-2 text-rose-300">
        <AlertTriangle className="h-4 w-4" />
        <p className="text-sm font-semibold">Something went wrong</p>
      </div>
      <p className="text-sm text-slate-300">{error.message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-400">
      <Loader2 className="h-4 w-4 animate-spin text-emerald-400" aria-hidden />
      {label}…
    </div>
  );
}

export function InlineLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <a href={to} className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-400 hover:text-emerald-300">
      {children}
      <ArrowRight className="h-3.5 w-3.5" />
    </a>
  );
}

export function SkillPill({
  name,
  status,
}: {
  name: string;
  status: "found" | "partial" | "missing" | "recommended";
}) {
  const tones = {
    found: "bg-emerald-500/15 text-emerald-300 ring-emerald-400/25",
    partial: "bg-amber-500/15 text-amber-300 ring-amber-400/25",
    missing: "bg-rose-500/15 text-rose-300 ring-rose-400/25",
    recommended: "bg-white/[0.06] text-slate-300 ring-white/10",
  } as const;
  return (
    <span className={cn("rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset", tones[status])}>{name}</span>
  );
}
