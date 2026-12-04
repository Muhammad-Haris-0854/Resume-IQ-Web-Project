import { useMutation } from "@tanstack/react-query";
import { ArrowUpRight, Bot, Loader2, MessageSquare, RotateCcw, Send, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { useAuth } from "@/hooks/useAuth";
import { ApiError } from "@/lib/api";
import { gsap, prefersReducedMotion } from "@/lib/gsap";
import { cn } from "@/lib/utils";
import { assistantApi } from "@/services/assistant";
import type { AssistantMessage } from "@/types";

const QUICK_PROMPTS = [
  "Walk me through how ResumeIQ works",
  "How is my resume score calculated?",
  "How does the AI Mock Interview work?",
  "How do I match my CV with live jobs?",
];

const WELCOME_MESSAGE: AssistantMessage = {
  role: "assistant",
  content:
    "Hi! I'm your **ResumeIQ Personal Instructor**. Ask me how to get a higher ATS score, use Related Job Posts, build a PDF resume, or ace the AI Mock Interview — all 100% free & unlimited.",
  suggestions: [
    { label: "Upload & Analyse CV", to: "/resumes/upload" },
    { label: "Try Mock Interview", to: "/interview" },
  ],
};

function renderFormattedLines(text: string) {
  return text.split("\n").map((line, lineIdx) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <p key={lineIdx} className={cn(lineIdx > 0 && "mt-1.5", !line.trim() && "h-1.5")}>
        {parts.map((part, partIdx) =>
          part.startsWith("**") && part.endsWith("**") ? (
            <strong key={partIdx} className="font-semibold text-white">
              {part.slice(2, -2)}
            </strong>
          ) : (
            <span key={partIdx}>{part}</span>
          ),
        )}
      </p>
    );
  });
}

export function AssistantWidget() {
  const { session, me } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<AssistantMessage[]>([WELCOME_MESSAGE]);

  const panelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || !panelRef.current || prefersReducedMotion()) return;
    gsap.fromTo(
      panelRef.current,
      { opacity: 0, y: 18, scale: 0.96 },
      { opacity: 1, y: 0, scale: 1, duration: 0.28, ease: "power3.out" },
    );
  }, [open]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, open]);

  const chatMutation = useMutation({
    mutationFn: (text: string) =>
      assistantApi.chat(
        {
          message: text,
          history: messages
            .slice(-10)
            .map((m) => ({ role: m.role, content: m.content })),
          current_path: location.pathname,
        },
        Boolean(session),
      ),
    onSuccess: (data) => {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: data.reply, suggestions: data.suggestions },
      ]);
    },
    onError: (error) => {
      const msg =
        error instanceof ApiError
          ? error.message
          : "I couldn't reach the instructor service right now. Please try again.";
      setMessages((prev) => [...prev, { role: "assistant", content: msg }]);
    },
  });

  const sendMessage = (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || chatMutation.isPending) return;
    setMessages((prev) => [...prev, { role: "user", content: trimmed }]);
    setInput("");
    chatMutation.mutate(trimmed);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    sendMessage(input);
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3">
      {open && (
        <div
          ref={panelRef}
          className="flex h-[520px] max-h-[80vh] w-[calc(100vw-2.5rem)] max-w-[395px] flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0a0f0d]/95 text-ink shadow-lift backdrop-blur-xl"
          role="dialog"
          aria-label="ResumeIQ Personal Instructor chat"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-white/[0.08] bg-gradient-to-r from-[#0e2017] to-[#0b110e] px-4 py-3.5">
            <div className="flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-white text-[#070b09] shadow-sm">
                <Bot className="h-4 w-4" aria-hidden />
              </span>
              <div>
                <p className="font-display text-sm font-bold text-white">ResumeIQ Instructor</p>
                <p className="flex items-center gap-1.5 text-[0.7rem] text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  {me?.profile.full_name
                    ? `Coaching ${me.profile.full_name.split(" ")[0]} · 100% Free`
                    : "Personal AI Guide · 100% Free"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Reset conversation"
                aria-label="Reset conversation"
                onClick={() => setMessages([WELCOME_MESSAGE])}
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Close instructor chat"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4 text-xs leading-relaxed">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={cn("flex flex-col", msg.role === "user" ? "items-end" : "items-start")}
              >
                <div
                  className={cn(
                    "max-w-[88%] rounded-2xl px-3.5 py-2.5",
                    msg.role === "user"
                      ? "bg-white font-medium text-[#070b09]"
                      : "border border-white/[0.08] bg-[#121916] text-slate-200",
                  )}
                >
                  {msg.role === "assistant" ? renderFormattedLines(msg.content) : msg.content}
                </div>
                {msg.role === "assistant" && msg.suggestions && msg.suggestions.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {msg.suggestions.map((item) => (
                      <button
                        key={`${idx}-${item.to}`}
                        type="button"
                        onClick={() => {
                          navigate(item.to);
                          setOpen(false);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 text-[0.7rem] font-medium text-emerald-300 transition hover:border-emerald-400/50 hover:bg-emerald-500/20"
                      >
                        {item.label}
                        <ArrowUpRight className="h-3 w-3" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {messages.length === 1 && !chatMutation.isPending && (
              <div className="pt-1">
                <p className="mb-2 flex items-center gap-1 text-[0.68rem] font-semibold uppercase tracking-wider text-slate-400">
                  <Sparkles className="h-3 w-3 text-emerald-400" /> Quick questions
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => sendMessage(prompt)}
                      className="rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-left text-[0.72rem] text-slate-300 transition hover:border-emerald-400/40 hover:bg-white/[0.07] hover:text-white"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {chatMutation.isPending && (
              <div className="flex items-center gap-2 rounded-2xl border border-white/[0.08] bg-[#121916] px-3.5 py-2.5 text-xs text-slate-300 w-fit">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
                Instructor is thinking…
              </div>
            )}
          </div>

          {/* Composer */}
          <form onSubmit={handleSubmit} className="border-t border-white/[0.08] bg-[#080d0b] p-3">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask anything about ResumeIQ…"
                maxLength={2000}
                className="flex-1 rounded-xl border border-white/15 bg-[#0c1310] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400/70 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!input.trim() || chatMutation.isPending}
                aria-label="Send message"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#070b09] transition hover:bg-emerald-50 disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Floating Launcher Pill */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={open ? "Close ResumeIQ Instructor" : "Ask ResumeIQ Instructor"}
        className="group inline-flex items-center gap-2.5 rounded-full border border-emerald-400/30 bg-white px-4 py-2.5 text-xs font-bold text-[#070b09] shadow-lift transition-all hover:scale-[1.03] hover:bg-emerald-50 active:scale-[0.98]"
      >
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600" />
        </span>
        {open ? <X className="h-4 w-4" /> : <MessageSquare className="h-4 w-4" />}
        <span>{open ? "Close Guide" : "Ask Instructor"}</span>
      </button>
    </div>
  );
}
