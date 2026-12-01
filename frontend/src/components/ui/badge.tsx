import { cva, type VariantProps } from "class-variance-authority";
import type { HTMLAttributes } from "react";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset",
  {
    variants: {
      tone: {
        neutral: "bg-white/[0.06] text-slate-300 ring-white/10",
        brand: "bg-emerald-500/15 text-emerald-300 ring-emerald-400/25",
        success: "bg-emerald-500/15 text-emerald-300 ring-emerald-400/30",
        warning: "bg-amber-500/15 text-amber-300 ring-amber-400/25",
        danger: "bg-rose-500/15 text-rose-300 ring-rose-400/25",
        info: "bg-sky-500/15 text-sky-300 ring-sky-400/25",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

export function Badge({ className, tone, ...props }: HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
