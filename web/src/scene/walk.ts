/**
 * El recorrido de la portada: se entra al restaurante bajando por la página y en
 * cualquier punto se puede mirar hacia todos lados. El plano está en rooms.ts.
 */
import gsap from "gsap";
import {
  GLSL3, LinearFilter, Matrix3, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, ShaderMaterial, Texture, Vector2, Vector3, Vector4, WebGLCubeRenderTarget,
  type IUniform, type WebGLRenderer,
} from "three";
import { clamp, smoothstep, type Vec3 } from "./curve";
import * as glsl from "./glsl";
import { aim, DOORS, ROOMS, stand, swing, TAU, type Plane } from "./rooms";

/** Lo que la página pide en cada cuadro. */
export interface Gaze {
  /** Cuánto se ha andado, de 0 a 1. */
  progress: number;
  /** Lo que la persona ha girado la cabeza: vueltas y grados. */
  turn: number;
  tilt: number;
  /** Borde de abajo de la portada, en píxeles de la ventana. */
  edge: number;
  /** Oscurece la foto, de 0 a 1. */
  veil: number;
}

const MAX_PLANES = 8;
const FACES: Vec3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
interface Face {
  room: number;
  face: number;
}

/** Media apertura de la mirada: hacia los lados y, en una ventana alta, hacia arriba. */
const [ACROSS, UPWARD] = [Math.tan((42 * Math.PI) / 180), Math.tan((39 * Math.PI) / 180)];
/** El trozo de la puerta con más detalle: dirección, inclinación y media apertura en grados. */
const CLOSE = { turn: 0.3086, tilt: 1, half: 20 };
/** En una ventana alta cabe menos fachada: al llegar se mira un poco hacia la puerta. */
const ASIDE = 0.024;
/** Las hojas quedan algo más allá del ángulo recto. */
const WIDE_OPEN = 1.72;

const frames = () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
const picture = async (name: string) => createImageBitmap(await (await fetch(`/static/img/salas/${name}.avif`)).blob());

/** La tarjeta gráfica espera siempre el mismo número de paredes: las que faltan quedan lejísimos. */
const planes = (list: Plane[]) => Array.from({ length: MAX_PLANES }, (_, i) => new Vector4(...(list[i] ?? [0, 1, 0, 1e4])));
const PLANES = ROOMS.map(({ planes: list }) => planes(list));
const FIRES = ROOMS.map(({ fire }) => (fire ? new Vector4(...fire, 1) : new Vector4(0, 1, 0, 0)));
const side = ({ sill, along, out }: { sill: Vec3; along: Vec3; out: Vec3 }) => ({ umbral: new Vector3(...sill), ancho: new Vector3(...along), fuera: new Vector3(...out) });
const SIDES = DOORS.map(({ here, there }) => ({ here: side(here), there: side(there) }));

/** Derecha, arriba y delante de quien mira en una dirección. */
function columns(turn: number, tilt: number, into = new Matrix3()) {
  const [right, above, ahead] = [aim(turn + 0.25), aim(turn, tilt + 90), aim(turn, tilt)];
  return into.set(right[0], above[0], ahead[0], right[1], above[1], ahead[1], right[2], above[2], ahead[2]);
}

export class Walk {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly rooms: { target: WebGLCubeRenderTarget; ready: boolean }[];
  private readonly face: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly flat = new OrthographicCamera();
  private readonly basis = new Matrix3();
  /** Lado de cada cara, en píxeles. */
  private readonly size: number;
  private detailed: Texture | null = null;
  private readonly near = { value: 0 };
  private readonly pending: Face[] = ROOMS.flatMap((_, room) => FACES.map((_face, face) => ({ room, face })));
  private turn = Promise.resolve();
  private progress = 0;
  private open = true;

  constructor(private readonly renderer: WebGLRenderer, cut: IUniform, private readonly calm: boolean) {
    const sharp = window.innerWidth * window.devicePixelRatio > 1500 && !(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    this.size = sharp ? 1536 : 1024;
    this.rooms = ROOMS.map(() => ({
      target: new WebGLCubeRenderTarget(this.size, { depthBuffer: false, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter }), ready: false,
    }));
    const quad = new PlaneGeometry(2, 2);
    const material = (vertexShader: string, fragmentShader: string, uniforms: Record<string, IUniform>) =>
      new ShaderMaterial({ glslVersion: GLSL3, vertexShader, fragmentShader, uniforms, blending: NoBlending, depthTest: false, depthWrite: false });
    this.mesh = new Mesh(quad, material(glsl.shadowVertex, glsl.walkFragment, {
      sala: { value: null }, otra: { value: null }, muros: { value: PLANES[0] }, otros: { value: PLANES[1] }, mirada: { value: this.basis }, ojo: { value: new Vector3() },
      lente: { value: new Vector2() }, aqui: { value: SIDES[0]!.here }, alli: { value: SIDES[0]!.there }, hueco: { value: new Vector4() }, fuego: { value: FIRES[0] },
      otroFuego: { value: FIRES[1] }, velo: { value: 0 }, borde: { value: 0 }, pantalla: { value: new Vector2(1, 1) }, tiempo: { value: 0 }, corte: cut,
      cerca: { value: null }, ejes: { value: columns(CLOSE.turn, CLOSE.tilt) }, alcance: { value: new Vector2(Math.tan((CLOSE.half * Math.PI) / 180), 0) },
    }));
    this.face = new Mesh(quad, material(glsl.faceVertex, glsl.faceFragment, { cara: { value: null }, trozo: { value: new Vector2(0, 1) } }));
    for (const mesh of [this.mesh, this.face]) mesh.frustumCulled = false;
    this.mesh.renderOrder = -2;
    this.mesh.visible = false;
  }

  /** Termina cuando ya se puede mirar la entrada; el resto sigue llegando por detrás. */
  async load(): Promise<void> {
    await this.mini(0);
    await this.sharpen(this.next());
    void this.fill().catch((error: unknown) => console.warn("Una sala no se pudo cargar:", error));
  }

  private async fill() {
    for (let i = 1; i < ROOMS.length; i++) await this.mini(i);
    await Promise.all([this.work(), this.work(), this.detail()]);
  }

  /** Dos a la vez: mientras una sube a la tarjeta gráfica, la otra se descarga. */
  private async work() {
    while (this.open && this.pending.length) await this.sharpen(this.next());
  }

  /** Saca la cara que más falta hace: la que se tiene delante, en esta sala o en la siguiente. */
  private next(): Face {
    const { room, turn } = stand(this.progress);
    const worth = ({ room: index, face }: Face) => {
      const [x, y, z] = FACES[face]!;
      const ahead = aim(index === room ? turn : ROOMS[index]!.entry?.turn ?? turn);
      return x * ahead[0] + z * ahead[2] - Math.abs(y) * 0.3 - (index === room ? 0 : index === room + 1 ? 0.6 : 3);
    };
    const best = this.pending.reduce((first, face, i) => (worth(face) > worth(this.pending[first]!) ? i : first), 0);
    return this.pending.splice(best, 1)[0]!;
  }

  /** Las seis caras en un solo archivo diminuto: borroso, pero ya se ve la sala. */
  private async mini(index: number) {
    const bitmap = await picture(`${ROOMS[index]!.name}-mini`);
    if (!this.open) return bitmap.close();
    const texture = this.upload(bitmap);
    for (let i = 0; i < 6; i++) this.paint(index, i, texture, i / 6, 1 / 6);
    texture.dispose();
    bitmap.close();
    this.rooms[index]!.ready = true;
  }

  /** Una cara a tamaño real. Suben por turnos: varias en un mismo cuadro dan un tirón. */
  private async sharpen({ room, face }: Face) {
    const bitmap = await picture(`${ROOMS[room]!.name}-${this.size}-${face}`);
    await (this.turn = this.turn.then(frames));
    if (this.open) {
      const texture = this.upload(bitmap);
      this.paint(room, face, texture, 0, 1);
      texture.dispose();
    }
    bitmap.close();
  }

  /** Al acercarse a la puerta de la calle hace falta más detalle que en el resto. */
  private async detail() {
    const bitmap = await picture(`${ROOMS[0]!.name}-${this.size}-cerca`);
    await (this.turn = this.turn.then(frames));
    if (!this.open) return bitmap.close();
    this.detailed = this.upload(bitmap);
    this.mesh.material.uniforms.cerca!.value = this.detailed;
    gsap.to(this.near, { value: 1, duration: 0.5 });
  }

  private upload(bitmap: ImageBitmap) {
    const texture = new Texture(bitmap);
    Object.assign(texture, { flipY: false, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter, needsUpdate: true });
    this.renderer.initTexture(texture);
    return texture;
  }

  private paint(index: number, face: number, texture: Texture, left: number, width: number) {
    const { cara, trozo } = this.face.material.uniforms;
    cara!.value = texture;
    (trozo!.value as Vector2).set(left, width);
    this.renderer.setRenderTarget(this.rooms[index]!.target, face);
    this.renderer.render(this.face, this.flat);
    this.renderer.setRenderTarget(null);
  }

  /** `width` y `height` en píxeles de la ventana; `ratio`, los de la pantalla por cada uno. */
  step({ progress, turn, tilt, edge, veil }: Gaze, width: number, height: number, ratio: number, time: number) {
    this.progress = progress;
    const at = stand(progress);
    const room = this.rooms[at.room]!;
    this.mesh.visible = room.ready && edge > 0;
    if (!this.mesh.visible) return;
    const { uniforms } = this.mesh.material;
    const door = DOORS[at.room];
    const next = this.rooms[at.room + 1];
    const angle = door && next?.ready ? swing(at.room, progress) * WIDE_OPEN : 0;

    uniforms.sala!.value = room.target.texture;
    uniforms.otra!.value = (next ?? room).target.texture;
    uniforms.muros!.value = PLANES[at.room];
    uniforms.otros!.value = PLANES[at.room + 1] ?? PLANES[at.room];
    uniforms.fuego!.value = FIRES[at.room];
    uniforms.otroFuego!.value = FIRES[at.room + 1] ?? FIRES[at.room];
    (uniforms.ojo!.value as Vector3).set(...at.eye);
    const hole = uniforms.hueco!.value as Vector4;
    if (door && angle > 0) {
      uniforms.aqui!.value = SIDES[at.room]!.here;
      uniforms.alli!.value = SIDES[at.room]!.there;
      hole.set(door.half, door.height, door.split, angle);
    } else hole.x = 0;

    const up = clamp(at.tilt + tilt, -88, 88);
    const aspect = width / height;
    const aside = aspect < 1 ? ASIDE * (1 - smoothstep(progress / 0.12)) : 0;
    columns(at.turn + turn + aside, up, this.basis);
    const rise = Math.min(UPWARD, ACROSS / aspect);
    (uniforms.lente!.value as Vector2).set(rise * aspect, rise);
    (uniforms.pantalla!.value as Vector2).set(width * ratio, height * ratio);
    uniforms.borde!.value = Math.max(0, height - edge) * ratio;
    uniforms.velo!.value = veil;
    (uniforms.alcance!.value as Vector2).y = at.room === 0 ? this.near.value : 0;
    uniforms.tiempo!.value = this.calm ? 0 : time % 600;
  }

  /** Vueltas que se gira por cada píxel que se arrastra. */
  static perPixel(width: number, height: number) {
    return Math.atan(Math.min(UPWARD, ACROSS / (width / height)) * (width / height)) / (TAU / 2) / width;
  }

  close() {
    this.open = false;
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    for (const { material } of [this.mesh, this.face]) material.dispose();
    for (const { target } of this.rooms) target.dispose();
    gsap.killTweensOf(this.near);
    if (this.detailed) {
      (this.detailed.image as ImageBitmap).close();
      this.detailed.dispose();
    }
  }
}
