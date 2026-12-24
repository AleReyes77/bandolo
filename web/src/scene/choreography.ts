/**
 * Relaciona el desplazamiento de la página con la figura del hilo: cada sección
 * con `data-hilo` pide la suya y el hilo pasa de una a otra mientras se baja.
 */
import gsap from "gsap";
import { all, calm, finePointer, pageTop } from "../lib/dom";
import { clamp, lerp } from "./curve";
import { POINTS, type Shape, type ShapeName } from "./shapes";
import { Stage } from "./stage";
import type { Pose } from "./thread";

interface Stop {
  name: string;
  /** Tramo de desplazamiento en el que el hilo toma esta figura. */
  start: number;
  end: number;
  /** Principio de la sección. */
  top: number;
}

/** El recorrido de platos, en píxeles de la ventana. */
export interface Ruler {
  right: number;
  shift: number;
  level: number;
}

export class Choreography {
  metres = 7;
  /** Figura que se impone a la del desplazamiento, como el lazo al reservar. */
  forced: ShapeName | null = null;
  ruler: (() => Ruler) | null = null;
  /** Mientras algo tapa la escena por completo no hace falta dibujarla. */
  hidden = false;

  private stops: Stop[] = [];
  private readonly force = { mix: 0 };
  private readonly plate = { from: 7, to: 7, mix: 1 };
  private time = 0;

  constructor(private readonly stage: Stage) {
    this.measure();
    if (finePointer && !calm) {
      window.addEventListener("pointermove", (event) => (this.stage.thread.pointer = this.stage.toScene(event.clientX, event.clientY)), { passive: true });
      document.documentElement.addEventListener("pointerleave", () => (this.stage.thread.pointer = null));
    }
  }

  measure() {
    const vh = window.innerHeight;
    this.stops = all("[data-hilo]").map((section, i) => {
      const top = pageTop(section);
      return { name: section.dataset.hilo ?? "", top, start: i ? top - vh * 0.92 : -1, end: i ? top - vh * 0.22 : 0 };
    });
  }

  /** El hilo se escribe solo, una vez, al llegar. */
  draw(seconds: number) {
    if (calm) return;
    gsap.fromTo(this.stage.thread, { drawn: 0.02 }, { drawn: 1, duration: seconds, ease: "power2.inOut" });
  }

  /** Cambia el tamaño del nido según los metros pedidos. */
  serve(metres: number) {
    if (metres === this.plate.to) return;
    Object.assign(this.plate, { from: this.plate.to, to: metres, mix: 0 });
    gsap.to(this.plate, { mix: 1, duration: calm ? 0 : 1.1, ease: "power2.inOut", overwrite: true });
  }

  impose(name: ShapeName) {
    this.forced = name;
    gsap.to(this.force, { mix: 1, duration: calm ? 0 : 1.3, ease: "power2.inOut" });
  }

  frame(scroll: number, dt: number) {
    if (this.hidden || !this.stops.length) return;
    this.time += dt;
    const { index, mix } = this.locate(scroll);
    const next = this.stops[index]!;
    const previous = this.stops[Math.max(0, index - 1)]!;
    this.updateRuler([previous.name, next.name].includes("regla"));

    // En un teléfono el plato va sobre el formulario: sube con él para no taparlo.
    const lift = ({ name, top }: Stop) => (name === "plato" && this.stage.narrow ? this.stage.length(Math.max(0, scroll - top)) : 0);
    const rise = { from: lift(previous), to: lift(next) };
    let pose: Pose = { from: this.shape(previous.name), to: this.shape(next.name), mix, rise };
    if (next.name === "plato" && mix === 1 && this.plate.mix < 1) {
      pose = { from: this.shape(`plato${this.plate.from}`), to: this.shape(`plato${this.plate.to}`), mix: this.plate.mix, rise: { from: rise.to, to: rise.to } };
    }
    if (this.forced) pose = { from: pose.to, to: this.shape(this.forced), mix: this.force.mix, rise: { from: rise.to, to: 0 } };

    this.stage.dotScale = next.name === "ciao" ? clamp((mix - 0.8) * 5) : 0;
    this.stage.shadow = lerp(0.52, 0.34, pose.from.ink + (pose.to.ink - pose.from.ink) * pose.mix);
    this.stage.frame(pose, this.time, dt, calm);
  }

  private locate(scroll: number) {
    let index = 0;
    while (index + 1 < this.stops.length && this.stops[index + 1]!.start <= scroll) index++;
    const { start, end } = this.stops[index]!;
    const mix = index ? clamp((scroll - start) / (end - start)) : 1;
    // Sin animaciones, la figura cambia de una vez a mitad de camino.
    return { index, mix: calm ? Math.round(mix) : mix };
  }

  private shape(name: string): Shape {
    const { shapes } = this.stage.set;
    const resolved = name === "plato" ? `plato${this.plate.to}` : name;
    return shapes[resolved as ShapeName] ?? shapes.margen;
  }

  /** El hilo de la carta termina justo después del último plato. */
  private updateRuler(active: boolean) {
    if (!active || !this.ruler) return;
    const { right, shift, level } = this.ruler();
    const { halfWidth } = this.stage;
    const tip = this.stage.toScene(right, level);
    const walked = this.stage.toScene(shift, 0).x + halfWidth;
    const line = this.stage.set.shapes.regla.line;
    const left = -halfWidth - 1.2;
    const end = Math.min(halfWidth + 1.2, tip.x);
    for (let i = 0; i < POINTS; i++) {
      const t = i / (POINTS - 1);
      const x = lerp(left, end, t);
      const along = x + walked;
      const curl = Math.max(0, 1 - (end - x) / 1.4);
      line[i * 3] = x - curl * curl * 0.5;
      line[i * 3 + 1] = tip.y + Math.sin(along * 1.05) * 0.3 + Math.sin(along * 0.43 + 1) * 0.2 - curl * curl * 0.9;
      line[i * 3 + 2] = 0.05;
    }
  }
}
