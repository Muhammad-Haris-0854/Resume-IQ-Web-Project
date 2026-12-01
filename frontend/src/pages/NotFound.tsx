import { Link } from "react-router-dom";

import { Button } from "@/components/ui/button";

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-canvas px-6 text-center text-ink obsidian-glow">
      <p className="font-mono text-xs font-semibold text-emerald-400">404</p>
      <h1 className="font-display text-2xl font-bold tracking-tight text-white">That page does not exist</h1>
      <p className="max-w-sm text-sm text-slate-400">
        The link may be outdated, or the resume or report was deleted.
      </p>
      <Link to="/dashboard">
        <Button>Go to dashboard</Button>
      </Link>
    </div>
  );
}
