import { Brain, FileText, KeyRound, Layers, LineChart, ListChecks, Lock, ScanSearch, Timer, Video } from "lucide-react";
import { useRef } from "react";
import { Link } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { gsap, useGsapScope } from "@/lib/gsap";

const groups = [
  {
    icon: ScanSearch,
    title: "Document processing",
    items: [
      "PDF and DOCX extraction with PyMuPDF and python-docx",
      "OCR fallback for scanned PDFs",
      "Section, bullet and date detection",
      "Multiple versions per resume with history",
    ],
  },
  {
    icon: ListChecks,
    title: "Domain analysis",
    items: [
      "Required, preferred and optional skills per domain",
      "Alias resolution so ReactJS equals React.js",
      "Found, partial and missing classification with evidence",
      "Never recommends claiming a skill you do not evidence",
    ],
  },
  {
    icon: Brain,
    title: "AI review & job feed",
    items: [
      "Schema-validated JSON output powered by Gemini / OpenAI endpoints",
      "Prompt-injection resistant: resume text is data",
      "Live related job posts fetched after analysis finishes",
      "Deterministic fallback whenever external APIs throttle",
    ],
  },
  {
    icon: LineChart,
    title: "Scoring engine",
    items: [
      "Seven dimensions with configurable weights",
      "Every score shows its concrete inputs",
      "Bounded AI adjustments (±8 max)",
      "Same resume, same score, every time",
    ],
  },
  {
    icon: FileText,
    title: "Builder & PDF export",
    items: [
      "Seven ATS-safe and modern templates",
      "Autosave with version history and restore",
      "Live preview matching exported PDF layout",
      "Server-side PDF export with selectable text",
    ],
  },
  {
    icon: Lock,
    title: "Security & privacy",
    items: [
      "Supabase Auth with JWT verification on every request",
      "Row-level security on every table",
      "Private buckets and 60-second signed URLs",
      "Server-side entitlement checks, never client-trusted",
    ],
  },
  {
    icon: Video,
    title: "AI Mock Interview & Behavioral Coach",
    items: [
      "100% free adaptive interviews probing your resume projects and weak areas",
      "Client-side MediaPipe FaceLandmarker for eye contact, posture & engagement",
      "Browser Web Speech transcription with WPM pace, pauses & filler word tracking",
      "Final Readiness Scorecard with tailored stronger sample answers",
    ],
  },
];

const weights = [
  ["Keyword match", "20%"],
  ["Technical skills", "20%"],
  ["ATS compatibility", "15%"],
  ["Content quality", "15%"],
  ["Grammar", "10%"],
  ["Formatting", "10%"],
  ["Experience relevance", "10%"],
];

export function FeaturesPage() {
  const scopeRef = useRef<HTMLDivElement>(null);

  useGsapScope(scopeRef, () => {
    if (!scopeRef.current?.querySelector(".gsap-feat")) return;
    gsap.from(".gsap-feat", {
      y: 20,
      opacity: 0,
      duration: 0.55,
      stagger: 0.06,
      ease: "power3.out",
      clearProps: "transform,opacity",
    });
  }, []);

  return (
    <div ref={scopeRef} className="mx-auto max-w-6xl px-5 py-16">
      <div className="gsap-feat max-w-2xl">
        <p className="eyebrow-rule uppercase text-emerald-300">Capabilities</p>
        <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
          Everything between “here is my resume” and “here is the PDF I send”.
        </h1>
        <p className="mt-4 text-base leading-relaxed text-slate-300">
          ResumeIQ is not a generic keyword counter. It parses your document, models the target role, scores what is
          measurable, and matches live job opportunities.
        </p>
      </div>

      <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {groups.slice(0, 6).map((group) => (
          <div key={group.title} className="gsap-feat surface-interactive p-6">
            <div className="icon-tile">
              <group.icon className="h-5 w-5" aria-hidden />
            </div>
            <h2 className="mt-5 font-display text-base font-bold text-white">{group.title}</h2>
            <ul className="mt-3 space-y-2 text-sm leading-relaxed text-slate-400">
              {group.items.map((item) => (
                <li key={item} className="flex gap-2.5">
                  <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-emerald-400" aria-hidden />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {groups[6] && (
        <div className="gsap-feat surface-interactive mt-5 border-emerald-400/25 bg-gradient-to-br from-emerald-500/[0.06] to-transparent p-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-4">
              <div className="icon-tile shrink-0">
                <Video className="h-5 w-5" aria-hidden />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-lg font-bold text-white">{groups[6].title}</h2>
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[0.65rem] font-semibold uppercase tracking-wider text-emerald-300">
                    100% Free
                  </span>
                </div>
                <ul className="mt-3 grid gap-2 text-sm text-slate-300 sm:grid-cols-2">
                  {groups[6].items.map((item) => (
                    <li key={item} className="flex gap-2.5">
                      <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-emerald-400" aria-hidden />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <Link to="/interview" className="shrink-0">
              <Button size="md">
                <Video className="h-4 w-4" /> Launch Mock Interview
              </Button>
            </Link>
          </div>
        </div>
      )}

      <div className="mt-10 grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="gsap-feat surface p-6">
          <h2 className="font-display text-base font-bold text-white">How the score is weighted</h2>
          <p className="mt-1 text-sm text-slate-400">Defaults are shown; administrators can rebalance weights up to 100.</p>
          <div className="mt-4 divide-y divide-white/[0.07]">
            {weights.map(([label, value]) => (
              <div key={label} className="flex items-center justify-between py-2.5 text-sm">
                <span className="text-slate-200">{label}</span>
                <span className="font-mono text-xs font-semibold text-emerald-400">{value}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="gsap-feat surface flex flex-col justify-between p-6">
          <div>
            <div className="icon-tile">
              <Timer className="h-5 w-5" aria-hidden />
            </div>
            <h2 className="mt-5 font-display text-base font-bold text-white">Built to stay responsive</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">
              Uploads return immediately while extraction, scoring and AI runs execute with retries and clean fallback so
              a slow provider never blocks the product.
            </p>
          </div>
          <div className="mt-6 flex flex-wrap gap-2 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1">
              <Layers className="h-3.5 w-3.5 text-emerald-400" /> Async task queues
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1">
              <KeyRound className="h-3.5 w-3.5 text-emerald-400" /> JWT verified
            </span>
          </div>
        </div>
      </div>

      <div className="gsap-feat mt-10 flex flex-wrap items-center gap-3">
        <Link to="/signup"><Button size="lg">Start free</Button></Link>
        <Link to="/pricing"><Button variant="outline" size="lg">Compare plans</Button></Link>
      </div>
    </div>
  );
}
