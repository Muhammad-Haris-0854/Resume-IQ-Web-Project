import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, type RefObject } from "react";

gsap.registerPlugin(ScrollTrigger);

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Run a GSAP animation setup inside a React ref scope and revert cleanly on unmount.
 */
export function useGsapScope(
  scopeRef: RefObject<HTMLElement | null>,
  setup: (ctx: gsap.Context) => void,
  deps: readonly unknown[] = [],
) {
  useEffect(() => {
    const el = scopeRef.current;
    if (!el || prefersReducedMotion()) return;
    const ctx = gsap.context((self) => {
      setup(self);
    }, el);
    return () => ctx.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/**
 * Animate numeric counters matching `[data-count-to]` from 0 to their target integer/float.
 */
export function animateCountElements(container: HTMLElement) {
  const nodes = container.querySelectorAll<HTMLElement>("[data-count-to]");
  nodes.forEach((node) => {
    const target = Number(node.dataset.countTo ?? 0);
    const suffix = node.dataset.countSuffix ?? "";
    const prefix = node.dataset.countPrefix ?? "";
    const pad = Number(node.dataset.countPad ?? 0);
    const state = { value: 0 };

    gsap.to(state, {
      value: target,
      duration: 1.35,
      ease: "power3.out",
      scrollTrigger: {
        trigger: node,
        start: "top 90%",
        once: true,
      },
      onUpdate: () => {
        const rounded = Math.round(state.value);
        const text = pad > 0 ? String(rounded).padStart(pad, "0") : String(rounded);
        node.textContent = `${prefix}${text}${suffix}`;
      },
    });
  });
}

export { gsap, ScrollTrigger };
