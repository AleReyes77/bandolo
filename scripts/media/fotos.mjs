/**
 * Encuadra las fotos originales, les da la misma luz y las guarda en AVIF y WebP, a dos anchos.
 *
 *   npm i --no-save sharp
 *   node scripts/media/fotos.mjs <carpeta con los originales> [nombre…]
 *
 * Los originales no se guardan en el proyecto: docs/creditos.md dice de dónde salen.
 */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

const [source, ...only] = process.argv.slice(2);
const OUT = "static/img";

/** proporción (ancho/alto), centro del encuadre (0 a 1), parte que se conserva, anchos de salida y luz media deseada. */
const DISH = { ratio: 4 / 5, widths: [420, 840], light: 0.34 };
const photos = {
  burrata: { ...DISH, focus: [0.6, 0.47], keep: 0.96 },
  tartar: { ...DISH, focus: [0.54, 0.52], keep: 1 },
  curado: { ...DISH, focus: [0.52, 0.58], keep: 0.9 },
  ravioli: { ...DISH, focus: [0.5, 0.54], keep: 0.92 },
  chitarra: { ...DISH, focus: [0.48, 0.5], keep: 1 },
  risotto: { ...DISH, focus: [0.5, 0.52], keep: 1 },
  trufa: { ...DISH, focus: [0.5, 0.55], keep: 1 },
  lubina: { ...DISH, focus: [0.52, 0.46], keep: 1 },
  cordero: { ...DISH, focus: [0.5, 0.5], keep: 1 },
  fresa: { ...DISH, focus: [0.5, 0.6], keep: 1 },
  limon: { ...DISH, focus: [0.6, 0.5], keep: 1 },
  tiramisu: { ...DISH, focus: [0.5, 0.58], keep: 1 },
  mattarello: { ratio: 4 / 5, focus: [0.45, 0.66], keep: 1, widths: [480, 960], light: 0.36 },
  huevos: { ratio: 4 / 5, focus: [0.42, 0.5], keep: 1, widths: [560, 1120], light: 0.27 },
  amasar: { ratio: 21 / 8, focus: [0.6, 0.55], keep: 1, widths: [900, 1800], light: 0.22 },
  manos: { ratio: 1 / 2, focus: [0.52, 0.5], keep: 1, widths: [420, 840], light: 0.24 },
  cortar: { ratio: 4 / 5, focus: [0.5, 0.6], keep: 1, widths: [480, 960], light: 0.3 },
  pueblo: { ratio: 21 / 8, focus: [0.5, 0.46], keep: 1, widths: [900, 1800], light: 0.4 },
  "sala-roja": { ratio: 3 / 4, focus: [0.5, 0.55], keep: 1, widths: [640, 1200], light: 0.27 },
  cava: { ratio: 2, focus: [0.5, 0.6], keep: 1, widths: [800, 1600], light: 0.2 },
  copa: { ratio: 1 / 2, focus: [0.5, 0.5], keep: 1, widths: [420, 840], light: 0.24 },
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const mix = (a, b, t) => a + (b - a) * t;
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

const NIGHT = [13, 17, 48];
const FLOUR = [244, 240, 231];

/** El revelado de la casa: misma exposición, menos color, sombras azul noche y luces de harina. */
function develop({ data, info }, light) {
  let sum = 0;
  for (let i = 0; i < data.length; i += info.channels) sum += luma(data[i], data[i + 1], data[i + 2]);
  const average = sum / (data.length / info.channels) / 255;
  // Se acerca a la luz deseada sin forzar una foto que nació clara u oscura.
  const gamma = clamp(Math.log(mix(average, light, 0.55)) / Math.log(average), 0.72, 1.5);
  for (let i = 0; i < data.length; i += info.channels) {
    const before = [data[i], data[i + 1], data[i + 2]].map((value) => 255 * (value / 255) ** gamma);
    const grey = luma(...before);
    const level = grey / 255;
    const curve = mix(level, level * level * (3 - 2 * level), 0.45) / Math.max(level, 1e-3);
    const shadow = 0.5 * (1 - level) ** 3;
    const shine = 0.35 * level ** 4;
    for (let k = 0; k < 3; k++) {
      const value = mix(grey, before[k], 0.86) * curve;
      data[i + k] = clamp(Math.round(mix(mix(value, NIGHT[k] + value * 0.6, shadow), FLOUR[k] * (0.4 + 0.6 * level), shine)), 0, 255);
    }
  }
  return sharp(data, { raw: info });
}

async function frame(name, { ratio, focus, keep, widths, light }) {
  const file = join(source, `${name}.jpg`);
  const { width, height } = await sharp(file).metadata();
  const w = Math.round(Math.min(width, height * ratio) * keep);
  const h = Math.round(w / ratio);
  const left = Math.round(clamp(focus[0] * width - w / 2, 0, width - w));
  const top = Math.round(clamp(focus[1] * height - h / 2, 0, height - h));
  const crop = sharp(file).extract({ left, top, width: w, height: h });
  await Promise.all(widths.map(async (size) => {
    const image = develop(await crop.clone().resize(size).removeAlpha().raw().toBuffer({ resolveWithObject: true }), light);
    await Promise.all([
      image.clone().avif({ quality: 52, effort: 5 }).toFile(join(OUT, `${name}-${size}.avif`)),
      image.clone().webp({ quality: 76, effort: 5 }).toFile(join(OUT, `${name}-${size}.webp`)),
    ]);
  }));
}

await mkdir(OUT, { recursive: true });
const chosen = Object.entries(photos).filter(([name]) => !only.length || only.includes(name));
// De tres en tres: más rápido sin llenar la memoria.
for (let i = 0; i < chosen.length; i += 3) await Promise.all(chosen.slice(i, i + 3).map(([name, options]) => frame(name, options)));
console.log(`${chosen.length} fotos listas en ${OUT}`);

// Grano de película: motas claras y oscuras casi transparentes, que se repiten en mosaico.
if (!only.length || only.includes("grano")) {
  const size = 180;
  const grain = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const value = Math.random() * 2 - 1;
    grain.fill(value > 0 ? 255 : 0, i * 4, i * 4 + 3);
    grain[i * 4 + 3] = Math.round(Math.abs(value) ** 1.6 * 17);
  }
  await sharp(grain, { raw: { width: size, height: size, channels: 4 } }).webp({ quality: 60, alphaQuality: 60 }).toFile(join(OUT, "grano.webp"));
}
