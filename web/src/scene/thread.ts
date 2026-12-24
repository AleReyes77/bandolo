/** El hilo: mezcla dos figuras y sigue el resultado con inercia. */
import { clamp, smoothstep } from "./curve";
import { POINTS, type Shape } from "./shapes";

/** Cuánto se adelanta la punta al resto cuando el hilo cambia de figura. */
const PULL = 0.65;
const REACH = 1.7;
const STIFFNESS = 150;
const DAMPING = 17;

export interface Pose {
  from: Shape;
  to: Shape;
  /** Avance de una figura a la otra, de 0 a 1. */
  mix: number;
  /** Cuánto suben las figuras de salida y de llegada con la página. */
  rise?: { from: number; to: number };
}

export class Thread {
  /** Dos filas de `POINTS` texeles RGBA: posición y grosor; normal. */
  readonly data = new Float32Array(POINTS * 8);
  radius = 0.1;
  ink = 0;
  /** Parte del hilo que se ve, de 0 a 1. */
  drawn = 1;
  pointer: { x: number; y: number } | null = null;

  private readonly position = new Float32Array(POINTS * 3);
  private readonly velocity = new Float32Array(POINTS * 3);
  /** Una pasta estirada a mano nunca tiene el mismo grosor. */
  private readonly thickness = new Float32Array(POINTS);
  private readonly target: [number, number, number] = [0, 0, 0];
  private started = false;

  constructor() {
    for (let i = 0; i < POINTS; i++) {
      this.thickness[i] = 1 + 0.07 * Math.sin(i * 0.043) + 0.05 * Math.sin(i * 0.0171 + 2) + 0.03 * Math.sin(i * 0.121 + 1);
    }
  }

  step(pose: Pose, time: number, dt: number, calm: boolean) {
    const { from, to, mix } = pose;
    const eased = smoothstep(mix);
    this.radius = from.radius + (to.radius - from.radius) * eased;
    this.ink = from.ink + (to.ink - from.ink) * smoothstep(mix * 1.6 - 0.3);
    const h = Math.min(dt, 1 / 30);
    const { position, velocity, target } = this;
    for (let i = 0; i < POINTS; i++) {
      this.aim(i, pose, time, calm);
      const at = i * 3;
      for (let axis = 0; axis < 3; axis++) {
        const goal = target[axis]!;
        if (!this.started || calm) {
          position[at + axis] = goal;
          continue;
        }
        const v = velocity[at + axis]! + ((goal - position[at + axis]!) * STIFFNESS - velocity[at + axis]! * DAMPING) * h;
        velocity[at + axis] = v;
        position[at + axis] = position[at + axis]! + v * h;
      }
    }
    this.started = true;
    this.write();
  }

  /** Dónde debería estar el punto `i` en este momento. */
  private aim(i: number, { from, to, mix, rise }: Pose, time: number, calm: boolean) {
    const at = i * 3;
    const t = i / (POINTS - 1);
    const k = smoothstep(clamp(mix * (1 + PULL) - PULL * (1 - t)));
    const a = this.read(from, at, time);
    const [ax, ay, az] = [a[0], a[1] + (rise?.from ?? 0), a[2]];
    const b = this.read(to, at, time);
    // A medio camino el hilo se levanta de la mesa y ondea.
    const loose = Math.sin(Math.PI * k);
    let x = ax + (b[0] - ax) * k + loose * 0.55 * Math.sin(i * 0.011 + time * 0.7);
    let y = ay + (b[1] + (rise?.to ?? 0) - ay) * k + loose * 0.7 * Math.sin(i * 0.0137 + time * 0.55 + 1);
    let z = az + (b[2] - az) * k + loose * (0.75 + 0.45 * Math.sin(i * 0.017));
    if (!calm) {
      x += 0.018 * Math.sin(time * 0.9 + i * 0.013);
      y += 0.022 * Math.sin(time * 0.75 + i * 0.0105);
      if (this.pointer) {
        const [dx, dy] = [x - this.pointer.x, y - this.pointer.y];
        const distance = Math.hypot(dx, dy);
        if (distance < REACH && distance > 1e-3) {
          const push = (1 - distance / REACH) ** 2;
          x += (dx / distance) * push * 0.75;
          y += (dy / distance) * push * 0.75;
          z += push * 0.35;
        }
      }
    }
    this.target[0] = x;
    this.target[1] = y;
    this.target[2] = z;
  }

  private readonly point: [number, number, number] = [0, 0, 0];

  private read({ line, spin }: Shape, at: number, time: number): [number, number, number] {
    const [x, y, z] = [line[at]!, line[at + 1]!, line[at + 2]!];
    if (spin) {
      const angle = time * spin.speed * Math.PI * 2;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      this.point[0] = spin.x + (x - spin.x) * c - (y - spin.y) * s;
      this.point[1] = spin.y + (x - spin.x) * s + (y - spin.y) * c;
    } else {
      this.point[0] = x;
      this.point[1] = y;
    }
    this.point[2] = z;
    return this.point;
  }

  /** Pasa el hilo a la textura, con una normal que avanza sin torcerse. */
  private write() {
    const { data, position } = this;
    const last = Math.max(1, Math.round(this.drawn * (POINTS - 1)));
    const [ex, ey, ez] = [position[last * 3]!, position[last * 3 + 1]!, position[last * 3 + 2]!];
    // La punta es redonda: sus últimos anillos se aprietan sobre media esfera.
    const back = Math.max(0, last - 4) * 3;
    const [dx, dy, dz] = [ex - position[back]!, ey - position[back + 1]!, ez - position[back + 2]!];
    const reach = Math.hypot(dx, dy, dz) || 1;
    const cap = Math.min(last, Math.max(5, Math.ceil((this.radius * 4) / reach) + 1));
    let [nx, ny, nz] = [0, 0, 1];
    for (let i = 0; i < POINTS; i++) {
      const visible = i <= last;
      const at = i * 3;
      let [x, y, z] = visible ? [position[at]!, position[at + 1]!, position[at + 2]!] : [ex, ey, ez];
      let thick = visible ? this.thickness[i]! * Math.sqrt(1 - (1 - Math.min(1, i / 4)) ** 2) : 0;
      if (visible && last - i < cap) {
        const angle = ((last - i) / cap) * (Math.PI / 2);
        const inside = (this.radius * (1 - Math.cos(angle))) / reach;
        thick *= Math.sin(angle);
        [x, y, z] = [ex - dx * inside, ey - dy * inside, ez - dz * inside];
      }
      const before = Math.max(0, i - 1) * 3;
      const after = Math.min(POINTS - 1, i + 1) * 3;
      let tx = position[after]! - position[before]!;
      let ty = position[after + 1]! - position[before + 1]!;
      let tz = position[after + 2]! - position[before + 2]!;
      const size = Math.hypot(tx, ty, tz) || 1;
      tx /= size;
      ty /= size;
      tz /= size;
      const along = nx * tx + ny * ty + nz * tz;
      nx -= along * tx;
      ny -= along * ty;
      nz -= along * tz;
      const norm = Math.hypot(nx, ny, nz) || 1;
      nx /= norm;
      ny /= norm;
      nz /= norm;
      const row = i * 4;
      data[row] = x;
      data[row + 1] = y;
      data[row + 2] = z;
      data[row + 3] = thick;
      const normal = (POINTS + i) * 4;
      data[normal] = nx;
      data[normal + 1] = ny;
      data[normal + 2] = nz;
    }
  }
}
