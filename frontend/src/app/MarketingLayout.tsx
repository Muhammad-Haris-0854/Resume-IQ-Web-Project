import { Menu, X } from "lucide-react";
import { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";

const links = [
  { to: "/", label: "Home" },
  { to: "/features", label: "Features" },
  { to: "/pricing", label: "Pricing" },
];

export function MarketingLayout() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  return (
    <div className="relative min-h-screen bg-canvas text-ink obsidian-glow">
      <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#060908]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <Link to="/" className="flex items-center gap-2.5 group">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-white text-sm font-extrabold text-[#070b09] transition-transform group-hover:scale-105">
              R
            </span>
            <span className="font-display text-base font-bold tracking-tight text-white">resumeiq</span>
          </Link>

          <nav className="hidden items-center gap-8 md:flex">
            {links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.to === "/"}
                className={({ isActive }) =>
                  cn(
                    "text-xs font-medium tracking-wide transition-colors",
                    isActive ? "text-white" : "text-slate-400 hover:text-white",
                  )
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden items-center gap-2.5 md:flex">
            {session ? (
              <Button size="sm" onClick={() => navigate("/dashboard")}>
                Dashboard
              </Button>
            ) : (
              <>
                <Button variant="ghost" size="sm" onClick={() => navigate("/login")}>
                  Sign in
                </Button>
                <Button size="sm" onClick={() => navigate("/signup")}>
                  Get started
                </Button>
              </>
            )}
          </div>

          <button
            type="button"
            className="text-slate-200 md:hidden"
            onClick={() => setOpen((v) => !v)}
            aria-label="Toggle menu"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
        {open && (
          <div className="border-t border-white/[0.08] bg-[#0a0f0d] px-5 py-4 md:hidden">
            <div className="flex flex-col gap-3">
              {links.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  className="text-sm font-medium text-slate-300 hover:text-white"
                  onClick={() => setOpen(false)}
                >
                  {link.label}
                </Link>
              ))}
              <Button
                size="sm"
                onClick={() => {
                  setOpen(false);
                  navigate(session ? "/dashboard" : "/signup");
                }}
              >
                {session ? "Open dashboard" : "Get started free"}
              </Button>
            </div>
          </div>
        )}
      </header>

      <Outlet />

      <footer className="border-t border-white/[0.07] bg-[#050807]">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-10 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <span className="grid h-7 w-7 place-items-center rounded-md bg-white text-xs font-extrabold text-[#070b09]">
              R
            </span>
            <div>
              <p className="text-sm font-semibold text-white">ResumeIQ</p>
              <p className="text-xs text-slate-400">Resume intelligence for students, graduates & engineers.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-5 text-xs text-slate-400">
            <Link to="/features" className="hover:text-white">Features</Link>
            <Link to="/pricing" className="hover:text-white">Pricing</Link>
            <Link to="/login" className="hover:text-white">Sign in</Link>
            <span>© {new Date().getFullYear()} ResumeIQ</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
