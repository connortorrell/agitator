// The filter library. Each filter is one GLSL `effect` function; see
// renderer.ts for the helpers and uniforms it can use. At uIntensity 0 a
// filter should look close to the untouched photo, and at 1 it should look
// ridiculous.

export interface Filter {
  id: string
  name: string
  glsl: string
  // Intensity added per second without shaking, for filters that progress
  // on their own.
  autoRate?: number
}

export const FILTERS: Filter[] = [
  {
    // Starts melting the moment the photo opens and drips toward whichever
    // way is down (uGravity). Shaking speeds it up.
    id: 'melted-ice-cream',
    name: 'Melted Ice Cream',
    autoRate: 0.04,
    glsl: /* glsl */ `
float noise(float x) {
  float i = floor(x);
  float f = fract(x);
  return mix(hash(i + uSeed), hash(i + 1.0 + uSeed), f * f * (3.0 - 2.0 * f));
}
float softplus(float x, float k) { return k * log(1.0 + exp(x / k)); }
vec4 effect(vec2 p, vec2 px) {
  vec2 g = normalize(uGravity);
  vec2 n = vec2(-g.y, g.x);
  vec2 s = px - uCenter;
  // Half the photo's extent along and across gravity, in pixels.
  float H = 0.5 * (abs(g.x) * uSize.x + abs(g.y) * uSize.y);
  float W = 0.5 * (abs(n.x) * uSize.x + abs(n.y) * uSize.y);
  float across = dot(s, n);
  float along = dot(s, g);
  float a = across / W;               // -1..1 across the photo
  float d = (along + H) / (2.0 * H);  // 0 at the top edge, 1 at the bottom

  // Some columns drip much further than others.
  float drip = 0.45 * noise(a * 3.0) + 0.35 * pow(noise(a * 9.0 + 7.0), 3.0) + 0.2 * pow(noise(a * 21.0 + 3.0), 6.0);
  float m = uIntensity;
  float sag = 0.03 + 0.12 * drip;
  float stretch = 0.12 + 0.55 * drip;
  // The top only sags; below about a third of the way down it stretches
  // into drips. The slope stays under 1 so the mapping never folds over.
  float offset = 2.0 * H * m * (sag + stretch * softplus(d - 0.35, 0.12));

  float wobble = sin(along * 0.015 - uTime * 2.0 + a * 5.0) * 0.012 * W * m + uPulse * 0.02 * W * sin(uTime * 30.0);
  vec2 src = uCenter + n * (across + wobble) + g * (along - offset);
  vec4 col = img((src - uCenter) / uSize + 0.5);

  // Stretched areas look glossy and a little sweeter.
  float smear = clamp(m * stretch * softplus(d - 0.35, 0.12) * 2.0, 0.0, 1.0);
  float gloss = pow(0.5 + 0.5 * sin(a * 40.0 + d * 3.0), 8.0) * 0.25 * smear;
  vec3 creamy = mix(col.rgb, col.rgb * 1.08 + 0.04, smear * 0.6) + gloss;
  return vec4(creamy, col.a);
}`,
  },
  {
    id: 'twirl',
    name: 'Twirl',
    glsl: /* glsl */ `
vec4 effect(vec2 p, vec2 px) {
  vec2 c = toC(p);
  float k = max(0.0, 1.0 - length(c) / 0.75);
  float a = (pow(uIntensity, 1.4) * 7.0 + uPulse * 0.8) * k * k;
  c = mat2(cos(a), -sin(a), sin(a), cos(a)) * c;
  return img(fromC(c));
}`,
  },
  {
    id: 'fisheye',
    name: 'Fisheye',
    glsl: /* glsl */ `
vec4 effect(vec2 p, vec2 px) {
  vec2 c = toC(p);
  float r = length(c) / 0.7;
  if (r < 1.0) c *= pow(r, uIntensity * 1.6 + uPulse * 0.4);
  return img(fromC(c));
}`,
  },
  {
    // Twists the top one way and the bottom the other, like wringing out a
    // towel.
    id: 'wring',
    name: 'Wring',
    glsl: /* glsl */ `
vec4 effect(vec2 p, vec2 px) {
  vec2 c = toC(p);
  float k = max(0.0, 1.0 - length(c) / 0.8);
  float a = (pow(uIntensity, 1.3) * 9.0 + uPulse * 1.5) * c.y * k;
  c = mat2(cos(a), -sin(a), sin(a), cos(a)) * c;
  return img(fromC(c));
}`,
  },
  {
    // A twirl that keeps turning and sucks the middle in.
    id: 'whirlpool',
    name: 'Whirlpool',
    glsl: /* glsl */ `
vec4 effect(vec2 p, vec2 px) {
  vec2 c = toC(p);
  float r = length(c) / 0.75;
  if (r >= 1.0) return img(p);
  float s = uIntensity + uPulse * 0.3;
  float k = 1.0 - r;
  float a = s * k * k * (7.0 + 3.0 * sin(uTime * 1.5));
  c = mat2(cos(a), -sin(a), sin(a), cos(a)) * c;
  if (r > 0.0) c *= pow(r, -s * 0.3);
  return img(fromC(c));
}`,
  },
  {
    // Two magnifying bulges that wander around the photo.
    id: 'bubbles',
    name: 'Bubbles',
    glsl: /* glsl */ `
vec2 bulge(vec2 c, vec2 o, float k) {
  vec2 d = c - o;
  float r = length(d) / 0.32;
  if (r < 1.0) d *= pow(r, k);
  return o + d;
}
vec4 effect(vec2 p, vec2 px) {
  vec2 c = toC(p);
  float k = uIntensity * 1.8 + uPulse * 0.4;
  float t = uTime + uSeed;
  vec2 a = vec2(sin(t * 0.9) * 0.15 - 0.08, cos(t * 0.7) * 0.15 - 0.05);
  vec2 b = vec2(cos(t * 0.6 + 2.0) * 0.15 + 0.08, sin(t * 0.8 + 1.0) * 0.15 + 0.05);
  c = bulge(bulge(c, a, k), b, k);
  return img(fromC(c));
}`,
  },
  {
    // Huge on top, tiny on the bottom.
    id: 'big-brain',
    name: 'Big Brain',
    glsl: /* glsl */ `
vec4 effect(vec2 p, vec2 px) {
  vec2 c = toC(p);
  float s = uIntensity + uPulse * 0.25;
  // Magnify the top of the photo...
  vec2 o = vec2(0.0, -0.2);
  vec2 d = c - o;
  float r = length(d) / 0.55;
  if (r < 1.0) c = o + d * pow(r, s * 1.3);
  // ...and pinch the bottom in.
  c.x *= 1.0 + s * 1.5 * max(0.0, c.y + 0.05);
  return img(fromC(c));
}`,
  },
  {
    // Grabs one spot of the photo and pulls it like taffy.
    id: 'taffy',
    name: 'Taffy',
    glsl: /* glsl */ `
vec4 effect(vec2 p, vec2 px) {
  vec2 c = toC(p);
  vec2 o = vec2(hash(uSeed) - 0.5, hash(uSeed + 1.0) - 0.5) * 0.35;
  float ang = hash(uSeed + 2.0) * 2.0 * PI + sin(uTime * 1.5) * 0.7;
  vec2 d = c - o;
  float f = exp(-dot(d, d) / (0.25 * 0.25));
  c -= vec2(cos(ang), sin(ang)) * f * (uIntensity * 0.3 + uPulse * 0.08);
  return img(fromC(c));
}`,
  },
  {
    id: 'squeeze',
    name: 'Squeeze',
    glsl: /* glsl */ `
vec4 effect(vec2 p, vec2 px) {
  vec2 c = toC(p);
  float r = length(c) / 0.7;
  if (r < 1.0 && r > 0.0) c *= pow(r, -(uIntensity * 0.45 + uPulse * 0.1));
  return img(fromC(c));
}`,
  },
  {
    id: 'underwater',
    name: 'Underwater',
    glsl: /* glsl */ `
vec4 effect(vec2 p, vec2 px) {
  if (p.x < 0.0 || p.y < 0.0 || p.x > 1.0 || p.y > 1.0) return vec4(0.0);
  // Rolling waves at a few sizes and speeds, like looking through water.
  float w = uIntensity + uPulse * 0.4;
  vec2 q = p;
  q.x += (sin(p.y * 9.0 + uTime * 1.6) * 0.022 + sin(p.y * 23.0 - uTime * 2.7) * 0.008 + sin((p.x + p.y) * 5.0 + uTime * 0.9) * 0.012) * w;
  q.y += (cos(p.x * 8.0 + uTime * 1.3) * 0.018 + cos(p.x * 19.0 + uTime * 2.3) * 0.007) * w;
  // Clamp so the edges ripple instead of showing gaps.
  return img(clamp(q, 0.0, 1.0));
}`,
  },
  {
    id: 'broken-tv',
    name: 'Broken TV',
    glsl: /* glsl */ `
vec4 effect(vec2 p, vec2 px) {
  float s = uIntensity;
  float t = floor(uTime * 10.0);
  float band = floor(p.y * mix(8.0, 40.0, hash(t + uSeed)));
  vec2 q = p;
  if (hash(band + t * 13.1) < s * 0.7 + uPulse * 0.3) q.x += (hash(band * 7.3 + t) - 0.5) * 0.25 * (s + uPulse);
  float split = 0.02 * s + 0.02 * uPulse;
  vec4 r = img(q + vec2(split, 0.0));
  vec4 g = img(q);
  vec4 b = img(q - vec2(split, 0.0));
  vec4 c = vec4(r.r, g.g, b.b, max(max(r.a, g.a), b.a));
  c.rgb *= 1.0 - s * 0.3 * step(0.5, fract(px.y / 4.0));
  c.rgb += (hash2(px + uTime) - 0.5) * 0.3 * s;
  return c;
}`,
  },
  {
    id: 'blocky',
    name: 'Blocky',
    glsl: /* glsl */ `
vec4 effect(vec2 p, vec2 px) {
  float s = clamp(uIntensity + uPulse * 0.1, 0.0, 1.0);
  float cells = mix(600.0, 7.0, pow(s, 0.5));
  vec2 n = vec2(cells, cells / aspect());
  return img((floor(p * n) + 0.5) / n);
}`,
  },
  {
    id: 'heat-vision',
    name: 'Heat Vision',
    glsl: /* glsl */ `
vec3 heat(float t) {
  vec3 a = mix(vec3(0.0, 0.0, 0.3), vec3(0.5, 0.0, 0.6), smoothstep(0.0, 0.3, t));
  a = mix(a, vec3(1.0, 0.1, 0.0), smoothstep(0.3, 0.6, t));
  a = mix(a, vec3(1.0, 0.9, 0.0), smoothstep(0.6, 0.85, t));
  return mix(a, vec3(1.0), smoothstep(0.85, 1.0, t));
}
vec4 effect(vec2 p, vec2 px) {
  vec2 q = p + vec2(0.0, sin(p.x * 50.0 + uTime * 6.0) * 0.004 * uIntensity);
  vec4 col = img(q);
  float lum = dot(col.rgb, vec3(0.299, 0.587, 0.114));
  float t = clamp(lum + uPulse * 0.2, 0.0, 1.0);
  return vec4(mix(col.rgb, heat(t), uIntensity), col.a);
}`,
  },
  {
    id: 'jelly',
    name: 'Jelly',
    glsl: /* glsl */ `
vec4 effect(vec2 p, vec2 px) {
  vec2 c = toC(p);
  float w = uIntensity * 0.18 + uPulse * 0.25;
  c.x *= 1.0 + sin(uTime * 8.0) * w;
  c.y *= 1.0 + cos(uTime * 8.0) * w;
  float r = length(c);
  c += c / max(r, 0.001) * sin(r * 22.0 - uTime * 7.0) * 0.015 * uIntensity;
  return img(fromC(c));
}`,
  },
  {
    id: 'noodle',
    name: 'Noodle',
    glsl: /* glsl */ `
vec4 effect(vec2 p, vec2 px) {
  vec2 c = toC(p);
  float s = uIntensity;
  c.y /= 1.0 + 2.2 * s;
  c.x *= 1.0 + 1.2 * s;
  c.x += sin(c.y * 9.0 + uTime * 3.0) * (0.06 * s + 0.08 * uPulse);
  return img(fromC(c));
}`,
  },
  {
    id: 'dizzy',
    name: 'Dizzy',
    glsl: /* glsl */ `
vec4 effect(vec2 p, vec2 px) {
  vec2 c = toC(p);
  float a = (uIntensity * 0.22 + uPulse * 0.1) * sin(uTime * 2.3);
  vec2 drift = vec2(cos(uTime * 1.7), sin(uTime * 1.3)) * 0.04 * uIntensity;
  vec4 sum = img(p) * 0.4;
  sum += img(fromC(mat2(cos(a), -sin(a), sin(a), cos(a)) * c + drift)) * 0.3;
  sum += img(fromC(mat2(cos(-a), -sin(-a), sin(-a), cos(-a)) * c - drift)) * 0.3;
  return sum;
}`,
  },
]

// Picks a random filter, never the same one twice in a row.
export function randomFilter(previous?: Filter): Filter {
  const options = FILTERS.filter((filter) => filter !== previous)
  return options[Math.floor(Math.random() * options.length)]
}
