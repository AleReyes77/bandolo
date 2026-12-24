/** Curvas como listas de puntos `[x, y, z]`, repartidos a distancias iguales. */

export type Vec3 = [number, number, number];
export type Point = readonly [number, number] | readonly [number, number, number];

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
export const smoothstep = (value: number) => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};

const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Catmull-Rom centrípeta: pasa por todos los puntos sin hacer picos. */
export function spline(points: readonly Point[], steps = 24): Vec3[] {
  const all = points.map(([x, y, z = 0]) => [x, y, z] as Vec3);
  if (all.length < 2) return all;
  const mirror = (a: Vec3, b: Vec3): Vec3 => [2 * a[0] - b[0], 2 * a[1] - b[1], 2 * a[2] - b[2]];
  const p = [mirror(all[0]!, all[1]!), ...all, mirror(all.at(-1)!, all.at(-2)!)];
  const out: Vec3[] = [];
  for (let i = 0; i < p.length - 3; i++) {
    const [p0, p1, p2, p3] = [p[i]!, p[i + 1]!, p[i + 2]!, p[i + 3]!];
    const t1 = Math.sqrt(distance(p0, p1)) || 1e-4;
    const t2 = t1 + (Math.sqrt(distance(p1, p2)) || 1e-4);
    const t3 = t2 + (Math.sqrt(distance(p2, p3)) || 1e-4);
    for (let s = 0; s < steps; s++) {
      const t = lerp(t1, t2, s / steps);
      const axis = (k: 0 | 1 | 2) => {
        const a1 = ((t1 - t) * p0[k] + t * p1[k]) / t1;
        const a2 = ((t2 - t) * p1[k] + (t - t1) * p2[k]) / (t2 - t1);
        const a3 = ((t3 - t) * p2[k] + (t - t2) * p3[k]) / (t3 - t2);
        const b1 = ((t2 - t) * a1 + t * a2) / t2;
        const b2 = ((t3 - t) * a2 + (t - t1) * a3) / (t3 - t1);
        return ((t2 - t) * b1 + (t - t1) * b2) / (t2 - t1);
      };
      out.push([axis(0), axis(1), axis(2)]);
    }
  }
  out.push(all.at(-1)!);
  return out;
}

export function lengthOf(line: readonly Vec3[]): number {
  let total = 0;
  for (let i = 1; i < line.length; i++) total += distance(line[i - 1]!, line[i]!);
  return total;
}

/** Vuelve a repartir una línea en `count` puntos a la misma distancia. */
export function resample(line: readonly Vec3[], count: number): Vec3[] {
  const step = lengthOf(line) / (count - 1);
  const out: Vec3[] = [line[0]!];
  let segment = 1;
  let walked = 0;
  for (let i = 1; i < count - 1; i++) {
    const goal = i * step;
    let size = distance(line[segment - 1]!, line[segment]!);
    while (walked + size < goal && segment < line.length - 1) {
      walked += size;
      segment++;
      size = distance(line[segment - 1]!, line[segment]!);
    }
    const t = size > 0 ? clamp((goal - walked) / size) : 0;
    const [a, b] = [line[segment - 1]!, line[segment]!];
    out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]);
  }
  out.push(line.at(-1)!);
  return out;
}

/** Redondea la línea: promedia cada punto con lo que tiene a `reach` de distancia. */
export function relax(line: readonly Vec3[], reach: number): Vec3[] {
  const even = resample(line, Math.max(8, Math.ceil(lengthOf(line) / (reach / 4))));
  return even.map((point, i) => {
    const sum: Vec3 = [0, 0, 0];
    let weight = 0;
    for (let k = -8; k <= 8; k++) {
      const near = even[clamp(i + k, 0, even.length - 1)]!;
      const w = Math.exp(-(k * k) / 32);
      weight += w;
      sum[0] += near[0] * w;
      sum[1] += near[1] * w;
      sum[2] += near[2] * w;
    }
    return i === 0 || i === even.length - 1 ? point : [sum[0] / weight, sum[1] / weight, sum[2] / weight];
  });
}

/** Promedio móvil en el sitio, con suma corrida. */
function blur(values: Float32Array, reach: number) {
  const source = values.slice();
  const last = source.length - 1;
  let sum = 0;
  for (let k = -reach; k <= reach; k++) sum += source[clamp(k, 0, last)]!;
  for (let i = 0; i <= last; i++) {
    values[i] = sum / (reach * 2 + 1);
    sum += source[Math.min(last, i + reach + 1)]! - source[Math.max(0, i - reach)]!;
  }
}

/**
 * Deja caer la línea sobre la mesa: donde se cruza consigo misma, el tramo más
 * nuevo queda encima del anterior. Devuelve la misma línea con altura.
 */
export function stack(line: Vec3[], radius: number, keep = 0): Vec3[] {
  const reach = radius * 2;
  const step = lengthOf(line) / (line.length - 1);
  const skip = Math.ceil((reach * 1.8) / step);
  const cells = new Map<string, number[]>();
  const key = (x: number, y: number) => `${Math.floor(x / reach)},${Math.floor(y / reach)}`;
  const height = new Float32Array(line.length);
  line.forEach(([x, y], i) => {
    let floor = 0;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const j of cells.get(key(x + dx * reach, y + dy * reach)) ?? []) {
          if (i - j <= skip) continue;
          const other = line[j]!;
          const gap = Math.hypot(other[0] - x, other[1] - y) / reach;
          if (gap < 1) floor = Math.max(floor, height[j]! + reach * Math.sqrt(1 - gap * gap) * 0.92);
        }
      }
    }
    height[i] = floor;
    const cell = key(x, y);
    const list = cells.get(cell);
    if (list) list.push(i);
    else cells.set(cell, [i]);
  });
  // La pasta no da escalones: sube antes de cada cruce y baja después.
  const soft = height.slice();
  const window = Math.max(2, Math.ceil((radius * 7) / step));
  for (let i = 0; i < line.length; i++) {
    let top = 0;
    for (let k = -window; k <= window; k++) {
      const near = height[i + k];
      if (near) top = Math.max(top, near * smoothstep(1 - Math.abs(k) / (window + 1)));
    }
    soft[i] = top;
  }
  // Dos promedios seguidos quitan los picos que quedan entre cruces vecinos.
  for (let pass = 0; pass < 2; pass++) blur(soft, Math.ceil(window / 3));
  return line.map(([x, y, z], i) => [x, y, z * keep + soft[i]!]);
}
