import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  BarChart3,
  Briefcase,
  CheckCircle2,
  Cpu,
  Eye,
  FileSearch,
  FileText,
  Gauge,
  Mic,
  ShieldCheck,
  Sparkles,
  Target,
  Video,
} from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";

import { ScoreRing } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { animateCountElements, gsap, useGsapScope } from "@/lib/gsap";
import { cn } from "@/lib/utils";

const pillars = [
  {
    icon: FileSearch,
    title: "Deep Resume Parsing",
    body: "PDF and DOCX are parsed on our servers with OCR support. Sections, impact bullets and dates are structured automatically.",
  },
  {
    icon: Target,
    title: "Domain Skill Mapping",
    body: "Benchmark against React.js Developer, Data Analyst or 16+ career roles with exact required and preferred skill evidence.",
  },
  {
    icon: Gauge,
    title: "Deterministic Scoring",
    body: "Seven weighted dimensions computed from measurable evidence, paired with AI rewrites and live matching job posts.",
  },
  {
    icon: ShieldCheck,
    title: "Private By Design",
    body: "Private storage buckets, signed URLs, and row-level isolation. Your resumes are never used to train third-party models.",
  },
  {
    icon: Video,
    title: "Free AI Mock Interview",
    body: "Practice resume-aware technical & behavioral interviews with 100% local MediaPipe eye-contact, posture, and Web Speech coaching.",
  },
];

const steps = [
  { number: "01", title: "Upload", body: "Drop a PDF or DOCX. We extract text, sections, metrics and skills." },
  { number: "02", title: "Choose a domain", body: "Pick your target role taxonomy so grading matches real expectations." },
  { number: "03", title: "Review & apply", body: "Fix flagged gaps with AI rewrites and explore live matching job posts." },
  { number: "04", title: "Interview & export", body: "Practice with the free AI Mock Interview coach and export an ATS-safe PDF." },
];

const previewScores = [
  { label: "Keyword match", score: 78 },
  { label: "ATS compatibility", score: 92 },
  { label: "Content quality", score: 84 },
];

type DomainCategory = "all" | "engineering" | "data" | "design" | "security";

const domainShowcase: Array<{
  title: string;
  category: Exclude<DomainCategory, "all">;
  summary: string;
  skills: string[];
}> = [
  {
    title: "Frontend & React.js Developer",
    category: "engineering",
    summary: "Evaluates component architecture, TypeScript strictness, state management, testing and Core Web Vitals impact.",
    skills: ["React", "TypeScript", "Redux", "REST APIs"],
  },
  {
    title: "Backend Python Engineer",
    category: "engineering",
    summary: "Checks FastAPI/Django API design, relational schemas, async queues, caching and observability depth.",
    skills: ["Python", "FastAPI", "PostgreSQL", "Docker"],
  },
  {
    title: "Data Scientist & ML Analyst",
    category: "data",
    summary: "Verifies statistical modeling, SQL querying, experimentation metrics and end-to-end feature pipelines.",
    skills: ["Python", "SQL", "Pandas", "scikit-learn"],
  },
  {
    title: "UI/UX Product Designer",
    category: "design",
    summary: "Measures case-study outcomes, design systems, accessibility heuristics, prototyping and user research rigour.",
    skills: ["Figma", "Design Systems", "UX Research", "Prototyping"],
  },
  {
    title: "DevOps & Cloud Architect",
    category: "security",
    summary: "Assesses CI/CD pipelines, Infrastructure as Code, Kubernetes orchestration and SLA monitoring reliability.",
    skills: ["Terraform", "Kubernetes", "AWS", "CI/CD"],
  },
  {
    title: "Cybersecurity Engineer",
    category: "security",
    summary: "Reviews threat modeling, IAM hardening, SIEM incident telemetry, vulnerability triage and compliance controls.",
    skills: ["IAM", "SIEM", "AppSec", "Zero Trust"],
  },
];

const filterTabs: Array<{ id: DomainCategory; label: string }> = [
  { id: "all", label: "All Domains" },
  { id: "engineering", label: "Engineering" },
  { id: "data", label: "Data & AI" },
  { id: "design", label: "UI/UX Design" },
  { id: "security", label: "Security & Cloud" },
];

export function LandingPage() {
  const rootRef = useRef<HTMLDivElement>(null);
  const domainGridRef = useRef<HTMLDivElement>(null);
  const isFirstFilterRender = useRef(true);
  const [domainFilter, setDomainFilter] = useState<DomainCategory>("all");

  useGsapScope(rootRef, () => {
    const heroTl = gsap.timeline({ defaults: { ease: "power3.out" } });
    heroTl
      .from(".gsap-hero-item", {
        y: 24,
        opacity: 0,
        duration: 0.65,
        stagger: 0.08,
        clearProps: "transform,opacity",
      })
      .from(
        ".gsap-hero-card",
        {
          y: 28,
          scale: 0.96,
          opacity: 0,
          duration: 0.7,
          clearProps: "transform,opacity",
        },
        "-=0.45",
      )
      .from(
        ".gsap-hero-kpi",
        {
          x: 18,
          opacity: 0,
          duration: 0.5,
          stagger: 0.09,
          clearProps: "transform,opacity",
        },
        "-=0.45",
      )
      .from(
        ".gsap-hero-bar",
        {
          scaleX: 0,
          transformOrigin: "left center",
          duration: 0.85,
          stagger: 0.12,
          ease: "power2.out",
          clearProps: "transform",
        },
        "-=0.35",
      );

    gsap.to(".gsap-float-orb", {
      y: -14,
      duration: 3.4,
      repeat: -1,
      yoyo: true,
      ease: "sine.inOut",
    });

    const sections = rootRef.current?.querySelectorAll<HTMLElement>(".gsap-section") ?? [];
    sections.forEach((section) => {
      const items = section.querySelectorAll(".gsap-reveal");
      if (!items.length) return;
      gsap.from(items, {
        y: 24,
        opacity: 0,
        duration: 0.6,
        stagger: 0.07,
        ease: "power3.out",
        clearProps: "transform,opacity",
        scrollTrigger: {
          trigger: section,
          start: "top 90%",
          once: true,
        },
      });
    });

    if (rootRef.current) {
      animateCountElements(rootRef.current);
    }
  }, []);

  useGsapScope(domainGridRef, () => {
    if (isFirstFilterRender.current) {
      isFirstFilterRender.current = false;
      return;
    }
    const cards = domainGridRef.current?.querySelectorAll(".gsap-domain-card");
    if (!cards?.length) return;
    gsap.fromTo(
      cards,
      { y: 16, opacity: 0, scale: 0.98 },
      {
        y: 0,
        opacity: 1,
        scale: 1,
        duration: 0.38,
        stagger: 0.05,
        ease: "power2.out",
        clearProps: "transform,opacity",
      },
    );
  }, [domainFilter]);

  const visibleDomains =
    domainFilter === "all"
      ? domainShowcase
      : domainShowcase.filter((d) => d.category === domainFilter);

  return (
    <div ref={rootRef} className="overflow-x-clip">
      {/* HERO SECTION */}
      <section className="relative border-b border-white/[0.07]">
        <div className="pointer-events-none absolute inset-0 grid-lines opacity-55" aria-hidden />
        <div
          className="gsap-float-orb pointer-events-none absolute -top-24 left-1/2 h-[420px] w-[640px] -translate-x-1/2 rounded-full bg-emerald-500/20 blur-[120px]"
          aria-hidden
        />

        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 lg:grid-cols-[1.05fr_0.95fr_auto] lg:py-24">
          {/* Left Hero Narrative */}
          <div>
            <p className="eyebrow-rule gsap-hero-item text-xs uppercase tracking-[0.18em] text-emerald-300">
              AI Resume Intelligence
            </p>
            <h1 className="gsap-hero-item mt-5 font-display text-4xl font-extrabold leading-[1.06] tracking-tight text-white sm:text-5xl lg:text-[3.35rem]">
              Score the resume.{" "}
              <span className="bg-gradient-to-r from-white via-emerald-200 to-emerald-400 bg-clip-text text-transparent">
                Land the role.
              </span>
            </h1>
            <p className="gsap-hero-item mt-5 max-w-lg text-base leading-relaxed text-slate-300">
              ResumeIQ audits your CV against target career taxonomies, pinpoints missing evidence and weak bullets,
              surfaces live matching job posts, and coaches you with a 100% free AI mock interviewer.
            </p>

            <div className="gsap-hero-item mt-8 flex flex-wrap items-center gap-3.5">
              <Link to="/signup">
                <Button size="lg">
                  Analyse my resume
                  <ArrowUpRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link to="/interview">
                <Button variant="secondary" size="lg">
                  <Video className="h-4 w-4" />
                  Try Mock Interview
                </Button>
              </Link>
              <Link to="/pricing">
                <Button variant="outline" size="lg">
                  See pricing
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </div>

            <div className="gsap-hero-item mt-8 flex flex-wrap items-center gap-4 border-t border-white/[0.08] pt-6">
              <div className="flex -space-x-2.5">
                {["MH", "AS", "ZK", "NR"].map((badge) => (
                  <span
                    key={badge}
                    className="grid h-9 w-9 place-items-center rounded-full border-2 border-[#060908] bg-gradient-to-br from-emerald-500/30 to-white/10 text-[0.65rem] font-bold text-white"
                  >
                    {badge}
                  </span>
                ))}
              </div>
              <div>
                <p className="text-xs font-semibold text-white">Built for students, graduates & engineers</p>
                <p className="text-xs text-slate-400">100% free unlimited CV analyses & mock interviews.</p>
              </div>
            </div>
          </div>

          {/* Center Hero Console Card */}
          <div className="gsap-hero-card surface relative p-6 shadow-lift">
            <div className="flex items-center justify-between border-b border-white/[0.07] pb-4">
              <div>
                <p className="label text-emerald-400">Live diagnostic preview</p>
                <p className="mt-1 font-display text-sm font-semibold text-white">Frontend Developer · v3</p>
              </div>
              <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300 ring-1 ring-inset ring-emerald-400/25">
                Strong match
              </span>
            </div>

            <div className="mt-5 flex items-center gap-6">
              <ScoreRing score={86} />
              <div className="flex-1 space-y-3.5">
                {previewScores.map((item) => (
                  <div key={item.label}>
                    <div className="flex items-center justify-between text-xs font-medium text-slate-300">
                      <span>{item.label}</span>
                      <span className="font-mono text-white">{item.score}</span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className="gsap-hero-bar h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-300"
                        style={{ width: `${item.score}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-5 rounded-xl border border-white/[0.08] bg-[#080d0b] p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-emerald-300">AI Suggested Rewrite</p>
                <span className="font-mono text-[0.65rem] text-slate-400">+12 ATS pts</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                “Worked on frontend development” → “Architected modular React + TypeScript interfaces, reducing
                first-contentful paint by 38%.”
              </p>
            </div>

            <div className="mt-4 flex items-center justify-between pt-1">
              <span className="text-[0.7rem] uppercase tracking-wider text-slate-400">Supported pipeline</span>
              <div className="flex items-center gap-2">
                {[
                  { icon: FileText, label: "PDF" },
                  { icon: Cpu, label: "AI" },
                  { icon: Briefcase, label: "Jobs" },
                  { icon: Video, label: "Mock Interview" },
                ].map((tool) => (
                  <span
                    key={tool.label}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-emerald-300"
                    title={tool.label}
                  >
                    <tool.icon className="h-3.5 w-3.5" />
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Right Vertical Metric Stack (inspired by reference hero KPIs) */}
          <div className="grid grid-cols-3 gap-4 border-t border-white/[0.08] pt-6 lg:grid-cols-1 lg:gap-7 lg:border-l lg:border-t-0 lg:pl-7 lg:pt-0">
            <div className="gsap-hero-kpi">
              <p
                className="font-mono text-2xl font-bold tracking-tight text-white sm:text-3xl"
                data-count-to="7"
                data-count-pad="2"
                data-count-suffix="+"
              >
                07+
              </p>
              <p className="mt-1 text-xs text-slate-400">Scoring dimensions</p>
            </div>
            <div className="gsap-hero-kpi">
              <p
                className="font-mono text-2xl font-bold tracking-tight text-white sm:text-3xl"
                data-count-to="16"
                data-count-suffix="+"
              >
                16+
              </p>
              <p className="mt-1 text-xs text-slate-400">Career taxonomies</p>
            </div>
            <div className="gsap-hero-kpi">
              <p
                className="font-mono text-2xl font-bold tracking-tight text-emerald-300 sm:text-3xl"
                data-count-to="100"
                data-count-suffix="%"
              >
                100%
              </p>
              <p className="mt-1 text-xs text-slate-400">Free &amp; unlimited CVs</p>
            </div>
          </div>
        </div>
      </section>

      {/* WHAT WE'RE OFFERING */}
      <section className="gsap-section mx-auto max-w-6xl px-5 py-20">
        <div className="gsap-reveal flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div>
            <p className="eyebrow-rule uppercase text-emerald-300">Our capabilities</p>
            <h2 className="mt-3 font-display text-3xl font-extrabold uppercase tracking-tight text-white sm:text-4xl">
              What ResumeIQ delivers
            </h2>
          </div>
          <div className="flex flex-col items-start gap-3 md:items-end">
            <p className="max-w-md text-xs leading-relaxed text-slate-400 md:text-right">
              Precision parsing, domain-tuned evidence checks, and instant matching roles — built to show its work at
              every step.
            </p>
            <Link to="/features">
              <Button size="sm">All capabilities</Button>
            </Link>
          </div>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {pillars.map((pillar) => (
            <div
              key={pillar.title}
              className="gsap-reveal surface-interactive group flex flex-col justify-between p-6"
            >
              <div>
                <div className="icon-tile transition-transform duration-300 group-hover:-translate-y-0.5">
                  <pillar.icon className="h-5 w-5" aria-hidden />
                </div>
                <h3 className="mt-6 font-display text-lg font-bold text-white">{pillar.title}</h3>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-400">{pillar.body}</p>
              </div>
              <Link
                to="/features"
                className="mt-6 inline-flex items-center gap-1.5 text-xs font-semibold text-white/80 transition-colors group-hover:text-emerald-300"
              >
                Read more
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="gsap-section border-y border-white/[0.07] bg-[#090e0c]">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <div className="gsap-reveal max-w-xl">
            <p className="eyebrow-rule uppercase text-emerald-300">Workflow</p>
            <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Four steps from upload to interview-ready.
            </h2>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((step) => (
              <div key={step.number} className="gsap-reveal surface-interactive p-6">
                <span className="font-mono text-sm font-bold text-emerald-400">{step.number}</span>
                <h3 className="mt-3 font-display text-base font-bold text-white">{step.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-400">{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* INTERACTIVE DOMAIN SHOWCASE (inspired by Portfolio Showcase in reference) */}
      <section className="gsap-section mx-auto max-w-6xl px-5 py-20">
        <div className="gsap-reveal text-center">
          <div className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" />
            Domain intelligence
          </div>
          <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Let&apos;s have a look at our career domains
          </h2>
          <p className="mx-auto mt-2.5 max-w-xl text-sm text-slate-400">
            Each role uses tailored skill aliases and severity weights so your score reflects real industry hiring bars.
          </p>

          <div className="mt-7 flex flex-wrap justify-center gap-2">
            {filterTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDomainFilter(tab.id)}
                className={cn(
                  "rounded-lg border px-4 py-1.5 text-xs font-semibold transition-all",
                  domainFilter === tab.id
                    ? "border-white bg-white text-[#070b09]"
                    : "border-white/15 bg-white/[0.02] text-slate-300 hover:border-emerald-400/40 hover:text-white",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div ref={domainGridRef} className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {visibleDomains.map((item) => (
            <div key={item.title} className="gsap-reveal gsap-domain-card surface-interactive flex flex-col justify-between p-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono text-[0.65rem] font-semibold uppercase tracking-wider text-emerald-300">
                    {item.category}
                  </span>
                  <CheckCircle2 className="h-4 w-4 text-emerald-400/70" />
                </div>
                <h3 className="mt-3.5 font-display text-base font-bold text-white">{item.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">{item.summary}</p>
              </div>
              <div className="mt-4 flex flex-wrap gap-1.5 border-t border-white/[0.07] pt-3">
                {item.skills.map((skill) => (
                  <span
                    key={skill}
                    className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-0.5 text-[0.7rem] text-slate-300"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="gsap-reveal mt-10 flex justify-center">
          <Link to="/signup">
            <Button size="md">
              Explore all 16 domains
              <ArrowUpRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </section>

      {/* FREE AI MOCK INTERVIEW & BEHAVIORAL COACH SHOWCASE */}
      <section className="gsap-section border-t border-white/[0.07] bg-[#0a100e]">
        <div className="mx-auto grid max-w-6xl gap-8 px-5 py-20 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
          <div className="gsap-reveal">
            <div className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-emerald-300">
              <Video className="h-3.5 w-3.5" />
              New · 100% Free
            </div>
            <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              AI Mock Interview &amp; Behavioral Coach
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Turn your parsed resume and analysis gaps into an adaptive live interview. MediaPipe FaceLandmarker and
              Browser Web Speech run 100% locally in your browser — zero video ever leaves your device.
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                  <Eye className="h-4 w-4" /> Local Eye Contact &amp; Posture
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  Real-time gaze alignment, head-tilt stability, and engagement badges via MediaPipe.
                </p>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                  <Mic className="h-4 w-4" /> Live Voice, Pace &amp; Fillers
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  Browser SpeechRecognition tracks WPM, hesitation pauses, and filler words while AI speaks aloud.
                </p>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link to="/interview">
                <Button size="md">
                  <Video className="h-4 w-4" />
                  Launch Mock Interview
                </Button>
              </Link>
              <Link to="/features">
                <Button variant="outline" size="md">
                  See how it works
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </div>
          </div>

          <div className="gsap-reveal surface border-emerald-400/20 p-6">
            <div className="flex items-center justify-between border-b border-white/[0.07] pb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                Sample Readiness Scorecard
              </span>
              <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[0.65rem] font-semibold text-emerald-300">
                Zero-Cost Local + Gemini
              </span>
            </div>
            <div className="mt-5 grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl border border-white/[0.08] bg-[#080d0b] p-3">
                <p className="font-mono text-2xl font-bold text-emerald-300">88%</p>
                <p className="mt-1 text-[0.7rem] text-slate-400">Readiness</p>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-[#080d0b] p-3">
                <p className="font-mono text-2xl font-bold text-white">84%</p>
                <p className="mt-1 text-[0.7rem] text-slate-400">Eye Contact</p>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-[#080d0b] p-3">
                <p className="font-mono text-2xl font-bold text-white">134</p>
                <p className="mt-1 text-[0.7rem] text-slate-400">Avg WPM</p>
              </div>
            </div>
            <div className="mt-4 rounded-xl border border-emerald-400/20 bg-emerald-500/[0.06] p-4">
              <p className="text-xs font-semibold text-emerald-300">Live Behavioral + Technical Coaching</p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                “Strong architecture explanation on your FastAPI project! Eye contact stayed at 84% with stable posture—try
                trimming filler words on trade-off follow-ups.”
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* BOTTOM FREE PLAN + CTA BANNER */}
      <section className="gsap-section border-t border-white/[0.07] bg-[#080d0b]">
        <div className="mx-auto grid max-w-6xl gap-8 px-5 py-16 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <div className="gsap-reveal">
            <p className="eyebrow-rule uppercase text-emerald-300">Start today</p>
            <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-white">
              Ready to see where your resume stands?
            </h2>
            <p className="mt-3 max-w-lg text-sm leading-relaxed text-slate-300">
              Upload once, review evidence-backed edits, discover live matching job openings, and export an ATS-safe PDF.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <BarChart3 className="h-4 w-4 text-emerald-400" />
                Deterministic scoring
              </span>
              <span>·</span>
              <span>Live Remotive & Arbeitnow job matching</span>
            </div>
          </div>

          <div className="gsap-reveal surface border-emerald-400/20 bg-gradient-to-br from-[#0e1d16] to-[#0b110e] p-7">
            <BadgeCheck className="h-6 w-6 text-emerald-400" aria-hidden />
            <h3 className="mt-3 font-display text-xl font-bold text-white">Everything included, completely free</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-slate-300">
              <li>Unlimited CV uploads &amp; Gemini AI analyses</li>
              <li>Unlimited free AI Mock Interviews with webcam &amp; voice coaching</li>
              <li>Job description matching, version compare &amp; live job posts</li>
              <li>All 7 ATS-safe PDF builder templates unlocked</li>
            </ul>
            <Link to="/signup" className="mt-6 inline-block">
              <Button size="md">
                Create free account
                <ArrowUpRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
