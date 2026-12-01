import { cn } from "@/lib/utils";

export interface TabItem {
  id: string;
  label: string;
  count?: number;
}

export function Tabs({
  items,
  value,
  onChange,
  className,
}: {
  items: TabItem[];
  value: string;
  onChange: (id: string) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap gap-1 rounded-xl border border-white/10 bg-[#0b100e] p-1", className)} role="tablist">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={value === item.id}
          onClick={() => onChange(item.id)}
          className={cn(
            "rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all",
            value === item.id
              ? "bg-white text-[#070b09] shadow-sm"
              : "text-slate-400 hover:bg-white/[0.05] hover:text-white",
          )}
        >
          {item.label}
          {typeof item.count === "number" && (
            <span className={cn("ml-1.5 text-xs", value === item.id ? "text-slate-600" : "text-slate-500")}>
              {item.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
