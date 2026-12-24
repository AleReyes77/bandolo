/**
 * Encuadra las fotos originales y las guarda en AVIF y WebP, a dos anchos.
 *
 *   npm i --no-save sharp
 *   node scripts/media/fotos.mjs <carpeta con los originales>
 *
 * Los originales no se guardan en el proyecto: docs/creditos.md dice de dónde salen.
 */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

const [source] = process.argv.slice(2);
const OUT = "static/img";

/** proporción (ancho/alto), centro del encuadre (0 a 1), parte del lado menor que se conserva y anchos de salida. */
const DISH = { ratio: 4 / 5, widths: [420, 840] };
const photos = {
  burrata: { ...DISH, focus: [0.6, 0.47], keep: 0.96 },
  tartar: { ...DISH, focus: [0.54, 0.52], keep: 1 },
  curado: { ...DISH, focus: [0.52, 0.58], keep: 0.9 },
  ravioli: { ...DISH, focus: [0.5, 0.54], keep: 0.92 },
  bandolo: { ...DISH, focus: [0.48, 0.5], keep: 1 },
  risotto: { ...DISH, focus: [0.5, 0.52], keep: 1 },
  trufa: { ...DISH, focus: [0.5, 0.55], keep: 1 },
  lubina: { ...DISH, focus: [0.52, 0.46], keep: 1 },
  cordero: { ...DISH, focus: [0.5, 0.5], keep: 1 },
  fresa: { ...DISH, focus: [0.5, 0.6], keep: 1 },
  limon: { ...DISH, focus: [0.6, 0.5], keep: 1 },
  tiramisu: { ...DISH, focus: [0.5, 0.58], keep: 1 },
  manos: { ratio: 2 / 3, focus: [0.5, 0.5], keep: 1, widths: [480, 960] },
  yemas: { ratio: 4 / 5, focus: [0.5, 0.5], keep: 1, widths: [480, 960] },
  pueblo: { ratio: 3 / 2, focus: [0.5, 0.5], keep: 1, widths: [640, 1280] },
  "sala-roja": { ratio: 3 / 4, focus: [0.5, 0.55], keep: 1, widths: [640, 1200] },
  cava: { ratio: 3 / 2, focus: [0.5, 0.5], keep: 1, widths: [640, 1280] },
  copa: { ratio: 2 / 3, focus: [0.5, 0.5], keep: 1, widths: [480, 960] },
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

async function develop(name, { ratio, focus, keep, widths }) {
  const file = join(source, `${name}.jpg`);
  const { width, height } = await sharp(file).metadata();
  const w = Math.round(Math.min(width, height * ratio) * keep);
  const h = Math.round(w / ratio);
  const left = Math.round(clamp(focus[0] * width - w / 2, 0, width - w));
  const top = Math.round(clamp(focus[1] * height - h / 2, 0, height - h));
  const crop = sharp(file).extract({ left, top, width: w, height: h });
  await Promise.all(widths.flatMap((size) => {
    const image = crop.clone().resize(size).modulate({ saturation: 1.04 });
    return [
      image.clone().avif({ quality: 52, effort: 5 }).toFile(join(OUT, `${name}-${size}.avif`)),
      image.clone().webp({ quality: 76, effort: 5 }).toFile(join(OUT, `${name}-${size}.webp`)),
    ];
  }));
}

await mkdir(OUT, { recursive: true });
for (const [name, options] of Object.entries(photos)) await develop(name, options);
console.log(`${Object.keys(photos).length} fotos listas en ${OUT}`);
