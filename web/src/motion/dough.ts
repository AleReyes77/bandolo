/**
 * Títulos que se estiran como masa: cada línea cambia el ancho de sus letras
 * hasta llenar el renglón. Es la misma tipografía variable, no una imagen.
 */
import gsap from "gsap";
import { all, calm } from "../lib/dom";
import type { Page } from "../lib/page";
import { pinHeight } from "./rolling";

const [NARROW, WIDE] = [50, 200];
/** Cada ancho distinto es otra fuente que preparar: con enteros se reutilizan. */
const snap = { "--ancho": 1 };
const closed = { "--ancho": NARROW };

/** Busca el ancho de letra con el que la línea llena el renglón. */
function fit(line: HTMLElement, room: number): number {
  const width = (value: number) => {
    line.style.setProperty("--ancho", String(value));
    return line.scrollWidth;
  };
  line.style.fontSize = "";
  const tightest = width(NARROW);
  if (tightest > room) {
    const size = parseFloat(getComputedStyle(line).fontSize);
    line.style.fontSize = `${(size * room * 0.985) / tightest}px`;
    return NARROW;
  }
  let [low, high] = [NARROW, WIDE];
  for (let i = 0; i < 9; i++) {
    const middle = (low + high) / 2;
    if (width(middle) > room) high = middle;
    else low = middle;
  }
  return low;
}

export function stretchTitles(page: Page) {
  // En una pantalla estrecha los renglones se parten: con pocas letras hay sitio para estirarlas.
  const narrow = matchMedia("(max-width: 800px)").matches;
  for (const title of all("[data-masa]", page.main)) {
    const parts = narrow ? all(".masa__parte", title) : [];
    const lines = parts.length ? parts : all(".masa__linea", title);
    title.classList.add("masa--lista");
    let widths: number[] = [];
    const measure = () => {
      const style = getComputedStyle(title);
      const room = title.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      widths = lines.map((line) => Math.floor(fit(line, room)));
      title.style.setProperty("--alto", `${lines.reduce((sum, line) => sum + line.offsetHeight, 0)}px`);
    };
    measure();
    page.onMeasure("refreshInit", measure);
    if (calm) {
      page.onMeasure("refresh", () => lines.forEach((line, i) => line.style.setProperty("--ancho", String(widths[i]))));
      continue;
    }
    const target = (i: number) => widths[i] ?? 100;

    if (title.dataset.masa === "rodillo") {
      page.tick(rollOver(title, lines, target));
      continue;
    }
    if (title.dataset.masa === "carga") {
      gsap.fromTo(lines, closed, { "--ancho": target, duration: 1.1, ease: "expo.out", delay: 0.15, stagger: 0.08, snap });
      continue;
    }
    gsap
      .timeline({ scrollTrigger: { trigger: title, start: "top 96%", end: "bottom 4%", scrub: 0.35, invalidateOnRefresh: true } })
      .fromTo(lines, { ...closed, opacity: 0 }, { "--ancho": target, opacity: 1, duration: 0.28, ease: "power2.out", stagger: 0.07, snap })
      .to(lines, { ...closed, opacity: 0, duration: 0.16, ease: "power2.in", stagger: 0.03, snap }, 0.86);
  }
}

/** Cada renglón espera, estrecho y solo de contorno, a que el rodillo le pase por encima. */
function rollOver(title: HTMLElement, lines: HTMLElement[], target: (i: number) => number) {
  const shown = lines.map(() => -1);
  return () => {
    const box = title.getBoundingClientRect();
    if (box.bottom < -200 || box.top > window.innerHeight + 200) return;
    const height = pinHeight(window.scrollY);
    // Antes de llegar a la sección nada está estirado; después, todo.
    const pin = height ?? (box.top > window.innerHeight / 2 ? -1 : window.innerHeight * 2);
    const waiting = box.top > window.innerHeight * 0.4;
    const step = box.height / lines.length;
    lines.forEach((line, i) => {
      const t = waiting ? 0 : gsap.utils.clamp(0, 1, (pin - box.top - i * step) / step);
      const width = Math.round(NARROW + (target(i) - NARROW) * t * (2 - t));
      if (width === shown[i]) return;
      shown[i] = width;
      line.style.setProperty("--ancho", String(width));
      line.classList.toggle("masa--hecha", t > 0.55);
    });
  };
}
