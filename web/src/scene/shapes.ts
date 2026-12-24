/**
 * Las figuras que forma el hilo. El alto de la pantalla mide 10 unidades y el
 * centro es (0, 0); el ancho depende de la ventana. El índice 0 es el principio
 * del hilo y el último, la punta: el bandolo.
 */
import { lerp, relax, resample, spline, stack, type Point, type Vec3 } from "./curve";
import { write } from "./script";

export const POINTS = 1600;
export const HALF_HEIGHT = 5;
/** Por debajo de esta proporción la ventana es la de un teléfono en vertical. */
export const NARROW = 0.85;

export interface Shape {
  line: Float32Array;
  radius: number;
  /** 0: pasta de yema. 1: pasta de tinta de calamar. */
  ink: number;
  /** Centro y vueltas por segundo, si la figura gira. */
  spin?: { x: number; y: number; speed: number };
}

export type ShapeName =
  | "palabra" | "marco" | "madeja" | "linea" | "regla" | "nido" | "plato3" | "plato7" | "plato12" | "lazo" | "suelto" | "margen" | "ciao";

export interface ShapeSet {
  shapes: Record<ShapeName, Shape>;
  /** Punto de la «i» de «ciao» y tamaño de su letra. */
  dot: { x: number; y: number; size: number };
}

const TAU = Math.PI * 2;

function pack(line: Vec3[], radius: number, ink = 0): Shape {
  const even = stack(resample(line, POINTS), radius, 1);
  const flat = new Float32Array(POINTS * 3);
  even.forEach((point, i) => flat.set(point, i * 3));
  return { line: flat, radius, ink };
}

/** Un nido de pasta visto desde arriba. */
function nest(x: number, y: number, size: number, turns: number): Vec3[] {
  const line: Vec3[] = [];
  const steps = turns * 48;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = t * turns * TAU;
    const wander = 0.5 + 0.3 * Math.sin(angle * 0.381 + 1) + 0.2 * Math.sin(angle * 0.173);
    const reach = size * lerp(0.42, 1, wander) * (1 + 0.05 * Math.sin(angle * 2.3));
    const drift = size * 0.13;
    line.push([
      x + Math.cos(angle) * reach + drift * Math.sin(angle * 0.29),
      y + Math.sin(angle) * reach * 0.97 + drift * Math.cos(angle * 0.23),
      0,
    ]);
  }
  // La punta se despega en espiral, para que se pueda encontrar.
  const loose = [0.35, 0.7, 1.05, 1.35].map((angle, i): Point => {
    const reach = size * (1.03 + i * 0.065);
    return [x + Math.cos(angle) * reach, y + Math.sin(angle) * reach];
  });
  return relax([...line.slice(0, -4), ...spline([line.at(-4)!, ...loose]).slice(1)], size * 0.1);
}

/** Una madeja: muchas vueltas alrededor de un hueco. Sale por la izquierda, sin quebrarse. */
function skein(x: number, y: number, rx: number, ry: number, loops: number, exit: Point[]): Vec3[] {
  const line: Vec3[] = [];
  const steps = Math.round((loops + 0.5 - 0.6 / TAU) * 60);
  for (let i = 0; i <= steps; i++) {
    const angle = (i / 60) * TAU + 0.6;
    const jitter = 1 + 0.085 * Math.sin(angle * 0.37) + 0.05 * Math.sin(angle * 1.71 + 2);
    line.push([x + Math.cos(angle) * rx * jitter, y + Math.sin(angle) * ry * jitter, 0]);
  }
  return [...line, ...spline([line.at(-1)!, ...exit]).slice(1)];
}

export function buildShapes(aspect: number): ShapeSet {
  const w = HALF_HEIGHT * aspect;
  const narrow = aspect < NARROW;

  // Portada: el nombre, de lado a lado.
  // En ventanas muy anchas y bajas manda el alto, para no chocar con el menú.
  const size = Math.min(1.57, (w * 2 * (narrow ? 0.86 : 0.82)) / 9.3);
  const baseline = narrow ? 1.1 : 0.15;
  const left = -w + (w * 2 - 9.3 * size) / 2;
  const drop = (baseline + (narrow ? 2.1 : 3.6)) / size;
  const word = write(
    "bandolo",
    [[-left / size - w / size - 1.4, 1.1], [-1.5, 0.42], [-0.95, 0.06]],
    [[0.12, 0.86], [0.44, 0.58], [0.5, -0.1], [0.3, -drop * 0.45], [0.42, -drop * 0.8], [0.2, -drop]],
  );
  const placed = word.line.map(([x, y, z]): Vec3 => [x * size + left, y * size + baseline, z]);

  // Despedida.
  const farewell = narrow ? (w * 2 * 0.8) / 4.9 : Math.min(1.75, (w * 1.1) / 4.9);
  const bye = write("ciao", [], [[0.1, 0.86], [0.7, 0.62], [1.3, 0.86], [1.9, 0.6]]);
  const byeLeft = -((bye.width + (narrow ? 0 : 1)) * farewell) / 2;
  const byeBase = narrow ? 1.7 : 0.75;
  const dot = bye.dots[0] ?? [0, 0];

  const frame: Point[] = narrow
    ? [[-w - 1, 3.9], [-w * 0.4, 4.35], [w * 0.4, 3.7], [w * 0.95, 4.1], [w * 0.75, 2.9], [w + 0.5, 2.2], [w + 0.9, 0], [w + 0.5, -2.4], [w * 0.7, -3.2], [w * 0.2, -3.5], [-w * 0.3, -3.1], [-w * 0.6, -4.1], [-w - 1, -3.6]]
    : [[-w - 1, 3.4], [-w * 0.62, 4.35], [-w * 0.3, 3.75], [w * 0.05, 4.45], [w * 0.4, 3.8], [w * 0.72, 4.4], [w * 0.95, 3.6], [w * 0.8, 2.9], [w * 0.9, 1.2], [w * 1.02, -0.6], [w * 0.88, -2.6], [w * 0.94, -3.9], [w * 0.6, -4.3], [w * 0.3, -3.7], [0, -4.4], [-w * 0.34, -3.8], [-w * 0.6, -4.4], [-w - 1, -3.6]];

  const bow: Point[] = [
    [-1.9, -2.9], [-1.5, -1.7], [-0.6, -0.5], [0.15, 0.15], [1.4, 1.35], [2.7, 1.5], [3.0, 0.5], [2.1, -0.35], [0.7, -0.15], [-0.3, 0.1],
    [-1.6, 0.0], [-2.9, 0.55], [-2.8, 1.55], [-1.5, 1.4], [-0.3, 0.45], [0.2, -0.25], [0.45, 0.2], [0.05, 0.5], [-0.32, 0.1], [0.3, -0.5], [1.3, -1.6], [1.9, -2.7],
  ];
  const [bowX, bowY, bowSize] = narrow ? [0, -3.1, 0.58] : [w * 0.6, 0.4, Math.min(1.08, w * 0.12)];

  const wave = (x: number, sway: number, phase = 0): Vec3[] =>
    Array.from({ length: 120 }, (_, i): Vec3 => {
      const t = i / 119;
      return [x + Math.sin(t * 9 + phase) * sway + Math.sin(t * 21) * sway * 0.25, lerp(5.8, -5.8, t), 0];
    });

  const straight: Vec3[] = [[-w - 1.5, 0, 0], [w + 1.5, 0, 0]];
  const plate = (turns: number) => {
    const [x, y, reach] = narrow ? [w * 0.62, 3.55, 1.15] : [w * 0.62, 0.1, Math.min(2.9, w * 0.34)];
    return { ...pack(nest(x, y, reach, turns), narrow ? 0.055 : 0.1, 1), spin: { x, y, speed: 0.035 } };
  };
  const [ringX, ringY] = narrow ? [w * 0.35, -1.2] : [w * 0.5, -0.1];
  const [nestX, nestY, nestSize] = narrow ? [w * 0.95, -4.7, 1.5] : [-w * 0.98, -4.5, 3.2];

  return {
    dot: { x: byeLeft + dot[0] * farewell, y: byeBase + dot[1] * farewell, size: farewell * 0.15 },
    shapes: {
      palabra: pack(placed, size * 0.07),
      marco: pack(relax(spline(frame), 0.12), narrow ? 0.06 : 0.1),
      madeja: pack(
        skein(ringX, ringY, narrow ? w * 0.95 : 3.5, narrow ? 2.7 : 4.1, 8, narrow ? [[-w * 0.68, -2.6], [-w - 0.8, -3.9]] : [[ringX - 3.7, -2.1], [ringX - 4.3, -4], [ringX - 5.6, -6]]),
        narrow ? 0.05 : 0.08,
      ),
      linea: pack(straight, narrow ? 0.05 : 0.07),
      regla: pack(straight, narrow ? 0.06 : 0.1),
      nido: { ...pack(nest(nestX, nestY, nestSize, 15), narrow ? 0.07 : 0.12), spin: { x: nestX, y: nestY, speed: 0.05 } },
      plato3: plate(5),
      plato7: plate(11),
      plato12: plate(19),
      lazo: pack(relax(spline(bow.map(([x, y]) => [x * bowSize + bowX, y * bowSize + bowY] as const)), 0.1), narrow ? 0.075 : 0.14, 1),
      suelto: pack(wave(narrow ? w * 0.8 : w * 0.42, narrow ? 0.4 : 1.6, -1.4), narrow ? 0.06 : 0.12, 1),
      margen: pack(wave(narrow ? w - 0.12 : w - 0.85, narrow ? 0.12 : 0.42), narrow ? 0.05 : 0.09),
      ciao: pack(bye.line.map(([x, y, z]): Vec3 => [x * farewell + byeLeft, y * farewell + byeBase, z]), farewell * 0.07),
    },
  };
}
