import { AlertTriangle } from "lucide-react";

import { apiConfigured, missingConfig } from "@/lib/env";

/**
 * Shown when a build is missing configuration, e.g. the static GitHub Pages preview which ships
 * the UI and Supabase auth but has no FastAPI service behind it.
 */
export function ConfigBanner() {
  if (missingConfig.length === 0 && apiConfigured) return null;

  const missingSupabase = missingConfig.length > 0;
  const reasons = [
    ...(missingSupabase ? [`missing ${missingConfig.join(", ")}`] : []),
    ...(apiConfigured ? [] : ["no API endpoint in this build"]),
  ];

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
      <div className="pointer-events-auto flex max-w-xl items-start gap-3 rounded-xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-sm text-amber-900 shadow-lg">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          {missingSupabase ? (
            <>
              <span className="font-semibold">Configuration needed:</span> {reasons.join(", ")}. Copy{" "}
              <code className="rounded bg-amber-100 px-1">frontend/.env.example</code> to{" "}
              <code className="rounded bg-amber-100 px-1">frontend/.env</code>, add your Supabase URL and publishable
              key, and restart the frontend server.
            </>
          ) : (
            <>
              <span className="font-semibold">Preview build:</span> {reasons.join(", ")}. Sign-in works, but profile
              and analysis data need the FastAPI service (see the README).
            </>
          )}
        </p>
      </div>
    </div>
  );
}
