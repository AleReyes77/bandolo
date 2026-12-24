/**
 * Dibuja la firma en SVG con la misma cursiva que usa la escena 3D:
 *
 *   node scripts/marca.mjs
 */
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const folder = await mkdtemp(join(tmpdir(), "bandolo-"));
const outfile = join(folder, "letra.mjs");
await build({ entryPoints: ["web/src/scene/index.ts"], bundle: true, format: "esm", outfile });
const { write, resample } = await import(pathToFileURL(outfile));
await rm(folder, { recursive: true });

/** Curvas cuadráticas entre puntos medios: suaves a cualquier tamaño y con pocos datos. */
function path(line, count, scale, x0, y0) {
  const points = resample(line, count).map(([x, y]) => [(x + x0) * scale, (y0 - y) * scale]);
  const text = ([x, y]) => `${+x.toFixed(1)} ${+y.toFixed(1)}`;
  const middle = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const curves = points.slice(1, -1).map((point, i) => `${text(point)} ${text(middle(point, points[i + 2]))}`);
  return `M${text(points[0])}Q${curves.join(" ")}L${text(points.at(-1))}`;
}

const { line, width } = write("bandolo", [], [[0.1, 0.84], [0.45, 0.62]]);
const [w, h] = [Math.round((width + 1.35) * 20), 56];
const signature = `<svg class="firma" viewBox="0 0 ${w} ${h}" aria-hidden="true" focusable="false"><path d="${path(line, 190, 20, 0.7, 2.6)}"/></svg>\n`;
await writeFile("templates/partials/firma.svg", signature);

const b = write("b", [], [[0.0, 0.7]]);
await writeFile(
  "static/img/icono.svg",
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#3b0918"/><path d="${path(b.line, 60, 19, 1.02, 2.86)}" fill="none" stroke="#f5a81c" stroke-width="5.4" stroke-linecap="round" stroke-linejoin="round"/></svg>\n`,
);
console.log("Firma e icono listos");
