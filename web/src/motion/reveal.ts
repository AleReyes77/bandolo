/** Textos que entran línea por línea y se van igual de rápido. */
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { all, calm } from "../lib/dom";

export function revealTexts() {
  if (calm) return;
  for (const element of all("[data-aparece]")) {
    if (element.matches("figure")) continue; // sus fotos ya entran en tiras
    let trigger: ScrollTrigger | null = null;
    SplitText.create(element, {
      type: "lines",
      mask: "lines",
      autoSplit: true,
      onSplit: ({ lines }) => {
        const show = (visible: boolean, sign: number) =>
          gsap.to(lines, {
            yPercent: visible ? 0 : 108 * sign,
            duration: visible ? 0.6 : 0.32,
            ease: visible ? "expo.out" : "power2.in",
            stagger: visible ? 0.05 : 0.02,
            overwrite: true,
          });
        gsap.set(lines, { yPercent: 108 });
        // Al cambiar el ancho de la ventana las líneas se vuelven a repartir.
        trigger?.kill();
        trigger = ScrollTrigger.create({
          trigger: element,
          start: "top 88%",
          end: "bottom 8%",
          onEnter: () => show(true, 1),
          onLeave: () => show(false, -1),
          onEnterBack: () => show(true, 1),
          onLeaveBack: () => show(false, 1),
        });
      },
    });
  }
}
