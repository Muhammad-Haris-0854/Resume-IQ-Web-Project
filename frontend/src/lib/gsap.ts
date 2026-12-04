import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

gsap.registerPlugin(ScrollTrigger);
gsap.config({ nullTargetWarn: false });
ScrollTrigger.config({ ignoreMobileResize: true });

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Run a GSAP animation setup inside a React ref scope before first paint,
 * refresh ScrollTrigger after web fonts settle, and revert cleanly on unmount.
 */
export function useGsapScope(
  scopeRef: RefObject<HTMLElement | null>,
  setup: (ctx: gsap.Context) => void,
  deps: readonly unknown[] = [],
) {
  const setupRef = useRef(setup);
  setupRef.current = setup;

  useIsomorphicLayoutEffect(() => {
    const el = scopeRef.current;
    if (!el || prefersReducedMotion()) return;
    const ctx = gsap.context((self) => {
      setupRef.current(self);
    }, el);

    const rafId = window.requestAnimationFrame(() => ScrollTrigger.refresh());
    let cancelled = false;
    if (document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) ScrollTrigger.refresh();
      });
    }

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      ctx.revert();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/**
 * Animate numeric counters matching `[data-count-to]` from 0 to their target integer.
 */
export function animateCountElements(container: HTMLElement) {
  const nodes = container.querySelectorAll<HTMLElement>("[data-count-to]");
  nodes.forEach((node) => {
    const target = Number(node.dataset.countTo ?? 0);
    const suffix = node.dataset.countSuffix ?? "";
    const prefix = node.dataset.countPrefix ?? "";
    const pad = Number(node.dataset.countPad ?? 0);
    const state = { value: 0 };

    const format = (val: number) => {
      const rounded = Math.round(val);
      const text = pad > 0 ? String(rounded).padStart(pad, "0") : String(rounded);
      return `${prefix}${text}${suffix}`;
    };

    gsap.to(state, {
      value: target,
      duration: 1.25,
      ease: "power3.out",
      scrollTrigger: {
        trigger: node,
        start: "top 95%",
        once: true,
      },
      onUpdate: () => {
        node.textContent = format(state.value);
      },
      onComplete: () => {
        node.textContent = format(target);
      },
    });
  });
}

export { gsap, ScrollTrigger };
