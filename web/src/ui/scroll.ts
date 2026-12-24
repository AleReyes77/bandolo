/** Desplazamiento con inercia. Quien pide menos movimiento usa el del navegador. */
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { calm } from "../lib/dom";

let lenis: Lenis | null = null;

export function smoothScroll() {
  if (calm) return;
  const scroller = (lenis = new Lenis({ lerp: 0.12, prevent: (node) => node.closest("dialog, [data-dias]") !== null }));
  scroller.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((time) => scroller.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
}

export function scrollTo(target: number | HTMLElement, immediate = false, duration = 1.3) {
  if (lenis) lenis.scrollTo(target, { immediate, force: true, ...(immediate ? {} : { duration }) });
  else if (typeof target === "number") window.scrollTo({ top: target, behavior: "instant" });
  else target.scrollIntoView({ behavior: "instant" });
}

export function pauseScroll(paused: boolean) {
  if (paused) lenis?.stop();
  else lenis?.start();
}

/** La página cambió de alto: el tope del desplazamiento también. */
export function resizeScroll() {
  lenis?.resize();
}
