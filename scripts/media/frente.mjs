/**
 * Monta la fachada del restaurante con fotos reales: la planta baja de una osteria,
 * el piso de arriba de otra casa y la vitrina de la carta. Quita los nombres de los
 * locales de verdad y pinta los de la casa. El resultado lo usa salas.mjs.
 *
 *   npm i --no-save sharp
 *   node scripts/media/frente.mjs <carpeta con osteria.jpg, piso.jpg y vitrina.jpg>
 *
 * Los originales no se guardan en el proyecto: docs/creditos.md dice de dónde salen.
 */
import { join } from "node:path";
import sharp from "sharp";
import { FRONT } from "./medidas.mjs";

const [source] = process.argv.slice(2);
/** Píxeles por unidad. Hay 252 unidades por metro, y x = 0, y = 0 es la esquina de la foto de la osteria. */
const SCALE = 2;
const { left: LEFT, right: RIGHT, top: TOP, bottom: BOTTOM, ground: GROUND } = FRONT;
/** Hasta dónde llega la foto de la osteria; más allá, el muro sigue. */
const PHOTO = 1976;
/** Píxeles de piso.jpg (a 1500 de ancho) por unidad. */
const FLOOR = 1.326;

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const mix = (a, b, t) => a + (b - a) * t;
const step = (from, to, value) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const blend = (a, b, t) => (t <= 0 ? a : t >= 1 ? b : [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]);
const shade = (color, by) => color.map((value) => value * by);
/** Va y vuelve entre 0 y `size`: repite un trozo sin que se note la junta. */
const fold = (value, size) => {
  const t = ((value % (2 * size)) + 2 * size) % (2 * size);
  return t < size ? t : 2 * size - t;
};

async function open(path, scale, width) {
  const { data, info } = await sharp(path).resize(width ? Math.round(width * scale) : null).raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: n } = info;
  return (x, y) => {
    const [u, v] = [clamp(x * scale - 0.5, 0, w - 1.001), clamp(y * scale - 0.5, 0, h - 1.001)];
    const [i, j] = [u | 0, v | 0];
    const [a, b, near, far] = [u - i, v - j, (j * w + i) * n, (j * w + i + w) * n];
    const color = [0, 0, 0, 255];
    for (let k = 0; k < n; k++) color[k] = mix(mix(data[near + k], data[near + n + k], a), mix(data[far + k], data[far + n + k], a), b);
    return color;
  };
}

const [photo, floor, menu, letters] = await Promise.all([
  open(join(source, "osteria.jpg"), SCALE, 2000), open(join(source, "piso.jpg"), FLOOR * SCALE, 1500), open(join(source, "vitrina.jpg"), 1.12),
  open(new URL("./letras.webp", import.meta.url).pathname.replace(/^\/(\w:)/, "$1"), 2),
]);
const mean = (read, x, y, width, height) => {
  const sum = [0, 0, 0];
  let count = 0;
  for (let v = y; v < y + height; v += 2) for (let u = x; u < x + width; u += 2, count++) read(u, v).forEach((value, k) => k < 3 && (sum[k] += value));
  return sum.map((value) => value / count);
};

/* El muro. El piso de arriba toma el tono del que rodea la puerta. */

const [near, above, own] = [mean(photo, 1450, 120, 40, 30), mean(photo, 1332, 8, 36, 30), mean(floor, 560, 900, 300, 80)];
const gain = own.map((value, k) => ((near[k] * 0.6 + above[k] * 0.4) * 0.97) / value);
const upper = (x, y) => {
  const color = floor(x, y);
  const plaster = mix(0.3, 1, step(0.86, 0.68, color[2] / color[0]));
  return [0, 1, 2].map((k) => color[k] * mix(1, gain[k], plaster));
};
const plain = (x, y) => upper(640 + fold(x / FLOOR, 285), 255 + fold(y / FLOOR, 440));

/** Medio tramo a cada lado de una de las dos ventanas de la foto; donde se acaba la casa, sigue el muro. */
const bay = (side, y, second) => {
  const x = (second ? 1092 : 370) + side;
  if (second) return x > 1236 ? blend(upper(x, y), upper(x - 662, y), step(1238, 1262, x)) : upper(x, y);
  return x < 236 ? blend(upper(x + 728, y), upper(x, y), step(208, 228, x)) : upper(x, y);
};
const row = (x, y) => {
  const index = Math.round((x + 105) / 925);
  const side = (x + 105 - index * 925) / FLOOR;
  const second = index % 2 !== 0;
  const edge = 349 - Math.abs(side);
  const color = bay(side, y, second);
  return edge < 22 ? blend(color, bay(side - Math.sign(side) * 697.6, y, !second), 0.5 * (1 - edge / 22)) : color;
};
const storey = (x, y) => {
  const v = 742 + (y + 312) / FLOOR;
  if (v > -196) return row(x, Math.abs(v));
  const down = y - TOP;
  if (down > 104) return plain(x, y + 700);
  if (down > 92) return shade(plain(x, y + 700), mix(0.5, 1, step(92, 104, down)));
  // La cornisa, con la moldura del propio edificio.
  const stone = upper(640 + fold(x / FLOOR, 285), 206 + (down / 92) * 28);
  const light = clamp((stone[0] + stone[1] + stone[2]) / 615, 0.55, 1.08);
  return blend([226 * light, 214 * light, 196 * light], [70, 60, 52], step(12, 0, down) * 0.65);
};

/** Debajo del piso, el muro liso empieza con el tono que tenía justo encima. */
const tones = [];
for (let x = LEFT; x <= RIGHT; x += 12) {
  const seen = [[], [], []];
  const base = [0, 0, 0];
  for (let u = x - 40; u <= x + 40; u += 8) {
    for (let y = -60; y <= 6; y += 11) {
      const color = storey(u, y);
      if (color[0] > color[1] * 1.18) color.forEach((value, k) => seen[k].push(value));
    }
  }
  for (let u = 0; u < 200; u += 20) for (let y = 0; y < 200; y += 20) plain(x + u - 100, y + 280).forEach((value, k) => (base[k] += value / 100));
  tones.push(seen.map((list, k) => (list.length ? list.sort((a, b) => a - b)[list.length >> 1] / base[k] : 1)));
}
const wall = (x, y) => {
  const t = clamp((x - LEFT) / 12, 0, tones.length - 1.001);
  const tone = (at, k) => tones[clamp(at, 0, tones.length - 1)][k];
  const down = plain(x, y + 280).map((value, k) => {
    let smooth = 0;
    for (let d = -3; d <= 3; d++) smooth += mix(tone((t | 0) + d, k), tone((t | 0) + d + 1, k), t % 1) / 7;
    return value * mix(1, smooth, step(150, 14, y));
  });
  return y < 20 ? blend(storey(x, y), down, step(4, 20, y)) : down;
};

/* El letrero: la tabla verde va de y = 0 a y = 146. */

const board = (x, y) => {
  const v = clamp(y, 8, 140);
  return blend(photo(563 + fold(x, 44), v), photo(1062 + fold(x * 0.7, 52), v), 0.5 + 0.5 * Math.sin(x / 170));
};
const [WIDE, TALL, AROUND] = [1330, 160, 8];
/** Dónde había letras de color crema, con margen. */
const old = new Float32Array(WIDE * TALL);
for (let y = 0; y < 137; y++) {
  for (let x = 0; x < 1090; x++) {
    const [r, g, b] = photo(x, y);
    if (step(118, 150, r) * step(112, 140, g) * step(62, 90, b) <= 0.35) continue;
    for (let j = -AROUND; j <= AROUND; j++) {
      for (let i = -AROUND; i <= AROUND; i++) if (i * i + j * j <= AROUND ** 2 && y + j >= 0 && x + i >= 0) old[(y + j) * WIDE + x + i] = 1;
    }
  }
}
const covered = (x, y) => {
  let sum = 0;
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) sum += old[clamp(Math.round(y) + j, 0, TALL - 1) * WIDE + clamp(Math.round(x) + i, 0, WIDE - 1)];
  return sum / 25;
};
/** Letras de letras.webp: el nombre arriba, el segundo rótulo debajo y la placa al final. */
const NAME = { from: 0, x: -50, y: 14 };
const TRADE = { from: 115, x: -1290, y: 14 };

const sign = (x, y) => {
  const at = Math.abs(x);
  let color = photo(at, Math.max(y, 7));
  if (at < 1100) {
    const round = step(388, 398, at) * step(572, 558, at) * step(130, 118, y);
    color = blend(color, board(x, y), Math.max(covered(at, y), round) * step(143, 137, y) * step(1100, 1088, at));
  }
  const text = x > 0 ? NAME : TRADE;
  const [u, v] = [x - text.x, y - text.y];
  if (u > 0 && u < 1300 && v > 3 && v < 112) {
    // La hiedra queda por delante de la pintura.
    const free = 1 - step(20, 60, color[1] - color[0] * 1.12 - color[2] * 0.05) * step(105, 125, y);
    const [r, g, b] = board(x * 1.3 + 30, y);
    const worn = clamp(1.02 - Math.abs((r + g + b) / 3 - 72) * 0.006, 0.8, 1);
    color = blend(color, [118, 134, 106], (letters(u + 2.2, text.from + v - 2.6)[3] / 255) * 0.8 * free);
    color = blend(color, [230, 219, 166], (letters(u, text.from + v)[3] / 255) * worn * free);
  }
  return color;
};

/* La planta baja. */

const box = (x, y, [left, right, top, bottom], soft) => step(left, left + soft, x) * step(right, right - soft, x) * step(top, top + soft, y) * step(bottom, bottom - soft, y);

/** `x` siempre positiva: a la izquierda de cero, la fachada se repite en espejo. */
const street = (x, y, mirrored) => {
  let color = photo(x, y);
  // El reflejo de una persona en el cristal de la puerta y el de un cartel en la ventana.
  const glass = box(x, y, [1590, 1700, 478, 766], 12);
  if (glass > 0) {
    const clean = [0, 0, 0];
    for (let j = -3; j <= 3; j++) photo(1600 + fold(x * 0.3, 8), 400 + fold(y + j * 9 - 400, 90)).forEach((value, k) => k < 3 && (clean[k] += value / 7));
    color = blend(color, clean, glass);
  }
  const pane = box(x, y, [1091, 1171, 529, 581], 8);
  if (pane > 0) color = blend(color, photo(x - 12 + fold(x, 20) * 0.2, y - 62), pane);
  const plate = box(x, y, [456, 580, 453, 547], 4);
  if (plate > 0) color = blend(color, blend(photo(454 + fold(x, 6), clamp(y, 452, 545)), [86, 46, 34], 0.6), plate);
  if (x > 451 && x < 583 && y > 448 && y < 554) color = blend(color, [232, 222, 196], (letters(mirrored ? 584 - x : x - 451, 230 + y - 448)[3] / 255) * 0.94);
  // Sin el balcón, que salía cortado: encima del arco sigue el muro.
  if (x > 1500 && y < 170) {
    const arch = Math.hypot(x - 1744.8, y - 335.9) - 260.5;
    const outside = x > 1677 && x < 1818 && y > 66 ? -1 : arch;
    const cover = step(0, 3, outside) * step(150, 132, y) * step(1504, 1512, x);
    if (cover > 0) color = blend(color, shade(wall(x, y), mix(0.86, 1, step(0, 10, outside))), cover);
  }
  return color;
};

const pipe = (x, y) => {
  const from = x < 1401 ? 22 : 150;
  const color = [0, 0, 0];
  for (let j = 0; j < 9; j++) photo(x, from + j * (x < 1401 ? 4 : 9)).forEach((value, k) => k < 3 && (color[k] += value / 9));
  const grain = (floor(700 + fold(x + y, 60), 300 + fold(y, 300))[0] - 190) * 0.2;
  const ring = 1 - 0.16 * step(5, 3, Math.abs(((y + 4000) % 430) - 60));
  return color.map((value) => (value + grain) * ring);
};

/** A la derecha de la foto: muro, zócalo de piedra, vitrina con la carta y la misma acera. */
const beside = (x, y) => {
  if (y >= 930) return photo(1660 + fold(x, 300), Math.min(1122, (y < 1030 ? 946 + (y - 930) * 0.84 : y) - (1660 + fold(x, 300) - PHOTO) * 0.04));
  let color = wall(x, y);
  if (y > 810) {
    const stone = photo(388 + fold(y * 0.9, 52), 258 + fold(x * 0.8, 160));
    const joint = Math.abs(((x + 4000) % 310) - 155) < 1.6 ? 0.7 : 1;
    color = stone.slice(0, 3).map((value, k) => value * [0.98, 0.95, 0.9][k] * joint * mix(1.06, 1, step(812, 822, y)));
  } else if (y > 800) color = shade(color, mix(1, 0.86, step(800, 811, y)));
  color = shade(color, mix(0.62, 1, step(0, 46, GROUND - y)) * mix(0.9, 1, step(0, 300, GROUND - y)));

  const seen = (u, v) => {
    const [a, b] = [88 + (u - 2160) * 2.42, 150 + (v - 462) * 2.42];
    return a > 87 && a < 404 && b > 163 - (a - 88) * 0.072 && b < 748 ? menu(a + 500, b + 893) : null;
  };
  if (x > 2140 && x < 2320 && y > 440 && y < 740) return seen(x, y) ?? (seen(x - 9, y - 9) ? shade(color, mix(1, 0.66, step(14, 0, x - 2291) * step(14, 0, y - 709))) : color);
  return color;
};

function pixel(x, y) {
  let color = x >= PHOTO ? beside(x, y) : y < 0 ? storey(x, y) : street(Math.abs(x), y, x < 0);
  if (x >= 1312 && x < 1520 && y >= 0 && y < 46) color = blend(wall(x, y), color, step(14, 44, y));
  if (x < 1312 && y > -14 && y < 150) color = y < 0 ? blend([54, 58, 46], [96, 98, 78], step(-14, -6, y) * step(-1, -6, y)) : blend(sign(x, y), color, step(143, 149, y));
  // Las bajantes suben hasta la cornisa; la segunda, además, tapa la junta con la foto.
  if (y > TOP + 96) {
    if (x > 1373 && x < 1444 && y < 26 && !(x > 1398 && x < 1403)) color = blend(color, pipe(x, y), step(1373, 1377, x) * step(1444, 1440, x) * step(26, 14, y));
    if (x > 1969 && x < 2014 && y < 938) color = blend(shade(color, mix(1, 0.72, step(2014, 2008, x))), pipe(1404 + (x - 1972) * 0.95, y), step(1970, 1973, x) * step(2010, 2007, x));
  }
  return color;
}

const [width, height] = [(RIGHT - LEFT) * SCALE, (BOTTOM - TOP) * SCALE];
const pixels = Buffer.alloc(width * height * 3);
for (let j = 0; j < height; j++) {
  for (let i = 0; i < width; i++) {
    const color = pixel(LEFT + (i + 0.5) / SCALE, TOP + (j + 0.5) / SCALE);
    for (let k = 0; k < 3; k++) pixels[(j * width + i) * 3 + k] = clamp(Math.round(color[k]), 0, 255);
  }
}
await sharp(pixels, { raw: { width, height, channels: 3 } }).png({ compressionLevel: 3 }).toFile(join(source, "frente.png"));
console.log(`fachada lista: ${width}×${height}`);
