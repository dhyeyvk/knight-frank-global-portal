export const VERT = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

export const FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uTex;
uniform sampler2D uTexDusk;
uniform float uHasDusk;
uniform vec2 uRes;
uniform vec2 uImg;
uniform vec2 uMouse;
uniform float uLoupe;
uniform float uCross;
uniform float uHold;
uniform float uFrom;
uniform float uTo;
uniform float uSweep;
uniform float uTime;
uniform vec2 uPar;
uniform float uDpr;
uniform float uMode;
uniform float uFlood;
uniform float uHeat;

const vec3 INK = vec3(0.067, 0.078, 0.090);
const vec3 LINE = vec3(0.965, 0.945, 0.905);
const vec3 CRIMSON = vec3(0.784, 0.063, 0.180);
const vec3 STONE = vec3(0.812, 0.776, 0.71);

vec2 cover(vec2 uv) {
  float rs = uRes.x / uRes.y;
  float ri = uImg.x / uImg.y;
  vec2 s = rs > ri ? vec2(1.0, ri / rs) : vec2(rs / ri, 1.0);
  s *= 0.965;
  return (uv - 0.5) * s + 0.5 + uPar;
}

float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

vec3 goldenHour(vec3 c, vec2 uv) {
  float l = luma(c);
  float mx = max(c.r, max(c.g, c.b));
  float mn = min(c.r, min(c.g, c.b));
  float sat = mx - mn;
  float blueish = smoothstep(-0.02, 0.10, c.b - c.r);
  float foliage = smoothstep(0.01, 0.08, c.g - max(c.r, c.b) * 0.96);
  float sky = smoothstep(0.40, 0.78, uv.y) * smoothstep(0.36, 0.72, l) * max(blueish, 1.0 - smoothstep(0.06, 0.22, sat)) * (1.0 - foliage);
  vec3 g = pow(c, vec3(1.06)) * vec3(1.02, 0.91, 0.80);
  g = mix(g, c * vec3(0.76, 0.78, 0.68), foliage * 0.45);
  vec3 zen = vec3(0.28, 0.37, 0.56);
  vec3 hor = vec3(0.92, 0.72, 0.52);
  vec3 skyCol = mix(hor, zen, smoothstep(0.38, 0.98, uv.y));
  skyCol *= 0.78 + 0.34 * l;
  g = mix(g, skyCol, sky * 0.72);
  g += vec3(0.24, 0.14, 0.05) * smoothstep(0.55, 0.95, l) * (1.0 - sky) * (1.0 - foliage) * 0.22;
  vec2 q = uv - 0.5;
  g *= 1.0 - dot(q, q) * 0.22;
  return g;
}

vec3 relight(vec3 c, vec2 uv) {
  float l = luma(c);
  float mx = max(c.r, max(c.g, c.b));
  float mn = min(c.r, min(c.g, c.b));
  float sat = mx - mn;
  float blueish = smoothstep(-0.02, 0.10, c.b - c.r);
  float foliage = smoothstep(0.01, 0.08, c.g - max(c.r, c.b) * 0.96);
  float sky = smoothstep(0.42, 0.78, uv.y) * smoothstep(0.38, 0.72, l) * max(blueish, 1.0 - smoothstep(0.06, 0.22, sat)) * (1.0 - foliage);
  vec3 g = pow(c, vec3(1.18)) * vec3(0.32, 0.40, 0.58);
  g = mix(g, c * vec3(0.22, 0.32, 0.35), foliage * 0.68);
  vec3 zen = vec3(0.048, 0.075, 0.16);
  vec3 hor = vec3(0.56, 0.37, 0.33);
  vec3 skyCol = mix(hor, zen, smoothstep(0.40, 0.98, uv.y));
  skyCol *= 0.68 + 0.45 * l;
  g = mix(g, skyCol, sky);
  float facade = smoothstep(0.08, 0.26, uv.y) * (1.0 - smoothstep(0.58, 0.76, uv.y));
  float glass = (1.0 - smoothstep(0.08, 0.32, l)) * (1.0 - smoothstep(0.05, 0.18, sat)) * facade * (1.0 - sky) * (1.0 - foliage);
  g += vec3(0.95, 0.68, 0.38) * glass * 0.48;
  g += vec3(0.32, 0.19, 0.13) * smoothstep(0.66, 0.96, l) * (1.0 - sky) * (1.0 - foliage) * 0.22;
  vec2 q = uv - 0.5;
  g *= 1.0 - dot(q, q) * 0.46;
  return g;
}

vec3 lit(vec2 uv, float duskAmt) {
  vec3 day = texture(uTex, uv).rgb;
  if (duskAmt <= 0.001) return day;
  if (uHasDusk > 0.5) return mix(day, texture(uTexDusk, uv).rgb, smoothstep(0.0, 1.0, duskAmt));
  float t = clamp(duskAmt, 0.0, 1.0);
  vec3 gold = goldenHour(day, uv);
  vec3 dusk = relight(day, uv);
  if (t < 0.48) {
    return mix(day, gold, smoothstep(0.0, 0.48, t));
  }
  return mix(gold, dusk, smoothstep(0.48, 1.0, t));
}

float L(vec2 uv) { return luma(texture(uTex, uv).rgb); }

vec3 blueprint(vec2 uv, vec2 px) {
  vec2 t = 1.15 / uImg * max(1.0, uImg.x / 1600.0);
  float tl = L(uv + t * vec2(-1, 1)), tc = L(uv + t * vec2(0, 1)), tr = L(uv + t * vec2(1, 1));
  float ml = L(uv + t * vec2(-1, 0)), mr = L(uv + t * vec2(1, 0));
  float bl = L(uv + t * vec2(-1, -1)), bc = L(uv + t * vec2(0, -1)), br = L(uv + t * vec2(1, -1));
  float gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;
  float gy = -bl - 2.0 * bc - br + tl + 2.0 * tc + tr;
  float e = length(vec2(gx, gy));
  float edge = smoothstep(0.09, 0.34, e);
  float l = L(uv);

  vec3 col = INK;
  float s = uDpr;
  vec2 m1 = mod(px, 24.0 * s);
  float minor = 1.0 - smoothstep(0.0, 1.0 * s, min(min(m1.x, 24.0 * s - m1.x), min(m1.y, 24.0 * s - m1.y)));
  vec2 m2 = mod(px, 120.0 * s);
  float major = 1.0 - smoothstep(0.0, 1.0 * s, min(min(m2.x, 120.0 * s - m2.x), min(m2.y, 120.0 * s - m2.y)));
  col += vec3(0.11, 0.12, 0.13) * minor * 0.55 + vec3(0.16, 0.17, 0.18) * major * 0.8;
  float h = abs(fract((px.x + px.y) / (6.0 * s)) - 0.5) * 6.0 * s;
  float dark = 1.0 - smoothstep(0.16, 0.48, l);
  col = mix(col, STONE * 0.55, (1.0 - smoothstep(0.35 * s, 1.1 * s, h)) * dark * 0.5);
  col = mix(col, LINE, edge * 0.95);
  col += vec3(0.04) * l;
  return col;
}

vec3 climateView(vec2 uv, vec2 px, vec2 mouse, float R) {
  float shimmerAmp = (0.0012 + uHeat * 0.0042);
  vec2 shimmerUv = uv + vec2(
    sin(uv.y * 58.0 + uTime * 3.2) * shimmerAmp,
    cos(uv.x * 42.0 - uTime * 2.4) * shimmerAmp * 0.6
  );
  vec3 raw = texture(uTex, cover(shimmerUv)).rgb;
  float l = luma(raw);
  vec3 base = mix(vec3(l) * vec3(0.84, 0.89, 0.94), raw, 0.24);

  float elev = l * 9.0 + uv.y * 5.0 + sin(uv.x * 9.0) * 0.35;
  float contour = 1.0 - smoothstep(0.0, 0.065, abs(fract(elev) - 0.5));
  base = mix(base, LINE * 0.85, contour * 0.24);

  base = mix(base, vec3(0.84, 0.44, 0.24), uHeat * 0.18 * smoothstep(0.2, 0.95, uv.y));

  float localY = clamp((mouse.y + R - px.y) / max(1.0, 2.0 * R), 0.0, 1.0);
  float wave = sin(px.x * 0.035 / max(1.0, uDpr) + uTime * 2.1) * 0.018 + cos(px.x * 0.018 / max(1.0, uDpr) - uTime * 1.4) * 0.012;
  float level = uFlood + wave;
  float inWater = 1.0 - smoothstep(level - 0.018, level + 0.018, localY);
  vec3 waterCol = vec3(0.11, 0.27, 0.40);
  base = mix(base, mix(base * 0.58, waterCol, 0.56), inWater);
  float meniscus = 1.0 - smoothstep(0.0, 0.014, abs(localY - level));
  vec3 datumCol = uFlood > 0.58 ? CRIMSON : LINE;
  base = mix(base, datumCol, meniscus * 0.92);

  return base;
}

void main() {
  vec2 uv = vUv;
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);

  float band = 0.22;
  float inBand = 1.0 - smoothstep(0.0, band * 0.5, abs(uv.x - uSweep));
  float flutes = 34.0;
  float f = fract(uv.x * flutes);
  float nrm = (f - 0.5) * 2.0;
  vec2 uvG = uv;
  uvG.x += nrm * 0.018 * inBand;
  uvG.y += (1.0 - nrm * nrm) * 0.004 * inBand;
  float progress = smoothstep(uSweep + band * 0.25, uSweep - band * 0.25, uv.x);
  float duskAmt = mix(uFrom, uTo, progress);

  vec2 cu = cover(uvG);
  vec3 photo;
  if (inBand > 0.01) {
    float ca = 0.004 * inBand;
    photo.r = lit(cover(uvG + vec2(ca, 0.0)), duskAmt).r;
    photo.g = lit(cu, duskAmt).g;
    photo.b = lit(cover(uvG - vec2(ca, 0.0)), duskAmt).b;
    photo += vec3(1.0, 0.97, 0.92) * pow(1.0 - abs(nrm), 18.0) * 0.12 * inBand;
    photo *= 1.0 - 0.06 * inBand;
  } else {
    photo = lit(cu, duskAmt);
  }

  vec2 mouse = uMouse * uDpr;
  float R = mix(uLoupe * uDpr, length(uRes) * 1.05, uCross);
  float d = distance(px, mouse);
  vec3 color = photo;
  if (R > 0.5) {
    float inside = 1.0 - smoothstep(R - 1.2 * uDpr, R + 1.2 * uDpr, d);
    vec2 mUv = vec2(mouse.x / uRes.x, 1.0 - mouse.y / uRes.y);
    vec2 lensUv = mix(uv, mUv + (uv - mUv) * 0.86, (1.0 - uCross) * inside);
    vec3 lensImg = uMode > 0.5 ? climateView(lensUv, px, mouse, max(R, 80.0 * uDpr)) : blueprint(cover(lensUv), px);
    color = mix(photo, lensImg, inside);

    float ringA = 1.0 - uCross;
    float ring = 1.0 - smoothstep(0.0, 1.1 * uDpr, abs(d - R));
    color = mix(color, LINE, ring * 0.85 * ringA);
    float ang = atan(px.y - mouse.y, px.x - mouse.x);
    float a01 = fract(ang / 6.2831853 + 0.25);
    float tickZone = step(R + 3.0 * uDpr, d) * step(d, R + 9.0 * uDpr);
    float tick = step(0.82, fract(a01 * 60.0)) * tickZone;
    float majorTick = step(0.9, fract(a01 * 12.0)) * step(R + 3.0 * uDpr, d) * step(d, R + 14.0 * uDpr);
    color = mix(color, LINE, max(tick * 0.55, majorTick * 0.8) * ringA * step(0.5, R));
    float arcZone = 1.0 - smoothstep(0.0, 1.6 * uDpr, abs(d - (R + 20.0 * uDpr)));
    color = mix(color, CRIMSON, arcZone * step(a01, uHold) * step(0.001, uHold) * ringA);
    float cross = (1.0 - smoothstep(0.0, 0.8 * uDpr, abs(px.x - mouse.x))) * step(d, 10.0 * uDpr) + (1.0 - smoothstep(0.0, 0.8 * uDpr, abs(px.y - mouse.y))) * step(d, 10.0 * uDpr);
    color = mix(color, CRIMSON, clamp(cross, 0.0, 1.0) * ringA * inside);
  }

  outColor = vec4(color, 1.0);
}`;
