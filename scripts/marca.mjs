/**
 * Dibuja la firma y el icono en SVG. La firma usa la misma cursiva que la escena 3D:
 *
 *   node scripts/marca.mjs
 */
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const folder = await mkdtemp(join(tmpdir(), "mattarello-"));
const outfile = join(folder, "letra.mjs");
await build({ entryPoints: ["web/src/scene/index.ts"], bundle: true, format: "esm", outfile });
const { FLOURISH, NAME, resample, write } = await import(pathToFileURL(outfile));
await rm(folder, { recursive: true });

/** Curvas cuadráticas entre puntos medios: suaves a cualquier tamaño y con pocos datos. */
function path(line, count, scale, x0, y0) {
  const points = resample(line, count).map(([x, y]) => [(x + x0) * scale, (y0 - y) * scale]);
  const text = ([x, y]) => `${+x.toFixed(1)} ${+y.toFixed(1)}`;
  const middle = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const curves = points.slice(1, -1).map((point, i) => `${text(point)} ${text(middle(point, points[i + 2]))}`);
  return `M${text(points[0])}Q${curves.join(" ")}L${text(points.at(-1))}`;
}

const { line, width } = write(NAME, [], FLOURISH);
const [w, h] = [Math.round((width + 1.3) * 20), 66];
const signature = `<svg class="firma" viewBox="0 0 ${w} ${h}" aria-hidden="true" focusable="false"><path d="${path(line, 290, 20, 0.4, 3.12)}"/></svg>\n`;
await writeFile("templates/partials/firma.svg", signature);

// El icono: un rodillo sobre el azul del papel de tienda.
await writeFile(
  "static/img/icono.svg",
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1a3bd1"/><g transform="rotate(-38 32 32)"><rect x="3" y="28.6" width="58" height="6.8" rx="3.4" fill="#d99a55"/><rect x="13" y="22.5" width="38" height="19" rx="4" fill="#efeeea"/></g></svg>\n`,
);
console.log("Firma e icono listos");
