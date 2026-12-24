/** Los detalles que acompañan todo el recorrido: hora, capítulo, tono y sonido. */
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { all, one, pageTop } from "../lib/dom";
import { sound } from "../lib/sound";

/** La hora del restaurante, no la de quien mira. */
export function startClock() {
  const format = new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
  const tell = () => {
    for (const clock of all("[data-hora]")) clock.textContent = format.format(new Date());
  };
  tell();
  window.setInterval(tell, 10_000);
}

export function startSoundButtons() {
  document.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("[data-sonido]")) sound.toggle();
  });
  sound.watch(paintSoundButtons);
}

/** Cada página trae sus propios botones: al llegar deben decir si ya está sonando. */
export function paintSoundButtons() {
  for (const button of all("[data-sonido]")) {
    button.setAttribute("aria-pressed", String(sound.on));
    button.classList.toggle("sonido--suena", sound.on);
  }
}

interface Mark {
  top: number;
  /** Una lámina trae su propio fondo: la página toma su color cuando ya la cubre entera. */
  sheet: boolean;
  tone: string | undefined;
  chapter: string | undefined;
}

/** El fondo toma el color de la sección que pasa por la mitad de la pantalla y el índice, su nombre. */
export function watchSections() {
  let marks: Mark[] = [];
  const [index, number, name] = [one(".indice"), one("[data-indice]"), one("[data-indice-nombre]")];
  const measure = () => {
    marks = all("main [data-tono], .pie[data-tono]").map((it) => ({ top: pageTop(it), sheet: it.classList.contains("lamina"), tone: it.dataset.tono, chapter: it.dataset.capitulo }));
  };
  let turn = window.scrollY;
  let shown: string | undefined;
  const paint = () => {
    const { body } = document;
    const middle = window.scrollY + window.innerHeight * 0.55;
    const mark = marks.findLast(({ top }) => top <= middle);
    const tone = marks.findLast(({ top, sheet }) => top <= (sheet ? window.scrollY + 40 : middle))?.tone;
    if (tone && body.dataset.tono !== tone) body.dataset.tono = tone;
    if (index && number && name && mark?.chapter !== shown) {
      shown = mark?.chapter;
      index.classList.toggle("indice--visible", Boolean(shown));
      if (shown) [number.textContent, name.textContent] = shown.split("|") as [string, string];
    }
    const away = window.scrollY > window.innerHeight * 0.6;
    body.classList.toggle("bajando", away);
    // Unos píxeles de margen para que un temblor del dedo no la mueva.
    if (Math.abs(window.scrollY - turn) > 6) {
      body.classList.toggle("sin-barra", away && window.scrollY > turn);
      turn = window.scrollY;
    }
  };
  measure();
  paint();
  ScrollTrigger.addEventListener("refresh", measure);
  gsap.ticker.add(paint);
}
