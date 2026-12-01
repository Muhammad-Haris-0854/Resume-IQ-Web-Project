import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

const tones = {
  info: { wrap: "border-sky-400/25 bg-sky-500/10 text-sky-200", Icon: Info },
  success: { wrap: "border-emerald-400/25 bg-emerald-500/10 text-emerald-200", Icon: CheckCircle2 },
  warning: { wrap: "border-amber-400/25 bg-amber-500/10 text-amber-200", Icon: AlertTriangle },
  danger: { wrap: "border-rose-400/25 bg-rose-500/10 text-rose-200", Icon: XCircle },
} as const;

export function Alert({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: keyof typeof tones;
  title?: string;
  children?: ReactNode;
  className?: string;
}) {
  const { wrap, Icon } = tones[tone];
  return (
    <div className={cn("flex gap-3 rounded-xl border p-3.5 text-sm", wrap, className)} role="status">
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div>
        {title && <p className="font-semibold text-white">{title}</p>}
        {children && <div className={cn(title && "mt-1", "leading-relaxed opacity-90")}>{children}</div>}
      </div>
    </div>
  );
}
