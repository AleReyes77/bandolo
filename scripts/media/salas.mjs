/**
 * Prepara las salas del recorrido de la portada. De cada panorámica de 360° salen:
 *
 *   - seis caras de un cubo, a dos tamaños, para mirar a todos lados;
 *   - las seis en miniatura en un solo archivo, que llega al instante;
 *   - de la puerta, además, un trozo con más detalle: es a donde uno se acerca;
 *   - una vista fija, apaisada y vertical, para antes de cargar y para quien no tiene 3D.
 *
 *   npm i --no-save sharp
 *   node scripts/media/frente.mjs <carpeta>   (antes que la puerta: monta su fachada)
 *   node scripts/media/salas.mjs <carpeta con las panorámicas> [sala…]
 *
 * Los originales no se guardan en el proyecto: docs/creditos.md dice de dónde salen.
 */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { FRONT, STREET } from "./medidas.mjs";

const [source, ...only] = process.argv.slice(2);
const OUT = "static/img/salas";
const SIZES = [1536, 1024];
const MINI = 192;
/** La puerta de cerca: dirección, inclinación y media apertura. Igual que CLOSE en scene/walk.ts. */
const CLOSE = { turn: 0.3086, tilt: 1, half: 20 };
const [WIDTH, HEIGHT] = [8192, 4096];
const TAU = Math.PI * 2;

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const mix = (a, b, t) => a + (b - a) * t;
const step = (from, to, value) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** El revelado de la casa para interiores: menos amarillo, sombras azul noche y luces de harina. */
function indoors(color, balance, light) {
  const c = color.map((value, k) => 255 * clamp((value / 255) * balance[k]) ** light);
  const level = luma(c) / 255;
  const curve = mix(level, level * level * (3 - 2 * level), 0.6) / Math.max(level, 1e-3);
  const shadow = 0.55 * (1 - level) ** 3;
  return c.map((value, k) => {
    const graded = mix(level * 255, value, 0.92) * curve;
    return mix(graded, [13, 17, 48][k] + graded * 0.55, shadow);
  });
}

const rooms = {
  /** De día: la fachada que monta frente.mjs y, al girarse, una plaza de Palermo. */
  puerta: {
    file: "piazza_bologni",
    front: true,
    patches: [
      { blur: 16, box: [0.7555, 0.768, 3, 16] },
      { blur: 16, box: [0.8745, 0.8925, -7, 6] },
      { blur: 12, box: [0.926, 0.937, -6.5, 5] },
    ],
    views: { wide: [STREET.turn, 3], tall: [STREET.turn + 0.024, 3] },
    develop: (color) => color,
  },
  salon: {
    file: "warm_reception_dinner",
    views: { wide: [0.7, 1], tall: [0.7, 2] },
    develop: (color) => indoors(color, [1, 1.02, 1.42], 1.16),
  },
  lumbre: {
    file: "warm_restaurant_night",
    patches: [{ from: 0, side: 0.013, box: [0.3265, 0.336, 6.2, 9.2] }],
    views: { wide: [0.045, -4], tall: [0.034, -5] },
    develop: (color) => indoors(color, [0.98, 0.97, 1.36], 1.3),
  },
};

/** Tapa los rótulos de otros locales: con un color, desenfocando o copiando la pared de al lado. */
async function patch(image, patches = []) {
  const layers = await Promise.all(patches.map(async ({ box: [left, right, low, high], fill, blur, from, side = 0 }) => {
    const [width, height] = [Math.round((right - left) * WIDTH), Math.round(((high - low) / 180) * HEIGHT)];
    const [x, y] = [Math.round(left * WIDTH), Math.round((0.5 - high / 180) * HEIGHT)];
    const piece = fill
      ? sharp({ create: { width, height, channels: 3, background: { r: fill[0], g: fill[1], b: fill[2] } } })
      : sharp(await image.clone().extract({ left: x + Math.round(side * WIDTH), top: y - Math.round(((from ?? 0) / 180) * HEIGHT), width, height }).blur(blur ?? false).png().toBuffer());
    const soft = Math.round(Math.min(width, height) * 0.06);
    const mask = await sharp({ create: { width: width - soft * 4, height: height - soft * 4, channels: 3, background: "#fff" } })
      .extend({ top: soft * 2, bottom: soft * 2, left: soft * 2, right: soft * 2, background: "#000" }).png().toBuffer();
    const alpha = await sharp(mask).blur(Math.max(0.5, soft)).extractChannel(0).toBuffer();
    return { input: await piece.removeAlpha().joinChannel(alpha).png().toBuffer(), left: x, top: y };
  }));
  return layers.length ? image.composite(layers) : image;
}

/** Mira en la dirección (derecha, arriba, delante) y revela lo que hay. */
function eye({ data, info }, develop) {
  const { width, height, channels } = info;
  const read = (x, y, k) => data[(clamp(y, 0, height - 1) * width + ((x + width) % width)) * channels + k];
  return (x, y, z) => {
    const turn = Math.atan2(x, z) / TAU + 0.5;
    const rise = Math.atan2(y, Math.hypot(x, z));
    const [u, v] = [turn * width - 0.5, (0.5 - rise / Math.PI) * height - 0.5];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [fu, fv] = [u - i, v - j];
    const color = [0, 1, 2].map((k) => mix(mix(read(i, j, k), read(i + 1, j, k), fu), mix(read(i, j + 1, k), read(i + 1, j + 1, k), fu), fv));
    return develop(color, [turn, (rise * 180) / Math.PI]);
  };
}

/** Pone la fachada delante de la plaza, a los metros que dice medidas.mjs. */
function facing(square, { data, info: { width, height } }) {
  const { left, right, top, bottom, ground, unit } = FRONT;
  const scale = width / (right - left);
  const a = (STREET.turn - 0.5) * TAU;
  const [sin, cos] = [Math.sin((STREET.behind - STREET.turn) * TAU), Math.cos((STREET.behind - STREET.turn) * TAU)];
  const behind = (x, y, z) => square(x * cos + z * sin, y, z * cos - x * sin);
  return (x, y, z) => {
    const ahead = x * Math.sin(a) + z * Math.cos(a);
    if (ahead <= 0.02) return behind(x, y, z);
    const u = STREET.center + (unit * STREET.away * (x * Math.cos(a) - z * Math.sin(a))) / ahead;
    const v = ground - unit * (STREET.eye + (STREET.away * y) / ahead);
    // La acera se pierde poco a poco a los lados; el muro acaba en seco.
    const ends = v > ground ? step(left, left + 160, u) * step(right, right - 160, u) : step(left, left + 3, u) * step(right, right - 3, u);
    const cover = ends * step(top, top + 3, v) * step(bottom, bottom - 5, v);
    if (cover <= 0) return behind(x, y, z);
    const [i, j] = [clamp((u - left) * scale - 0.5, 0, width - 1.001), clamp((v - top) * scale - 0.5, 0, height - 1.001)];
    const [p, q] = [i % 1, j % 1];
    const at = ((j | 0) * width + (i | 0)) * 3;
    const color = [0, 1, 2].map((k) => mix(mix(data[at + k], data[at + 3 + k], p), mix(data[at + width * 3 + k], data[at + width * 3 + 3 + k], p), q));
    return cover < 1 ? behind(x, y, z).map((value, k) => mix(value, color[k], cover)) : color;
  };
}

function draw(width, height, look, aim) {
  const pixels = Buffer.alloc(width * height * 3);
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const color = look(...aim((2 * (i + 0.5)) / width - 1, (2 * (j + 0.5)) / height - 1));
      for (let k = 0; k < 3; k++) pixels[(j * width + i) * 3 + k] = clamp(Math.round(color[k]), 0, 255);
    }
  }
  return sharp(pixels, { raw: { width, height, channels: 3 } });
}

/** Las caras en el orden y el sentido que espera la tarjeta gráfica: +x, −x, +y, −y, +z, −z. */
const FACES = [
  (s, t) => [1, -t, -s], (s, t) => [-1, -t, s], (s, t) => [s, 1, t],
  (s, t) => [s, -1, -t], (s, t) => [s, -t, 1], (s, t) => [-s, -t, -1],
];

/** Lo mismo que ve la cámara de scene/walk.ts en el centro de la sala. */
function view([turn, tilt], across, down) {
  const [a, e] = [(turn - 0.5) * TAU, (tilt * Math.PI) / 180];
  return (s, t) => {
    const [x, y] = [s * across, -t * down];
    const [up, ahead] = [y * Math.cos(e) + Math.sin(e), Math.cos(e) - y * Math.sin(e)];
    return [x * Math.cos(a) + ahead * Math.sin(a), up, ahead * Math.cos(a) - x * Math.sin(a)];
  };
}

async function prepare(name) {
  const { file, patches, views, develop, front } = rooms[name];
  const flat = sharp(join(source, `${file}.jpg`), { limitInputPixels: false }).resize(WIDTH, HEIGHT, { fit: "fill" }).removeAlpha();
  const clean = await patch(sharp(await flat.raw().toBuffer(), { raw: { width: WIDTH, height: HEIGHT, channels: 3 } }), patches);
  const plain = eye(await clean.removeAlpha().raw().toBuffer({ resolveWithObject: true }), develop);

  // De lejos basta la fachada a media escala; de cerca, entera.
  const facade = front && sharp(join(source, "frente.png"), { limitInputPixels: false }).removeAlpha();
  const open = (width) => facade.clone().resize(width).raw().toBuffer({ resolveWithObject: true });
  const look = front ? facing(plain, await open(FRONT.right - FRONT.left)) : plain;

  const minis = [];
  for (const [index, face] of FACES.entries()) {
    const drawn = await draw(SIZES[0], SIZES[0], look, face).png({ compressionLevel: 1 }).toBuffer();
    // El techo y el suelo casi no se miran de frente: van a la mitad.
    const scale = index === 2 || index === 3 ? 0.5 : 1;
    await Promise.all(SIZES.map((size) => sharp(drawn).resize(size * scale).avif({ quality: 50, effort: 5 }).toFile(join(OUT, `${name}-${size}-${index}.avif`))));
    minis.push({ input: await sharp(drawn).resize(MINI).toBuffer(), left: index * MINI, top: 0 });
  }
  await sharp({ create: { width: MINI * 6, height: MINI, channels: 3, background: "#000" } }).composite(minis).avif({ quality: 46, effort: 6 }).toFile(join(OUT, `${name}-mini.avif`));

  if (front) {
    const reach = Math.tan((CLOSE.half * Math.PI) / 180);
    const drawn = await draw(1536, 1536, facing(plain, await open((FRONT.right - FRONT.left) * 2)), view([CLOSE.turn, CLOSE.tilt], reach, reach)).png({ compressionLevel: 1 }).toBuffer();
    await Promise.all([[1536, 1536], [1024, 1024]].map(([size, width]) => sharp(drawn).resize(width).avif({ quality: 52, effort: 5 }).toFile(join(OUT, `${name}-${size}-cerca.avif`))));
  }

  const across = Math.tan((42 * Math.PI) / 180);
  const down = Math.tan((39 * Math.PI) / 180);
  const stills = [
    ["ancha", draw(1800, 1125, look, view(views.wide, across, across / 1.6)), [1800, 1000]],
    ["alta", draw(900, 1800, look, view(views.tall, down / 2, down)), [900]],
  ];
  for (const [shape, image, widths] of stills) {
    const drawn = await image.png({ compressionLevel: 1 }).toBuffer();
    await Promise.all(widths.flatMap((width) => [
      sharp(drawn).resize(width).avif({ quality: 50, effort: 5 }).toFile(join(OUT, `${name}-${shape}-${width}.avif`)),
      sharp(drawn).resize(width).webp({ quality: 74, effort: 5 }).toFile(join(OUT, `${name}-${shape}-${width}.webp`)),
    ]));
  }
  console.log(`${name} lista`);
}

await mkdir(OUT, { recursive: true });
for (const name of only.length ? only : Object.keys(rooms)) await prepare(name);
