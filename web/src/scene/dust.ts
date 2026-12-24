/** Harina: motas que flotan, se levantan con el rodillo y siguen al cursor. */
import { AddEquation, BufferAttribute, BufferGeometry, CustomBlending, DynamicDrawUsage, GLSL3, OneFactor, OneMinusSrcAlphaFactor, Points, ShaderMaterial, type IUniform } from "three";
import * as glsl from "./glsl";
import { HALF_HEIGHT } from "./shapes";

const COUNT = 420;
/** Las primeras flotan siempre; el resto espera a que algo las levante. */
const FLOATING = 90;

export class Dust {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  halfWidth = 1;
  /** Sobre un fondo claro la harina no se ve: ahí ni se calcula. */
  strength = 1;

  private readonly place = new Float32Array(COUNT * 3);
  private readonly speed = new Float32Array(COUNT * 3);
  /** Opacidad y tamaño de cada mota. */
  private readonly look = new Float32Array(COUNT * 2);
  private readonly age = new Float32Array(COUNT).fill(99);
  private readonly span = new Float32Array(COUNT).fill(1);
  private next = FLOATING;

  constructor(cut: IUniform) {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(this.place, 3).setUsage(DynamicDrawUsage));
    geometry.setAttribute("life", new BufferAttribute(this.look, 2).setUsage(DynamicDrawUsage));
    this.points = new Points(geometry, new ShaderMaterial({
      glslVersion: GLSL3, vertexShader: glsl.dustVertex, fragmentShader: glsl.dustFragment, depthTest: false, depthWrite: false,
      blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      uniforms: { corte: cut, punto: { value: 1 } },
    }));
    this.points.renderOrder = 5;
    this.points.frustumCulled = false;
  }

  resize(halfWidth: number, pixels: number) {
    this.halfWidth = halfWidth;
    this.points.material.uniforms.punto!.value = pixels / (HALF_HEIGHT * 2);
    for (let i = 0; i < FLOATING; i++) {
      this.place.set([(Math.random() * 2 - 1) * halfWidth, (Math.random() * 2 - 1) * HALF_HEIGHT, Math.random() * 2], i * 3);
      this.look.set([0, 0.018 + Math.random() ** 3 * 0.07], i * 2);
    }
  }

  /** Levanta harina en un punto. */
  puff(x: number, y: number, vx: number, vy: number, spread: number) {
    const i = this.next;
    this.next = i + 1 < COUNT ? i + 1 : FLOATING;
    this.place.set([x, y, 0.3 + Math.random() * 0.8], i * 3);
    this.speed.set([vx + (Math.random() - 0.5) * spread, vy + (Math.random() - 0.3) * spread, Math.random() * spread * 0.4], i * 3);
    this.look[i * 2 + 1] = 0.02 + Math.random() ** 2 * 0.09;
    this.age[i] = 0;
    this.span[i] = 0.7 + Math.random() * 1.5;
  }

  step(time: number, dt: number) {
    this.points.visible = this.strength > 0.01;
    if (!this.points.visible) return;
    const { place, speed, look } = this;
    const drag = Math.exp(-dt * 2.2);
    for (let i = 0; i < COUNT; i++) {
      const at = i * 3;
      if (i < FLOATING) {
        place[at] = place[at]! + Math.sin(time * 0.3 + i) * dt * 0.09;
        place[at + 1] = place[at + 1]! - dt * (0.05 + (i % 7) * 0.012);
        if (place[at + 1]! < -HALF_HEIGHT) place[at + 1] = HALF_HEIGHT;
        look[i * 2] = this.strength * (0.28 + 0.22 * Math.sin(time * 0.8 + i * 1.7));
        continue;
      }
      const age = (this.age[i] = this.age[i]! + dt);
      const left = 1 - age / this.span[i]!;
      look[i * 2] = left > 0 ? this.strength * left * 0.75 : 0;
      if (left <= 0) continue;
      for (let axis = 0; axis < 3; axis++) {
        speed[at + axis] = speed[at + axis]! * drag;
        place[at + axis] = place[at + axis]! + speed[at + axis]! * dt;
      }
      speed[at + 1] = speed[at + 1]! - dt * 0.5;
    }
    this.points.geometry.attributes.position!.needsUpdate = true;
    this.points.geometry.attributes.life!.needsUpdate = true;
  }
}
