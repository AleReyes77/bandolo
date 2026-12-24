import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import Lenis from "lenis";
import { startBooking } from "./booking/form";
import { all, calm, one, pageTop } from "./lib/dom";
import { stretchTitles } from "./motion/dough";
import { openFilm } from "./motion/film";
import { walkTheMetres } from "./motion/metres";
import { followPointer, magnetize } from "./motion/pointer";
import { revealTexts } from "./motion/reveal";
import { cutPhotos } from "./motion/ribbons";
import type { Choreography } from "./scene/choreography";

gsap.registerPlugin(ScrollTrigger, SplitText);
// Un teléfono que esconde su barra no debe rehacer toda la página.
ScrollTrigger.config({ ignoreMobileResize: true });

const root = document.documentElement;
root.classList.add("con-js");

/** Three.js llega aparte: el texto y el formulario no lo esperan. */
async function openScene(): Promise<Choreography | null> {
  const canvas = one<HTMLCanvasElement>(".escena");
  if (!canvas || !one("[data-hilo]")) return null;
  try {
    const [{ Stage }, { Choreography }] = await Promise.all([import("./scene/stage"), import("./scene/choreography")]);
    const stage = new Stage(canvas);
    const choreography = new Choreography(stage);
    root.classList.add("con-escena");
    let width = window.innerWidth;
    let timer = 0;
    window.addEventListener("resize", () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (window.innerWidth !== width || !matchMedia("(pointer: coarse)").matches) stage.resize();
        width = window.innerWidth;
      }, 140);
    });
    ScrollTrigger.addEventListener("refresh", () => choreography.measure());
    canvas.addEventListener("webglcontextlost", () => root.classList.remove("con-escena"));
    canvas.addEventListener("webglcontextrestored", () => root.classList.add("con-escena"));
    return choreography;
  } catch (error) {
    // Sin WebGL queda la firma dibujada en SVG y todo lo demás funciona igual.
    console.warn("La escena 3D no está disponible:", error);
    return null;
  }
}

/** El fondo toma el color de la sección que pasa por la mitad de la pantalla. */
function watchTones() {
  let marks: { top: number; tone: string }[] = [];
  const measure = () => (marks = all("main [data-tono], .pie[data-tono]").map((it) => ({ top: pageTop(it), tone: it.dataset.tono ?? "" })));
  let turn = window.scrollY;
  const paint = () => {
    const middle = window.scrollY + window.innerHeight * 0.55;
    const tone = marks.findLast(({ top }) => top <= middle)?.tone;
    if (tone && document.body.dataset.tono !== tone) document.body.dataset.tono = tone;
    const away = window.scrollY > window.innerHeight * 0.6;
    document.body.classList.toggle("bajando", away);
    // Unos píxeles de margen para que un temblor del dedo no la mueva.
    if (Math.abs(window.scrollY - turn) > 6) {
      document.body.classList.toggle("sin-barra", away && window.scrollY > turn);
      turn = window.scrollY;
    }
  };
  measure();
  paint();
  ScrollTrigger.addEventListener("refresh", measure);
  gsap.ticker.add(paint);
}

function smoothScroll() {
  if (calm) return;
  const lenis = new Lenis({ lerp: 0.12, anchors: true, prevent: (node) => node.closest("dialog, [data-dias]") !== null });
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
}

/** Si el contenido crece, como el formulario al elegir hora, se vuelve a medir dónde empieza cada sección. */
function watchHeight() {
  let height = root.scrollHeight;
  let timer = 0;
  new ResizeObserver(() => {
    if (Math.abs(root.scrollHeight - height) < 2) return;
    height = root.scrollHeight;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => ScrollTrigger.refresh(), 60);
  }).observe(document.body);
}

async function start() {
  await document.fonts.ready;
  const choreography = await openScene();
  smoothScroll();
  walkTheMetres(choreography);
  openFilm(choreography);
  stretchTitles();
  cutPhotos();
  revealTexts();
  magnetize();
  followPointer();
  startBooking(choreography);
  ScrollTrigger.refresh();
  watchTones();
  watchHeight();
  choreography?.draw(window.scrollY > 200 ? 0.6 : 2.4);

  for (const form of all<HTMLFormElement>("[data-confirmar]")) {
    form.addEventListener("submit", (event) => {
      if (!window.confirm("¿Cancelar la reserva? La mesa quedará libre para otra persona.")) event.preventDefault();
    });
  }
  if (choreography) gsap.ticker.add((_, delta) => choreography.frame(window.scrollY, delta / 1000));
}

void start();
