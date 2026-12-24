/** Programas de la tarjeta gráfica. Los colores van directos en sRGB. */

/** Lee del hilo el punto `i` y sus vecinos. Fila 0: posición y grosor. Fila 1: normal. */
const THREAD = /* glsl */ `
  uniform sampler2D hilo;
  uniform float radio;
  const int LAST = ${1600 - 1};
  vec4 at(int i) { return texelFetch(hilo, ivec2(clamp(i, 0, LAST), 0), 0); }
  vec3 along(int i) {
    vec3 d = at(i + 1).xyz - at(i - 1).xyz;
    return length(d) > 1e-5 ? normalize(d) : vec3(1.0, 0.0, 0.0);
  }
`;

/** Bajo el telón no se dibuja nada: `corte` es su borde, en píxeles desde abajo. */
const CUT = /* glsl */ `
  uniform float corte;
  bool hidden() { return gl_FragCoord.y < corte; }
`;

const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.7, 289.3))) * 43758.5453); }
  float grain(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
`;

/** Altura máxima que cabe en el mapa de sombras. */
const HEIGHT = "4.0";

/** Primera pasada: una cinta plana que guarda altura (r) y cercanía (g). */
export const heightVertex = /* glsl */ `
  in vec2 ring;
  ${THREAD}
  out float side;
  out float height;
  void main() {
    int i = int(ring.x);
    vec4 p = at(i);
    vec2 t = along(i).xy;
    vec2 across = length(t) > 1e-4 ? normalize(vec2(-t.y, t.x)) : vec2(0.0, 1.0);
    side = ring.y;
    height = (p.z + radio) / ${HEIGHT};
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p.xy + across * ring.y * radio * 2.6 * step(0.01, p.w), p.z, 1.0);
  }
`;

export const heightFragment = /* glsl */ `
  in float side;
  in float height;
  out vec4 color;
  void main() {
    float d = abs(side);
    float near = 1.0 - smoothstep(0.12, 1.0, d);
    color = vec4(d < 0.42 ? height : 0.0, near, 0.0, 1.0);
  }
`;

/** La sombra sobre la página: el mapa anterior, corrido en la dirección de la luz. */
export const shadowVertex = /* glsl */ `
  out vec2 uvs;
  void main() {
    uvs = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const shadowFragment = /* glsl */ `
  uniform sampler2D alturas;
  uniform vec2 paso;
  uniform vec4 sombra;
  in vec2 uvs;
  out vec4 color;
  ${CUT}
  void main() {
    if (hidden()) discard;
    float contact = texture(alturas, uvs + paso * 0.5).g;
    float thrown = texture(alturas, uvs + paso * 1.6).g;
    float a = max(contact * 0.85, thrown * 0.6) * sombra.a;
    color = vec4(sombra.rgb * a, a);
  }
`;

const LIGHT = /* glsl */ `
  const vec3 SUN = normalize(vec3(-0.46, 0.62, 0.64));
  vec3 shade(vec3 n, float light, vec3 low, vec3 mid, vec3 top, float gloss) {
    float lit = clamp((dot(n, SUN) + 0.42) / 1.42, 0.0, 1.0) * light;
    vec3 c = mix(low, mid, smoothstep(0.02, 0.5, lit));
    c = mix(c, top, smoothstep(0.52, 1.0, lit) * 0.85);
    vec3 h = normalize(SUN + vec3(0.0, 0.0, 1.0));
    float spec = pow(max(dot(n, h), 0.0), 46.0) * gloss + pow(max(dot(n, h), 0.0), 9.0) * gloss * 0.16;
    float edge = pow(1.0 - max(n.z, 0.0), 2.2);
    return mix(c, low, edge * 0.55) + spec * light;
  }
`;

export const threadVertex = /* glsl */ `
  in vec2 ring;
  ${THREAD}
  out vec3 normals;
  out vec4 clip;
  out vec3 spot;
  out vec2 skin;
  void main() {
    int i = int(ring.x);
    vec4 p = at(i);
    vec3 t = along(i);
    vec3 n = texelFetch(hilo, ivec2(clamp(i, 0, LAST), 1), 0).xyz;
    vec3 b = cross(t, n);
    vec3 out_ = cos(ring.y) * n + sin(ring.y) * b;
    normals = out_;
    spot = p.xyz + out_ * radio * p.w;
    skin = vec2(ring.x, ring.y);
    clip = projectionMatrix * modelViewMatrix * vec4(spot, 1.0);
    gl_Position = clip;
  }
`;

export const threadFragment = /* glsl */ `
  uniform sampler2D alturas;
  uniform vec2 paso;
  uniform float radio;
  in vec3 normals;
  in vec4 clip;
  in vec3 spot;
  in vec2 skin;
  out vec4 color;
  ${CUT}
  ${LIGHT}
  ${NOISE}
  void main() {
    if (hidden()) discard;
    // Otro tramo más alto, hacia la luz, tapa este.
    vec2 uvs = clip.xy / clip.w * 0.5 + 0.5;
    float dark = 0.0;
    for (int k = 1; k <= 4; k++) {
      float far = float(k) * 0.55;
      float other = texture(alturas, uvs + paso * far).r * ${HEIGHT};
      dark = max(dark, smoothstep(0.35, 1.5, (other - spot.z) / radio - far * 0.5) * (1.0 - float(k) * 0.12));
    }
    float skinA = grain(vec2(skin.x * 0.55, skin.y * 2.4));
    float skinB = grain(vec2(skin.x * 0.09 + 7.0, skin.y * 0.8));
    vec3 n = normalize(normals + vec3(skinA - 0.5, skinB - 0.5, 0.0) * 0.26);
    float light = 1.0 - dark * 0.62;

    vec3 yolk = shade(n, light, vec3(0.62, 0.27, 0.05), vec3(0.94, 0.66, 0.24), vec3(1.0, 0.89, 0.6), 0.2);
    yolk += (skinB - 0.5) * vec3(0.05, 0.045, 0.02);
    // Harina: motas claras donde pega la luz.
    yolk = mix(yolk, vec3(1.0, 0.96, 0.86), smoothstep(0.74, 0.96, skinA) * 0.38 * light);
    color = vec4(yolk, 1.0);
  }
`;

export const dotVertex = /* glsl */ `
  out vec3 normals;
  void main() {
    normals = normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const dotFragment = /* glsl */ `
  in vec3 normals;
  out vec4 color;
  ${CUT}
  ${LIGHT}
  void main() {
    if (hidden()) discard;
    color = vec4(shade(normalize(normals), 1.0, vec3(0.13, 0.2, 0.05), vec3(0.42, 0.5, 0.14), vec3(0.74, 0.78, 0.36), 0.7), 1.0);
  }
`;

/** El rodillo. La veta depende del punto de la madera, así que gira con él. */
export const pinVertex = /* glsl */ `
  out vec3 normals;
  out vec3 wood;
  void main() {
    normals = normalize(mat3(modelViewMatrix) * normal);
    wood = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const pinFragment = /* glsl */ `
  uniform float cuerpo;
  uniform float grosor;
  in vec3 normals;
  in vec3 wood;
  out vec4 color;
  ${LIGHT}
  ${NOISE}
  float hash3(vec3 p) { return fract(sin(dot(p, vec3(41.7, 289.3, 113.5))) * 43758.5453); }
  float mist(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    vec4 a = vec4(hash3(i), hash3(i + vec3(1, 0, 0)), hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)));
    vec4 b = vec4(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1)));
    vec4 c = mix(a, b, f.z);
    return mix(mix(c.x, c.y, f.x), mix(c.z, c.w, f.x), f.y);
  }
  void main() {
    vec3 p = wood / grosor;
    float angle = atan(p.z, p.y);
    // Los anillos del árbol, cortados a lo largo por el torno.
    float sway = grain(vec2(p.x * 0.16, 2.0)) * 1.1 + grain(vec2(p.x * 0.5, p.y * 0.7 + 9.0)) * 0.24;
    float ring = length(p.yz - vec2(0.55 + sway, -0.35)) * 7.0;
    float band = smoothstep(0.1, 0.95, abs(fract(ring) * 2.0 - 1.0));
    float fibre = grain(vec2(p.x * 1.6, angle * 34.0));
    float fleck = smoothstep(0.7, 0.95, grain(vec2(p.x * 3.4 + 5.0, angle * 15.0)));
    vec3 beech = mix(vec3(0.9, 0.7, 0.46), vec3(0.72, 0.46, 0.25), band * 0.62 + fibre * 0.26);
    beech = mix(beech, vec3(0.55, 0.32, 0.17), fleck * 0.3);
    // Los mangos, más oscuros por las manos; el cuerpo, con harina.
    float handle = smoothstep(cuerpo - 0.02, cuerpo + 0.05, abs(wood.x));
    beech = mix(beech, beech * vec3(0.78, 0.68, 0.6), handle);
    vec3 n = normalize(normals + vec3(fibre - 0.5, band - 0.5, 0.0) * 0.07);
    vec3 lit = shade(n, 1.0, beech * vec3(0.36, 0.28, 0.27), beech * 0.94, beech * 1.13 + 0.05, 0.17);
    // La harina se queda a manchas, sin dirección, y se agarra a la fibra.
    vec3 q = p * 1.15 + 7.0;
    float patches = 0.0, weight = 0.52;
    for (int i = 0; i < 4; i++) {
      patches += weight * mist(q);
      q = q.yzx * 2.13 + q.zxy * 0.31;
      weight *= 0.5;
    }
    float dust = smoothstep(0.5, 0.7, patches + (fibre - 0.5) * 0.16) * (1.0 - handle);
    float glow = clamp(dot(n, SUN) * 0.6 + 0.55, 0.25, 1.0);
    color = vec4(mix(lit, vec3(0.97, 0.95, 0.91) * glow, dust * 0.72), 1.0);
  }
`;

/** Sombra del rodillo: una caja de bordes suaves. */
export const pinShadowVertex = /* glsl */ `
  out vec2 spot;
  void main() {
    spot = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const pinShadowFragment = /* glsl */ `
  uniform vec2 mitad;
  uniform float grosor;
  uniform vec4 sombra;
  in vec2 spot;
  out vec4 color;
  void main() {
    vec2 d = abs(spot) - mitad;
    float a = 1.0 - smoothstep(0.0, grosor * 1.5, length(max(d, 0.0)));
    a *= a * sombra.a * 1.2;
    color = vec4(sombra.rgb * a, a);
  }
`;

/** Harina en el aire. */
export const dustVertex = /* glsl */ `
  in vec2 life;
  uniform float punto;
  out float alpha;
  void main() {
    alpha = life.x;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = life.y * punto;
  }
`;

export const dustFragment = /* glsl */ `
  in float alpha;
  out vec4 color;
  ${CUT}
  void main() {
    if (hidden()) discard;
    float a = smoothstep(0.5, 0.08, length(gl_PointCoord - 0.5)) * alpha;
    color = vec4(vec3(0.96, 0.94, 0.9) * a, a);
  }
`;

/**
 * Una foto como si fuera una lámina de masa: entra cortada en siete tiras, se
 * comba con la velocidad de la página y hace ondas donde pasa el cursor.
 */
export const photoVertex = /* glsl */ `
  uniform vec4 caja;
  uniform float empuje;
  out vec2 uvs;
  void main() {
    uvs = uv;
    vec2 p = caja.xy + position.xy * caja.zw;
    p.y += empuje * sin(uv.x * 3.14159265);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 0.0, 1.0);
  }
`;

export const photoFragment = /* glsl */ `
  uniform sampler2D foto;
  uniform vec4 encuadre;
  uniform vec4 ventana;
  uniform float abierta;
  uniform float lado;
  uniform vec3 dedo;
  uniform float tiempo;
  uniform float forma;
  in vec2 uvs;
  out vec4 color;
  ${CUT}
  const float STRIPS = 7.0;
  void main() {
    if (hidden()) discard;
    vec2 p = ventana.xy + uvs * ventana.zw;
    float strip = floor(p.x * STRIPS);
    float turn = lado > 0.0 ? strip : STRIPS - 1.0 - strip;
    float open = clamp(abierta * 1.5 - turn / STRIPS * 0.5, 0.0, 1.0);
    open = 1.0 - pow(1.0 - open, 3.0);
    float v = p.y + (1.0 - open) * 1.02 * lado * (mod(strip, 2.0) * 2.0 - 1.0);
    if (v < 0.0 || v > 1.0) discard;
    vec2 at = vec2(p.x, v);
    vec2 reach = (at - dedo.xy) * vec2(forma, 1.0);
    float far = length(reach);
    float wave = sin(far * 34.0 - tiempo * 7.0) * exp(-far * 5.5) * dedo.z;
    at += (far > 1e-4 ? reach / far : vec2(0.0)) * wave * 0.022;
    vec2 t = encuadre.xy + clamp(at, 0.0, 1.0) * encuadre.zw;
    vec3 c = texture(foto, vec2(t.x, 1.0 - t.y)).rgb;
    color = vec4(c + wave * 0.07, 1.0);
  }
`;
