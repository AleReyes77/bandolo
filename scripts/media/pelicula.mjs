/**
 * Monta el cortometraje «Doce metros» (30 s) y el bucle mudo de la portada.
 *
 *   node scripts/media/pelicula.mjs <carpeta de clips> <musica.wav> <letra.ttf>
 *
 * Cada plano dura uno o dos compases del vals (1,875 s), así los cortes caen en el pulso.
 * Necesita ffmpeg; se puede indicar otra ruta con la variable FFMPEG.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const [clips, music, font] = process.argv.slice(2);
const ffmpeg = process.env.FFMPEG ?? "ffmpeg";
const BAR = 1.875;

/** clip de Mixkit, segundo de entrada, compases y ajuste de color antes del revelado común. */
const shots = [
  ["21057", 2.0, 2, "eq=brightness=0.02:contrast=1.1"],
  ["42463", 3.0, 1, "eq=brightness=0.05:contrast=1.12"],
  ["16553", 11.2, 1, "eq=contrast=1.12:saturation=1.1"],
  ["42464", 2.0, 1, "eq=brightness=0.02:contrast=1.14"],
  ["42467", 5.4, 1, "eq=contrast=1.12"],
  ["14325", 2.4, 3, "eq=contrast=1.06:saturation=1.05"],
  ["14349", 12.0, 1, "eq=brightness=-0.08:contrast=1.08"],
  ["48899", 3.0, 1, "eq=contrast=1.12"],
  ["43893", 2.4, 2, "eq=contrast=1.08"],
  ["2433", 3.6, 1, "eq=brightness=-0.04:contrast=1.06"],
  ["51655", 1.0, 2, "eq=brightness=-0.16:contrast=1.02:saturation=0.95"],
];
/** El mismo revelado de las fotos: sombras azul noche, luces de harina y menos color. */
const GRADE = "eq=saturation=0.88,colorbalance=rs=-0.05:gs=-0.02:bs=0.09:rh=0.03:bh=-0.04";

const run = (args) => {
  const { status, stderr } = spawnSync(ffmpeg, ["-v", "error", "-y", ...args], { encoding: "utf8" });
  if (status !== 0) throw new Error(stderr);
};

mkdirSync("static/audio", { recursive: true });
const inputs = shots.flatMap(([id, start, bars]) => ["-ss", String(start), "-t", String(bars * BAR + 0.2), "-i", join(clips, `${id}.mp4`)]);
const ttf = font.replaceAll("\\", "/").replace(":", "\\:");
const title = (text, size, y, from, to) =>
  `drawtext=fontfile='${ttf}':text='${text}':fontsize=${size}:fontcolor=0xefeeea:x=(w-tw)/2:y=h*${y}:` +
  `alpha='if(lt(t,${from}),0,if(lt(t,${from}+0.35),(t-${from})/0.35,if(lt(t,${to}),1,max(0,1-(t-${to})/0.3))))'`;

const graph = shots
  .map(([, , bars, grade], i) => `[${i}:v]fps=24,scale=1280:720:force_original_aspect_ratio=increase:flags=lanczos,crop=1280:720,setsar=1,${grade},${GRADE},trim=duration=${bars * BAR},setpts=PTS-STARTPTS[v${i}]`)
  .concat(`${shots.map((_, i) => `[v${i}]`).join("")}concat=n=${shots.length}[cut]`)
  .concat("[cut]vignette=PI/7,split[a][b]")
  .concat(`[a]${title("Doce metros", 132, 0.09, 0.4, 3.1)},${title("La Casa del Mattarello", 92, 0.42, 26.7, 29.4)},fade=t=in:d=0.4,fade=t=out:st=29.5:d=0.5[film]`)
  // El bucle de la portada: sin títulos, de la harina al rodillo.
  .concat(`[b]trim=start=${2 * BAR}:end=${11 * BAR},setpts=PTS-STARTPTS[loop]`)
  .join(";");

run([
  ...inputs, "-i", music, "-filter_complex", graph,
  "-map", "[film]", "-map", `${shots.length}:a`, "-t", "30", "-c:v", "libx264", "-preset", "slow", "-crf", "24", "-pix_fmt", "yuv420p",
  "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", "static/video/doce-metros.mp4",
  "-map", "[loop]", "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "28", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "static/video/doce-metros-bucle.mp4",
]);
for (const type of ["avif", "webp"]) {
  const codec = type === "avif" ? ["-c:v", "libaom-av1", "-still-picture", "1", "-crf", "32", "-cpu-used", "6"] : ["-c:v", "libwebp", "-quality", "76"];
  run(["-ss", "14.2", "-i", "static/video/doce-metros.mp4", "-frames:v", "1", ...codec, `static/img/doce-metros.${type}`]);
}
// El vals solo, para quien enciende el sonido mientras recorre la página.
run(["-i", music, "-t", "30", "-ac", "2", "-c:a", "aac", "-b:a", "80k", "-movflags", "+faststart", "static/audio/vals.m4a"]);
console.log("static/video y static/audio listos");
