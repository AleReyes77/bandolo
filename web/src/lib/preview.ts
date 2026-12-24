/**
 * Respuestas para la vista de Go Live, que solo sirve archivos y no ejecuta el
 * servidor. El horario es el de la casa (lo guarda `scripts/vista.mjs`), pero no
 * hay mesas ni se apunta a nadie.
 */
import { ApiError, type Day, type Hour } from "./api";

/** Por cada menú, las horas de cada día de la semana, desde el domingo. */
type Week = Record<string, Hour[][]>;

const week: Promise<Week> = fetch("/horario.json").then((response) => response.json());
const DAY = 86_400_000;

export async function days(menu: string): Promise<Day[]> {
  const hours = (await week)[menu]!;
  const label = new Intl.DateTimeFormat("es", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  return Array.from({ length: 42 }, (_, i) => {
    const date = new Date(Date.now() + (i + 1) * DAY);
    return { date: date.toISOString().slice(0, 10), label: label.format(date).replace(",", ""), state: hours[date.getUTCDay()]!.length ? "libre" : "cerrado" };
  });
}

export async function hours(date: string, menu: string): Promise<Hour[]> {
  return (await week)[menu]![new Date(date).getUTCDay()]!;
}

export function refuse(): never {
  throw new ApiError("Esto es la vista de Go Live, sin servidor: la mesa no se guarda. Para reservar, abre el sitio con F5.", 0);
}
