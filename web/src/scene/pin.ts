/** El mattarello: un rodillo de haya torneado que rueda con la página. */
import { AddEquation, CustomBlending, GLSL3, Group, LatheGeometry, Mesh, NoBlending, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial, Vector2, type IUniform } from "three";
import * as glsl from "./glsl";
import { NARROW } from "./shapes";

export class Pin {
  readonly group = new Group();
  radius = 0.4;
  /** Mitad del largo, con mangos. */
  reach = 1;
  /** Altura en la escena; `null` cuando no está en pantalla. */
  y: number | null = null;
  /** Cuánto rodó en este cuadro. */
  rolled = 0;

  private readonly body: Mesh<LatheGeometry, ShaderMaterial>;
  private readonly shadow: Mesh<PlaneGeometry, ShaderMaterial>;
  private last: number | null = null;
  private tilt = 0;
  private tiltSpeed = 0;
  private spin = 0;

  constructor(shade: IUniform) {
    const wood = new ShaderMaterial({
      glslVersion: GLSL3, vertexShader: glsl.pinVertex, fragmentShader: glsl.pinFragment, blending: NoBlending,
      uniforms: { cuerpo: { value: 1 }, grosor: { value: 1 } },
    });
    const soft = new ShaderMaterial({
      glslVersion: GLSL3, vertexShader: glsl.pinShadowVertex, fragmentShader: glsl.pinShadowFragment, depthTest: false, depthWrite: false,
      blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      uniforms: { mitad: { value: new Vector2() }, grosor: { value: 1 }, sombra: shade },
    });
    this.body = new Mesh(new LatheGeometry([]), wood);
    this.shadow = new Mesh(new PlaneGeometry(1, 1), soft);
    this.body.renderOrder = 4;
    this.shadow.renderOrder = 3;
    this.body.frustumCulled = this.shadow.frustumCulled = false;
    this.group.add(this.shadow, this.body);
  }

  /** Tornea el rodillo a la medida de la ventana. */
  resize(halfWidth: number, aspect: number) {
    const narrow = aspect < NARROW;
    const r = (this.radius = narrow ? 0.27 : 0.42);
    const half = halfWidth * (narrow ? 0.7 : 0.76);
    const grip = narrow ? 0.42 : 1.05;
    this.reach = half + grip;
    // Media silueta, del centro a la punta: [distancia al centro, radio].
    const side: [number, number][] = [
      [0, r], [half - r * 0.3, r], [half - r * 0.08, r * 0.95], [half, r * 0.78], [half + 0.01, r * 0.4], [half + grip * 0.1, r * 0.36],
      [half + grip * 0.3, r * 0.43], [half + grip * 0.62, r * 0.5], [half + grip * 0.86, r * 0.45], [half + grip * 0.97, r * 0.27], [half + grip, 0.0001],
    ];
    const profile = [...side.slice(1).reverse().map(([x, y]) => new Vector2(y, -x)), ...side.map(([x, y]) => new Vector2(y, x))];
    this.body.geometry.dispose();
    this.body.geometry = new LatheGeometry(profile, 48).rotateZ(-Math.PI / 2);
    this.shadow.geometry.dispose();
    this.shadow.geometry = new PlaneGeometry(this.reach * 2 + r * 4, r * 6);
    const { cuerpo, grosor } = this.body.material.uniforms as Record<"cuerpo" | "grosor", IUniform<number>>;
    cuerpo.value = half;
    grosor.value = r;
    const soft = this.shadow.material.uniforms as { mitad: IUniform<Vector2>; grosor: IUniform<number> };
    soft.mitad.value.set(half - r * 0.2, r * 0.3);
    soft.grosor.value = r;
  }

  /** Un empujón del cursor: lo hace girar y lo inclina hacia el lado del golpe. */
  push(x: number, speed: number) {
    this.spin += speed * 0.5;
    this.tiltSpeed += (x / this.reach) * speed * 0.25;
  }

  /** ¿El cursor lo está tocando? */
  touches(x: number, y: number) {
    return this.y !== null && Math.abs(x) < this.reach && Math.abs(y - this.y - x * this.tilt) < this.radius * 1.2;
  }

  step(dt: number) {
    const { y } = this;
    this.group.visible = y !== null;
    this.rolled = y !== null && this.last !== null ? y - this.last : 0;
    this.last = y;
    if (y === null) return;
    // Rueda sin resbalar: gira lo que avanza dividido entre su radio.
    this.body.rotation.x += -this.rolled / this.radius + this.spin * dt * 8;
    this.spin *= Math.exp(-dt * 2.4);
    this.tiltSpeed += (-this.tilt * 60 - this.tiltSpeed * 7) * dt;
    this.tilt += this.tiltSpeed * dt;
    this.group.position.set(0, y, 0);
    this.group.rotation.z = this.tilt;
    this.body.position.z = this.radius;
    this.shadow.position.set(this.radius * 0.55, -this.radius * 0.85, 0);
  }
}
