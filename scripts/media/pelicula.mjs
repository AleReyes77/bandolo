/**
 * Monta el cortometraje «Doce metros» (30 s) y el bucle mudo de la portada.
 *
 *   node scripts/media/pelicula.mjs <carpeta de clips> <musica.wav> <letra.ttf>
 *
 * Cada plano dura uno o dos compases del vals (1,875 s), así los cortes caen en el pulso.
 * Necesita ffmpeg; se puede indicar otra ruta con la variable FFMPEG.
 */
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const [clips, music, font] = process.argv.slice(2);
const ffmpeg = process.env.FFMPEG ?? "ffmpeg";
const BAR = 1.875;

/** clip de Mixkit, segundo de entrada, compases y ajuste de color. */
const shots = [
  ["21057", 2.0, 2, "eq=brightness=0.02:contrast=1.1:saturation=1.1,colorbalance=rm=0.08:bm=-0.05"],
  ["16553", 11.2, 2, "eq=contrast=1.12:saturation=1.3"],
  ["16545", 12.0, 1, "eq=contrast=1.12:saturation=1.3"],
  ["16517", 1.0, 1, "eq=contrast=1.06:saturation=1.08"],
  ["16517", 23.0, 2, "eq=contrast=1.06:saturation=1.08"],
  ["32201", 3.2, 2, "eq=contrast=1.18:saturation=1.25,colorbalance=rm=0.06:bm=-0.06"],
  ["48899", 3.0, 1, "eq=contrast=1.12:saturation=1.12"],
  ["43893", 2.4, 2, "eq=contrast=1.08:saturation=1.05"],
  ["2433", 3.6, 1, "eq=contrast=1.06:saturation=1.05"],
  ["51655", 1.0, 2, "eq=brightness=-0.16:contrast=1.02:saturation=0.95"],
];

const run = (args) => {
  const { status, stderr } = spawnSync(ffmpeg, ["-v", "error", "-y", ...args], { encoding: "utf8" });
  if (status !== 0) throw new Error(stderr);
};

const inputs = shots.flatMap(([id, start, bars]) => ["-ss", String(start), "-t", String(bars * BAR + 0.2), "-i", join(clips, `${id}.mp4`)]);
const ttf = font.replaceAll("\\", "/").replace(":", "\\:");
const title = (text, size, y, from, to) =>
  `drawtext=fontfile='${ttf}':text='${text}':fontsize=${size}:fontcolor=0xf7f5f2:x=(w-tw)/2:y=h*${y}:` +
  `alpha='if(lt(t,${from}),0,if(lt(t,${from}+0.35),(t-${from})/0.35,if(lt(t,${to}),1,max(0,1-(t-${to})/0.3))))'`;

const graph = shots
  .map(([, , bars, grade], i) => `[${i}:v]fps=24,scale=1280:720:force_original_aspect_ratio=increase:flags=lanczos,crop=1280:720,setsar=1,${grade},trim=duration=${bars * BAR},setpts=PTS-STARTPTS[v${i}]`)
  .concat(`${shots.map((_, i) => `[v${i}]`).join("")}concat=n=${shots.length}[cut]`)
  .concat("[cut]vignette=PI/7,split[a][b]")
  .concat(`[a]${title("Doce metros", 132, 0.09, 0.4, 3.1)},${title("Empieza por la punta", 92, 0.42, 26.7, 29.4)},fade=t=in:d=0.4,fade=t=out:st=29.5:d=0.5[film]`)
  // El bucle de la portada: sin títulos, solo los planos de la pasta y el vino.
  .concat(`[b]trim=start=${2 * BAR}:end=${14 * BAR},setpts=PTS-STARTPTS[loop]`)
  .join(";");

run([
  ...inputs, "-i", music, "-filter_complex", graph,
  "-map", "[film]", "-map", `${shots.length}:a`, "-t", "30", "-c:v", "libx264", "-preset", "slow", "-crf", "24", "-pix_fmt", "yuv420p",
  "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", "static/video/doce-metros.mp4",
  "-map", "[loop]", "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "28", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "static/video/doce-metros-bucle.mp4",
]);
for (const type of ["avif", "webp"]) {
  const codec = type === "avif" ? ["-c:v", "libaom-av1", "-still-picture", "1", "-crf", "32", "-cpu-used", "6"] : ["-c:v", "libwebp", "-quality", "76"];
  run(["-ss", "13.6", "-i", "static/video/doce-metros.mp4", "-frames:v", "1", ...codec, `static/img/doce-metros.${type}`]);
}
console.log("static/video listo");
