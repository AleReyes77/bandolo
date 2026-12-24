/** Botones que atraen el cursor y una yema que lo acompaña. */
import gsap from "gsap";
import { all, calm, finePointer } from "../lib/dom";

export function magnetize() {
  if (!finePointer || calm) return;
  for (const button of all("[data-iman]")) {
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

export function followPointer() {
  if (!finePointer || calm) return;
  const yolk = document.createElement("div");
  yolk.className = "yema";
  yolk.setAttribute("aria-hidden", "true");
  document.body.append(yolk);
  gsap.set(yolk, { xPercent: -50, yPercent: -50, scale: 0 });
  const x = gsap.quickTo(yolk, "x", { duration: 0.32, ease: "power3.out" });
  const y = gsap.quickTo(yolk, "y", { duration: 0.32, ease: "power3.out" });
  const [wide, tall] = ["scaleX", "scaleY"].map((side) => gsap.quickTo(yolk, side, { duration: 0.28, ease: "power3.out" })) as [gsap.QuickToFunc, gsap.QuickToFunc];
  const size = (value: number) => {
    wide(value);
    tall(value);
  };
  window.addEventListener("pointermove", (event) => {
    x(event.clientX);
    y(event.clientY);
    const target = event.target instanceof Element ? event.target : null;
    size(target?.closest("a, button, label, input, textarea, video, dialog") ? 0 : 1);
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => size(0));
}
