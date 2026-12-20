// terrain-ocean-and-props.js — painting the archipelago.
// Sky gradient with sun and stars, a glittering sea, the heightfield terrain as
// a camera-centred facet grid, then everything that stands on it: houses with
// lit windows, pines and palms, windmills, cranes, boats, the lighthouse and
// its rotating beam, lava, golden rings, lit strips with PAPI, thermal pillars
// and clouds. All of it goes through the software polygon batch.

import { clamp, lerp, smoothstep, cssColor, hexColor, mixColor, makeRng, orientationBasis, TAU } from './math-and-rng.js';
import { terrainHeightAt, terrainColorAt, ALL_STRIPS, stripWorldPoint, THERMAL_COLUMNS, ISLANDS } from './archipelago-world-data.js';
import { polygonNormal, boxPolygons, quadPoints, circlePoints } from './software-3d-renderer.js';
import { shadeBySun, applyFog, sunDirection } from './weather-thermals-and-light.js';

export function drawSkyAndSun(ctx, width, height, camera, palette, time, lightningFlash) {
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, cssColor(palette.skyTop));
  gradient.addColorStop(0.52, cssColor(palette.skyMid));
  gradient.addColorStop(0.78, cssColor(palette.skyHorizon));
  gradient.addColorStop(1, cssColor(mixColor(palette.skyHorizon, palette.fog, 0.5)));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  // Stars fade in with the palette; positions are hashed so they never swim.
  if (palette.starAlpha > 0.02) {
    const rng = makeRng(777);
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 240; i++) {
      const x = rng.next() * width;
      const y = Math.pow(rng.next(), 1.6) * height * 0.62;
      const twinkle = 0.55 + 0.45 * Math.sin(time * 2 + i * 1.7);
      ctx.globalAlpha = palette.starAlpha * twinkle * (1 - y / (height * 0.75));
      const size = rng.next() < 0.08 ? 2.2 : 1.2;
      ctx.fillRect(x, y, size, size);
    }
    ctx.globalAlpha = 1;
  }
  // Sun (or moon) disc with a wide glow, projected through the camera so it
  // tracks correctly through banks and turns.
  const sunDir = sunDirection(palette);
  const sunPoint = {
    x: camera.position.x + sunDir.x * 60000,
    y: camera.position.y + sunDir.y * 60000,
    z: camera.position.z + sunDir.z * 60000,
  };
  const sunScreen = camera.projectWorld(sunPoint);
  if (sunScreen) {
    const glow = ctx.createRadialGradient(sunScreen.x, sunScreen.y, 4, sunScreen.x, sunScreen.y, 340);
    glow.addColorStop(0, cssColor(palette.sunColor, 0.95));
    glow.addColorStop(0.12, cssColor(palette.sunGlow, 0.55));
    glow.addColorStop(0.45, cssColor(palette.sunGlow, 0.16));
    glow.addColorStop(1, cssColor(palette.sunGlow, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(sunScreen.x - 340, sunScreen.y - 340, 680, 680);
    ctx.fillStyle = cssColor(palette.sunColor);
    ctx.beginPath();
    ctx.arc(sunScreen.x, sunScreen.y, palette.windowGlow > 0.95 && palette.starAlpha > 0.5 ? 26 : 34, 0, TAU);
    ctx.fill();
  }
  if (lightningFlash > 0.02) {
    ctx.fillStyle = `rgba(210,228,255,${lightningFlash * 0.34})`;
    ctx.fillRect(0, 0, width, height);
  }
  return sunDir;
}

export function drawLightningBolt(ctx, width, height, bolt, flash) {
  if (!bolt || flash <= 0.03) return;
  ctx.save();
  ctx.globalAlpha = clamp(flash * 1.4, 0, 1);
  ctx.strokeStyle = '#eaf2ff';
  ctx.shadowColor = '#a8c8ff';
  ctx.shadowBlur = 22;
  ctx.lineWidth = 3.2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  let pen = false;
  for (const point of bolt) {
    const x = point.x * width, y = point.y * height;
    if (!pen || point.branch) { ctx.moveTo(x, y); pen = true; }
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
}

// The sea: a big polygon grid around the camera with sun glitter. Facets near
// the sun's reflection column sparkle; everywhere else the water shades from
// deep to shallow by distance. Whitecaps appear in storm light.
export function pushOcean(batch, camera, palette, sunDir, time, stormy) {
  const extent = 15000;
  const step = 1500;
  const cx = camera.position.x, cz = camera.position.z;
  const startX = Math.floor((cx - extent) / step) * step;
  const startZ = Math.floor((cz - extent) / step) * step;
  for (let gx = startX; gx < cx + extent; gx += step) {
    for (let gz = startZ; gz < cz + extent; gz += step) {
      const mx = gx + step / 2, mz = gz + step / 2;
      const dist = Math.hypot(mx - cx, mz - cz);
      if (dist > extent) continue;
      // Skip facets that are entirely under high land — terrain covers them.
      if (terrainHeightAt(mx, mz) > 26) continue;
      let color = mixColor(palette.seaShallow, palette.seaDeep, smoothstep(600, 9000, dist));
      // Sun glitter column: facets aligned between camera and sun sparkle.
      const toFacetX = (mx - cx) / (dist || 1), toFacetZ = (mz - cz) / (dist || 1);
      const alignment = toFacetX * sunDir.x + toFacetZ * sunDir.z;
      const sparkle = Math.pow(clamp(alignment, 0, 1), 9) *
        (0.55 + 0.45 * Math.sin(time * 2.6 + gx * 0.011 + gz * 0.017));
      color = mixColor(color, palette.sunGlitter, clamp(sparkle, 0, 0.85));
      if (stormy) {
        const cap = Math.sin(gx * 0.02 + time * 1.8) * Math.sin(gz * 0.023 - time * 1.3);
        if (cap > 0.82) color = mixColor(color, hexColor('#cfe4dc'), 0.4);
      }
      color = applyFog(color, palette, dist);
      batch.push([
        { x: gx, y: 0, z: gz }, { x: gx + step, y: 0, z: gz },
        { x: gx + step, y: 0, z: gz + step }, { x: gx, y: 0, z: gz + step },
      ], color, { layer: -2 });
    }
  }
}

// Terrain as a camera-centred grid, finer near the plane, coarser far away.
// Three rings of resolution keep the facet count sane while the ground under
// the wing stays crisp. Colours come from the biome painter, shaded by facet
// normal against the sun and fogged by distance.
export function pushTerrain(batch, camera, palette, sunDir) {
  const rings = [
    { extent: 2600, step: 130 },
    { extent: 6500, step: 330 },
    { extent: 15000, step: 850 },
  ];
  const cx = camera.position.x, cz = camera.position.z;
  let innerExtent = 0;
  for (const ring of rings) {
    const startX = Math.floor((cx - ring.extent) / ring.step) * ring.step;
    const startZ = Math.floor((cz - ring.extent) / ring.step) * ring.step;
    for (let gx = startX; gx < cx + ring.extent; gx += ring.step) {
      for (let gz = startZ; gz < cz + ring.extent; gz += ring.step) {
        const mx = gx + ring.step / 2, mz = gz + ring.step / 2;
        const dist = Math.hypot(mx - cx, mz - cz);
        if (dist > ring.extent || dist < innerExtent * 0.82) continue;
        const h00 = terrainHeightAt(gx, gz);
        const h10 = terrainHeightAt(gx + ring.step, gz);
        const h11 = terrainHeightAt(gx + ring.step, gz + ring.step);
        const h01 = terrainHeightAt(gx, gz + ring.step);
        const maxH = Math.max(h00, h10, h11, h01);
        if (maxH < -14) continue; // deep seabed: ocean facet already covers it
        const centreH = (h00 + h10 + h11 + h01) / 4;
        const slope = (Math.abs(h10 - h00) + Math.abs(h01 - h00)) / ring.step;
        const points = [
          { x: gx, y: Math.max(h00, -8), z: gz },
          { x: gx + ring.step, y: Math.max(h10, -8), z: gz },
          { x: gx + ring.step, y: Math.max(h11, -8), z: gz + ring.step },
          { x: gx, y: Math.max(h01, -8), z: gz + ring.step },
        ];
        let color = terrainColorAt(mx, mz, centreH, slope);
        color = shadeBySun(color, palette, polygonNormal(points), sunDir);
        color = applyFog(color, palette, dist);
        batch.push(points, color, { layer: -1 });
      }
    }
    innerExtent = ring.extent;
  }
}

const HOUSE_WALLS = ['#f2e3c4', '#e8c9a0', '#d9a878', '#c98d64', '#f6ecd8', '#b8c4b0'];
const HOUSE_ROOFS = ['#a84a32', '#8c3d2a', '#6e4a3a', '#b85c38', '#54606a'];

export function pushProps(batch, props, camera, palette, sunDir, time) {
  const cx = camera.position.x, cz = camera.position.z;
  for (const prop of props) {
    const dist = Math.hypot(prop.x - cx, prop.z - cz);
    if (dist > 9500) continue;
    if (prop.kind === 'house' && dist < 7200) pushHouse(batch, prop, palette, sunDir, dist);
    else if ((prop.kind === 'pine' || prop.kind === 'palm') && dist < 5200) pushTree(batch, prop, palette, sunDir, dist);
    else if (prop.kind === 'windmill') pushWindmill(batch, prop, palette, sunDir, time, dist);
    else if (prop.kind === 'lighthouse') pushLighthouse(batch, prop, palette, sunDir, time, dist);
    else if (prop.kind === 'posttower') pushPostTower(batch, prop, palette, sunDir, time, dist);
    else if (prop.kind === 'crane' && dist < 6500) pushCrane(batch, prop, palette, sunDir, dist);
    else if (prop.kind === 'boat' && dist < 6500) pushBoat(batch, prop, palette, sunDir, time, dist);
    else if (prop.kind === 'lava') pushLavaLake(batch, prop, palette, time, dist);
  }
}

function shaded(batch, points, color, palette, sunDir, dist, options = {}) {
  let c = shadeBySun(color, palette, polygonNormal(points), sunDir);
  c = applyFog(c, palette, dist);
  batch.push(points, c, options);
}

function pushHouse(batch, prop, palette, sunDir, dist) {
  const wall = hexColor(HOUSE_WALLS[Math.floor(prop.hue * HOUSE_WALLS.length) % HOUSE_WALLS.length]);
  const roof = hexColor(HOUSE_ROOFS[Math.floor(prop.hue * 7) % HOUSE_ROOFS.length]);
  for (const face of boxPolygons(prop.x, prop.ground, prop.z, prop.w, prop.h, prop.d, prop.heading)) {
    shaded(batch, face.points, face.face === 'roof' ? roof : wall, palette, sunDir, dist);
  }
  // Pitched roof prism on low houses.
  if (prop.h < 34) {
    const ridge = boxPolygons(prop.x, prop.ground + prop.h, prop.z, prop.w * 0.94, prop.h * 0.42, prop.d * 0.4, prop.heading);
    for (const face of ridge) shaded(batch, face.points, roof, palette, sunDir, dist);
  }
  // Lit windows: warm sprites that read as a town at dusk and night.
  if (palette.windowGlow > 0.18 && dist < 5200) {
    const rng = makeRng(Math.floor(prop.x * 3 + prop.z * 7));
    const windows = Math.round(2 + prop.litWindows * (prop.h > 40 ? 9 : 4));
    for (let i = 0; i < windows; i++) {
      const wx = prop.x + rng.range(-prop.w * 0.42, prop.w * 0.42);
      const wz = prop.z + rng.range(-prop.d * 0.42, prop.d * 0.42);
      const wy = prop.ground + rng.range(3, Math.max(5, prop.h - 3));
      batch.pushSprite({ x: wx, y: wy, z: wz }, 1.5, (ctx, screen, radius) => {
        ctx.save();
        ctx.shadowColor = '#ffbe6e';
        ctx.shadowBlur = 9 * palette.windowGlow;
        ctx.fillStyle = `rgba(255,205,130,${0.55 + palette.windowGlow * 0.45})`;
        const s = Math.max(1.6, radius);
        ctx.fillRect(screen.x - s / 2, screen.y - s / 2, s, s * 1.25);
        ctx.restore();
      }, 1);
    }
  }
}

function pushTree(batch, prop, palette, sunDir, dist) {
  if (prop.kind === 'pine') {
    const trunk = boxPolygons(prop.x, prop.ground, prop.z, 1.6, prop.h * 0.34, 1.6, 0);
    for (const face of trunk) shaded(batch, face.points, hexColor('#5d4230'), palette, sunDir, dist);
    for (let tier = 0; tier < 3; tier++) {
      const baseY = prop.ground + prop.h * (0.26 + tier * 0.24);
      const radius = prop.h * (0.34 - tier * 0.08);
      const cone = [];
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU + prop.hue * 3;
        cone.push({ x: prop.x + Math.cos(a) * radius, y: baseY, z: prop.z + Math.sin(a) * radius });
      }
      const apex = { x: prop.x, y: baseY + prop.h * 0.34, z: prop.z };
      for (let i = 0; i < cone.length; i++) {
        shaded(batch, [cone[i], cone[(i + 1) % cone.length], apex],
          mixColor(hexColor('#2c5a30'), hexColor('#4d7d3c'), prop.hue), palette, sunDir, dist);
      }
    }
  } else {
    // Palm: leaning trunk segments and a fan of fronds.
    const lean = (prop.hue - 0.5) * 0.5;
    let x = prop.x, y = prop.ground, z = prop.z;
    for (let seg = 0; seg < 4; seg++) {
      const nextY = y + prop.h / 4;
      const nextX = x + lean * 2.2;
      shaded(batch, [
        { x: x - 0.7, y, z }, { x: x + 0.7, y, z },
        { x: nextX + 0.55, y: nextY, z }, { x: nextX - 0.55, y: nextY, z },
      ], hexColor('#8a6a48'), palette, sunDir, dist);
      x = nextX; y = nextY;
    }
    for (let frond = 0; frond < 7; frond++) {
      const a = (frond / 7) * TAU + prop.hue * 5;
      const tipX = x + Math.cos(a) * prop.h * 0.52;
      const tipZ = z + Math.sin(a) * prop.h * 0.52;
      shaded(batch, [
        { x, y, z },
        { x: tipX, y: y - prop.h * 0.16, z: tipZ },
        { x: x + Math.cos(a + 0.4) * prop.h * 0.2, y: y + 1.2, z: z + Math.sin(a + 0.4) * prop.h * 0.2 },
      ], mixColor(hexColor('#3f8f46'), hexColor('#79b657'), prop.hue), palette, sunDir, dist);
    }
  }
}

function pushWindmill(batch, prop, palette, sunDir, time, dist) {
  const tower = boxPolygons(prop.x, prop.ground, prop.z, 9, prop.h, 9, 0.4);
  for (const face of tower) shaded(batch, face.points, hexColor('#e8ddc8'), palette, sunDir, dist);
  const hub = { x: prop.x, y: prop.ground + prop.h + 3, z: prop.z - 7 };
  const angle = time * 0.9 + prop.phase;
  for (let blade = 0; blade < 4; blade++) {
    const a = angle + blade * Math.PI / 2;
    const tip = { x: hub.x + Math.cos(a) * 21, y: hub.y + Math.sin(a) * 21, z: hub.z };
    const side = { x: hub.x + Math.cos(a + 0.32) * 19, y: hub.y + Math.sin(a + 0.32) * 19, z: hub.z };
    shaded(batch, [hub, tip, side], hexColor('#f6ecd8'), palette, sunDir, dist);
  }
}

function pushLighthouse(batch, prop, palette, sunDir, time, dist) {
  const segments = 10;
  const bands = 5;
  for (let band = 0; band < bands; band++) {
    const y0 = prop.ground + (prop.h / bands) * band;
    const y1 = prop.ground + (prop.h / bands) * (band + 1);
    const r0 = lerp(11, 6.5, band / bands);
    const r1 = lerp(11, 6.5, (band + 1) / bands);
    const color = band % 2 === 0 ? hexColor('#f2ead8') : hexColor('#c23b2a');
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * TAU, a1 = ((i + 1) / segments) * TAU;
      shaded(batch, [
        { x: prop.x + Math.cos(a0) * r0, y: y0, z: prop.z + Math.sin(a0) * r0 },
        { x: prop.x + Math.cos(a1) * r0, y: y0, z: prop.z + Math.sin(a1) * r0 },
        { x: prop.x + Math.cos(a1) * r1, y: y1, z: prop.z + Math.sin(a1) * r1 },
        { x: prop.x + Math.cos(a0) * r1, y: y1, z: prop.z + Math.sin(a0) * r1 },
      ], color, palette, sunDir, dist);
    }
  }
  const lampY = prop.ground + prop.h + 7;
  const gallery = boxPolygons(prop.x, prop.ground + prop.h, prop.z, 15, 4, 15, 0);
  for (const face of gallery) shaded(batch, face.points, hexColor('#2c2f36'), palette, sunDir, dist);
  // The rotating beam: two translucent cones sweeping the sea, plus the lamp.
  const beamAngle = time * 0.55;
  for (const flip of [0, Math.PI]) {
    const a = beamAngle + flip;
    const reach = 2600;
    const endX = prop.x + Math.sin(a) * reach;
    const endZ = prop.z - Math.cos(a) * reach;
    const spread = 210;
    const px = Math.cos(a), pz = Math.sin(a);
    batch.push([
      { x: prop.x, y: lampY, z: prop.z },
      { x: endX + px * spread, y: lampY - 130, z: endZ + pz * spread },
      { x: endX - px * spread, y: lampY - 130, z: endZ - pz * spread },
    ], hexColor('#fff0b8'), { alpha: 0.13 + palette.windowGlow * 0.14, layer: 3 });
  }
  batch.pushSprite({ x: prop.x, y: lampY, z: prop.z }, 7, (ctx, screen, radius) => {
    ctx.save();
    ctx.shadowColor = '#ffe9a8';
    ctx.shadowBlur = 42;
    ctx.fillStyle = '#fff6d8';
    ctx.beginPath(); ctx.arc(screen.x, screen.y, Math.max(3, radius), 0, TAU); ctx.fill();
    ctx.restore();
  }, 3);
}

function pushPostTower(batch, prop, palette, sunDir, time, dist) {
  const tower = boxPolygons(prop.x, prop.ground, prop.z, 34, prop.h, 34, 0.2);
  for (const face of tower) shaded(batch, face.points, hexColor('#e3d3ae'), palette, sunDir, dist);
  const cap = boxPolygons(prop.x, prop.ground + prop.h, prop.z, 24, 26, 24, 0.2);
  for (const face of cap) shaded(batch, face.points, hexColor('#a84a32'), palette, sunDir, dist);
  // Clock face and the beacon that blinks the harbour home.
  batch.pushSprite({ x: prop.x, y: prop.ground + prop.h * 0.82, z: prop.z - 18 }, 11, (ctx, screen, radius) => {
    ctx.save();
    ctx.fillStyle = '#fff6d8';
    ctx.beginPath(); ctx.arc(screen.x, screen.y, Math.max(3, radius), 0, TAU); ctx.fill();
    ctx.strokeStyle = '#6e4a26'; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = '#33383f'; ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(screen.x, screen.y);
    ctx.lineTo(screen.x + radius * 0.55, screen.y - radius * 0.35);
    ctx.moveTo(screen.x, screen.y);
    ctx.lineTo(screen.x - radius * 0.2, screen.y - radius * 0.7);
    ctx.stroke();
    ctx.restore();
  }, 2);
  if (Math.sin(time * 2.4) > 0.55) {
    batch.pushSprite({ x: prop.x, y: prop.ground + prop.h + 30, z: prop.z }, 4, (ctx, screen, radius) => {
      ctx.save();
      ctx.shadowColor = '#ff5544'; ctx.shadowBlur = 26;
      ctx.fillStyle = '#ff6a55';
      ctx.beginPath(); ctx.arc(screen.x, screen.y, Math.max(2.5, radius), 0, TAU); ctx.fill();
      ctx.restore();
    }, 3);
  }
}

function pushCrane(batch, prop, palette, sunDir, dist) {
  const legColor = hexColor('#54606a');
  for (const dx of [-14, 14]) {
    const leg = boxPolygons(prop.x + dx, prop.ground, prop.z, 4, prop.h, 4, 0);
    for (const face of leg) shaded(batch, face.points, legColor, palette, sunDir, dist);
  }
  const jib = boxPolygons(prop.x, prop.ground + prop.h, prop.z + 26, 5, 5, 84, 0);
  for (const face of jib) shaded(batch, face.points, hexColor('#c25e10'), palette, sunDir, dist);
  const cableTop = { x: prop.x, y: prop.ground + prop.h, z: prop.z + 58 };
  const crateY = prop.ground + prop.h * 0.45;
  batch.pushLine(cableTop, { x: cableTop.x, y: crateY + 8, z: cableTop.z }, hexColor('#22252b'), 1.6);
  const crate = boxPolygons(cableTop.x, crateY, cableTop.z, 15, 9, 15, prop.phase);
  for (const face of crate) shaded(batch, face.points, hexColor('#a9743f'), palette, sunDir, dist);
}

function pushBoat(batch, prop, palette, sunDir, time, dist) {
  const bob = Math.sin(time * 0.9 + prop.phase) * 0.8;
  const hull = boxPolygons(prop.x, bob, prop.z, 13, 5, 42, prop.heading);
  for (const face of hull) shaded(batch, face.points, mixColor(hexColor('#7a4a30'), hexColor('#17616b'), prop.hue), palette, sunDir, dist);
  const cabin = boxPolygons(prop.x, bob + 5, prop.z, 9, 7, 14, prop.heading);
  for (const face of cabin) shaded(batch, face.points, hexColor('#f2e3c4'), palette, sunDir, dist);
  const mastTop = { x: prop.x, y: bob + 30, z: prop.z };
  batch.pushLine({ x: prop.x, y: bob + 5, z: prop.z }, mastTop, hexColor('#5d4230'), 2);
  if (palette.windowGlow > 0.3) {
    batch.pushSprite({ x: prop.x, y: bob + 9, z: prop.z }, 2.2, (ctx, screen, radius) => {
      ctx.save();
      ctx.shadowColor = '#ffbe6e'; ctx.shadowBlur = 14;
      ctx.fillStyle = '#ffd98a';
      ctx.beginPath(); ctx.arc(screen.x, screen.y, Math.max(1.8, radius), 0, TAU); ctx.fill();
      ctx.restore();
    }, 2);
  }
}

function pushLavaLake(batch, prop, palette, time, dist) {
  const points = circlePoints({ x: prop.x, y: prop.ground, z: prop.z }, 0, 330, 22);
  // Rotate the flat circle into the horizontal plane.
  const flat = points.map((p, i) => {
    const a = (i / points.length) * TAU;
    return { x: prop.x + Math.cos(a) * 330, y: prop.ground, z: prop.z + Math.sin(a) * 330 };
  });
  const pulse = 0.75 + 0.25 * Math.sin(time * 1.6);
  batch.push(flat, mixColor(hexColor('#ff5a1e'), hexColor('#ffc23c'), pulse * 0.5),
    { glow: 26, layer: 0 });
  const inner = flat.map((p) => ({
    x: prop.x + (p.x - prop.x) * 0.55, y: prop.ground + 2, z: prop.z + (p.z - prop.z) * 0.55,
  }));
  batch.push(inner, hexColor('#ffd23c'), { glow: 34, layer: 0 });
  void palette; void dist;
}

// Strips: asphalt ribbon, threshold markings, centreline dashes, edge lights and
// a PAPI unit whose four lamps tell the glidepath truth on final. The active
// objective strip gets a golden outline so the eye finds it.
export function pushStrips(batch, camera, palette, sunDir, time, activeStrip, plane, lightRange) {
  for (const strip of ALL_STRIPS) {
    const dist = Math.hypot(strip.x - camera.position.x, strip.z - camera.position.z);
    if (dist > 13000) continue;
    const isActive = activeStrip && strip.islandId === activeStrip.islandId;
    const asphalt = isActive ? hexColor('#4a4f58') : hexColor('#3c4048');
    const ribbon = quadPoints(strip.x, strip.elevation + 0.6, strip.z, strip.heading, strip.length / 2, strip.width / 2);
    shaded(batch, ribbon, asphalt, palette, sunDir, dist);
    const apron = quadPoints(strip.x, strip.elevation + 0.35, strip.z, strip.heading, strip.length / 2 + 30, strip.width * 0.95);
    shaded(batch, apron, hexColor('#8a7a5c'), palette, sunDir, dist);
    if (dist > 6500) continue;
    // Threshold piano keys and centreline dashes.
    for (const end of [-1, 1]) {
      for (let key = -2; key <= 2; key++) {
        const p = stripWorldPoint(strip, end * (strip.length / 2 - 42), key * strip.width * 0.17, 0.9);
        const keyQuad = quadPoints(p.x, p.y, p.z, strip.heading, 30, strip.width * 0.055);
        batch.push(keyQuad, hexColor('#f6f2e6'), { layer: 0 });
      }
    }
    for (let along = -strip.length / 2 + 110; along < strip.length / 2 - 90; along += 92) {
      const p = stripWorldPoint(strip, along, 0, 0.9);
      batch.push(quadPoints(p.x, p.y, p.z, strip.heading, 26, 1.7), hexColor('#f6f2e6'), { layer: 0 });
    }
    // Edge lights, brighter as the light fails or the landing-light refit helps.
    const lightsOn = palette.windowGlow > 0.25 || dist < lightRange;
    if (lightsOn) {
      for (let along = -strip.length / 2; along <= strip.length / 2; along += 95) {
        for (const side of [-1, 1]) {
          const p = stripWorldPoint(strip, along, side * (strip.width / 2 + 4), 2.2);
          const color = Math.abs(along) > strip.length / 2 - 120 ? hexColor('#ff5544') : hexColor('#ffd98a');
          batch.pushSprite(p, 1.9, (ctx, screen, radius) => {
            ctx.save();
            ctx.shadowColor = cssColor(color);
            ctx.shadowBlur = 13;
            ctx.fillStyle = cssColor(color);
            ctx.beginPath(); ctx.arc(screen.x, screen.y, Math.max(1.7, radius), 0, TAU); ctx.fill();
            ctx.restore();
          }, 2);
        }
      }
    }
    if (isActive) {
      const outline = quadPoints(strip.x, strip.elevation + 1.1, strip.z, strip.heading,
        strip.length / 2 + 16, strip.width / 2 + 16);
      batch.push(outline, hexColor('#ffd23c'), { alpha: 0.1 + 0.05 * Math.sin(time * 3), layer: 0 });
      pushPapiLights(batch, strip, plane);
      // Approach light gantry: a ladder of white lights reaching out on final.
      for (let i = 1; i <= 6; i++) {
        const p = stripWorldPoint(strip, -strip.length / 2 - i * 85, 0, 3 + i * 1.6);
        batch.pushSprite(p, 2.4, (ctx, screen, radius) => {
          ctx.save();
          ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 16;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(screen.x, screen.y, Math.max(2, radius), 0, TAU); ctx.fill();
          ctx.restore();
        }, 2);
      }
    }
  }
}

// PAPI: four lamps beside the threshold. White = above glidepath, red = below.
// Two and two is the picture you want all the way down final.
export function pushPapiLights(batch, strip, plane) {
  const threshold = stripWorldPoint(strip, -strip.length / 2 + 150, -(strip.width / 2 + 26), 2);
  const alongToPlane = plane ? Math.hypot(plane.x - threshold.x, plane.z - threshold.z) : 900;
  const glideHeight = threshold.y + alongToPlane * Math.tan(3 * Math.PI / 180);
  const error = plane ? plane.y - glideHeight : 0;
  const whites = clamp(Math.round(2 + error / 26), 0, 4);
  for (let i = 0; i < 4; i++) {
    const p = stripWorldPoint(strip, -strip.length / 2 + 150, -(strip.width / 2 + 16 + i * 9), 2.4);
    const color = i < whites ? hexColor('#ffffff') : hexColor('#ff3b30');
    batch.pushSprite(p, 2.6, (ctx, screen, radius) => {
      ctx.save();
      ctx.shadowColor = cssColor(color); ctx.shadowBlur = 18;
      ctx.fillStyle = cssColor(color);
      ctx.beginPath(); ctx.arc(screen.x, screen.y, Math.max(2.4, radius), 0, TAU); ctx.fill();
      ctx.restore();
    }, 3);
  }
  return { whites, error };
}

// Golden objective rings: a torus of facets with a pulsing inner glow, chevron
// markers showing the way through, and a light pillar for the active ring so it
// can be found from across the archipelago.
export function pushObjectiveRings(batch, objectives, activeIndex, palette, time) {
  objectives.forEach((objective, index) => {
    if (objective.kind !== 'ring' && objective.kind !== 'reach') return;
    if (objective.done) return;
    const isActive = index === activeIndex;
    const radius = objective.radius || 90;
    const centre = { x: objective.x, y: objective.y, z: objective.z };
    if (objective.kind === 'reach') {
      if (!isActive) return;
      const ring = circlePoints(centre, objective.facing || 0, radius * 0.5, 30);
      batch.push(ring, hexColor('#8fd8ff'), { alpha: 0.1, layer: 1 });
      return;
    }
    const segments = 30;
    const tube = isActive ? 4.6 : 3.2;
    const pulse = 0.85 + 0.15 * Math.sin(time * 3.2 + index);
    const baseColor = isActive ? hexColor('#ffd23c') : hexColor('#c9a44d');
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * TAU, a1 = ((i + 1) / segments) * TAU;
      const pointAt = (a, r) => {
        const rx = Math.cos(objective.facing), rz = Math.sin(objective.facing);
        return {
          x: centre.x + rx * Math.cos(a) * r,
          y: centre.y + Math.sin(a) * r,
          z: centre.z + rz * Math.cos(a) * r,
        };
      };
      const quad = [pointAt(a0, radius - tube), pointAt(a1, radius - tube),
                    pointAt(a1, radius + tube), pointAt(a0, radius + tube)];
      const shade = 0.8 + 0.35 * Math.sin(a0 + 0.8);
      batch.push(quad, [baseColor[0] * shade * pulse, baseColor[1] * shade * pulse, baseColor[2] * shade],
        { alpha: isActive ? 0.96 : 0.55, glow: isActive ? 15 : 0, layer: 1 });
    }
    if (isActive) {
      const disc = circlePoints(centre, objective.facing, radius - tube, 30);
      batch.push(disc, hexColor('#ffe9a8'), { alpha: 0.07 + 0.03 * Math.sin(time * 3.2), layer: 1 });
      // Light pillar to the sea so the active ring reads from kilometres away.
      batch.push([
        { x: centre.x - 7, y: 0, z: centre.z },
        { x: centre.x + 7, y: 0, z: centre.z },
        { x: centre.x + 7, y: centre.y + radius, z: centre.z },
        { x: centre.x - 7, y: centre.y + radius, z: centre.z },
      ], hexColor('#ffd23c'), { alpha: 0.1, layer: 1 });
    }
    void palette;
  });
}

// Thermal pillars: shimmering translucent columns over the volcano, dunes and
// canyon floor. Visible lift is fair lift — pilots aim for what they can see.
export function pushThermalPillars(batch, camera, time, active) {
  for (const column of THERMAL_COLUMNS) {
    const dist = Math.hypot(column.x - camera.position.x, column.z - camera.position.z);
    if (dist > 11000) continue;
    const strength = clamp(column.strength / 16, 0.3, 1);
    for (let band = 0; band < 4; band++) {
      const y0 = 40 + band * 330 + Math.sin(time * 0.8 + band) * 22;
      const radius = column.radius * (0.55 + band * 0.13);
      const points = [];
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * TAU + time * 0.12 + band * 0.4;
        points.push({ x: column.x + Math.cos(a) * radius, y: y0, z: column.z + Math.sin(a) * radius });
      }
      batch.push(points, hexColor('#ffe9b8'),
        { alpha: (active ? 0.075 : 0.045) * strength, layer: 1 });
    }
  }
}

// Clouds: layered billboard ellipses, lit on the sun side, shaded beneath.
// Drawn as sprites sorted with the polygons so islands can poke through them.
export function pushClouds(batch, clouds, camera, palette, sunDir, stormy) {
  for (const cloud of clouds) {
    const dist = Math.hypot(cloud.x - camera.position.x, cloud.z - camera.position.z);
    if (dist > 19000) continue;
    const rng = makeRng(Math.floor(cloud.seed * 1000));
    const puffs = [];
    for (let i = 0; i < cloud.puffs; i++) {
      puffs.push({
        dx: rng.range(-0.62, 0.62), dy: rng.range(-0.1, 0.22),
        r: rng.range(0.3, 0.58),
      });
    }
    const lit = stormy ? mixColor(palette.cloudLit, hexColor('#43534c'), 0.6) : palette.cloudLit;
    const shade = palette.cloudShade;
    batch.pushSprite({ x: cloud.x, y: cloud.y, z: cloud.z }, cloud.scale, (ctx, screen, radius, depth) => {
      if (radius < 6) return;
      const fogK = clamp(depth / 19000, 0, 0.75);
      ctx.save();
      for (const puff of puffs) {
        const px = screen.x + puff.dx * radius * 1.7;
        const py = screen.y + puff.dy * radius * 0.55;
        const pr = puff.r * radius;
        const grad = ctx.createRadialGradient(
          px - pr * 0.35 * Math.sign(sunDir.x || 1), py - pr * 0.4, pr * 0.12,
          px, py, pr);
        grad.addColorStop(0, cssColor(mixColor(lit, palette.fog, fogK), 0.92));
        grad.addColorStop(0.72, cssColor(mixColor(mixColor(lit, shade, 0.45), palette.fog, fogK), 0.88));
        grad.addColorStop(1, cssColor(mixColor(shade, palette.fog, fogK), 0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(px, py, pr * 1.35, pr * 0.62, 0, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }, -1);
  }
}

// Rain: screen-space streaks slanted by the wind, plus a mist veil. Drawn after
// the 3D pass; density follows the storm.
export function drawRain(ctx, width, height, time, intensity, windScreenX) {
  if (intensity <= 0.02) return;
  const rng = makeRng(Math.floor(time * 24));
  ctx.save();
  ctx.strokeStyle = `rgba(190,220,235,${0.34 * intensity})`;
  ctx.lineWidth = 1.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  const drops = Math.round(340 * intensity);
  for (let i = 0; i < drops; i++) {
    const x = rng.next() * (width + 200) - 100;
    const y = rng.next() * height;
    const len = 17 + rng.next() * 22;
    ctx.moveTo(x, y);
    ctx.lineTo(x + windScreenX * len * 0.06, y + len);
  }
  ctx.stroke();
  const veil = ctx.createLinearGradient(0, height * 0.35, 0, height);
  veil.addColorStop(0, 'rgba(120,150,145,0)');
  veil.addColorStop(1, `rgba(120,150,145,${0.16 * intensity})`);
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

// Drop target marker: a pulsing ground ring and flag at the village green.
export function pushDropTarget(batch, objective, time) {
  if (!objective || objective.kind !== 'drop' || objective.done) return;
  const groundY = Math.max(terrainHeightAt(objective.x, objective.z), 0);
  const radius = objective.radius;
  const ring = [];
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * TAU;
    ring.push({ x: objective.x + Math.cos(a) * radius, y: groundY + 3, z: objective.z + Math.sin(a) * radius });
  }
  batch.push(ring, hexColor('#ff8a5c'), { alpha: 0.16 + 0.06 * Math.sin(time * 3.4), layer: 1 });
  batch.push([
    { x: objective.x - 6, y: groundY, z: objective.z },
    { x: objective.x + 6, y: groundY, z: objective.z },
    { x: objective.x + 6, y: groundY + 620, z: objective.z },
    { x: objective.x - 6, y: groundY + 620, z: objective.z },
  ], hexColor('#ff8a5c'), { alpha: 0.13, layer: 1 });
  // Target flag.
  batch.pushLine({ x: objective.x, y: groundY, z: objective.z },
    { x: objective.x, y: groundY + 46, z: objective.z }, hexColor('#f6f2e6'), 2.4);
  const wave = Math.sin(time * 6) * 3;
  batch.push([
    { x: objective.x, y: groundY + 46, z: objective.z },
    { x: objective.x + 30, y: groundY + 40 + wave, z: objective.z },
    { x: objective.x, y: groundY + 33, z: objective.z },
  ], hexColor('#ff8a5c'), { alpha: 0.95, layer: 2 });
}

// A falling parcel with its parachute canopy, swinging under the lines.
export function pushParcel(batch, parcel, palette, sunDir) {
  const swayX = Math.sin(parcel.swing) * 4;
  const body = boxPolygons(parcel.x + swayX, parcel.y, parcel.z, 3.4, 2.8, 3.4, parcel.age * 0.6);
  for (const face of body) {
    shaded(batch, face.points, hexColor('#a9743f'), palette, sunDir, 400);
  }
  if (!parcel.landed) {
    const canopyY = parcel.y + 9;
    const canopy = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      canopy.push({ x: parcel.x + Math.cos(a) * 7.5, y: canopyY - Math.abs(Math.sin(a)) * 1.6, z: parcel.z + Math.sin(a) * 7.5 });
    }
    batch.push(canopy, hexColor('#e8871e'), { alpha: 0.94, layer: 2 });
    for (const a of [0.4, 2.2, 3.6, 5.4]) {
      batch.pushLine(
        { x: parcel.x + Math.cos(a) * 7, y: canopyY - 1, z: parcel.z + Math.sin(a) * 7 },
        { x: parcel.x + swayX, y: parcel.y + 3, z: parcel.z },
        hexColor('#f6f2e6'), 1.1, 0.8);
    }
  }
}

export { ISLANDS, orientationBasis };
