/**
 * Guarda el sitio como archivos en `vista/`, para verlo con Go Live:
 *
 *   npm run vista
 *
 * Go Live solo sirve archivos, no ejecuta Rust. Aquí se arranca el servidor un
 * momento, con una base vacía en memoria, y se guarda lo que responde.
 */
import { spawn } from "node:child_process";
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const OUT = "vista";
const BASE = "http://127.0.0.1:5569";

const server = spawn(join("target/debug", process.platform === "win32" ? "mattarello.exe" : "mattarello"), {
  stdio: ["ignore", "ignore", "inherit"],
  env: { ...process.env, APP_ENV: "development", HOST: "127.0.0.1", PORT: "5569", BASE_URL: BASE, DATABASE_URL: "sqlite::memory:", RUST_LOG: "error" },
});

/** Una página, tal como la recibe quien llega al sitio por primera vez. */
async function page(path) {
  const response = await fetch(BASE + path, { headers: { "sec-fetch-site": "none" } });
  if (!response.ok) throw new Error(`${path} respondió ${response.status}`);
  const html = await response.text();
  return html
    .replace("<body ", "<body data-vista ")
    // Lo que se sirve hoy cambia cada día y este archivo no.
    .replace(/<(span|p)>Hoy[^<]*<\/\1>/g, "");
}

/** Las horas de cada día de la semana. Un festivo sale vacío: vale el día más completo de los que vienen. */
async function week(menu) {
  const get = async (path) => (await fetch(BASE + path)).json();
  const days = await get(`/api/calendario?party=2&menu=${menu}`);
  const hours = Array.from({ length: 7 }, () => []);
  for (const { date, state } of days.slice(1)) {
    if (state !== "libre") continue;
    const day = new Date(date).getUTCDay();
    if (!hours[day].length) hours[day] = await get(`/api/horas?date=${date}&party=2&menu=${menu}`);
  }
  return [menu, hours];
}

try {
  for (let tries = 0; !(await fetch(`${BASE}/health/ready`).catch(() => null))?.ok; tries++) {
    if (tries > 50 || server.exitCode !== null) throw new Error("el servidor no arrancó");
    await new Promise((done) => setTimeout(done, 100));
  }
  await rm(OUT, { recursive: true, force: true });
  for (const [path, folder] of [["/", ""], ["/carta", "carta"], ["/privacidad", "privacidad"]]) {
    await mkdir(join(OUT, folder), { recursive: true });
    await writeFile(join(OUT, folder, "index.html"), await page(path));
  }
  await writeFile(join(OUT, "horario.json"), JSON.stringify(Object.fromEntries(await Promise.all(["tre", "sette", "dodici"].map(week)))));
  await Promise.all([cp("dist", join(OUT, "build"), { recursive: true }), cp("static", join(OUT, "static"), { recursive: true })]);
  console.log("Vista lista. En VS Code, pulsa Go Live.");
} finally {
  server.kill();
}
