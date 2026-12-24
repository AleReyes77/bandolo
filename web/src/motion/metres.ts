/**
 * Los platos cuelgan del hilo. Con ratón pasan de lado mientras se baja; en una
 * pantalla táctil se deslizan con el dedo, que es el gesto que ya se conoce.
 */
import gsap from "gsap";
import { all, calm, finePointer, one } from "../lib/dom";
import type { Page } from "../lib/page";
import type { Choreography } from "../scene/choreography";
import { photo } from "./ribbons";

export function walkTheMetres(page: Page, choreography: Choreography | null) {
  const section = one(".metros", page.main);
  const track = one(".recorrido", page.main);
  if (!section || !track) return;
  const dishes = all(".plato", track);
  const swipe = calm || !finePointer;
  section.classList.toggle("metros--dedo", swipe);

  for (const input of all<HTMLInputElement>('.medidas input[name="ver"]', section)) {
    input.addEventListener("change", () => {
      for (const dish of dishes) dish.classList.toggle("plato--fuera", !dish.dataset.desde?.split(" ").includes(input.value));
      for (const note of all("[data-nota]", section)) note.hidden = note.dataset.nota !== input.value;
      if (swipe) track.scrollTo({ left: 0, behavior: calm ? "instant" : "smooth" });
    });
  }
  let shift = 0;
  const last = one(".recorrido__final", track);
  const first = one(".plato__foto", track);
  if (choreography) {
    choreography.ruler = () => {
      const box = first?.getBoundingClientRect();
      return {
        right: (last?.getBoundingClientRect().left ?? window.innerWidth) + 20,
        shift: swipe ? track.scrollLeft : shift,
        // El hilo pasa por el borde de abajo de las fotos.
        level: box ? box.bottom - box.height * 0.1 : window.innerHeight / 2,
      };
    };
  }
  if (calm) return;

  const strips = dishes.map((dish) => ({ dish, visible: false, ...photo(one(".tiras", dish)!, choreography, dish) }));
  page.tick(() => {
    const box = section.getBoundingClientRect();
    if (!swipe) {
      const progress = gsap.utils.clamp(0, 1, -box.top / (box.height - window.innerHeight));
      // Se mide en cada cuadro: elegir menos metros acorta el recorrido.
      shift = progress * Math.max(0, track.scrollWidth - window.innerWidth);
      if (box.top < window.innerHeight && box.bottom > 0) track.style.transform = `translate3d(${-shift}px, 0, 0)`;
    }
    const near = box.top < window.innerHeight * 0.45 && box.bottom > window.innerHeight * 0.4;
    for (const strip of strips) {
      const { left, right } = strip.dish.getBoundingClientRect();
      const visible = near && left < window.innerWidth * 0.94 && right > window.innerWidth * 0.05;
      if (visible === strip.visible) continue;
      strip.visible = visible;
      const sign = left > window.innerWidth / 2 ? 1 : -1;
      if (visible) strip.show(sign);
      else strip.hide(sign);
    }
  });
}
