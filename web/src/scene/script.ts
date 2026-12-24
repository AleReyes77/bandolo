/**
 * Letra cursiva de un solo trazo. Cada letra es una lista de puntos por los que
 * pasa el hilo; la altura de la «a» mide 1. Las que tienen panza se recorren dos
 * veces por la izquierda, que es como se dobla un hilo de verdad: sin esquinas.
 */
import { relax, spline, type Point, type Vec3 } from "./curve";

interface Letter {
  width: number;
  /** Puntos si el hilo llega por abajo. */
  low: readonly Point[];
  /** Puntos si llega por arriba, después de una «b» o una «o». */
  high?: readonly Point[];
}

/** Arco de elipse en el sentido del reloj; los ángulos, en grados. */
function arc(cx: number, cy: number, rx: number, ry: number, from: number, to: number): Point[] {
  const steps = Math.max(2, Math.round(Math.abs(to - from) / 40));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const angle = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
    return [cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)] as const;
  });
}

/** El valle que une una letra con la siguiente. */
const valley = (x: number, radius = 0.2): Point[] => arc(x, radius, radius, radius, 205, 325);

const BOWL: Point[] = [...arc(0.48, 0.5, 0.44, 0.5, 150, -200), ...arc(0.5, 0.5, 0.42, 0.44, 150, 84)];
const FROM_LOW: Point[] = [[-0.06, 0.3]];
const FROM_HIGH: Point[] = [[-0.02, 0.8]];

const letters: Record<string, Letter> = {
  a: ((): Letter => {
    const body: Point[] = [...BOWL, [0.84, 0.84], [0.95, 0.52], ...valley(1.18)];
    return { width: 1.5, low: [...FROM_LOW, ...body], high: [...FROM_HIGH, ...body] };
  })(),
  b: {
    width: 1.42,
    low: [[-0.5, 0.14], [0.02, 0.66], [0.38, 1.5], ...arc(0.28, 2.12, 0.18, 0.28, 0, 180), [0.06, 1.4], [0.06, 0.6], ...arc(0.5, 0.42, 0.43, 0.43, 190, 400), ...arc(0.7, 0.79, 0.13, 0.13, 60, 270), [0.98, 0.7]],
  },
  c: { width: 1.24, low: [...arc(0.5, 0.5, 0.44, 0.5, 20, 300), [0.98, 0.2]] },
  d: ((): Letter => {
    const body: Point[] = [...BOWL, [0.86, 1.16], [1.12, 1.6], ...arc(1.07, 2.12, 0.16, 0.28, 0, 180), [0.92, 1.4], [0.95, 0.6], ...valley(1.18)];
    return { width: 1.5, low: [...FROM_LOW, ...body], high: [...FROM_HIGH, ...body] };
  })(),
  i: { width: 0.94, low: [[0.0, 0.34], ...arc(0.28, 0.88, 0.1, 0.12, 170, 0), [0.38, 0.5], ...valley(0.6)] },
  l: ((): Letter => {
    const body: Point[] = [...arc(0.4, 2.12, 0.17, 0.28, 0, 180), [0.2, 1.4], [0.22, 0.6], ...valley(0.48, 0.24)];
    return { width: 0.86, low: [[0.0, 0.34], [0.44, 1.4], ...body], high: [[0.12, 0.98], [0.46, 1.5], ...body] };
  })(),
  n: {
    width: 1.62,
    low: [[-0.02, 0.34], ...arc(0.27, 0.86, 0.12, 0.14, 165, 0), [0.4, 0.4], ...arc(0.49, 0.1, 0.09, 0.1, 180, 350), [0.62, 0.5], ...arc(0.86, 0.74, 0.22, 0.26, 160, 0), [1.09, 0.44], ...valley(1.3)],
  },
  o: { width: 1.18, low: [...FROM_LOW, ...BOWL, [0.86, 0.86]], high: [...FROM_HIGH, ...BOWL, [0.86, 0.86]] },
};

/** Inclinación de la letra. */
const SLANT = 0.14;

const ENDS_HIGH = new Set(["b", "o"]);

export interface Written {
  line: Vec3[];
  width: number;
  /** Centro de cada «i», para ponerle el punto. */
  dots: [number, number][];
}

/** Escribe una palabra de un trazo. `lead` y `tail` se suman antes y después. */
export function write(word: string, lead: readonly Point[] = [], tail: readonly Point[] = []): Written {
  const points: Point[] = [...lead];
  const dots: [number, number][] = [];
  let x = 0;
  let previous = "";
  for (const name of word) {
    const letter = letters[name];
    if (!letter) throw new Error(`Falta dibujar la letra «${name}»`);
    const shape = ENDS_HIGH.has(previous) && letter.high ? letter.high : letter.low;
    points.push(...shape.map(([px, py]) => [px + x, py] as const));
    if (name === "i") dots.push([x + 0.34 + 1.46 * SLANT, 1.46]);
    x += letter.width;
    previous = name;
  }
  points.push(...tail.map(([px, py]) => [px + x, py] as const));
  const slanted = points.map(([px, py]) => [px + py * SLANT, py] as const);
  return { line: relax(spline(slanted), 0.05), width: x, dots };
}
