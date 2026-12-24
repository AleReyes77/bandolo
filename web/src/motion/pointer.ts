/** Botones que atraen el cursor y un punto que lo acompaña y dice qué se puede hacer. */
import gsap from "gsap";
import { all, calm, finePointer } from "../lib/dom";
import type { Page } from "../lib/page";

export function magnetize(page: Page | null, root: ParentNode = page?.main ?? document) {
  if (!finePointer || calm) return;
  for (const button of all("[data-iman]", root)) {
    const x = gsap.quickTo(button, "x", { duration: 0.5, ease: "elastic.out(1, 0.45)" });
    const y = gsap.quickTo(button, "y", { duration: 0.5, ease: "elastic.out(1, 0.45)" });
    button.addEventListener("pointermove", (event) => {
      const box = button.getBoundingClientRect();
      x((event.clientX - box.left - box.width / 2) * 0.28);
      y((event.clientY - box.top - box.height / 2) * 0.4);
    });
    button.addEventListener("pointerleave", () => {
      x(0);
      y(0);
    });
  }
}

const ACTIONS = "a, button, label, summary, video";

export function followPointer() {
  if (!finePointer || calm) return;
  const cursor = document.createElement("div");
  cursor.className = "cursor";
  cursor.dataset.estado = "nada";
  cursor.setAttribute("aria-hidden", "true");
  const text = document.createElement("span");
  cursor.append(text);
  const front = () => (document.querySelector("dialog[open]") ?? document.body).append(cursor);
  front();
  gsap.set(cursor, { xPercent: -50, yPercent: -50 });
  const x = gsap.quickTo(cursor, "x", { duration: 0.28, ease: "power3.out" });
  const y = gsap.quickTo(cursor, "y", { duration: 0.28, ease: "power3.out" });
  const read = (event: PointerEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    const label = target?.closest(ACTIONS) ? null : target?.closest<HTMLElement>("[data-cursor]")?.dataset.cursor;
    const state = label ? "dice" : target?.closest("input, textarea") ? "nada" : target?.closest(ACTIONS) ? "anillo" : "punto";
    if (label) text.textContent = label;
    if (cursor.dataset.estado !== state) cursor.dataset.estado = state;
    // Un diálogo abierto tapa todo lo demás: el punto tiene que estar dentro.
    if (cursor.parentElement !== (target?.closest("dialog") ?? document.body)) front();
  };
  window.addEventListener("pointermove", (event) => {
    x(event.clientX);
    y(event.clientY);
    read(event);
  }, { passive: true });
  // Al bajar sin mover el ratón también cambia lo que hay debajo.
  document.addEventListener("pointerover", read, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => (cursor.dataset.estado = "nada"));
}
