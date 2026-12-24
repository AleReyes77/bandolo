/**
 * Letra cursiva de un solo trazo. Cada letra es una lista de puntos por los que
 * pasa el hilo; la altura de la «a» mide 1. Las que tienen panza se recorren dos
 * veces por la izquierda, que es como se dobla un hilo de verdad: sin esquinas.
 */
import { relax, spline, type Point, type Vec3 } from "./curve";

interface Letter {
  width: number;
  points: readonly Point[];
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
/** Los puentes de la «m»: el estrecho valle entre dos patas y el arco que sigue. */
const bridge = (x: number): Point[] => [...arc(x, 0.1, 0.09, 0.1, 180, 350), [x + 0.13, 0.5], ...arc(x + 0.37, 0.74, 0.22, 0.26, 160, 0), [x + 0.6, 0.44]];

const BOWL: Point[] = [...arc(0.48, 0.5, 0.44, 0.5, 150, -200), ...arc(0.5, 0.5, 0.42, 0.44, 150, 84)];

const letters: Record<string, Letter> = {
  a: { width: 1.5, points: [[-0.06, 0.3], ...BOWL, [0.84, 0.84], [0.95, 0.52], ...valley(1.18)] },
  c: { width: 1.24, points: [...arc(0.5, 0.5, 0.44, 0.5, 20, 300), [0.98, 0.2]] },
  e: { width: 1.08, points: [[0, 0.34], [0.42, 0.5], [0.72, 0.72], ...arc(0.52, 0.76, 0.22, 0.24, 20, 180), [0.24, 0.46], ...arc(0.56, 0.24, 0.3, 0.24, 190, 320)] },
  i: { width: 0.94, points: [[0, 0.34], ...arc(0.28, 0.88, 0.1, 0.12, 170, 0), [0.38, 0.5], ...valley(0.6)] },
  l: { width: 0.86, points: [[0, 0.34], [0.44, 1.4], ...arc(0.4, 2.12, 0.17, 0.28, 0, 180), [0.2, 1.4], [0.22, 0.6], ...valley(0.48, 0.24)] },
  m: { width: 2.3, points: [[-0.02, 0.34], ...arc(0.27, 0.86, 0.12, 0.14, 165, 0), [0.4, 0.4], ...bridge(0.49), ...bridge(1.18), ...valley(1.98)] },
  o: { width: 1.18, points: [[-0.06, 0.3], ...BOWL, [0.86, 0.86]] },
  r: { width: 1.16, points: [[0, 0.34], [0.2, 0.86], ...arc(0.22, 1.06, 0.1, 0.1, 190, -10), [0.42, 0.9], [0.6, 0.86], [0.64, 0.5], ...valley(0.86)] },
  t: { width: 0.88, points: [[0, 0.34], [0.38, 1.16], ...arc(0.37, 1.7, 0.12, 0.17, 0, 180), [0.23, 1.16], [0.23, 0.56], ...valley(0.48, 0.23)] },
};

/** Inclinación de la letra. */
const SLANT = 0.14;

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
  for (const name of word) {
    const letter = letters[name];
    if (!letter) throw new Error(`Falta dibujar la letra «${name}»`);
    points.push(...letter.points.map(([px, py]) => [px + x, py] as const));
    if (name === "i") dots.push([x + 0.34 + 1.46 * SLANT, 1.46]);
    x += letter.width;
  }
  points.push(...tail.map(([px, py]) => [px + x, py] as const));
  const slanted = points.map(([px, py]) => [px + py * SLANT, py] as const);
  return { line: relax(spline(slanted), 0.05), width: x, dots };
}

/**
 * La firma de la casa. Después de la última letra el trazo vuelve por encima y
 * cruza las dos «t», como quien firma a mano sin levantar la pluma.
 */
export const NAME = "mattarello";
export const FLOURISH: readonly Point[] = [
  [0.14, 0.92], [0.5, 1.12], [0.62, 1.9], [0.1, 2.72], [-1.2, 2.98], [-3.0, 2.72], [-5.0, 1.98], [-6.6, 1.5], [-8.2, 1.36], [-9.35, 1.5],
];
