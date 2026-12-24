/**
 * El telón es una lámina de masa. El rodillo la extiende hacia arriba para tapar
 * la página que se va y la recoge hacia abajo para mostrar la que llega.
 */
import gsap from "gsap";
import { calm, one } from "../lib/dom";
import { pinHeight } from "../motion/rolling";
import type { Choreography } from "../scene/choreography";

const root = document.documentElement;
const sheet = () => one(".telon")!;
const edge = { y: 0 };

function place(scene: Choreography | null) {
  sheet().style.clipPath = `inset(${edge.y}px 0 0 0)`;
  if (scene) scene.carrying = edge.y;
}

/** Tapa la página, de abajo arriba. */
export async function cover(scene: Choreography | null) {
  if (calm) return;
  // Si el rodillo descansa abajo, sale de ahí; si no, entra por el borde.
  const rest = pinHeight(window.scrollY) ?? 0;
  edge.y = rest > window.innerHeight * 0.6 ? rest : window.innerHeight * 1.12;
  place(scene);
  root.classList.add("con-telon");
  await gsap.to(edge, { y: -window.innerHeight * 0.12, duration: 0.62, ease: "power2.inOut", onUpdate: () => place(scene) });
}

/** Destapa la página. El rodillo termina donde esa página lo necesita. */
export async function lift(scene: Choreography | null, seconds = 0.85) {
  if (!calm) {
    root.classList.add("con-telon");
    edge.y = -window.innerHeight * 0.12;
    place(scene);
    const rest = pinHeight(window.scrollY) ?? window.innerHeight * 1.12;
    await gsap.to(edge, { y: Math.max(rest, window.innerHeight * 0.5), duration: seconds, ease: "power2.inOut", onUpdate: () => place(scene) });
  }
  root.classList.remove("con-telon");
  sheet().classList.remove("telon--carga");
  if (scene) scene.carrying = null;
}

/** La primera visita cuenta lo que falta. El número sigue el avance real de la descarga. */
export function countLoading() {
  const number = one("[data-carga]");
  const counter = { value: 0 };
  let done = 0;
  const show = () => {
    if (!number) return;
    number.textContent = String(Math.round(counter.value));
    number.style.setProperty("--ancho", String(Math.round(50 + counter.value * 1.5)));
  };
  return {
    /** `part` es el porcentaje que aporta lo que acaba de llegar. */
    async add(part: number) {
      done = Math.min(100, done + part);
      if (!number || calm) return;
      await gsap.to(counter, { value: done, duration: 0.32, ease: "power1.out", overwrite: true, onUpdate: show });
    },
  };
}
