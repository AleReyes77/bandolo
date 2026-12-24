/** Los platos cuelgan del hilo y pasan de lado mientras se baja. */
import gsap from "gsap";
import { all, calm, one } from "../lib/dom";
import type { Choreography } from "../scene/choreography";
import { ribbon } from "./ribbons";

export function walkTheMetres(choreography: Choreography | null) {
  const section = one(".metros");
  const track = one(".recorrido");
  if (!section || !track) return;
  const dishes = all(".plato", track);

  for (const input of all<HTMLInputElement>('.medidas input[name="ver"]')) {
    input.addEventListener("change", () => {
      for (const dish of dishes) dish.classList.toggle("plato--fuera", !dish.dataset.desde?.split(" ").includes(input.value));
      for (const note of all("[data-nota]")) note.hidden = note.dataset.nota !== input.value;
    });
  }
  let shift = 0;
  const last = one(".recorrido__final", track);
  const photo = one(".plato__foto", track);
  if (choreography) {
    choreography.ruler = () => {
      const box = photo?.getBoundingClientRect();
      return {
        right: (last?.getBoundingClientRect().left ?? window.innerWidth) + 20,
        shift,
        // El hilo pasa por el borde de abajo de las fotos.
        level: box ? box.bottom - box.height * 0.1 : window.innerHeight / 2,
      };
    };
  }
  if (calm) {
    track.classList.add("recorrido--manual");
    return;
  }

  const strips = dishes.map((dish) => ({ dish, visible: false, ...ribbon(one(".tiras", dish)!) }));
  const place = () => {
    const box = section.getBoundingClientRect();
    const progress = gsap.utils.clamp(0, 1, -box.top / (box.height - window.innerHeight));
    const near = box.top < window.innerHeight * 0.45 && box.bottom > window.innerHeight * 0.4;
    // Se mide en cada cuadro: elegir menos metros acorta el recorrido.
    shift = progress * Math.max(0, track.scrollWidth - window.innerWidth);
    if (box.top < window.innerHeight && box.bottom > 0) track.style.transform = `translate3d(${-shift}px, 0, 0)`;
    for (const strip of strips) {
      const { left, right } = strip.dish.getBoundingClientRect();
      const visible = near && left < window.innerWidth * 0.94 && right > window.innerWidth * 0.05;
      if (visible === strip.visible) continue;
      strip.visible = visible;
      const sign = left > window.innerWidth / 2 ? 1 : -1;
      if (visible) strip.show(sign);
      else strip.hide(sign);
    }
  };
  gsap.ticker.add(place);
}
