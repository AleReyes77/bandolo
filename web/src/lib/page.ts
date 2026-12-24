/**
 * Una página abierta. Al pasar a otra sin recargar, todo lo que esta puso en
 * marcha (animaciones, escuchas, observadores) se apaga de una vez.
 */
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export class Page {
  private readonly control = new AbortController();
  private readonly context = gsap.context(() => undefined);
  private readonly ends: (() => void)[] = [];

  constructor(readonly main: HTMLElement) {}

  /** Para `addEventListener`: la escucha termina con la página. */
  get signal() {
    return this.control.signal;
  }

  get open() {
    return !this.control.signal.aborted;
  }

  /** Lo que se anime dentro queda a cargo de la página. */
  run(work: () => void) {
    this.context.add(work);
  }

  onEnd(work: () => void) {
    this.ends.push(work);
  }

  /** Trabajo de cada cuadro. */
  tick(work: gsap.TickerCallback) {
    gsap.ticker.add(work);
    this.onEnd(() => gsap.ticker.remove(work));
  }

  onMeasure(when: "refresh" | "refreshInit", work: () => void) {
    ScrollTrigger.addEventListener(when, work);
    this.onEnd(() => ScrollTrigger.removeEventListener(when, work));
  }

  /** Avisa cuando un elemento entra o sale; `once`, solo la primera vez que entra. */
  watch(element: Element, work: (visible: boolean) => void, { margin = "0px", once = false } = {}) {
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.at(-1)!.isIntersecting;
      if (once && !visible) return;
      if (once) observer.disconnect();
      work(visible);
    }, { rootMargin: margin });
    observer.observe(element);
    this.onEnd(() => observer.disconnect());
  }

  close() {
    this.control.abort();
    for (const end of this.ends) end();
    this.context.revert();
  }
}
