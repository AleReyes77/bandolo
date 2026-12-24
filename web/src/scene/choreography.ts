/**
 * Relaciona el desplazamiento de la página con la escena: cada sección con
 * `data-hilo` pide una figura del hilo, y el rodillo sigue los bordes.
 */
import gsap from "gsap";
import { all, calm, finePointer, pageTop } from "../lib/dom";
import { pinHeight } from "../motion/rolling";
import { clamp, lerp } from "./curve";
import { HALF_HEIGHT, POINTS, type Shape, type ShapeName } from "./shapes";
import { Stage } from "./stage";
import type { Pose } from "./thread";
import { Walk, type Gaze } from "./walk";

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

/** La portada: hacia dónde se mira y el hilo que crece con el camino, en píxeles. */
export interface Entrance {
  gaze: Gaze;
  line: { left: number; right: number; level: number };
}

export class Choreography {
  /** Figura que se impone a la del desplazamiento, como el lazo al reservar. */
  forced: ShapeName | null = null;
  ruler: (() => Ruler) | null = null;
  entrance: (() => Entrance) | null = null;
  /** Se cumple cuando la página ya se puede enseñar. */
  settled: Promise<unknown> = Promise.resolve();
  /** Mientras algo tapa la escena por completo no hace falta dibujarla. */
  hidden = false;
  /** Durante un cambio de página el rodillo lleva el telón. */
  carrying: number | null = null;
  /** Velocidad a la que rueda, de 0 a 1, para el sonido. */
  rolling = 0;

  private stops: Stop[] = [];
  private readonly force = { mix: 0 };
  private readonly plate = { from: 7, to: 7, mix: 1 };
  private time = 0;
  private scroll = window.scrollY;
  private mouse: { x: number; y: number } | null = null;

  constructor(private readonly stage: Stage) {
    this.measure();
    if (finePointer && !calm) {
      window.addEventListener("pointermove", (event) => this.touch(event), { passive: true });
      document.documentElement.addEventListener("pointerleave", () => (this.mouse = this.stage.thread.pointer = this.stage.photos.pointer = null));
    }
  }

  get photos() {
    return this.stage.photos;
  }

  openWalk() {
    return this.stage.openWalk(calm);
  }

  closeWalk() {
    this.entrance = null;
    this.stage.closeWalk();
  }

  /** Vueltas que se gira la mirada por cada píxel que se arrastra. */
  perPixel() {
    return Walk.perPixel(window.innerWidth, window.innerHeight);
  }

  /** El cursor aparta el hilo, empuja el rodillo y levanta harina. */
  private touch({ clientX, clientY }: PointerEvent) {
    const { thread, pin, dust, photos } = this.stage;
    const at = this.stage.toScene(clientX, clientY);
    const before = this.mouse ?? at;
    this.mouse = thread.pointer = at;
    photos.pointer = { x: clientX, y: clientY };
    const [dx, dy] = [at.x - before.x, at.y - before.y];
    if (pin.touches(at.x, at.y)) {
      pin.push(at.x, clamp(-dy * 0.9 + Math.abs(dx) * 0.12, -1.2, 1.2));
      for (let i = 0; i < 3; i++) dust.puff(at.x, at.y, dx * 3, dy * 3 + 0.4, 1.6);
    } else if (Math.hypot(dx, dy) > 0.12) {
      dust.puff(at.x, at.y, dx * 2, dy * 2, 0.7);
    }
  }

  measure() {
    const vh = window.innerHeight;
    this.stops = all("[data-hilo]").map((section, i) => {
      const top = pageTop(section);
      return { name: section.dataset.hilo ?? "", top, start: i ? top - vh * 0.92 : -1, end: i ? top - vh * 0.22 : 0 };
    });
  }

  /** Al llegar a otra página nada queda impuesto de la anterior. */
  reset() {
    this.forced = null;
    this.force.mix = 0;
    this.ruler = null;
    this.settled = Promise.resolve();
    this.hidden = false;
    this.scroll = window.scrollY;
    this.measure();
  }

  /** El hilo se escribe solo, una vez, al llegar. */
  draw(seconds: number, delay = 0) {
    if (calm) return;
    this.stage.thread.drawn = 0.004;
    gsap.to(this.stage.thread, { drawn: 1, duration: seconds, delay, ease: "power2.inOut" });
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
    if ((this.hidden && this.carrying === null) || !this.stops.length) return;
    this.time += dt;
    const { index, mix } = this.locate(scroll);
    const next = this.stops[index]!;
    const previous = this.stops[Math.max(0, index - 1)]!;
    this.updateRuler([previous.name, next.name].includes("regla"));
    const entrance = this.entrance?.() ?? null;
    if (entrance && [previous.name, next.name].includes("paso")) this.updateTrack(entrance.line);

    // En un teléfono el plato va sobre el formulario: sube con él para no taparlo.
    const lift = ({ name, top }: Stop) => (name === "plato" && this.stage.narrow ? this.stage.length(Math.max(0, scroll - top)) : 0);
    const rise = { from: lift(previous), to: lift(next) };
    let pose: Pose = { from: this.shape(previous.name), to: this.shape(next.name), mix, rise };
    if (next.name === "plato" && mix === 1 && this.plate.mix < 1) {
      pose = { from: this.shape(`plato${this.plate.from}`), to: this.shape(`plato${this.plate.to}`), mix: this.plate.mix, rise: { from: rise.to, to: rise.to } };
    }
    if (this.forced) pose = { from: pose.to, to: this.shape(this.forced), mix: this.force.mix, rise: { from: rise.to, to: 0 } };

    this.roll(scroll, dt);
    this.stage.dotScale = next.name === "ciao" ? clamp((mix - 0.8) * 5) : 0;
    this.stage.frame(pose, this.time, dt, calm, entrance?.gaze ?? null);
  }

  private roll(scroll: number, dt: number) {
    const { pin, dust, photos } = this.stage;
    const speed = this.stage.length(scroll - this.scroll) / Math.max(dt, 1 / 240);
    this.scroll = scroll;
    photos.push += (clamp(speed * 0.014, -0.55, 0.55) * (calm ? 0 : 1) - photos.push) * Math.min(1, dt * 9);

    const height = this.carrying ?? pinHeight(scroll);
    pin.y = height === null ? null : this.stage.toScene(0, height).y;
    this.stage.curtain = this.carrying;
    dust.strength = calm ? 0 : lerp(dust.strength, document.body.dataset.tono === "harina" ? 0 : 1, Math.min(1, dt * 4));
    const pace = Math.abs(pin.rolled) / Math.max(dt, 1 / 240);
    this.rolling = lerp(this.rolling, pin.y === null ? 0 : clamp(pace / 14), Math.min(1, dt * 10));
    if (calm || pin.y === null || pace < 1.5) return;
    // El rodillo levanta harina por delante, más cuanto más corre.
    const side = Math.sign(pin.rolled);
    for (let i = 0; i < Math.min(5, pace / 4); i++) {
      dust.puff((Math.random() * 2 - 1) * pin.reach * 0.8, pin.y + side * pin.radius * 0.9, 0, side * pace * 0.12, 1.5);
    }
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

  /** Mientras se entra al restaurante, el hilo mide lo andado. */
  private updateTrack({ left, right, level }: Entrance["line"]) {
    const [from, to] = [this.stage.toScene(left, level), this.stage.toScene(right, level)];
    const { line } = this.stage.set.shapes.paso;
    for (let i = 0; i < POINTS; i++) {
      const x = lerp(-this.stage.halfWidth - 1.2, Math.max(from.x, to.x), i / (POINTS - 1));
      line[i * 3] = x;
      line[i * 3 + 1] = from.y + Math.sin(x * 1.7) * 0.045;
      line[i * 3 + 2] = 0.05;
    }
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
    // En una ventana más baja que alta la onda ocupa menos.
    const sway = Math.min(1, halfWidth / HALF_HEIGHT);
    for (let i = 0; i < POINTS; i++) {
      const t = i / (POINTS - 1);
      const x = lerp(left, end, t);
      const along = x + walked;
      const curl = Math.max(0, 1 - (end - x) / 1.4);
      line[i * 3] = x - curl * curl * 0.5;
      line[i * 3 + 1] = tip.y + (Math.sin(along * 1.05) * 0.3 + Math.sin(along * 0.43 + 1) * 0.2) * sway - curl * curl * 0.9;
      line[i * 3 + 2] = 0.05;
    }
  }
}
