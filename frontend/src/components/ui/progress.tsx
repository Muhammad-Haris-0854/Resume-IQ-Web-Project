import { cn } from "@/lib/utils";

export function Progress({ value, className, tone = "brand" }: { value: number; className?: string; tone?: "brand" | "success" | "warning" | "danger" }) {
  const clamped = Math.max(0, Math.min(100, value));
  const colors = {
    brand: "bg-gradient-to-r from-emerald-500 to-emerald-300",
    success: "bg-emerald-400",
    warning: "bg-amber-400",
    danger: "bg-rose-500",
  } as const;
  return (
    <div
      className={cn("h-2 w-full overflow-hidden rounded-full bg-white/[0.08]", className)}
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className={cn("h-full rounded-full transition-all duration-500", colors[tone])} style={{ width: `${clamped}%` }} />
    </div>
  );
}
