/**
 * Las fotos aparecen y desaparecen en tiras, como masa que pasa por la chitarra.
 * Con escena 3D y ratón las dibuja la escena; en un teléfono, estas tiras de HTML,
 * que siguen el dedo sin retraso.
 */
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { all, calm, finePointer } from "../lib/dom";
import type { Page } from "../lib/page";
import type { Choreography } from "../scene/choreography";
import type { Reveal } from "../scene/photos";

const STRIPS = 7;
const HIDDEN = 102;

function cut(figure: HTMLElement): HTMLElement[] {
  const image = figure.querySelector("img");
  if (!image) return [];
  const layer = document.createElement("div");
  layer.className = "tiras__capa";
  layer.setAttribute("aria-hidden", "true");
  const strips = Array.from({ length: STRIPS }, (_, i) => {
    const strip = document.createElement("div");
    strip.className = "tira";
    strip.style.left = `${(i * 100) / STRIPS}%`;
    const copy = new Image();
    copy.alt = "";
    copy.src = image.currentSrc || image.src;
    copy.style.setProperty("--tira", String(i));
    strip.append(copy);
    layer.append(strip);
    return strip;
  });
  figure.append(layer);
  figure.classList.add("tiras--cortada");
  return strips;
}

/** Prepara una foto y devuelve cómo mostrarla y ocultarla. */
function ribbon(figure: HTMLElement): Reveal {
  let strips: HTMLElement[] = [];
  let wanted = false;
  const from = (sign: number) => (i: number) => (i % 2 ? sign : -sign) * HIDDEN;
  const move = (visible: boolean, sign: number) => {
    wanted = visible;
    if (!strips.length) return;
    figure.classList.remove("tiras--entera");
    gsap.to(strips, {
      yPercent: visible ? 0 : from(sign),
      duration: visible ? 0.75 : 0.42,
      ease: visible ? "expo.out" : "power3.in",
      stagger: { each: visible ? 0.035 : 0.018, from: sign > 0 ? "start" : "end" },
      overwrite: true,
      // Ya quieta, se ve la foto original: así no asoman las juntas del corte.
      onComplete: () => figure.classList.toggle("tiras--entera", visible),
    });
  };
  const image = figure.querySelector("img");
  figure.classList.add("tiras--espera");
  const prepare = () => {
    if (strips.length) return;
    strips = cut(figure);
    gsap.set(strips, { yPercent: from(1) });
    figure.classList.remove("tiras--espera");
    if (wanted) move(true, 1);
  };
  if (image) {
    const ready = () => void image.decode().then(prepare, prepare);
    if (image.complete && image.naturalWidth) ready();
    else image.addEventListener("load", ready, { once: true });
    // Una foto que no llega no debe dejar un hueco mudo: se ve su texto.
    image.addEventListener("error", () => figure.classList.remove("tiras--espera"), { once: true });
  }
  return { show: (sign = 1) => move(true, sign), hide: (sign = 1) => move(false, sign) };
}

/** `clip` es el marco que la recorta, si no es ella misma. */
export function photo(figure: HTMLElement, scene: Choreography | null, clip?: HTMLElement): Reveal {
  return scene && finePointer ? scene.photos.add(figure, clip) : ribbon(figure);
}

export function cutPhotos(page: Page, scene: Choreography | null) {
  if (calm) return;
  for (const figure of all("[data-tiras]", page.main)) {
    const { show, hide } = photo(figure, scene);
    ScrollTrigger.create({
      trigger: figure,
      start: "top 84%",
      end: "bottom 9%",
      onEnter: () => show(1),
      onLeave: () => hide(-1),
      onEnterBack: () => show(-1),
      onLeaveBack: () => hide(1),
    });
  }
}
