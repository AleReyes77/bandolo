import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { startBooking } from "./booking/form";
import { all, calm, one } from "./lib/dom";
import { Page } from "./lib/page";
import { sound } from "./lib/sound";
import { stretchTitles } from "./motion/dough";
import { enterTheHouse } from "./motion/entrance";
import { openFilm } from "./motion/film";
import { walkTheMetres } from "./motion/metres";
import { followPointer, magnetize } from "./motion/pointer";
import { revealTexts } from "./motion/reveal";
import { cutPhotos } from "./motion/ribbons";
import { measureRolls } from "./motion/rolling";
import { stringUp } from "./motion/strings";
import type { Choreography } from "./scene/choreography";
import { countLoading, cover, lift } from "./ui/curtain";
import { paintSoundButtons, startClock, startSoundButtons, watchSections } from "./ui/details";
import { startMenu } from "./ui/menu";
import { startRouter } from "./ui/router";
import { resizeScroll, smoothScroll } from "./ui/scroll";

gsap.registerPlugin(ScrollTrigger, SplitText);
// Un teléfono que esconde su barra no debe rehacer toda la página.
ScrollTrigger.config({ ignoreMobileResize: true });

const root = document.documentElement;
root.classList.add("con-js");

/** Three.js llega aparte: el texto y el formulario no lo esperan. */
async function openScene(): Promise<Choreography | null> {
  const canvas = one<HTMLCanvasElement>(".escena");
  if (!canvas) return null;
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
    gsap.ticker.add((_, delta) => {
      choreography.frame(window.scrollY, delta / 1000);
      sound.roll(choreography.rolling);
    });
    return choreography;
  } catch (error) {
    // Sin WebGL queda la firma dibujada en SVG y todo lo demás funciona igual.
    console.warn("La escena 3D no está disponible:", error);
    return null;
  }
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

/** Pone en marcha una página. Todo lo que arranca aquí termina con ella. */
function open(main: HTMLElement, scene: Choreography | null): Page {
  const page = new Page(main);
  scene?.photos.clear();
  scene?.reset();
  page.run(() => {
    enterTheHouse(page, scene);
    walkTheMetres(page, scene);
    openFilm(page, scene);
    stretchTitles(page);
    cutPhotos(page, scene);
    revealTexts(page);
    startBooking(page, scene);
  });
  magnetize(page);
  paintSoundButtons();
  for (const form of all<HTMLFormElement>("[data-confirmar]", main)) {
    form.addEventListener("submit", (event) => {
      if (!window.confirm("¿Cancelar la reserva? La mesa quedará libre para otra persona.")) event.preventDefault();
    });
  }
  resizeScroll();
  measureRolls();
  ScrollTrigger.refresh();
  return page;
}

async function start() {
  const loading = countLoading();
  ScrollTrigger.addEventListener("refresh", measureRolls);
  measureRolls();
  smoothScroll();
  startClock();
  startSoundButtons();
  startMenu();
  const strings = one<HTMLCanvasElement>(".cuerdas");
  if (strings) stringUp(strings);

  void loading.add(12);
  const [scene] = await Promise.all([
    openScene().finally(() => void loading.add(48)),
    document.fonts.ready.then(() => void loading.add(30)),
  ]);

  let page = open(one("main")!, scene);
  /** Con una red lenta no se espera a la primera sala: aparece al llegar. */
  const settle = (seconds: number) => Promise.race([scene?.settled, new Promise((done) => window.setTimeout(done, seconds * 1000))]);
  watchSections();
  watchHeight();
  followPointer();
  magnetize(null, one(".barra")!);
  startRouter({
    async leave(quiet) {
      if (quiet) await gsap.to("main", { opacity: 0, duration: calm ? 0 : 0.3 });
      else await cover(scene);
    },
    enter(main) {
      page.close();
      page = open(main, scene);
    },
    async arrive(quiet) {
      if (quiet) gsap.from("main", { opacity: 0, duration: calm ? 0 : 0.5, clearProps: "opacity" });
      else {
        await settle(1.2);
        await lift(scene);
      }
    },
  });

  const top = window.scrollY < 200;
  if (one(".telon--carga")) {
    await settle(4);
    await loading.add(100);
    scene?.draw(top ? 2.6 : 0.6, top ? 0.35 : 0);
    await lift(scene, 1.25);
  } else {
    scene?.draw(top ? 2.4 : 0.6);
  }
}

void start();
