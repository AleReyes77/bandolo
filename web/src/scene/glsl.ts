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
  void main() {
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
  uniform float tinta;
  in vec3 normals;
  in vec4 clip;
  in vec3 spot;
  in vec2 skin;
  out vec4 color;
  ${LIGHT}
  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.7, 289.3))) * 43758.5453); }
  float grain(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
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
    vec3 squid = shade(n, light, vec3(0.045, 0.02, 0.03), vec3(0.15, 0.09, 0.1), vec3(0.34, 0.25, 0.25), 0.62);
    color = vec4(mix(yolk, squid, tinta), 1.0);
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
  ${LIGHT}
  void main() {
    color = vec4(shade(normalize(normals), 1.0, vec3(0.13, 0.2, 0.05), vec3(0.42, 0.5, 0.14), vec3(0.74, 0.78, 0.36), 0.7), 1.0);
  }
`;
