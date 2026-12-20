// weather-thermals-and-light.js — sky palettes for every hour of the route,
// wind with gusts, thermal lift, rain and lightning. Light is a first-class
// system here: golden hour, dusk, night, dawn, afternoon and storm each have a
// full palette (sky gradient, sun, fog, sea, ambient) and sorties pick one, so
// the same island is a different painting every time you visit it.

import { clamp, lerp, smoothstep, hexColor, mixColor, makeRng } from './math-and-rng.js';
import { THERMAL_COLUMNS } from './archipelago-world-data.js';

export const LIGHT_PALETTES = {
  golden: {
    label: 'Golden hour',
    skyTop: hexColor('#2e4a7a'), skyMid: hexColor('#7d7fb8'), skyHorizon: hexColor('#ffb36b'),
    sunColor: hexColor('#fff3c4'), sunGlow: hexColor('#ff9a3c'),
    sunAzimuth: 4.35, sunElevation: 0.16,
    fog: hexColor('#e8a06a'), fogDensity: 0.000045,
    seaDeep: hexColor('#17456b'), seaShallow: hexColor('#2e7d9b'), sunGlitter: hexColor('#ffd98a'),
    ambient: 0.62, diffuse: 0.85, cloudLit: hexColor('#ffe3c2'), cloudShade: hexColor('#8d7fa8'),
    starAlpha: 0, windowGlow: 0.55,
  },
  dusk: {
    label: 'Dusk',
    skyTop: hexColor('#232046'), skyMid: hexColor('#5d4470'), skyHorizon: hexColor('#f2795c'),
    sunColor: hexColor('#ffd9a0'), sunGlow: hexColor('#e85d3d'),
    sunAzimuth: 4.5, sunElevation: 0.045,
    fog: hexColor('#b06a72'), fogDensity: 0.000055,
    seaDeep: hexColor('#122c4d'), seaShallow: hexColor('#27597e'), sunGlitter: hexColor('#ffb37a'),
    ambient: 0.5, diffuse: 0.7, cloudLit: hexColor('#f7b18a'), cloudShade: hexColor('#5c4a72'),
    starAlpha: 0.25, windowGlow: 0.9,
  },
  night: {
    label: 'Night',
    skyTop: hexColor('#050914'), skyMid: hexColor('#0d1830'), skyHorizon: hexColor('#274058'),
    sunColor: hexColor('#e8eefc'), sunGlow: hexColor('#8fb4e8'),
    sunAzimuth: 2.2, sunElevation: 0.5,
    fog: hexColor('#16263e'), fogDensity: 0.00006,
    seaDeep: hexColor('#081a30'), seaShallow: hexColor('#12365c'), sunGlitter: hexColor('#bcd6ff'),
    ambient: 0.34, diffuse: 0.4, cloudLit: hexColor('#33465e'), cloudShade: hexColor('#141f30'),
    starAlpha: 1, windowGlow: 1,
  },
  dawn: {
    label: 'Dawn',
    skyTop: hexColor('#3a5a8c'), skyMid: hexColor('#a8a0c0'), skyHorizon: hexColor('#ffc98f'),
    sunColor: hexColor('#fff6d8'), sunGlow: hexColor('#ffab5e'),
    sunAzimuth: 1.75, sunElevation: 0.11,
    fog: hexColor('#eab98e'), fogDensity: 0.00005,
    seaDeep: hexColor('#1a4c70'), seaShallow: hexColor('#35839f'), sunGlitter: hexColor('#ffe2a0'),
    ambient: 0.6, diffuse: 0.8, cloudLit: hexColor('#ffe9cf'), cloudShade: hexColor('#93a0bc'),
    starAlpha: 0.08, windowGlow: 0.5,
  },
  afternoon: {
    label: 'Afternoon',
    skyTop: hexColor('#2f6fb4'), skyMid: hexColor('#7db8dd'), skyHorizon: hexColor('#dcefc9'),
    sunColor: hexColor('#ffffff'), sunGlow: hexColor('#ffe9a8'),
    sunAzimuth: 3.6, sunElevation: 0.72,
    fog: hexColor('#c4dcc8'), fogDensity: 0.000038,
    seaDeep: hexColor('#155e84'), seaShallow: hexColor('#2f97ad'), sunGlitter: hexColor('#ffffff'),
    ambient: 0.72, diffuse: 0.9, cloudLit: hexColor('#ffffff'), cloudShade: hexColor('#b9cbdd'),
    starAlpha: 0, windowGlow: 0.12,
  },
  storm: {
    label: 'Storm',
    skyTop: hexColor('#1c2733'), skyMid: hexColor('#33454f'), skyHorizon: hexColor('#6d8578'),
    sunColor: hexColor('#cfd8cf'), sunGlow: hexColor('#9fb4a4'),
    sunAzimuth: 4.1, sunElevation: 0.3,
    fog: hexColor('#4c6157'), fogDensity: 0.00011,
    seaDeep: hexColor('#0e2c3a'), seaShallow: hexColor('#1e4d57'), sunGlitter: hexColor('#a8c4b2'),
    ambient: 0.46, diffuse: 0.45, cloudLit: hexColor('#5d7268'), cloudShade: hexColor('#232f33'),
    starAlpha: 0, windowGlow: 0.95,
  },
};

export function paletteForLight(lightName) {
  return LIGHT_PALETTES[lightName] || LIGHT_PALETTES.golden;
}

// Sun direction vector pointing FROM the scene TOWARD the sun.
export function sunDirection(palette) {
  const el = palette.sunElevation, az = palette.sunAzimuth;
  return {
    x: Math.sin(az) * Math.cos(el),
    y: Math.sin(el),
    z: -Math.cos(az) * Math.cos(el),
  };
}

// Weather state for a sortie: steady wind, gust field, rain, lightning schedule.
// Gusts are layered sines plus a seeded random walk so storm flying feels alive
// but never teleports the plane.
export function createWeather(sortie) {
  const rng = makeRng(sortie.number * 977 + 41);
  return {
    kind: sortie.weather,
    windFrom: sortie.wind.from,
    windSpeed: sortie.wind.speed,
    gustPhase: rng.range(0, 20),
    gustWalk: 0,
    rainRate: sortie.weather === 'storm' ? 1 : 0,
    lightningTimer: rng.range(2.5, 6),
    lightningFlash: 0,
    lightningBolt: null,
    rng,
  };
}

export function stepWeather(weather, dt, time) {
  weather.gustWalk = clamp(weather.gustWalk + (weather.rng.next() - 0.5) * dt * 2.2, -1, 1);
  if (weather.kind === 'storm') {
    weather.lightningTimer -= dt;
    if (weather.lightningTimer <= 0) {
      weather.lightningTimer = weather.rng.range(2.2, 6.5);
      weather.lightningFlash = 1;
      weather.lightningBolt = makeLightningBolt(weather.rng);
    }
  }
  weather.lightningFlash = Math.max(0, weather.lightningFlash - dt * 3.2);
  void time;
}

// Wind vector (where the air moves TO) at a position, including gusts and a
// canyon/ridge turbulence term the physics module samples every step.
export function windVectorAt(weather, x, y, z, time) {
  const gustiness = weather.kind === 'storm' ? 0.85 : weather.kind === 'breeze' ? 0.4 : 0.15;
  const gust = 1 + gustiness * (
    0.55 * Math.sin(time * 0.9 + weather.gustPhase + x * 0.0004) +
    0.3 * Math.sin(time * 2.3 + z * 0.0006) +
    0.45 * weather.gustWalk
  );
  const speed = weather.windSpeed * Math.max(0.25, gust);
  const dirTo = weather.windFrom + Math.PI;
  const turbulence = weather.kind === 'storm'
    ? Math.sin(time * 3.1 + x * 0.002 + z * 0.0017) * 2.6
    : Math.sin(time * 1.7 + x * 0.001) * 0.5;
  return {
    x: Math.sin(dirTo) * speed,
    y: turbulence * smoothstep(30, 220, y),
    z: -Math.cos(dirTo) * speed,
    speed,
    gustFactor: gust,
  };
}

// Thermal lift in m/s at a point. Columns are strongest in the core, fade with
// height, and lean slightly downwind. The volcano column will lift a gliding
// plane; the dune and canyon thermals mostly cancel sink.
export function thermalLiftAt(x, y, z, wind, grip = 1) {
  let lift = 0;
  for (const column of THERMAL_COLUMNS) {
    const lean = clamp(y / column.top, 0, 1) * 260;
    const cx = column.x + (wind ? wind.x * lean * 0.06 : 0);
    const cz = column.z + (wind ? wind.z * lean * 0.06 : 0);
    const dist = Math.hypot(x - cx, z - cz);
    if (dist > column.radius * 1.25 || y > column.top) continue;
    const core = Math.exp(-Math.pow(dist / (column.radius * 0.62), 2));
    const heightFade = 1 - smoothstep(column.top * 0.72, column.top, y);
    lift += column.strength * core * heightFade;
  }
  return lift * grip;
}

export function nearestThermal(x, z) {
  let best = null, bestDist = Infinity;
  for (const column of THERMAL_COLUMNS) {
    const d = Math.hypot(x - column.x, z - column.z);
    if (d < bestDist) { bestDist = d; best = column; }
  }
  return { column: best, distance: bestDist };
}

// A lightning bolt as a jagged polyline in normalised screen space, regenerated
// per strike. The scene painter strokes it with a glow pass when flash > 0.
export function makeLightningBolt(rng) {
  const points = [];
  let x = rng.range(0.15, 0.85);
  let y = 0;
  points.push({ x, y });
  while (y < rng.range(0.42, 0.62)) {
    y += rng.range(0.05, 0.11);
    x += rng.range(-0.045, 0.045);
    points.push({ x, y });
    if (rng.chance(0.4)) {
      points.push({ x: x + rng.range(-0.09, 0.09), y: y + rng.range(0.04, 0.09), branch: true });
      points.push({ x, y });
    }
  }
  return points;
}

// Cloud field: two layers of billboard puffs drifting with the wind, seeded once.
// The renderer draws them as layered ellipses lit from the sun side.
export function generateCloudField(seed = 7) {
  const rng = makeRng(seed * 31337);
  const clouds = [];
  for (let i = 0; i < 150; i++) {
    clouds.push({
      x: rng.range(-15000, 15000),
      y: rng.range(750, 1450),
      z: rng.range(-15000, 15000),
      scale: rng.range(260, 720),
      puffs: rng.int(4, 8),
      seed: rng.range(0, 100),
      layer: i % 3,
    });
  }
  return clouds;
}

export function driftClouds(clouds, wind, dt) {
  for (const cloud of clouds) {
    cloud.x += wind.x * dt * 0.55;
    cloud.z += wind.z * dt * 0.55;
    if (cloud.x > 16000) cloud.x = -16000;
    if (cloud.x < -16000) cloud.x = 16000;
    if (cloud.z > 16000) cloud.z = -16000;
    if (cloud.z < -16000) cloud.z = 16000;
  }
}

// Fog blend factor for a distance, shared by terrain, props and the plane so the
// whole frame agrees about how far away things look.
export function fogFactor(palette, distance) {
  return 1 - Math.exp(-distance * palette.fogDensity);
}
export function applyFog(color, palette, distance) {
  return mixColor(color, palette.fog, clamp(fogFactor(palette, distance), 0, 0.92));
}
export function shadeBySun(color, palette, normal, sunDir) {
  const diffuse = Math.max(0, normal.x * sunDir.x + normal.y * sunDir.y + normal.z * sunDir.z);
  const k = palette.ambient + palette.diffuse * diffuse;
  return [color[0] * k, color[1] * k, color[2] * k];
}
export { lerp };
