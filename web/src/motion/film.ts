/** La película se abre desde el hilo: de una rendija a la pantalla completa. */
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type { Choreography } from "../scene/choreography";
import { calm, one } from "../lib/dom";
import type { Page } from "../lib/page";
import { pauseScroll } from "../ui/scroll";

export function openFilm(page: Page, choreography: Choreography | null) {
  const section = one(".pelicula");
  const slit = one(".pelicula__rendija");
  const loop = one<HTMLVideoElement>(".pelicula__bucle");
  const cinema = one<HTMLDialogElement>(".cine");
  if (!section || !slit || !loop || !cinema) return;

  // El video se pide cuando ya casi se va a ver.
  page.watch(section, () => (loop.src = loop.dataset.src ?? ""), { margin: "120% 0px", once: true });
  page.watch(slit, (visible) => {
    if (visible && !calm && !cinema.open) void loop.play().catch(() => undefined);
    else loop.pause();
  });

  if (!calm) {
    const cover = (progress: number) => {
      if (choreography) choreography.hidden = progress > 0.34 && progress < 0.97;
    };
    gsap
      .timeline({
        scrollTrigger: {
          trigger: section, start: "top 12%", end: "bottom bottom", scrub: 0.3,
          onUpdate: ({ progress }) => cover(progress), onLeave: () => cover(1), onLeaveBack: () => cover(0),
        },
      })
      .fromTo(slit, { clipPath: "inset(49.9% 0% 49.9% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)", duration: 0.3, ease: "power2.inOut" })
      .fromTo(loop, { scale: 1.25 }, { scale: 1, duration: 0.45, ease: "power1.out" }, 0)
      .fromTo(".pelicula__titulo > *", { yPercent: 60, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.12, stagger: 0.03 }, 0.26)
      .to({}, { duration: 0.5 });
  }

  const film = cinema.querySelector("video");
  const opener = one("[data-pelicula]");
  // Al acercarse al botón se adelanta la descarga: al pulsarlo empieza enseguida.
  for (const event of ["pointerenter", "focus"]) opener?.addEventListener(event, () => film && (film.preload = "auto"), { once: true });
  opener?.addEventListener("click", () => {
    cinema.showModal();
    pauseScroll(true);
    loop.pause();
    void film?.play().catch(() => undefined);
  });
  one("[data-cerrar]")?.addEventListener("click", () => cinema.close());
  cinema.addEventListener("click", (event) => event.target === cinema && cinema.close());
  cinema.addEventListener("close", () => {
    film?.pause();
    pauseScroll(false);
    if (!calm) void loop.play().catch(() => undefined);
    ScrollTrigger.update();
  });
}
