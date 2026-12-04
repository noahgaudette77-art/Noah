// The wall shader: one warm point light (the lamp) over a tiling material with a normal map, dust in the cone,
// a red leak from the right edge. Everything is worked in linear light and written back as sRGB with a dither.
// Colours are DESIGN.md section 1 only: the light is --amber to --amber-core, the leak --blood to --cut, shadow --soot.

/** A palette hex as a linear-light GLSL vec3 (gamma 2.2 both ways, so soot comes back out as exactly #0D0B09). */
const lin = (hex: string) => `vec3(${[1, 3, 5].map((i) => ((parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2).toFixed(5)).join(',')})`;

export const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';

export const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes;    // canvas px
uniform vec3 uView;   // viewport w, h in css px; css px per canvas px
uniform vec4 uLamp;   // x, y, height off the wall, reach (css px)
uniform vec4 uLight;  // level, cone outer cos, cone inner cos, share of core
uniform vec4 uMat;    // brick mix, concrete fade-in, brick fade-in, leak
uniform vec3 uTime;   // seconds, wall offset (css px), dust
uniform sampler2D uA0, uN0, uA1, uN1;

const vec3 SOOT = ${lin('#0D0B09')};
const vec3 AMBER = ${lin('#FF9A2E')};
const vec3 CORE = ${lin('#FFD45A')};
const vec3 BLOOD = ${lin('#B3121B')};
const vec3 CUT = ${lin('#FF2A2F')};
// what the wall is before its textures arrive: the mean of each albedo
const vec3 FLAT_C = ${lin('#5D5A53')};
const vec3 FLAT_B = ${lin('#774D3D')};

vec2 hash(vec2 i) {
  return fract(sin(vec2(dot(i, vec2(127.1, 311.7)), dot(i, vec2(269.5, 183.3)))) * 43758.5453);
}

// dust: one mote in some cells of two drifting grids; the near grid is larger, softer and fainter
float dust(vec2 p, float t) {
  float sum = 0.;
  for (int k = 0; k < 2; k++) {
    float f = float(k);
    float cell = 74. + 58. * f;
    vec2 g = p / cell + vec2(11.7 * f + t * (.011 + .007 * f), -t * (.016 + .012 * f));
    vec2 id = floor(g);
    vec2 h = hash(id + 37. * f);
    vec2 h2 = hash(id.yx + 91. + f);
    vec2 c = .28 + .44 * h + .1 * vec2(sin(t * .31 + h.x * 40.), cos(t * .23 + h.y * 40.));
    float r = (1.1 + 1.5 * h2.x + 2.4 * f) / cell;
    float m = smoothstep(r, r * .15, length(fract(g) - c));
    float turn = .55 + .45 * sin(t * (.5 + h2.y) + h.x * 60.);
    sum += m * step(.58, h2.y) * turn * (1. - .62 * f);
  }
  return sum;
}

// how a light at L (from the surface) reads on a normal n: 1 on a flat wall, more and less across the relief,
// and stronger the more the light grazes
float relief(vec3 n, vec3 L) {
  vec3 l = normalize(L);
  return clamp(n.z + dot(n.xy, l.xy) / max(l.z, .12), 0., 2.4);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) * uView.z;  // css px from the top left
  vec2 w = p + vec2(0., uTime.y);                                     // the wall slides a little with the page

  // the material: concrete at 620 css px a tile, brick at 480 (a course is about 31 px)
  vec2 uc = w / 620., ub = (w + vec2(130., 0.)) / 480.;
  vec3 ac = mix(FLAT_C, pow(texture2D(uA0, uc).rgb, vec3(2.2)), uMat.y);
  vec3 ab = mix(FLAT_B, pow(texture2D(uA1, ub).rgb, vec3(2.2)), uMat.z);
  vec2 nc = (texture2D(uN0, uc).xy * 2. - 1.) * uMat.y * 2.6;
  vec2 nb = (texture2D(uN1, ub).xy * 2. - 1.) * uMat.z * 1.5;
  vec3 alb = mix(ac, ab, uMat.x);
  vec2 nxy = mix(nc, nb, uMat.x);
  vec3 n = normalize(vec3(nxy.x, -nxy.y, 1.));                        // the maps point +y up; the screen runs down

  // the lamp: falls off with distance, dies at a few reaches, and is shaded into a cone with a rounded apex
  vec3 L = vec3(uLamp.xy - p, uLamp.z);
  float d2 = dot(L.xy, L.xy);
  float q = sqrt(d2) / uLamp.w;
  float fall = (1. - smoothstep(1.2, 3.3, q)) / (1. + q * q);
  float cone = smoothstep(uLight.y, uLight.z, -L.y / sqrt(d2 + uLamp.w * uLamp.w * .03));
  float lit = uLight.x * fall * cone;
  vec3 lamp = mix(AMBER, CORE, smoothstep(.2, .9, lit) * uLight.w);
  vec3 col = SOOT + alb * lamp * lit * relief(n, L) * .8;

  // the leak: red light through a door ajar, off the right edge
  vec3 K = vec3(uView.x + 50. - p.x, uView.y * .44 - p.y, 46.);
  float kq = length(K.xy * vec2(1., .42)) / (uView.x * .46);
  float leak = uMat.w * (1. - smoothstep(1.1, 2.7, kq)) / (1. + 2. * kq * kq);
  col += alb * mix(BLOOD, CUT, smoothstep(.1, .7, leak)) * leak * relief(n, K) * 1.5;

  // dust hangs in the air in front of the wall: lit by the cone, not by the relief
  col += CORE * dust(p, uTime.x) * lit * uTime.z;

  col = pow(col, vec3(1. / 2.2));
  float g = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  gl_FragColor = vec4(col + (g - .5) * (1.6 / 255.), 1.);
}`;
