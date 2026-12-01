import { CheckCircle2 } from "lucide-react";
import { Link, Outlet } from "react-router-dom";

const points = [
  "Score every dimension, not just keywords",
  "Evidence behind every recommendation",
  "ATS-safe templates that export to PDF",
];

export function AuthLayout() {
  return (
    <div className="grid min-h-screen bg-canvas text-ink lg:grid-cols-2">
      <div className="flex flex-col justify-center px-6 py-12 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          <Link to="/" className="mb-8 flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-white text-sm font-extrabold text-[#070b09]">
              R
            </span>
            <span className="font-display text-base font-bold tracking-tight text-white">resumeiq</span>
          </Link>
          <Outlet />
        </div>
      </div>
      <div className="relative hidden overflow-hidden border-l border-white/[0.07] bg-[#070d0a] obsidian-glow lg:block">
        <div className="absolute inset-0 grid-lines opacity-50" aria-hidden />
        <div className="relative flex h-full flex-col justify-center px-12 text-white">
          <p className="eyebrow-rule uppercase text-emerald-300">Resume intelligence</p>
          <h2 className="mt-4 max-w-md font-display text-3xl font-bold leading-tight">
            Know exactly what your resume is missing before a recruiter does.
          </h2>
          <ul className="mt-8 space-y-3.5 text-sm text-slate-300">
            {points.map((point) => (
              <li key={point} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-400" aria-hidden />
                {point}
              </li>
            ))}
          </ul>
          <p className="mt-10 max-w-sm text-xs leading-relaxed text-slate-400">
            Your documents stay private. Analysis runs on our servers, files are stored in a private bucket, and nothing
            is used to train models.
          </p>
        </div>
      </div>
    </div>
  );
}
