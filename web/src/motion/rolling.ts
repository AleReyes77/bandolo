/**
 * Por dónde va el rodillo. Hace dos cosas: descansa sobre el borde de una sección
 * (`data-borde`) y sube con ella, o baja por una sección fija (`data-rueda`).
 * No depende de la escena 3D: los títulos se estiran igual sin ella.
 */
import { all, pageTop } from "../lib/dom";

interface Roll {
  top: number;
  /** Cuánto dura fija la sección; 0 si solo tiene borde. */
  length: number;
}

/** Parte del recorrido fijo en la que el rodillo cruza la pantalla. */
const CROSSING = 0.74;

let rolls: Roll[] = [];

export function measureRolls() {
  rolls = all("[data-borde], [data-rueda]").map((section) => ({
    top: pageTop(section),
    length: "rueda" in section.dataset ? section.offsetHeight - window.innerHeight : 0,
  }));
}

/** Altura del rodillo en la ventana, en píxeles, o `null` si no se ve. */
export function pinHeight(scroll: number): number | null {
  const height = window.innerHeight;
  for (const { top, length } of rolls) {
    const edge = top - scroll;
    if (edge > height * 1.12) continue;
    if (edge >= 0) return edge;
    if (length > 0 && -edge < length * CROSSING) return (-edge / (length * CROSSING)) * height * 1.12;
  }
  return null;
}
