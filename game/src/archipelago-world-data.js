// archipelago-world-data.js — the nine islands of the Golden Hour Post route.
// One analytic heightfield describes the whole archipelago: each island is a stack
// of gaussian peaks with a biome flavour, so terrain height, biome colour, runway
// placement and collision all read from the same source of truth. No heightmap
// asset, no loading — the world is arithmetic, identical on every machine.

import { clamp, lerp, smoothstep, fbmNoise, makeRng, hexColor, mixColor } from './math-and-rng.js';

// World units are metres. The chart spans roughly 26 km east-west; a sortie hop is
// 3–7 km, about two to four minutes at cruise. Sea level is y = 0.
export const WORLD = {
  seaLevel: 0,
  chartHalfExtent: 14000,
  homeIslandId: 'harbour',
};

// Each island: centre, radius, peak height, biome palette, and the landmarks the
// sorties reference (strip, village, lighthouse, thermal source). `peaks` are extra
// gaussian summits offset from the centre, which is how the canyon island gets its
// walls and the snow island its twin horns.
export const ISLANDS = [
  {
    id: 'harbour', name: 'Port Saffron', biome: 'harbour', x: 0, z: 0, radius: 2600, peak: 210,
    blurb: 'Home harbour. Lantern streets, the post office tower, one long lit strip.',
    palette: { low: '#7fae56', mid: '#5d8f45', high: '#8a7a5c', beach: '#e8d29a', rock: '#6e6258' },
    peaks: [{ dx: -900, dz: -700, r: 1200, h: 150 }, { dx: 1100, dz: 500, r: 900, h: 90 }],
    strip: { dx: 250, dz: 950, heading: 0.12, length: 1150, width: 46, name: 'Port Saffron Strip' },
    town: { dx: -350, dz: 250, radius: 620, houses: 90, name: 'Port Saffron' },
    lighthouse: null, thermal: null, windmills: 2,
  },
  {
    id: 'volcano', name: 'Mount Cinder', biome: 'volcano', x: -6800, z: -5200, radius: 3000, peak: 980,
    blurb: 'A smoking cone with a lava throat. Its thermal column is the post route elevator.',
    palette: { low: '#5c5a52', mid: '#4a423e', high: '#332b28', beach: '#8d8578', rock: '#241d1b' },
    peaks: [{ dx: 1400, dz: 900, r: 1100, h: 320 }, { dx: -1500, dz: 1100, r: 900, h: 240 }],
    strip: { dx: 1500, dz: 1500, heading: 0.7, length: 720, width: 36, name: 'Cinder Ash Strip' },
    town: { dx: 1750, dz: 1150, radius: 300, houses: 22, name: 'Ashfall Village' },
    lighthouse: null, thermal: { dx: 0, dz: 0, radius: 650, strength: 16 }, windmills: 0,
  },
  {
    id: 'canyon', name: 'Redletter Canyon', biome: 'canyon', x: 6200, z: -5600, radius: 3200, peak: 560,
    blurb: 'A river carved the post road through red stone. Rings hang where the walls lean in.',
    palette: { low: '#c47a45', mid: '#a85a34', high: '#7e3f26', beach: '#e0b57e', rock: '#5f2f1e' },
    peaks: [{ dx: -1500, dz: -300, r: 1500, h: 430 }, { dx: 1500, dz: -300, r: 1500, h: 450 },
            { dx: -1400, dz: 1100, r: 1300, h: 380 }, { dx: 1450, dz: 1150, r: 1300, h: 400 }],
    strip: { dx: 0, dz: 2100, heading: 0.0, length: 820, width: 38, name: 'Canyon Mouth Strip' },
    town: { dx: 650, dz: 1950, radius: 320, houses: 26, name: 'Redletter' },
    lighthouse: null, thermal: { dx: 0, dz: -900, radius: 420, strength: 7 }, windmills: 1,
  },
  {
    id: 'snow', name: 'Pale Summit', biome: 'snow', x: -5200, z: 6400, radius: 2800, peak: 860,
    blurb: 'Twin white horns over a supply hut. Thin air, honest thermals, no second chances.',
    palette: { low: '#8fa8a0', mid: '#c9d6d2', high: '#ffffff', beach: '#d8d2c2', rock: '#5d6a72' },
    peaks: [{ dx: -800, dz: -500, r: 1200, h: 520 }, { dx: 850, dz: -350, r: 1150, h: 480 }],
    strip: { dx: 300, dz: 1500, heading: -0.35, length: 640, width: 34, name: 'Summit Hut Strip' },
    town: { dx: 700, dz: 1300, radius: 240, houses: 12, name: 'Summit Hut' },
    lighthouse: null, thermal: { dx: 0, dz: -200, radius: 520, strength: 9 }, windmills: 0,
  },
  {
    id: 'rice', name: 'Terrace Fields', biome: 'rice', x: 5400, z: 4200, radius: 2900, peak: 300,
    blurb: 'Flooded terraces mirror the sky. The village drop zone is the greenest square on the chart.',
    palette: { low: '#8fc95e', mid: '#5da244', high: '#3f7d3a', beach: '#ecdcab', rock: '#6d7a52' },
    peaks: [{ dx: -1100, dz: -800, r: 1300, h: 190 }, { dx: 1200, dz: -600, r: 1100, h: 150 }],
    strip: { dx: -200, dz: 1400, heading: 0.45, length: 900, width: 40, name: 'Terrace Strip' },
    town: { dx: 500, dz: 600, radius: 430, houses: 48, name: 'Terrace Village' },
    lighthouse: null, thermal: { dx: -600, dz: 200, radius: 460, strength: 6 }, windmills: 3,
  },
  {
    id: 'forest', name: 'Mothwood', biome: 'forest', x: -900, z: -8200, radius: 2700, peak: 420,
    blurb: 'Pine-dark island where the river run threads the gorge at rooftop height.',
    palette: { low: '#4d7d3c', mid: '#35602e', high: '#274a2c', beach: '#dfcf9e', rock: '#4c5548' },
    peaks: [{ dx: -1200, dz: 200, r: 1200, h: 260 }, { dx: 1250, dz: 250, r: 1200, h: 280 }],
    strip: { dx: 0, dz: 1550, heading: 0.05, length: 780, width: 38, name: 'Mothwood Clearing' },
    town: { dx: -600, dz: 1250, radius: 300, houses: 24, name: 'Mothwood' },
    lighthouse: null, thermal: null, windmills: 1,
  },
  {
    id: 'desert', name: 'Amber Dunes', biome: 'desert', x: 9000, z: 800, radius: 2700, peak: 330,
    blurb: 'Dune sea with a photo-survey grid. Heat shimmer, crosswind, one very patient camel post.',
    palette: { low: '#e3b96e', mid: '#d29e4e', high: '#b87f38', beach: '#f2ddaa', rock: '#96682e' },
    peaks: [{ dx: -1000, dz: -900, r: 1400, h: 200 }, { dx: 1100, dz: 700, r: 1300, h: 180 }],
    strip: { dx: -300, dz: 1200, heading: 1.1, length: 950, width: 42, name: 'Dune Strip' },
    town: { dx: 500, dz: 900, radius: 300, houses: 20, name: 'Amber Wells' },
    lighthouse: null, thermal: { dx: 400, dz: -500, radius: 700, strength: 11 }, windmills: 0,
  },
  {
    id: 'coral', name: 'Coral Atoll', biome: 'coral', x: -9600, z: 1400, radius: 2400, peak: 90,
    blurb: 'A ring of sand around a lagoon the colour of bottled sky. Floats earn their keep here.',
    palette: { low: '#a8c66a', mid: '#7fae56', high: '#5d8f45', beach: '#f4e6bc', rock: '#8a9a7a' },
    peaks: [{ dx: 900, dz: -700, r: 800, h: 55 }, { dx: -950, dz: 650, r: 820, h: 60 }],
    strip: { dx: 0, dz: 1050, heading: 1.45, length: 680, width: 34, name: 'Atoll Sand Strip' },
    town: { dx: -500, dz: 700, radius: 300, houses: 26, name: 'Lagoon Village' },
    lighthouse: null, thermal: null, windmills: 1,
  },
  {
    id: 'lighthouse', name: 'Storm Lantern Rock', biome: 'lighthouse', x: 2400, z: -10800, radius: 1500, peak: 300,
    blurb: 'One rock, one lighthouse, weather with opinions. The beam is the only streetlight for miles.',
    palette: { low: '#5f6d5a', mid: '#4a5548', high: '#39423c', beach: '#b8b09a', rock: '#2e3531' },
    peaks: [{ dx: -500, dz: 400, r: 700, h: 150 }],
    strip: { dx: 350, dz: 780, heading: 0.3, length: 560, width: 32, name: 'Lantern Rock Strip' },
    town: { dx: -250, dz: 550, radius: 200, houses: 8, name: 'Keeper Cottages' },
    lighthouse: { dx: 0, dz: -250, height: 95 }, thermal: null, windmills: 0,
  },
];

export function islandById(id) { return ISLANDS.find((i) => i.id === id) || ISLANDS[0]; }

// Analytic terrain height. Island base is a smooth dome; peaks add gaussians; a
// ridged fbm term breaks up silhouettes; the canyon island gets a carved river
// channel along its centre line, and the atoll a lagoon bowl. Strips flatten their
// own footprint so landings are fair.
export function terrainHeightAt(x, z) {
  let height = -26; // seabed
  for (const island of ISLANDS) {
    const dx = x - island.x, dz = z - island.z;
    const dist = Math.hypot(dx, dz);
    if (dist > island.radius * 1.9) continue;
    const t = clamp(1 - dist / island.radius, 0, 1);
    let h = island.peak * Math.pow(smoothstep(0, 1, t), 1.35);
    for (const peak of island.peaks) {
      const pdx = dx - peak.dx, pdz = dz - peak.dz;
      const pd2 = (pdx * pdx + pdz * pdz) / (peak.r * peak.r);
      if (pd2 < 4) h += peak.h * Math.exp(-pd2 * 1.6);
    }
    if (island.biome === 'canyon') {
      // River channel: a winding slot down the middle of the island.
      const channelX = Math.sin(dz * 0.0011) * 420;
      const channelDist = Math.abs(dx - channelX);
      const carve = smoothstep(620, 140, channelDist) * smoothstep(-2600, -1400, dz) * smoothstep(2600, 1500, dz);
      h = lerp(h, 26 + Math.max(0, dz) * 0.004, carve * 0.92);
    }
    if (island.biome === 'forest') {
      const gorgeX = Math.sin(dz * 0.0016 + 1.2) * 380;
      const carve = smoothstep(480, 110, Math.abs(dx - gorgeX));
      h = lerp(h, 34, carve * 0.85);
    }
    if (island.biome === 'coral') {
      const lagoon = smoothstep(1150, 420, dist);
      h = lerp(h, -9, lagoon * 0.94);
    }
    if (island.biome === 'volcano') {
      // Crater bowl with a raised rim; the lava disc sits inside it.
      const crater = smoothstep(560, 180, dist);
      h = lerp(h, island.peak * 0.82, crater * 0.85);
      const rim = Math.exp(-Math.pow((dist - 520) / 190, 2));
      h += rim * 90;
    }
    if (island.biome === 'rice') {
      // Terraces: quantise the mid slopes into steps.
      const step = 26;
      const terraced = Math.round(h / step) * step;
      h = lerp(h, terraced, smoothstep(30, 90, h) * 0.55);
    }
    if (island.biome === 'desert') {
      h += Math.sin(dx * 0.004 + dz * 0.0016) * 16 * smoothstep(20, 120, h);
    }
    const detail = (fbmNoise(x * 0.0011 + island.x * 0.01, z * 0.0011, 3) - 0.5) * 2;
    h += detail * clamp(h * 0.16, 0, 64) * smoothstep(4, 60, h);
    if (h > height) height = h;
  }
  // Flatten every strip footprint (and a generous apron) to its surveyed height.
  for (const strip of ALL_STRIPS) {
    const local = stripLocalCoords(strip, x, z);
    if (Math.abs(local.along) < strip.length * 0.72 && Math.abs(local.across) < strip.width * 3.4) {
      const blend = smoothstep(strip.width * 3.4, strip.width * 1.1, Math.abs(local.across)) *
                    smoothstep(strip.length * 0.72, strip.length * 0.52, Math.abs(local.along));
      height = lerp(height, strip.elevation, clamp(blend, 0, 1));
    }
  }
  return height;
}

export function stripLocalCoords(strip, x, z) {
  const dx = x - strip.x, dz = z - strip.z;
  const fx = Math.sin(strip.heading), fz = -Math.cos(strip.heading);
  const rx = Math.cos(strip.heading), rz = Math.sin(strip.heading);
  return { along: dx * fx + dz * fz, across: dx * rx + dz * rz };
}
export function stripWorldPoint(strip, along, across, up = 0) {
  const fx = Math.sin(strip.heading), fz = -Math.cos(strip.heading);
  const rx = Math.cos(strip.heading), rz = Math.sin(strip.heading);
  return { x: strip.x + fx * along + rx * across, y: strip.elevation + up, z: strip.z + fz * along + rz * across };
}

// Surveyed strips, resolved once the heightfield exists. Elevation is sampled at
// the strip centre from the raw island dome (before flattening) so strips sit on
// their terrain instead of floating or burying.
function rawIslandHeightAt(x, z) {
  let height = -26;
  for (const island of ISLANDS) {
    const dx = x - island.x, dz = z - island.z;
    const dist = Math.hypot(dx, dz);
    if (dist > island.radius * 1.9) continue;
    const t = clamp(1 - dist / island.radius, 0, 1);
    let h = island.peak * Math.pow(smoothstep(0, 1, t), 1.35);
    for (const peak of island.peaks) {
      const pdx = dx - peak.dx, pdz = dz - peak.dz;
      const pd2 = (pdx * pdx + pdz * pdz) / (peak.r * peak.r);
      if (pd2 < 4) h += peak.h * Math.exp(-pd2 * 1.6);
    }
    if (h > height) height = h;
  }
  return height;
}

export const ALL_STRIPS = ISLANDS.map((island) => {
  const x = island.x + island.strip.dx, z = island.z + island.strip.dz;
  return {
    islandId: island.id, islandName: island.name, name: island.strip.name,
    x, z, heading: island.strip.heading, length: island.strip.length, width: island.strip.width,
    elevation: Math.max(6, rawIslandHeightAt(x, z)),
  };
});
export function stripForIsland(islandId) { return ALL_STRIPS.find((s) => s.islandId === islandId); }

// Which island's biome colours a point? Nearest centre within its radius, else sea.
export function biomeAt(x, z) {
  let best = null, bestScore = Infinity;
  for (const island of ISLANDS) {
    const d = Math.hypot(x - island.x, z - island.z) / island.radius;
    if (d < bestScore) { bestScore = d; best = island; }
  }
  return bestScore < 1.35 ? best : null;
}

const PALETTE_CACHE = new Map();
function paletteOf(island) {
  if (!PALETTE_CACHE.has(island.id)) {
    const p = island.palette;
    PALETTE_CACHE.set(island.id, {
      low: hexColor(p.low), mid: hexColor(p.mid), high: hexColor(p.high),
      beach: hexColor(p.beach), rock: hexColor(p.rock),
    });
  }
  return PALETTE_CACHE.get(island.id);
}

// Terrain colour by height, slope and biome, with small deterministic variation so
// big facets do not read as flat plastic. Snow line, beach band and lava-dark
// volcano rock all live here.
export function terrainColorAt(x, z, height, slope) {
  const island = biomeAt(x, z);
  if (!island) return hexColor('#1d4e63');
  const pal = paletteOf(island);
  let color;
  if (height < 3.5) color = pal.beach;
  else if (height < 90) color = mixColor(pal.low, pal.mid, smoothstep(3.5, 90, height));
  else color = mixColor(pal.mid, pal.high, smoothstep(90, island.peak * 0.85, height));
  if (island.biome === 'snow') {
    color = mixColor(color, [248, 251, 255], smoothstep(300, 520, height));
  }
  if (island.biome === 'rice' && height > 12 && height < 190) {
    const terraceBand = Math.floor(height / 26) % 2;
    color = mixColor(color, terraceBand ? hexColor('#a9d96e') : hexColor('#6fbf7e'), 0.45);
  }
  if (island.biome === 'canyon') {
    const strata = 0.5 + 0.5 * Math.sin(height * 0.055);
    color = mixColor(color, hexColor('#d98d52'), strata * 0.35);
  }
  if (island.biome === 'volcano' && height > island.peak * 0.7) {
    color = mixColor(color, hexColor('#17110f'), smoothstep(island.peak * 0.7, island.peak * 0.95, height));
  }
  color = mixColor(color, pal.rock, smoothstep(0.55, 1.15, slope) * 0.75);
  const variation = 0.92 + fbmNoise(x * 0.004, z * 0.004, 2) * 0.16;
  return [color[0] * variation, color[1] * variation, color[2] * variation];
}

// Deterministic props per island: houses with lit windows, trees, windmills,
// harbour cranes and boats. Generated once at boot from seeded streams; the
// renderer culls by distance, so the full archipelago can afford ~900 props.
export function generateIslandProps() {
  const props = [];
  for (const island of ISLANDS) {
    const rng = makeRng(1000 + island.x * 7 + island.z * 13);
    const townX = island.x + island.town.dx, townZ = island.z + island.town.dz;
    for (let i = 0; i < island.town.houses; i++) {
      const angle = rng.range(0, Math.PI * 2);
      const radius = Math.pow(rng.next(), 0.6) * island.town.radius;
      const x = townX + Math.cos(angle) * radius;
      const z = townZ + Math.sin(angle) * radius;
      const ground = terrainHeightAt(x, z);
      if (ground < 2.5) continue;
      const tall = island.biome === 'harbour' && rng.chance(0.16);
      props.push({
        kind: 'house', islandId: island.id, x, z, ground,
        w: rng.range(16, 30), d: rng.range(16, 30),
        h: tall ? rng.range(55, 110) : rng.range(11, 26),
        heading: rng.range(0, Math.PI), hue: rng.next(), litWindows: rng.range(0.35, 1),
      });
    }
    const treeCount = island.biome === 'desert' || island.biome === 'volcano' ? 26 : 120;
    for (let i = 0; i < treeCount; i++) {
      const angle = rng.range(0, Math.PI * 2);
      const radius = Math.sqrt(rng.next()) * island.radius * 0.92;
      const x = island.x + Math.cos(angle) * radius;
      const z = island.z + Math.sin(angle) * radius;
      const ground = terrainHeightAt(x, z);
      if (ground < 4 || ground > island.peak * 0.72) continue;
      if (island.biome === 'snow' && ground > 330) continue;
      props.push({
        kind: island.biome === 'coral' || island.biome === 'rice' ? 'palm' : 'pine',
        islandId: island.id, x, z, ground, h: rng.range(13, 26), hue: rng.next(),
      });
    }
    for (let i = 0; i < island.windmills; i++) {
      const x = island.x + rng.range(-0.5, 0.5) * island.radius;
      const z = island.z + rng.range(-0.5, 0.5) * island.radius;
      const ground = terrainHeightAt(x, z);
      if (ground > 3) props.push({ kind: 'windmill', islandId: island.id, x, z, ground, h: 46, phase: rng.range(0, 6) });
    }
    if (island.lighthouse) {
      const x = island.x + island.lighthouse.dx, z = island.z + island.lighthouse.dz;
      props.push({ kind: 'lighthouse', islandId: island.id, x, z, ground: terrainHeightAt(x, z), h: island.lighthouse.height });
    }
    if (island.biome === 'harbour') {
      // Post office tower, cranes and moored boats — the home skyline.
      props.push({ kind: 'posttower', islandId: island.id, x: townX + 60, z: townZ - 40, ground: terrainHeightAt(townX + 60, townZ - 40), h: 150 });
      for (let i = 0; i < 4; i++) {
        const x = townX - 700 + i * 260, z = townZ + 760;
        props.push({ kind: 'crane', islandId: island.id, x, z, ground: Math.max(2, terrainHeightAt(x, z)), h: 64, phase: i * 1.3 });
      }
      for (let i = 0; i < 9; i++) {
        const x = townX - 1100 + rng.range(0, 2200), z = townZ + rng.range(950, 1500);
        props.push({ kind: 'boat', islandId: island.id, x, z, ground: 0, h: 12, heading: rng.range(0, 6.28), hue: rng.next(), phase: rng.range(0, 6) });
      }
    }
    if (island.biome === 'volcano') {
      props.push({ kind: 'lava', islandId: island.id, x: island.x, z: island.z, ground: island.peak * 0.82 + 4, h: 0 });
    }
  }
  return props;
}

// Thermal columns: rising air over the volcano crater, sun-baked dunes, canyon
// floor and snow slopes. The weather module turns these into lift; the renderer
// draws them as shimmering translucent pillars so pilots can aim for them.
export const THERMAL_COLUMNS = ISLANDS.filter((i) => i.thermal).map((i) => ({
  islandId: i.id, islandName: i.name,
  x: i.x + i.thermal.dx, z: i.z + i.thermal.dz,
  radius: i.thermal.radius, strength: i.thermal.strength,
  top: i.peak + 900,
}));

// Named drop zones and photo targets the sorties aim at.
export const LANDMARKS = {
  postOfficeTower: { x: -290, z: 210, name: 'Post Office Tower' },
  terraceDropZone: { x: 5900, z: 4800, name: 'Terrace Village Green' },
  lagoonDropZone: { x: -10100, z: 2100, name: 'Lagoon Village' },
  summitHut: { x: -4500, z: 7700, name: 'Summit Hut' },
  keeperCottages: { x: 2150, z: -10250, name: 'Keeper Cottages' },
  ashfallVillage: { x: -5050, z: -4050, name: 'Ashfall Village' },
};
