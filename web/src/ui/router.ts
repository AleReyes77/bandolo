/**
 * Pasar de una página a otra sin recargar: se pide el HTML, se cambia el contenido
 * y la escena, el sonido y el rodillo siguen vivos. Si algo falla, el navegador
 * abre la página como siempre.
 */
import { one } from "../lib/dom";
import { scrollTo } from "./scroll";

interface Swap {
  /** Tapa la página actual. */
  leave: (quiet: boolean) => Promise<void>;
  /** Pone en marcha el contenido nuevo, ya en su sitio. */
  enter: (main: HTMLElement) => void;
  /** Destapa. */
  arrive: (quiet: boolean) => Promise<void>;
}

const cache = new Map<string, Promise<Document | null>>();
let swap: Swap | null = null;
let busy = false;
let current = "";

const app = (page: Document) => page.querySelector<HTMLScriptElement>('script[type="module"]')?.getAttribute("src");

async function load(url: URL): Promise<Document | null> {
  const response = await fetch(url.pathname + url.search, { headers: { accept: "text/html" } });
  if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) return null;
  const page = new DOMParser().parseFromString(await response.text(), "text/html");
  // Si se publicó otra versión del sitio, conviene recargar completa.
  return page.querySelector("main#contenido") && app(page) === app(document) ? page : null;
}

/** Solo las páginas públicas del sitio, que no cambian de un visitante a otro. */
const PUBLIC = new Set(["/", "/carta", "/privacidad"]);

function fetchPage(url: URL) {
  if (!PUBLIC.has(url.pathname)) return load(url).catch(() => null);
  let page = cache.get(url.pathname);
  if (!page) {
    page = load(url).catch(() => null);
    cache.set(url.pathname, page);
    // Lo que se adelanta sirve un rato; después se vuelve a pedir.
    window.setTimeout(() => cache.delete(url.pathname), 30_000);
  }
  return page;
}

function jump(hash: string, immediate: boolean) {
  const target = hash ? document.getElementById(decodeURIComponent(hash.slice(1))) : null;
  if (!target) return false;
  scrollTo(target, immediate);
  if (!target.hasAttribute("tabindex")) target.tabIndex = -1;
  target.focus({ preventScroll: true });
  return true;
}

function remember() {
  history.replaceState({ ...history.state, scroll: window.scrollY }, "");
}

export async function go(address: string, { quiet = false, back = false } = {}) {
  const url = new URL(address, location.href);
  if (!swap) return location.assign(url);
  if (url.pathname + url.search === current) {
    if (!back) history.pushState({}, "", url);
    if (!jump(url.hash, false)) scrollTo(back ? (history.state?.scroll ?? 0) : 0);
    return;
  }
  if (busy) return;
  busy = true;
  try {
    const [page] = await Promise.all([fetchPage(url), swap.leave(quiet)]);
    if (!page) return location.assign(url);
    await show(swap, page, url, quiet, back);
  } catch (error) {
    // Con el telón echado no se puede quedar a medias: que la abra el navegador.
    console.error("No se pudo cambiar de página:", error);
    return location.assign(url);
  }
  busy = false;
  // Si entretanto se pulsó atrás o adelante, el contenido alcanza a la dirección.
  if (location.pathname + location.search !== current) void go(location.href, { back: true });
}

async function show(swap: Swap, page: Document, url: URL, quiet: boolean, back: boolean) {
  const fresh = document.importNode(page.querySelector<HTMLElement>("main#contenido")!, true);
  if (!back) history.pushState({}, "", url);
  current = url.pathname + url.search;
  document.title = page.title;
  Object.assign(document.body.dataset, { pagina: page.body.dataset.pagina, tono: page.body.dataset.tono });
  one('link[rel="canonical"]')?.setAttribute("href", url.origin + url.pathname);
  one("main#contenido")!.replaceWith(fresh);
  scrollTo(back ? (history.state?.scroll ?? 0) : 0, true);
  swap.enter(fresh);
  if (!jump(url.hash, true)) {
    if (back) scrollTo(history.state?.scroll ?? 0, true);
    fresh.focus({ preventScroll: true });
  }
  await swap.arrive(quiet);
}

/** Enlaces que cambian el contenido: del mismo sitio, sin descarga ni panel. */
function inside(event: MouseEvent | PointerEvent): HTMLAnchorElement | null {
  const link = event.target instanceof Element ? event.target.closest("a") : null;
  if (!link || link.origin !== location.origin || link.target || link.hasAttribute("download")) return null;
  return /^\/(admin|build|static|api)\b|\.ics$/.test(link.pathname) ? null : link;
}

export function startRouter(handlers: Swap) {
  swap = handlers;
  current = location.pathname + location.search;
  history.scrollRestoration = "manual";
  if (typeof history.state?.scroll === "number") scrollTo(history.state.scroll, true);
  else jump(location.hash, true);

  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = inside(event);
    if (!link) return;
    event.preventDefault();
    remember();
    void go(link.href);
  });
  // Al acercarse a un enlace se adelanta su página: al hacer clic ya está.
  document.addEventListener("pointerover", (event) => {
    const link = inside(event);
    if (link && link.pathname !== location.pathname && PUBLIC.has(link.pathname)) void fetchPage(new URL(link.href));
  }, { passive: true });
  window.addEventListener("popstate", () => void go(location.href, { back: true }));
  window.addEventListener("pagehide", remember);
  let timer = 0;
  window.addEventListener("scrollend", () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => !busy && remember(), 120);
  }, { passive: true });
}
