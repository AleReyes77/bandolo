/**
 * Medidas que comparten los guiones de imágenes y el plano de web/src/scene/rooms.ts.
 * La fachada se mide en unidades: 252 por metro, con el suelo en `ground`.
 */
export const FRONT = { left: -1250, right: 2700, top: -1740, bottom: 1123, ground: 935, unit: 252 };
/**
 * Dónde se pone quien mira: frente a `center`, a `away` metros, con los ojos a `eye` del
 * suelo. En `turn` está el centro de una cara del cubo: así toda la fachada llega en la
 * primera imagen. `behind` es la parte de la plaza que queda detrás del edificio.
 */
export const STREET = { turn: 0.25, behind: 0.163, center: 1180, away: 5.5, eye: 1.65 };
