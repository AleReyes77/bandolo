export type DayState = "libre" | "lleno" | "cerrado";
export interface Day { date: string; label: string; state: DayState }
export interface Hour { time: string; service: "comida" | "cena"; tables: number }
export interface FieldError { field: string; message: string }

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly fields: FieldError[] = []) {
    super(message);
  }
}

const OFFLINE = "No hay conexión. Revisa tu internet y vuelve a intentarlo.";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init).catch((error: unknown) => {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(OFFLINE, 0);
  });
  if (response.ok) return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
  const body = (await response.json().catch(() => null)) as { error?: { message: string; fields?: FieldError[] } } | null;
  throw new ApiError(body?.error?.message ?? "Algo falló de nuestro lado. Vuelve a intentarlo en un momento.", response.status, body?.error?.fields);
}

const query = (values: Record<string, string>) => new URLSearchParams(values).toString();

/** En la copia que se ve con Go Live no hay servidor que responda. */
const preview = "vista" in document.body.dataset ? () => import("./preview") : null;

export async function getDays(party: string, menu: string, signal: AbortSignal) {
  if (preview) return (await preview()).days(menu);
  return request<Day[]>(`/api/calendario?${query({ party, menu })}`, { signal });
}

export async function getHours(date: string, party: string, menu: string, signal: AbortSignal) {
  if (preview) return (await preview()).hours(date, menu);
  return request<Hour[]>(`/api/horas?${query({ date, party, menu })}`, { signal });
}

export async function post<T>(url: string, data: unknown, key?: string): Promise<T> {
  if (preview) (await preview()).refuse();
  return request<T>(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(key && { "idempotency-key": key }) },
    body: JSON.stringify(data),
  });
}
