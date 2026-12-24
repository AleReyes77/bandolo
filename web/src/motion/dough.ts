/**
 * Títulos que se estiran como masa: cada línea cambia el ancho de sus letras
 * hasta llenar el renglón. Es la misma tipografía variable, no una imagen.
 */
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { all, calm } from "../lib/dom";

const [NARROW, WIDE] = [50, 200];
/** Cada ancho distinto es otra fuente que preparar: con enteros se reutilizan. */
const snap = { "--ancho": 1 };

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

export function stretchTitles() {
  for (const title of all("[data-masa]")) {
    const lines = all(".masa__linea", title);
    title.classList.add("masa--lista");
    let widths: number[] = [];
    const measure = () => {
      const style = getComputedStyle(title);
      const room = title.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      widths = lines.map((line) => Math.floor(fit(line, room)));
      title.style.setProperty("--alto", `${lines.reduce((sum, line) => sum + line.offsetHeight, 0)}px`);
    };
    measure();
    ScrollTrigger.addEventListener("refreshInit", measure);
    if (calm) {
      ScrollTrigger.addEventListener("refresh", () => lines.forEach((line, i) => line.style.setProperty("--ancho", String(widths[i]))));
      continue;
    }
    const target = (i: number) => widths[i] ?? 100;
    const closed = { "--ancho": NARROW };

    if (title.dataset.masa === "carga") {
      gsap.fromTo(lines, closed, { "--ancho": target, duration: 1.1, ease: "expo.out", delay: 0.15, stagger: 0.08, snap });
      continue;
    }
    const pinned = title.dataset.masa === "paso";
    const timeline = gsap.timeline({
      scrollTrigger: {
        trigger: pinned ? title.closest("section") : title,
        start: pinned ? "top 40%" : "top 96%",
        end: pinned ? "bottom 70%" : "bottom 4%",
        scrub: 0.35,
        invalidateOnRefresh: true,
      },
    });
    timeline
      .fromTo(lines, { ...closed, opacity: 0 }, { "--ancho": target, opacity: 1, duration: 0.28, ease: "power2.out", stagger: 0.07, snap })
      .to(lines, { ...closed, opacity: 0, duration: 0.16, ease: "power2.in", stagger: 0.03, snap }, pinned ? 0.84 : 0.86);
  }
}
