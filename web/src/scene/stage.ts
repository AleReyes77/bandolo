/** Dibuja sobre la página las fotos, el hilo, el rodillo y la harina. */
import {
  AddEquation, BufferAttribute, BufferGeometry, ClampToEdgeWrapping, Color, CustomBlending, DataTexture, FloatType, GLSL3, LinearFilter, MaxEquation, Mesh,
  NearestFilter, NoBlending, OneFactor, OneMinusSrcAlphaFactor, PerspectiveCamera, PlaneGeometry, RGBAFormat, Scene, ShaderMaterial, SphereGeometry,
  Vector2, Vector4, WebGLRenderer, WebGLRenderTarget,
} from "three";
import { Dust } from "./dust";
import * as glsl from "./glsl";
import { Photos } from "./photos";
import { Pin } from "./pin";
import { buildShapes, HALF_HEIGHT, NARROW, POINTS, type ShapeSet } from "./shapes";
import { Thread, type Pose } from "./thread";
import { Walk, type Gaze } from "./walk";

const SIDES = 9;
const FOV = 32;
const MAX_RATIO = 1.5;
const MIN_RATIO = 0.7;

/** Un tubo sin posiciones: cada vértice solo sabe su punto del hilo y su ángulo. */
function tube(sides: number, spread: (side: number) => number, closed: boolean): BufferGeometry {
  const ring = new Float32Array(POINTS * sides * 2);
  const index: number[] = [];
  for (let i = 0; i < POINTS; i++) {
    for (let s = 0; s < sides; s++) {
      ring.set([i, spread(s)], (i * sides + s) * 2);
      if (i === POINTS - 1 || (!closed && s === sides - 1)) continue;
      const [a, b] = [i * sides + s, i * sides + ((s + 1) % sides)];
      index.push(a, b, a + sides, b, b + sides, a + sides);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("ring", new BufferAttribute(ring, 2));
  geometry.setIndex(index);
  return geometry;
}

export class Stage {
  readonly thread = new Thread();
  set: ShapeSet;
  /** Mitad del ancho visible, en unidades de la escena. */
  halfWidth = 0;
  dotScale = 0;
  shadow = 0.5;
  readonly pin: Pin;
  readonly dust: Dust;
  readonly photos: Photos;
  /** El recorrido de la portada, mientras la página lo tiene. */
  walk: Walk | null = null;
  /** Borde del telón, en píxeles de la ventana; nada se dibuja por debajo. */
  curtain: number | null = null;

  private readonly renderer: WebGLRenderer;
  private readonly camera = new PerspectiveCamera(FOV, 1, 0.1, 60);
  private readonly heights = new WebGLRenderTarget(4, 4, { minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  private readonly texture: DataTexture;
  private readonly heightScene = new Scene();
  private readonly scene = new Scene();
  private readonly uniforms;
  private readonly dot: Mesh;
  private readonly cut = { value: 0 };
  private ratio = Math.min(window.devicePixelRatio, MAX_RATIO);
  private slow = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
    this.renderer.setClearColor(new Color(0), 0);
    this.renderer.autoClear = false;
    this.camera.position.z = HALF_HEIGHT / Math.tan((FOV * Math.PI) / 360);

    this.texture = new DataTexture(this.thread.data, POINTS, 2, RGBAFormat, FloatType);
    this.texture.minFilter = this.texture.magFilter = NearestFilter;
    this.texture.wrapS = this.texture.wrapT = ClampToEdgeWrapping;
    this.uniforms = {
      hilo: { value: this.texture },
      radio: { value: 0.1 },
      alturas: { value: this.heights.texture },
      paso: { value: new Vector2() },
      sombra: { value: new Vector4(0.03, 0.04, 0.16, 0.5) },
      corte: this.cut,
    };
    const material = (vertexShader: string, fragmentShader: string) =>
      new ShaderMaterial({ glslVersion: GLSL3, vertexShader, fragmentShader, uniforms: this.uniforms });

    // El tramo más alto gana: por eso se mezcla quedándose con el máximo.
    const height = material(glsl.heightVertex, glsl.heightFragment);
    Object.assign(height, { depthTest: false, depthWrite: false, side: 2, blending: CustomBlending, blendEquation: MaxEquation, blendSrc: OneFactor, blendDst: OneFactor });
    this.heightScene.add(this.mesh(tube(2, (s) => s * 2 - 1, false), height));

    // No se marca como transparente: three la dibujaría después del hilo y lo oscurecería.
    const ground = material(glsl.shadowVertex, glsl.shadowFragment);
    Object.assign(ground, {
      depthTest: false, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation,
      blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    });
    const floor = this.mesh(new PlaneGeometry(2, 2), ground);
    floor.renderOrder = 0;

    const pasta = this.mesh(tube(SIDES, (s) => (s / SIDES) * Math.PI * 2, true), material(glsl.threadVertex, glsl.threadFragment));
    pasta.renderOrder = 1;
    this.dot = this.mesh(new SphereGeometry(1, 28, 20), material(glsl.dotVertex, glsl.dotFragment));
    this.dot.renderOrder = 2;
    for (const mesh of [pasta, this.dot]) (mesh.material as ShaderMaterial).blending = NoBlending;
    this.photos = new Photos(this.renderer, this.cut);
    this.pin = new Pin(this.uniforms.sombra);
    this.dust = new Dust(this.cut);
    this.scene.add(this.photos.group, floor, pasta, this.dot, this.pin.group, this.dust.points);
    this.set = this.resize();
  }

  private mesh(geometry: BufferGeometry, material: ShaderMaterial): Mesh {
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false; // la posición real solo la conoce la tarjeta gráfica
    return mesh;
  }

  resize(): ShapeSet {
    const [width, height] = [this.canvas.clientWidth, this.canvas.clientHeight];
    const aspect = width / height;
    this.halfWidth = HALF_HEIGHT * aspect;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(width, height, false);
    this.heights.setSize(Math.round(width / 2), Math.round(height / 2));
    this.set = buildShapes(aspect);
    this.pin.resize(this.halfWidth, aspect);
    this.dust.resize(this.halfWidth, height * this.ratio);
    return this.set;
  }

  get narrow() {
    return this.camera.aspect < NARROW;
  }

  /** Una distancia en píxeles, en unidades de la escena. */
  length(pixels: number) {
    return (pixels * HALF_HEIGHT * 2) / this.canvas.clientHeight;
  }

  /** De píxeles de la ventana a unidades de la escena. */
  toScene(x: number, y: number) {
    const unit = (HALF_HEIGHT * 2) / this.canvas.clientHeight;
    return { x: x * unit - this.halfWidth, y: HALF_HEIGHT - y * unit };
  }

  /** Prepara las salas; termina cuando ya se ve la primera. */
  async openWalk(calm: boolean) {
    this.closeWalk();
    const walk = (this.walk = new Walk(this.renderer, this.cut, calm));
    this.scene.add(walk.mesh);
    await walk.load();
  }

  closeWalk() {
    this.walk?.close();
    this.walk = null;
  }

  frame(pose: Pose, time: number, dt: number, calm: boolean, gaze: Gaze | null) {
    this.adapt(dt);
    if (gaze) this.walk?.step(gaze, this.canvas.clientWidth, this.canvas.clientHeight, this.ratio, time);
    this.thread.step(pose, time, dt, calm);
    this.texture.needsUpdate = true;
    this.pin.step(dt);
    this.dust.step(time, dt);
    this.photos.step(this.length(1), this.halfWidth, HALF_HEIGHT, time, dt);
    this.cut.value = this.curtain === null ? 0 : (this.canvas.clientHeight - this.curtain) * this.ratio;
    const { radio, paso, sombra } = this.uniforms;
    radio.value = this.thread.radius;
    // La luz viene de arriba a la izquierda; la sombra cae al otro lado.
    const reach = Math.max(0.1, this.thread.radius * 1.5);
    paso.value.set((-0.6 * reach) / (this.halfWidth * 2), (0.8 * reach) / (HALF_HEIGHT * 2));
    sombra.value.w = this.shadow;
    const { x, y, size } = this.set.dot;
    this.dot.visible = this.dotScale > 0.01;
    this.dot.position.set(x, y, size);
    this.dot.scale.setScalar(Math.max(0.001, size * this.dotScale));

    this.renderer.setRenderTarget(this.heights);
    this.renderer.clear();
    this.renderer.render(this.heightScene, this.camera);
    this.renderer.setRenderTarget(null);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
  }

  /** Si los cuadros tardan de forma sostenida, baja la resolución del hilo. */
  private adapt(dt: number) {
    if (dt > 0.25) return; // la pestaña estaba en segundo plano
    this.slow = this.slow * 0.96 + (dt > 1 / 45 ? 0.04 : 0);
    if (this.slow < 0.6 || this.ratio <= MIN_RATIO) return;
    this.slow = 0;
    this.ratio = Math.max(MIN_RATIO, this.ratio * 0.82);
    this.renderer.setPixelRatio(this.ratio);
    this.dust.resize(this.halfWidth, this.canvas.clientHeight * this.ratio);
  }
}
