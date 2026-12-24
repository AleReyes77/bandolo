/** Menú a pantalla completa, con una foto por enlace. */
import gsap from "gsap";
import { all, calm, one } from "../lib/dom";
import { sound } from "../lib/sound";
import { pauseScroll } from "./scroll";

export function startMenu() {
  const menu = one<HTMLDialogElement>(".menu");
  const opener = one<HTMLButtonElement>("[data-menu]");
  if (!menu || !opener) return;
  const links = all<HTMLAnchorElement>(".menu__enlaces a", menu);
  const photos = all<HTMLImageElement>(".menu__fotos img", menu);

  const preview = (index: number) => photos.forEach((photo, i) => photo.classList.toggle("vista", i === index));
  links.forEach((link, i) => {
    for (const event of ["pointerenter", "focus"]) link.addEventListener(event, () => {
      if (!photos[i]?.classList.contains("vista")) sound.pluck(i * 2 + 3, 0.25);
      preview(i);
    });
  });

  const close = async () => {
    if (!menu.open) return;
    if (!calm) await gsap.to(menu, { clipPath: "inset(0% 0% 100% 0%)", duration: 0.42, ease: "power3.in" });
    menu.close();
  };
  opener.addEventListener("click", () => {
    // Las fotos se piden la primera vez que se abre, no con la página.
    for (const photo of photos) photo.src ||= photo.dataset.src ?? "";
    menu.showModal();
    pauseScroll(true);
    preview(0);
    if (calm) return void gsap.set(menu, { clipPath: "none" });
    gsap.fromTo(menu, { clipPath: "inset(0% 0% 100% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)", duration: 0.65, ease: "expo.out" });
    gsap.fromTo(links, { yPercent: 105 }, { yPercent: 0, duration: 0.7, ease: "expo.out", stagger: 0.05, delay: 0.08 });
  });
  menu.addEventListener("cancel", (event) => {
    event.preventDefault();
    void close();
  });
  menu.addEventListener("close", () => pauseScroll(false));
  menu.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("a, [data-cerrar-menu]")) void close();
  });
}
