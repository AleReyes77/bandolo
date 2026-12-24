/**
 * Las fotos de la página, dibujadas por la tarjeta gráfica en el mismo sitio que
 * ocupan en el HTML. La imagen original sigue ahí para lectores de pantalla.
 */
import gsap from "gsap";
import { GLSL3, Group, LinearFilter, Mesh, NoBlending, PlaneGeometry, ShaderMaterial, Texture, Vector3, Vector4, type IUniform, type WebGLRenderer } from "three";
import { clamp } from "./curve";
import * as glsl from "./glsl";

/** Cuánto más grande es la foto que su marco: el margen del que sale el paralaje. */
const ZOOM = 1.14;

interface Photo {
  figure: HTMLElement;
  /** Quien la recorta, si no es ella misma. */
  clip: HTMLElement | null;
  mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  texture: Texture | null;
  size: [number, number];
  wave: number;
}

export interface Reveal {
  show: (sign?: number) => void;
  hide: (sign?: number) => void;
}

const frames = () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));

export class Photos {
  readonly group = new Group();
  /** Velocidad de la página, en unidades de la escena. */
  push = 0;
  pointer: { x: number; y: number } | null = null;

  private photos: Photo[] = [];
  /** Las fotos suben a la tarjeta gráfica de una en una: doce a la vez dan un tirón. */
  private turn = Promise.resolve();
  private readonly plane = new PlaneGeometry(1, 1, 18, 1);

  constructor(private readonly renderer: WebGLRenderer, private readonly cut: IUniform) {}

  add(figure: HTMLElement, clip: HTMLElement | null = null): Reveal {
    const material = new ShaderMaterial({
      glslVersion: GLSL3, vertexShader: glsl.photoVertex, fragmentShader: glsl.photoFragment, blending: NoBlending, depthTest: false, depthWrite: false,
      uniforms: {
        foto: { value: null }, caja: { value: new Vector4() }, encuadre: { value: new Vector4(0, 0, 1, 1) }, ventana: { value: new Vector4(0, 0, 1, 1) },
        abierta: { value: 0 }, lado: { value: 1 }, dedo: { value: new Vector3(0.5, 0.5, 0) }, tiempo: { value: 0 }, empuje: { value: 0 }, forma: { value: 1 },
        corte: this.cut,
      },
    });
    const mesh = new Mesh(this.plane, material);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = -1;
    this.group.add(mesh);
    const photo: Photo = { figure, clip, mesh, texture: null, size: [1, 1], wave: 0 };
    this.photos.push(photo);
    figure.classList.add("tiras--gl");
    const ready = this.load(photo);
    const { abierta, lado } = material.uniforms as Record<"abierta" | "lado", IUniform<number>>;
    const move = (open: number, sign: number) => void ready.then(() => {
      lado.value = sign;
      gsap.to(abierta, { value: open, duration: open ? 0.95 : 0.4, ease: open ? "power2.out" : "power2.in", overwrite: true });
    });
    return { show: (sign = 1) => move(1, sign), hide: (sign = 1) => move(0, sign) };
  }

  private async load(photo: Photo) {
    const image = photo.figure.querySelector("img");
    if (!image) return;
    try {
      if (!image.complete || !image.naturalWidth) {
        await new Promise((done, fail) => {
          image.addEventListener("load", done, { once: true });
          image.addEventListener("error", fail, { once: true });
        });
      }
      // Desde el archivo, y no desde la etiqueta, se decodifica fuera del hilo principal.
      const file = await (await fetch(image.currentSrc)).blob();
      const bitmap = await createImageBitmap(file);
      await (this.turn = this.turn.then(frames));
      const texture = new Texture(bitmap);
      Object.assign(texture, { flipY: false, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter, needsUpdate: true });
      if (!this.photos.includes(photo)) return bitmap.close();
      this.renderer.initTexture(texture);
      photo.texture = texture;
      photo.size = [bitmap.width, bitmap.height];
      photo.mesh.material.uniforms.foto!.value = texture;
    } catch {
      photo.figure.classList.remove("tiras--gl"); // que al menos se vea su texto
    }
  }

  /** Al cambiar de página, sus fotos ya no hacen falta. */
  clear() {
    for (const { mesh, texture } of this.photos) {
      gsap.killTweensOf(mesh.material.uniforms.abierta!);
      this.group.remove(mesh);
      mesh.material.dispose();
      if (!texture) continue;
      (texture.image as ImageBitmap).close();
      texture.dispose();
    }
    this.photos = [];
  }

  /** `unit` convierte píxeles de la ventana en unidades de la escena. */
  step(unit: number, halfWidth: number, halfHeight: number, time: number, dt: number) {
    const [width, height] = [window.innerWidth, window.innerHeight];
    for (const photo of this.photos) {
      const { uniforms } = photo.mesh.material;
      photo.mesh.visible = false;
      if (!photo.texture || uniforms.abierta!.value < 0.001) continue;
      const box = photo.figure.getBoundingClientRect();
      const clip = photo.clip?.getBoundingClientRect() ?? box;
      const [left, right] = [Math.max(box.left, clip.left), Math.min(box.right, clip.right)];
      if (right - left < 1 || right < 0 || left > width || box.bottom < -80 || box.top > height + 80) continue;
      photo.mesh.visible = true;
      const [w, h] = [(right - left) * unit, box.height * unit];
      uniforms.caja!.value.set(((left + right) / 2) * unit - halfWidth, halfHeight - (box.top + box.height / 2) * unit, w, h);
      uniforms.ventana!.value.set((left - box.left) / box.width, 0, (right - left) / box.width, 1);
      // Como `object-fit: cover`, con un poco de aire para el paralaje.
      const ratio = box.width / box.height / (photo.size[0] / photo.size[1]);
      const [u, v] = [Math.min(1, ratio) / ZOOM, Math.min(1, 1 / ratio) / ZOOM];
      const drift = clamp((box.top + box.height / 2) / height, -0.2, 1.2) - 0.5;
      const sideways = clamp((box.left + box.width / 2) / width, -0.2, 1.2) - 0.5;
      uniforms.encuadre!.value.set((1 - u) / 2 + (sideways * (1 - 1 / ZOOM)) * 0.7, (1 - v) / 2 + drift * (1 - 1 / ZOOM) * 0.7, u, v);
      uniforms.forma!.value = box.width / box.height;
      uniforms.tiempo!.value = time;
      uniforms.empuje!.value = this.push;
      const { pointer } = this;
      const inside = pointer && pointer.x > left && pointer.x < right && pointer.y > box.top && pointer.y < box.bottom;
      photo.wave += ((inside ? 1 : 0) - photo.wave) * Math.min(1, dt * 5);
      const finger = uniforms.dedo!.value as Vector3;
      if (inside) finger.set((pointer.x - box.left) / box.width, 1 - (pointer.y - box.top) / box.height, photo.wave);
      else finger.z = photo.wave;
    }
  }
}
