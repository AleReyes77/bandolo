/** La película se abre desde el hilo: de una rendija a la pantalla completa. */
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type { Choreography } from "../scene/choreography";
import { calm, one } from "../lib/dom";

export function openFilm(choreography: Choreography | null) {
  const section = one(".pelicula");
  const slit = one(".pelicula__rendija");
  const loop = one<HTMLVideoElement>(".pelicula__bucle");
  const cinema = one<HTMLDialogElement>(".cine");
  if (!section || !slit || !loop || !cinema) return;

  // El video se pide cuando ya casi se va a ver.
  new IntersectionObserver(([entry], observer) => {
    if (!entry?.isIntersecting) return;
    observer.disconnect();
    loop.src = loop.dataset.src ?? "";
  }, { rootMargin: "120% 0px" }).observe(section);
  new IntersectionObserver(([entry]) => {
    if (entry?.isIntersecting && !calm && !cinema.open) void loop.play().catch(() => undefined);
    else loop.pause();
  }).observe(slit);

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
  one("[data-pelicula]")?.addEventListener("click", () => {
    cinema.showModal();
    loop.pause();
    void film?.play().catch(() => undefined);
  });
  one("[data-cerrar]")?.addEventListener("click", () => cinema.close());
  cinema.addEventListener("click", (event) => event.target === cinema && cinema.close());
  cinema.addEventListener("close", () => {
    film?.pause();
    if (!calm) void loop.play().catch(() => undefined);
    ScrollTrigger.update();
  });
}
