/** Formulario de reserva: la frase de arriba se escribe con lo que se elige. */
import gsap from "gsap";
import { all, calm, one } from "../lib/dom";
import { ApiError, getDays, getHours, post, type Day, type FieldError } from "../lib/api";
import type { Page } from "../lib/page";
import type { Choreography } from "../scene/choreography";
import { go } from "../ui/router";

interface Price { slug: string; metres: number; price: number; pairing: number }

const euros = (cents: number) => new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0, useGrouping: true }).format(cents / 100);
const isAbort = (error: unknown) => error instanceof DOMException && error.name === "AbortError";

export function startBooking(page: Page, choreography: Choreography | null) {
  const form = one<HTMLFormElement>(".reserva", page.main);
  const data = one("#precios")?.textContent;
  if (!form || !data) return;
  const prices = JSON.parse(data) as Price[];
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => one<T>(selector, form)!;
  const [dayBox, hourBox, message, submit] = [find("[data-dias]"), find("[data-horas]"), find("[data-error]"), find<HTMLButtonElement>("[type=submit]")];

  /** Un reintento del mismo pedido lleva la misma clave; si algo cambia, otra. */
  let key = crypto.randomUUID();
  let days: Day[] = [];
  let loading: AbortController | null = null;
  let sending = false;

  const value = (name: string) => new FormData(form).get(name)?.toString() ?? "";
  const menu = () => prices.find((price) => price.slug === value("menu")) ?? prices[0]!;
  const day = () => days.find((it) => it.date === value("date"));
  const waiting = () => day()?.state === "lleno";

  function choice(name: string, id: string, label: string, detail: string, disabled = false) {
    const [box, input, text] = [document.createElement("label"), document.createElement("input"), document.createElement("span")];
    box.className = "ficha";
    Object.assign(input, { type: "radio", name, value: id, disabled });
    const strong = document.createElement("b");
    strong.textContent = label;
    text.append(strong, detail && ` ${detail}`);
    box.append(input, text);
    return box;
  }

  function say(name: string, text: string) {
    const output = find(`[data-dice="${name}"]`);
    if (output.textContent === text) return;
    output.textContent = text;
    if (!calm) gsap.fromTo(output, { "--ancho": 50 }, { "--ancho": 100, duration: 0.6, ease: "expo.out", overwrite: true });
  }

  function refresh() {
    const [price, party, chosen, time] = [menu(), Number(value("party")), day(), value("time")];
    say("party", String(party));
    say("menu", `${price.metres} metros`);
    say("date", chosen?.label ?? "");
    say("time", time);
    find("[data-dice-fecha]").hidden = !chosen;
    find("[data-dice-hora]").hidden = !time;
    find("[data-maridaje]").textContent = euros(price.pairing);
    find("[data-espera]").hidden = !waiting();
    find("[data-nota-campo]").hidden = waiting();
    find("[data-datos]").hidden = !(time || waiting());
    const total = (price.price + (value("pairing") ? price.pairing : 0)) * party;
    find("[data-total]").textContent = `${euros(total)} en total. Se paga en el restaurante.`;
    find("[data-envio]").textContent = sending ? "Apartando tu mesa" : waiting() ? "Avisarme si hay mesa" : time ? "Reservar mesa" : chosen ? "Elige la hora" : "Elige el día";
    choreography?.serve(price.metres);
  }

  function showDays() {
    const selected = value("date");
    const month = new Intl.DateTimeFormat("es", { month: "short", timeZone: "UTC" });
    const weekday = new Intl.DateTimeFormat("es", { weekday: "short", timeZone: "UTC" });
    dayBox.replaceChildren(...days.map((it) => {
      const date = new Date(`${it.date}T00:00:00Z`);
      const closed = it.state === "cerrado";
      const box = choice("date", it.date, String(date.getUTCDate()), closed ? "cerrado" : it.state === "lleno" ? "lleno" : month.format(date), closed);
      box.classList.add("ficha--dia", `ficha--${it.state}`);
      const name = document.createElement("small");
      name.textContent = weekday.format(date);
      box.querySelector("span")!.prepend(name);
      const input = box.querySelector("input")!;
      input.setAttribute("aria-label", closed ? `${it.label}, cerrado` : it.state === "lleno" ? `${it.label}, lleno` : it.label);
      input.checked = it.date === selected && !closed;
      return box;
    }));
  }

  async function load(what: "todo" | "horas") {
    loading?.abort();
    const { signal } = (loading = new AbortController());
    const [party, slug] = [value("party"), value("menu")];
    message.textContent = "";
    try {
      if (what === "todo") {
        dayBox.setAttribute("aria-busy", "true");
        days = await getDays(party, slug, signal);
        showDays();
        dayBox.removeAttribute("aria-busy");
      }
      const chosen = day();
      const box = find('[data-campo="time"]');
      if (chosen?.state !== "libre") {
        hourBox.replaceChildren();
        box.hidden = true;
      } else {
        const before = value("time");
        const hours = await getHours(chosen.date, party, slug, signal);
        hourBox.replaceChildren(...hours.map(({ time, tables }) => {
          const last = tables === 1 ? "última mesa" : "";
          const option = choice("time", time, time, tables ? last : "lleno", tables === 0);
          option.querySelector("input")!.checked = time === before && tables > 0;
          return option;
        }));
        box.hidden = false;
      }
      refresh();
    } catch (error) {
      if (isAbort(error)) return;
      dayBox.removeAttribute("aria-busy");
      message.textContent = error instanceof ApiError ? error.message : "No pudimos cargar los días.";
    }
  }

  function clearError(input: Element) {
    one(`#error-${input.getAttribute("name")}`, form!)?.remove();
    input.removeAttribute("aria-invalid");
    input.removeAttribute("aria-describedby");
  }

  function clearErrors() {
    message.textContent = "";
    all("[aria-invalid]", form!).forEach(clearError);
  }

  function showErrors(fields: FieldError[]) {
    for (const { field, message: text } of fields) {
      const input = one(`.campo [name="${field}"]`, form!);
      if (!input) {
        message.textContent = text;
        continue;
      }
      const note = document.createElement("p");
      note.className = "campo__error";
      note.id = `error-${field}`;
      note.textContent = text;
      input.setAttribute("aria-invalid", "true");
      input.setAttribute("aria-describedby", note.id);
      input.after(note);
    }
    one("[aria-invalid]", form!)?.focus();
  }

  // El aviso se va en cuanto se empieza a corregir.
  form.addEventListener("input", ({ target }) => {
    if (target instanceof Element && target.hasAttribute("aria-invalid")) clearError(target);
  });

  form.addEventListener("change", (event) => {
    const { name } = event.target as HTMLInputElement;
    key = crypto.randomUUID();
    refresh();
    if (name === "party" || name === "menu") void load("todo");
    if (name === "date") void load("horas");
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (sending) return;
    clearErrors();
    const missing = !day() ? '[name="date"]:not(:disabled)' : !waiting() && !value("time") ? '[name="time"]:not(:disabled)' : null;
    if (missing) {
      message.textContent = day() ? "Falta elegir la hora." : "Falta elegir el día.";
      one(missing, form)?.focus();
      return;
    }
    const contact = { party: Number(value("party")), date: value("date"), name: value("name"), email: value("email"), phone: value("phone") };
    sending = true;
    submit.setAttribute("aria-disabled", "true");
    refresh();
    try {
      if (waiting()) {
        await post("/api/espera", contact);
        message.textContent = "Listo. Te llamamos si se libera una mesa ese día.";
      } else {
        const booking = { ...contact, menu: value("menu"), pairing: Boolean(value("pairing")), time: value("time"), notes: value("notes") };
        const { url } = await post<{ url: string }>("/api/reservas", booking, key);
        find("[data-envio]").textContent = "Mesa apartada";
        choreography?.impose("lazo");
        window.setTimeout(() => void go(url, { quiet: true }), calm || !choreography ? 0 : 900);
        return; // el botón se queda quieto hasta cambiar de página
      }
    } catch (error) {
      const problem = error instanceof ApiError ? error : new ApiError("Algo falló. Vuelve a intentarlo.", 0);
      if (problem.fields.length) showErrors(problem.fields);
      else message.textContent = problem.message;
      if (problem.status === 409) void load("todo").then(() => (message.textContent = problem.message));
    }
    sending = false;
    submit.removeAttribute("aria-disabled");
    refresh();
  });

  refresh();
  // El calendario se pide al acercarse, no al abrir la página.
  page.watch(form, () => void load("todo"), { margin: "100% 0px", once: true });
  page.onEnd(() => loading?.abort());
}
