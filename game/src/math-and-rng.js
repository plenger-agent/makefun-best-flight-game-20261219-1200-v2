// math-and-rng.js — small numeric toolkit shared by every Golden Hour Post system.
// Everything here is pure and deterministic where it matters: the seeded RNG is what
// makes island props, cloud fields and screenshot staging identical on every load.

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export function clamp(value, lo, hi) { return value < lo ? lo : value > hi ? hi : value; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}
export function inverseLerp(a, b, value) { return clamp((value - a) / (b - a), 0, 1); }
export function wrapAngle(angle) {
  let a = angle % TAU;
  if (a > Math.PI) a -= TAU;
  if (a < -Math.PI) a += TAU;
  return a;
}
export function angleLerp(a, b, t) { return a + wrapAngle(b - a) * t; }
export function headingDegrees(headingRad) {
  let d = Math.round(headingRad / DEG) % 360;
  if (d < 0) d += 360;
  return d;
}
export function compassPoint(headingRad) {
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return points[Math.round(headingDegrees(headingRad) / 45) % 8];
}
export function distance2D(ax, az, bx, bz) { return Math.hypot(bx - ax, bz - az); }
export function distance3D(a, b) { return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z); }

// Mulberry32: tiny, fast, seedable. One stream per purpose so adding a tree to an
// island never reshuffles the clouds.
export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return {
    next() {
      state = (state + 0x6D2B79F5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    range(lo, hi) { return lo + this.next() * (hi - lo); },
    int(lo, hi) { return Math.floor(this.range(lo, hi + 1)); },
    pick(list) { return list[Math.floor(this.next() * list.length) % list.length]; },
    chance(p) { return this.next() < p; },
    sign() { return this.next() < 0.5 ? -1 : 1; },
  };
}

// Cheap value noise for terrain detail and cloud drift. Hash-based so it needs no
// permutation table and is stable across sessions.
export function hash2(ix, iz) {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function valueNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sz);
}
export function fbmNoise(x, z, octaves) {
  let sum = 0, amp = 0.5, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, z * freq) * amp;
    norm += amp; amp *= 0.5; freq *= 2.03;
  }
  return sum / norm;
}

// Colour helpers. Colours travel through the renderer as [r,g,b] triples in 0..255
// and are only stringified at fill time, which keeps shading arithmetic cheap.
export function mixColor(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}
export function scaleColor(c, k) { return [c[0] * k, c[1] * k, c[2] * k]; }
export function tintToward(c, target, t) { return mixColor(c, target, clamp(t, 0, 1)); }
export function cssColor(c, alpha = 1) {
  const r = clamp(Math.round(c[0]), 0, 255);
  const g = clamp(Math.round(c[1]), 0, 255);
  const b = clamp(Math.round(c[2]), 0, 255);
  return alpha >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;
}
export function hexColor(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Vector helpers on plain {x,y,z} objects. The renderer allocates sparingly, but
// clarity beats micro-optimisation in the physics and mission code.
export function vec(x = 0, y = 0, z = 0) { return { x, y, z }; }
export function vecAdd(a, b) { return vec(a.x + b.x, a.y + b.y, a.z + b.z); }
export function vecSub(a, b) { return vec(a.x - b.x, a.y - b.y, a.z - b.z); }
export function vecScale(a, k) { return vec(a.x * k, a.y * k, a.z * k); }
export function vecDot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
export function vecCross(a, b) {
  return vec(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
}
export function vecLength(a) { return Math.hypot(a.x, a.y, a.z); }
export function vecNormalize(a) {
  const len = vecLength(a) || 1;
  return vec(a.x / len, a.y / len, a.z / len);
}
export function vecLerp(a, b, t) {
  return vec(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
}

// Orientation basis from heading/pitch/bank. Heading 0 faces north (-z in world
// space, matching the chart), positive heading turns east. Pitch positive climbs,
// bank positive rolls right. Every system — physics, camera, plane model, rings —
// shares this one convention, which is what keeps the horizon honest.
export function orientationBasis(heading, pitch, bank) {
  const ch = Math.cos(heading), sh = Math.sin(heading);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cb = Math.cos(bank), sb = Math.sin(bank);
  const forward = vec(sh * cp, sp, -ch * cp);
  const rightFlat = vec(ch, 0, sh);
  const upFlat = vec(-sh * sp, cp, ch * sp);
  const right = vecAdd(vecScale(rightFlat, cb), vecScale(upFlat, -sb));
  const up = vecAdd(vecScale(rightFlat, sb), vecScale(upFlat, cb));
  return { forward, right, up };
}
export function bearingTo(fromX, fromZ, toX, toZ) {
  return Math.atan2(toX - fromX, -(toZ - fromZ));
}
export function formatClock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
export function formatDistance(metres) {
  if (metres >= 1000) return `${(metres / 1000).toFixed(1)} km`;
  return `${Math.round(metres)} m`;
}
export function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
export function easeInOutQuad(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
export function damp(current, target, rate, dt) {
  return lerp(current, target, 1 - Math.exp(-rate * dt));
}
export function dampAngle(current, target, rate, dt) {
  return current + wrapAngle(target - current) * (1 - Math.exp(-rate * dt));
}
