/**
 * El plano del restaurante. Cada sala es una foto de 360° proyectada sobre paredes
 * medidas en metros desde el punto donde se tomó, así al avanzar hay profundidad.
 * Las puertas unen una sala con otra y el camino las cruza sin cortes.
 *
 * Las direcciones se dan en vueltas: 0,5 es el centro de la panorámica y crecen
 * hacia la derecha. Las posiciones de una sala se miden desde su primera pared.
 */
import { clamp, smoothstep, type Vec3 } from "./curve";

export const TAU = Math.PI * 2;
/** Hacia dónde mira la pared y a cuántos metros está: x, y, z y distancia. */
export type Plane = [number, number, number, number];

/** Una puerta en la primera pared, en metros. */
interface Opening {
  from: number;
  to: number;
  sill: number;
  height: number;
  /** Dónde se juntan sus dos hojas, de 0 a 1. */
  split: number;
}

export interface Room {
  name: string;
  planes: Plane[];
  turn: number;
  away: number;
  exit?: Opening;
  /**
   * Hacia dónde se mira al entrar y a cuántos metros del centro. No es la puerta de
   * la foto: cuanto más lejos del centro, más se estiran las mesas y las lámparas.
   */
  entry?: { turn: number; back: number; floor: number };
  /** Dónde arde la leña. */
  fire?: Vec3;
}

const add = (a: Vec3, b: Vec3, times = 1): Vec3 => [a[0] + b[0] * times, a[1] + b[1] * times, a[2] + b[2] * times];

export function aim(turn: number, tilt = 0): Vec3 {
  const [a, e] = [(turn - 0.5) * TAU, (tilt * Math.PI) / 180];
  return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
}

const wall = (turn: number, away: number): Plane => [...aim(turn), away];
const level = (floor: number, ceiling: number): Plane[] => [[0, -1, 0, floor], [0, 1, 0, ceiling]];

/** La escalinata de la calle: una rampa desde la acera hasta el umbral. */
function stairs(turn: number, [nearAway, nearDrop]: [number, number], [farAway, farDrop]: [number, number]): Plane {
  const [run, rise] = [farAway - nearAway, nearDrop - farDrop];
  const long = Math.hypot(run, rise);
  const out = aim(turn);
  return [(out[0] * rise) / long, -run / long, (out[2] * rise) / long, (rise * nearAway + run * nearDrop) / long];
}

export const ROOMS: Room[] = [
  {
    name: "puerta", turn: 0.983, away: 6,
    planes: [wall(0.983, 6), wall(0.233, 14), wall(0.733, 14), wall(0.483, 3.2), stairs(0.983, [2.3, 1.65], [6, 0.8]), ...level(1.65, 3.2)],
    exit: { from: 0.68, to: 2.57, sill: -0.8, height: 2.63, split: 0.3 },
  },
  {
    name: "salon", turn: 0.435, away: 4.25,
    planes: [wall(0.435, 4.25), wall(0.185, 9.6), wall(0.685, 10.7), wall(0.935, 7), ...level(1.6, 1.55)],
    entry: { turn: 0.765, back: 1.35, floor: -1.6 },
    exit: { from: 1.37, to: 3.75, sill: -1.6, height: 2.2, split: 0.45 },
  },
  {
    name: "lumbre", turn: 0.385, away: 6.45,
    planes: [wall(0.385, 6.45), wall(0.98, 4.4), wall(0.23, 11), wall(0.73, 10), wall(0.48, 4.8), wall(0.575, 4.98), ...level(1.6, 3.2)],
    entry: { turn: 0.955, back: 1.25, floor: -1.6 },
    fire: aim(0.021, -9),
  },
];

/** Una sala colocada en el plano general: cuánto se gira y dónde queda su centro. */
interface Placed {
  shift: number;
  origin: Vec3;
}

/** Medidas de la sala (a la derecha, hacia delante, arriba) según su pared de referencia. */
function spot(room: Room, side: number, ahead: number, height: number): Vec3 {
  return add(add([0, height, 0], aim(room.turn), ahead), aim(room.turn + 0.25), side);
}

function rotate([x, y, z]: Vec3, shift: number): Vec3 {
  const [sin, cos] = [Math.sin(shift * TAU), Math.cos(shift * TAU)];
  return [x * cos + z * sin, y, z * cos - x * sin];
}

const sill = (room: Room, { from, to, sill: height }: Opening) => spot(room, (from + to) / 2, room.away, height);
const mat = ({ turn, back, floor }: NonNullable<Room["entry"]>) => add([0, floor, 0], aim(turn), -back);

/** Cada sala se pega a la anterior por la puerta que comparten. */
const PLACED: Placed[] = [{ shift: 0, origin: [0, 0, 0] }];
for (let i = 1; i < ROOMS.length; i++) {
  const [before, room, last] = [ROOMS[i - 1]!, ROOMS[i]!, PLACED[i - 1]!];
  const shift = last.shift + before.turn - room.entry!.turn;
  const door = add(last.origin, rotate(sill(before, before.exit!), last.shift));
  PLACED.push({ shift, origin: add(door, rotate(mat(room.entry!), shift), -1) });
}

/** Lo que el dibujo necesita saber de una puerta, en las medidas de cada una de sus dos salas. */
export const DOORS = ROOMS.slice(0, -1).map((room, i) => {
  const next = ROOMS[i + 1]!;
  const { from, to, height, split } = room.exit!;
  return {
    half: (to - from) / 2, height, split,
    here: { sill: sill(room, room.exit!), along: aim(room.turn + 0.25), out: aim(room.turn) },
    there: { sill: mat(next.entry!), along: aim(next.entry!.turn + 0.25), out: aim(next.entry!.turn) },
  };
});

const EYE = 1.62;
const half = ({ from, to }: Opening) => (from + to) / 2;
const [street, hall] = ROOMS as [Room, Room, Room];

/** El camino: momento, sala, posición (derecha, delante, altura), dirección e inclinación. */
const STEPS: [number, number, Vec3, number, number][] = [
  [0, 0, [0, 0, 0], 0.0245, 3],
  [0.12, 0, [0.42, 1.5, 0.05], 0.0245, 3],
  [0.24, 0, [1.3, 4.5, 0.62], 0.016, 1],
  [0.3, 0, [half(street.exit!), street.away, street.exit!.sill + EYE], 0.005, 0],
  [0.4, 1, [-0.45, 0.35, 0], 0.765, 2],
  [0.5, 1, [0, 0, 0], 0.7, 2],
  [0.6, 1, [0.95, 1.1, 0], 0.565, 1],
  [0.74, 1, [half(hall.exit!), hall.away, hall.exit!.sill + EYE], 0.45, 0],
  [0.84, 2, [-0.3, 0.45, 0], 0.98, -1],
  [1, 2, [0, 0, 0], 0.045, -4],
];

/** Momentos en los que se cruza cada puerta, y cuándo empiezan y terminan de abrirse. */
export const CROSSINGS = [0.3, 0.74];
const SWINGS = [[0.1, 0.25], [0.58, 0.7]] as const;
/** Dónde está cada sala en el recorrido: los nombres que se pueden pulsar. */
export const STATIONS = [0, 0.5, 1];

export const swing = (door: number, progress: number) => smoothstep((progress - SWINGS[door]![0]) / (SWINGS[door]![1] - SWINGS[door]![0]));

/** Los pasos en el plano general, sin saltos de una vuelta entre uno y otro. */
const PATH = STEPS.map(([at, index, [side, ahead, height], turn, tilt]) => {
  const { shift, origin } = PLACED[index]!;
  return { at, values: [...add(origin, rotate(spot(ROOMS[index]!, side, ahead, height), shift)), turn + shift, tilt] };
});
for (let i = 1; i < PATH.length; i++) PATH[i]!.values[3]! -= Math.round(PATH[i]!.values[3]! - PATH[i - 1]!.values[3]!);

export interface Stand {
  room: number;
  eye: Vec3;
  turn: number;
  tilt: number;
}

/** Dónde se está en un momento del camino, en las medidas de la sala en la que se está. */
export function stand(progress: number): Stand {
  const p = clamp(progress);
  const i = Math.max(0, Math.min(PATH.length - 2, PATH.findLastIndex(({ at }) => at <= p)));
  const [from, to] = [PATH[i]!, PATH[i + 1]!];
  const span = to.at - from.at;
  const t = (p - from.at) / span;
  /** Pendiente al pasar por un paso: la de la recta entre sus vecinos. En los extremos, parado. */
  const pace = (k: number, axis: number) => {
    const [a, b] = [PATH[k - 1], PATH[k + 1]];
    return a && b ? ((b.values[axis]! - a.values[axis]!) / (b.at - a.at)) * span : 0;
  };
  const at = (axis: number) => {
    const [a, b, m, n] = [from.values[axis]!, to.values[axis]!, pace(i, axis), pace(i + 1, axis)];
    return a + m * t + (3 * (b - a) - 2 * m - n) * t * t + (2 * (a - b) + m + n) * t * t * t;
  };
  const room = CROSSINGS.filter((crossing) => p >= crossing).length;
  const { shift, origin } = PLACED[room]!;
  return { room, eye: rotate(add([at(0), at(1), at(2)], origin, -1), -shift), turn: at(3) - shift, tilt: at(4) };
}
