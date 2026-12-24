/**
 * Las cuerdas de la chitarra. Son las líneas de la retícula: están en toda la
 * página, vibran cuando algo las cruza y se juntan en la sección que las explica.
 */
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { all, calm, pageTop } from "../lib/dom";
import { sound } from "../lib/sound";

/** Columnas de la retícula y cuerdas que caben en cada una cuando se juntan. */
const COLUMNS = 12;
const DENSE = 3;
/** En una pantalla estrecha la retícula tiene la mitad de columnas. */
const NARROW = 800;
const COUNT = COLUMNS * DENSE + 1;
const STEPS = 18;

interface Cord {
  x: number;
  /** Cuerda de la retícula: se ve siempre. */
  main: boolean;
  swing: number;
  /** Altura a la que se pulsó, de 0 a 1. */
  at: number;
  born: number;
}

export function stringUp(canvas: HTMLCanvasElement) {
  const pen = canvas.getContext("2d");
  if (!pen) return;
  const cords: Cord[] = Array.from({ length: COUNT }, () => ({ x: 0, main: true, swing: 0, at: 0.5, born: 0 }));
  let [width, height, ratio] = [0, 0, 1];
  let harp: { top: number; bottom: number } | null = null;
  /** De 0 (retícula) a 1 (chitarra). */
  let dense = -1;
  let moving = true;
  let last: { x: number; y: number } | null = null;

  const measure = () => {
    [width, height, ratio] = [canvas.clientWidth, canvas.clientHeight, Math.min(2, window.devicePixelRatio)];
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const margin = parseFloat(getComputedStyle(canvas).getPropertyValue("--orilla")) || width * 0.044;
    const every = width > NARROW ? DENSE : DENSE * 2;
    cords.forEach((cord, i) => {
      cord.x = Math.round(margin + ((width - margin * 2) * i) / (COUNT - 1)) + 0.5;
      cord.main = i % every === 0;
    });
    const section = all("[data-cuerdas]")[0];
    harp = section ? { top: pageTop(section), bottom: pageTop(section) + section.offsetHeight } : null;
    moving = true;
  };

  const strum = (x: number, y: number, touch: boolean) => {
    const before = last ?? { x, y };
    last = { x, y };
    const [from, to] = x > before.x ? [before.x, x] : [x, before.x];
    if (to - from < 0.5 || to - from > width * 0.5) return;
    if (touch && dense < 0.5) return; // en un teléfono solo se tocan en su sección
    cords.forEach((cord, i) => {
      if (cord.x <= from || cord.x > to || (!cord.main && dense < 0.5)) return;
      const speed = Math.min(1, (to - from) / 70);
      Object.assign(cord, { swing: Math.sign(x - before.x) * (3 + speed * (dense > 0.5 ? 17 : 9)), at: y / height, born: performance.now() / 1000 });
      moving = true;
      sound.pluck(i, 0.08 + speed * 0.3 * (dense > 0.5 ? 1 : 0.4), (cord.x / width) * 1.6 - 0.8);
    });
  };

  const draw = () => {
    const scroll = window.scrollY;
    const goal = harp && scroll > harp.top - height * 0.6 && scroll < harp.bottom - height * 0.45 ? 1 : 0;
    if (dense < 0) dense = goal;
    if (dense !== goal) {
      dense = Math.abs(goal - dense) < 0.01 || calm ? goal : dense + (goal - dense) * 0.07;
      moving = true;
    }
    if (!moving) return;
    moving = false;
    const now = performance.now() / 1000;
    // Muy juntas, más tenues: detrás hay texto.
    const full = width > NARROW ? 0.46 : 0.32;
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.clearRect(0, 0, width, height);
    pen.lineWidth = 1;
    cords.forEach((cord, i) => {
      const alpha = cord.main ? 0.24 + dense * (full - 0.24) : dense * full;
      if (alpha < 0.01) return;
      const age = now - cord.born;
      const sway = cord.swing * Math.exp(-age * 2.6);
      pen.strokeStyle = `rgb(126 136 184 / ${alpha})`;
      pen.beginPath();
      if (Math.abs(sway) < 0.15) {
        cord.swing = 0;
        pen.moveTo(cord.x, 0);
        pen.lineTo(cord.x, height);
      } else {
        moving = true;
        const beat = Math.cos(age * (46 + (i % 5) * 5));
        const second = Math.cos(age * (92 + (i % 5) * 10)) * 0.35;
        for (let s = 0; s <= STEPS; s++) {
          const t = s / STEPS;
          // Una cuerda pulsada: el pico nace donde se tocó y se reparte.
          const peak = t < cord.at ? t / Math.max(cord.at, 0.05) : (1 - t) / Math.max(1 - cord.at, 0.05);
          const shape = peak * Math.exp(-age * 5) + Math.sin(Math.PI * t) * (1 - Math.exp(-age * 5));
          pen.lineTo(cord.x + sway * (shape * beat + Math.sin(Math.PI * 2 * t) * second), t * height);
        }
      }
      pen.stroke();
    });
  };

  measure();
  ScrollTrigger.addEventListener("refresh", measure);
  gsap.ticker.add(draw);
  if (calm) return;
  window.addEventListener("pointermove", ({ clientX, clientY, pointerType }) => strum(clientX, clientY, pointerType !== "mouse"), { passive: true });
  for (const end of ["pointerup", "pointercancel"] as const) window.addEventListener(end, ({ pointerType }) => pointerType !== "mouse" && (last = null), { passive: true });
}
