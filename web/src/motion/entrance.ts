/**
 * La portada: al bajar se entra al restaurante y, en cualquier punto, se arrastra
 * para mirar hacia los lados, arriba y abajo. Quien sigue bajando vuelve a mirar
 * hacia donde camina.
 */
import gsap from "gsap";
import { all, calm, finePointer, one } from "../lib/dom";
import type { Page } from "../lib/page";
import type { Choreography } from "../scene/choreography";
import { CROSSINGS, STATIONS } from "../scene/rooms";
import { scrollTo } from "../ui/scroll";

const clamp = gsap.utils.clamp(0, 1);
/** Tramo en el que se van los textos de la portada. */
const LEAVING = [0.015, 0.085] as const;
/** Cuándo aparece la invitación a mirar: el hilo ya ha dejado de ser la firma. */
const INVITE = 0.15;

export function enterTheHouse(page: Page, choreography: Choreography | null) {
  const section = one("[data-entrada]", page.main);
  if (!section) return;
  const [view, words, tour, rail] = [one(".portada__fija", section)!, one(".portada__textos", section)!, one(".paseo", section)!, one(".paseo__riel", section)!];
  const doors = all<HTMLButtonElement>("[data-parada]", section);
  const spin = one<HTMLButtonElement>("[data-vuelta]", section)!;

  // Sin 3D queda la foto de la puerta, del alto de una pantalla.
  const settle = () => section.classList.add("portada--quieta");
  if (!choreography) return settle();

  const look = { turn: 0, tilt: 0 };
  const goal = { turn: 0, tilt: 0 };
  /** El ratón, sin pulsar, asoma un poco la mirada. */
  const lean = { x: 0, y: 0 };
  const speed = { turn: 0, tilt: 0 };
  let drag: { id: number; x: number; y: number } | null = null;
  let progress = 0;
  let round: gsap.core.Tween | null = null;

  const where = () => {
    const box = section.getBoundingClientRect();
    return { edge: box.bottom, progress: clamp(-box.top / Math.max(1, box.height - view.offsetHeight)) };
  };
  /** Sin animaciones no se camina: se pasa de una sala a la siguiente. */
  const nearest = (at: number) => STATIONS.reduce((best, station) => (Math.abs(station - at) < Math.abs(best - at) ? station : best));
  const stop = () => {
    round?.kill();
    round = null;
    spin.setAttribute("aria-pressed", "false");
  };

  choreography.entrance = () => {
    const { edge, progress: at } = where();
    const { left, width, top } = rail.getBoundingClientRect();
    return {
      gaze: { progress: calm ? nearest(at) : at, turn: look.turn + lean.x, tilt: look.tilt + lean.y, edge, veil: (window.innerWidth <= 800 ? 0.3 : 0.14) * (1 - clamp(at / LEAVING[1])) },
      line: { left, right: left + width * at, level: top },
    };
  };
  choreography.settled = choreography.openWalk().then(() => {
    section.classList.add("portada--viva");
    view.dataset.cursor = "Mira";
    view.tabIndex = 0;
    view.setAttribute("role", "group");
    view.setAttribute("aria-label", "El restaurante por dentro. Con las flechas izquierda y derecha se mira alrededor");
  }, (error: unknown) => {
    if (!page.open) return;
    console.warn("El recorrido no está disponible:", error);
    choreography.closeWalk();
    settle();
  });
  page.onEnd(() => {
    stop();
    choreography.closeWalk();
    document.body.classList.remove("en-paseo");
  });

  page.tick((_, delta) => {
    const dt = Math.min(0.05, delta / 1000);
    const { edge, progress: at } = where();
    const walked = Math.abs(at - progress);
    progress = at;
    if (edge < -window.innerHeight) return;

    const gone = clamp((at - LEAVING[0]) / (LEAVING[1] - LEAVING[0]));
    words.style.opacity = String(1 - gone);
    words.style.translate = calm ? "" : `0 ${-gone * 4}rem`;
    words.style.visibility = gone === 1 ? "hidden" : "";
    tour.classList.toggle("paseo--dentro", at > INVITE);
    tour.classList.toggle("paseo--fuera", edge < window.innerHeight * 0.94);
    document.body.classList.toggle("en-paseo", edge > window.innerHeight * 0.4);
    const here = CROSSINGS.filter((crossing) => at >= crossing).length;
    for (const [i, door] of doors.entries()) {
      if (i === here) door.setAttribute("aria-current", "location");
      else door.removeAttribute("aria-current");
    }

    if (walked > 0.0004) stop();
    if (!drag && !round) {
      // Al andar, la mirada vuelve al camino por el lado corto.
      const back = Math.exp(-walked * 15);
      const whole = Math.round(goal.turn);
      goal.turn -= whole;
      look.turn -= whole;
      goal.turn = (goal.turn + speed.turn * dt) * back;
      goal.tilt = (goal.tilt + speed.tilt * dt) * back;
      const rest = Math.exp(-dt * 4);
      speed.turn *= rest;
      speed.tilt *= rest;
    }
    goal.tilt = gsap.utils.clamp(-80, 80, goal.tilt);
    const follow = 1 - Math.exp(-dt * (drag ? 22 : 9));
    look.turn += (goal.turn - look.turn) * follow;
    look.tilt += (goal.tilt - look.tilt) * follow;
  });

  const { signal } = page;
  view.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || (event.target as Element).closest("a, button")) return;
    stop();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    speed.turn = speed.tilt = 0;
    view.classList.add("portada--mirando");
    // El dedo decide: si va de lado, mira; si va hacia abajo, el navegador se lo queda y baja.
    if (event.pointerType === "mouse") {
      view.setPointerCapture(event.pointerId);
      event.preventDefault();
    }
  }, { signal });
  view.addEventListener("pointermove", (event) => {
    if (drag?.id !== event.pointerId) {
      if (finePointer && !calm) {
        gsap.to(lean, { x: (event.clientX / window.innerWidth - 0.5) * 0.02, y: (0.5 - event.clientY / window.innerHeight) * 5, duration: 0.9, ease: "power2.out", overwrite: true });
      }
      return;
    }
    const [dx, dy] = [event.clientX - drag.x, event.clientY - drag.y];
    Object.assign(drag, { x: event.clientX, y: event.clientY });
    const turn = -dx * choreography.perPixel() * 1.15;
    const tilt = dy * choreography.perPixel() * 360;
    goal.turn += turn;
    goal.tilt += tilt;
    // La inercia es la media de los últimos gestos, en vueltas y grados por segundo.
    speed.turn = speed.turn * 0.7 + turn * 60 * 0.3;
    speed.tilt = speed.tilt * 0.7 + tilt * 60 * 0.3;
    if (event.pointerType !== "mouse" && !view.hasPointerCapture(event.pointerId)) view.setPointerCapture(event.pointerId);
  }, { signal });
  const release = (event: PointerEvent) => {
    if (drag?.id !== event.pointerId) return;
    drag = null;
    if (calm) speed.turn = speed.tilt = 0;
    view.classList.remove("portada--mirando");
  };
  view.addEventListener("pointerup", release, { signal });
  view.addEventListener("pointercancel", release, { signal });

  // Con teclado: flechas a los lados. Arriba y abajo siguen siendo de la página.
  view.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -0.05, ArrowRight: 0.05 }[event.key];
    if (!step) return;
    event.preventDefault();
    stop();
    goal.turn += step;
  }, { signal });

  spin.addEventListener("click", () => {
    if (round) return stop();
    speed.turn = speed.tilt = 0;
    if (calm) {
      goal.turn += 0.125;
      return;
    }
    spin.setAttribute("aria-pressed", "true");
    round = gsap.to(goal, { turn: goal.turn + 1, tilt: 0, duration: 11, ease: "sine.inOut", onComplete: stop });
  }, { signal });

  for (const [i, door] of doors.entries()) {
    door.addEventListener("click", () => {
      const top = section.getBoundingClientRect().top + window.scrollY;
      scrollTo(top + STATIONS[i]! * (section.offsetHeight - view.offsetHeight), false, 2.6);
    }, { signal });
  }
}
