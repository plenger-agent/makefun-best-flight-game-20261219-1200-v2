// sortie-catalogue.js — the twelve named sorties of the Golden Hour Post route,
// plus free flight. Each sortie is a small script: where you start, the light and
// weather you fly in, and an ordered list of objectives (rings, drops, photo
// passes, landings, a rival to chase). The mission runner in main.js walks the
// objective list; this file is pure data plus the builders that expand a sortie
// definition into concrete world-space objectives.

import { islandById, stripForIsland, LANDMARKS } from './archipelago-world-data.js';
import { bearingTo } from './math-and-rng.js';

// Objective kinds the runner understands:
//   ring    — fly through the golden hoop (centre + radius)
//   drop    — release a parcel (Space) so it lands near the target
//   land    — touch down on the named strip and roll to a stop
//   photo   — pass within range of the subject below a ceiling, camera auto-fires
//   climb   — reach an altitude (thermal sorties)
//   follow  — stay near the rival ghost until the finish ring
//   reach   — arrive over a point (survey waypoints, harbour circuit gates)
export const SORTIES = [
  {
    id: 'canyon-rings', number: 1, name: 'Redletter Ring Run', island: 'canyon',
    tagline: 'Thread six golden rings down the canyon river.',
    briefing: 'The canyon post road is marked with golden rings where the walls lean in. Thread all six, mind the crosswind off the rim, and put her down at Canyon Mouth. Low and fast is fun; low and slow is geology.',
    light: 'golden', weather: 'breeze', wind: { from: 2.4, speed: 5 },
    start: { island: 'canyon', altitude: 640, heading: Math.PI, offset: [0, -2900] },
    parTime: 150, fuel: 100, rewardStamps: 3,
    objectives: [
      { kind: 'ring', label: 'Ring 1 — canyon gate', at: [6200, 300, -7900], radius: 95 },
      { kind: 'ring', label: 'Ring 2 — first bend', at: [6480, 240, -7000], radius: 88 },
      { kind: 'ring', label: 'Ring 3 — under the arch shadow', at: [5920, 205, -6100], radius: 84 },
      { kind: 'ring', label: 'Ring 4 — river narrows', at: [6330, 190, -5200], radius: 80 },
      { kind: 'ring', label: 'Ring 5 — thermal crossing', at: [5980, 230, -4400], radius: 84 },
      { kind: 'ring', label: 'Ring 6 — canyon mouth', at: [6200, 260, -3650], radius: 92 },
      { kind: 'land', label: 'Land at Canyon Mouth Strip', strip: 'canyon' },
    ],
  },
  {
    id: 'terrace-drop', number: 2, name: 'Terrace Village Drop', island: 'rice',
    tagline: 'Parachute the mail onto the village green.',
    briefing: 'Terrace Village needs its seed catalogue and a birthday parcel. Line up over the flooded terraces, judge the drift, and drop with Space. Accuracy is graded — the green is small and the ducks are judgemental.',
    light: 'golden', weather: 'calm', wind: { from: 4.2, speed: 3 },
    start: { island: 'harbour', altitude: 520, heading: 1.85, offset: [900, 300] },
    parTime: 240, fuel: 100, rewardStamps: 3,
    objectives: [
      { kind: 'reach', label: 'Cross to Terrace Fields', at: [3800, 480, 3000], radius: 700 },
      { kind: 'drop', label: 'Drop the parcel on the village green', at: [LANDMARKS.terraceDropZone.x, 0, LANDMARKS.terraceDropZone.z], radius: 130 },
      { kind: 'land', label: 'Land at Terrace Strip', strip: 'rice' },
    ],
  },
  {
    id: 'atoll-short-strip', number: 3, name: 'Atoll Short Strip', island: 'coral',
    tagline: 'A sand strip, a lagoon, and not much of either.',
    briefing: 'Coral Atoll strip is 680 metres of sand between two wet decisions. Come in slow over the lagoon, use ground effect, and stop before the palms. Floats, if you refitted them, forgive a water landing.',
    light: 'afternoon', weather: 'breeze', wind: { from: 1.2, speed: 6 },
    start: { island: 'coral', altitude: 380, heading: 2.2, offset: [-2600, -1400] },
    parTime: 170, fuel: 85, rewardStamps: 4,
    objectives: [
      { kind: 'ring', label: 'Lagoon gate ring', at: [-9600, 170, 350], radius: 100 },
      { kind: 'land', label: 'Land on the Atoll Sand Strip', strip: 'coral' },
    ],
  },
  {
    id: 'storm-lighthouse', number: 4, name: 'Storm Lantern Run', island: 'lighthouse',
    tagline: 'Medicine through weather with opinions.',
    briefing: 'The Storm Lantern keeper is out of medicine and the front is already here. Rain, gusts and lightning. Follow the beam, drop the canister by the cottages, then decide if Lantern Rock strip is bravery or paperwork.',
    light: 'storm', weather: 'storm', wind: { from: 5.5, speed: 13 },
    start: { island: 'forest', altitude: 700, heading: 0.35, offset: [400, -600] },
    parTime: 260, fuel: 100, rewardStamps: 6,
    objectives: [
      { kind: 'reach', label: 'Push north into the front', at: [1500, 650, -9600], radius: 800 },
      { kind: 'drop', label: 'Drop medicine by the Keeper Cottages', at: [LANDMARKS.keeperCottages.x, 0, LANDMARKS.keeperCottages.z], radius: 150 },
      { kind: 'land', label: 'Land on Lantern Rock Strip', strip: 'lighthouse' },
    ],
  },
  {
    id: 'night-harbour', number: 5, name: 'Night Harbour Circuit', island: 'harbour',
    tagline: 'Lantern gates over Port Saffron after dark.',
    briefing: 'The night mail circuit: four lantern gates over the harbour, then a lit final to Port Saffron Strip. Watch the PAPI — two white, two red, and the town keeps its windows lit for you.',
    light: 'night', weather: 'calm', wind: { from: 3.4, speed: 2 },
    start: { island: 'harbour', altitude: 560, heading: 0, offset: [-1800, 1900] },
    parTime: 200, fuel: 90, rewardStamps: 4,
    objectives: [
      { kind: 'ring', label: 'Lantern gate 1 — over the cranes', at: [-700, 330, 900], radius: 105 },
      { kind: 'ring', label: 'Lantern gate 2 — post office tower', at: [-290, 380, 60], radius: 100 },
      { kind: 'ring', label: 'Lantern gate 3 — harbour mouth', at: [900, 320, -700], radius: 105 },
      { kind: 'ring', label: 'Lantern gate 4 — downwind turn', at: [1500, 360, 700], radius: 110 },
      { kind: 'land', label: 'Night landing at Port Saffron', strip: 'harbour' },
    ],
  },
  {
    id: 'volcano-thermal', number: 6, name: 'Cinder Thermal Climb', island: 'volcano',
    tagline: 'Ride the volcano elevator to 1,900 metres.',
    briefing: 'Mount Cinder breathes out a column of rising air strong enough to lift a loaded post plane. Spiral in the thermal over the crater, climb to 1,900 metres, then glide home to Ashfall. Throttle is cheating; the volcano knows.',
    light: 'golden', weather: 'breeze', wind: { from: 0.6, speed: 4 },
    start: { island: 'volcano', altitude: 1250, heading: 0.8, offset: [1900, 1900] },
    parTime: 230, fuel: 70, rewardStamps: 5,
    objectives: [
      { kind: 'reach', label: 'Enter the crater thermal', at: [-6800, 1300, -5200], radius: 750 },
      { kind: 'climb', label: 'Climb to 1,900 m in the thermal', altitude: 1900 },
      { kind: 'drop', label: 'Drop the survey film at Ashfall', at: [LANDMARKS.ashfallVillage.x, 0, LANDMARKS.ashfallVillage.z], radius: 160 },
      { kind: 'land', label: 'Land on the Cinder Ash Strip', strip: 'volcano' },
    ],
  },
  {
    id: 'medevac', number: 7, name: 'Medevac at Mothwood', island: 'forest',
    tagline: 'Fast out, gentle back, no excuses either way.',
    briefing: 'A lumberjack at Mothwood needs the flying clinic. Race the gorge to the clearing, land short, then fly the patient home to Port Saffron smooth enough to keep the soup in the bowl. Hull damage fails the patient, not just the plane.',
    light: 'dusk', weather: 'breeze', wind: { from: 2.9, speed: 5 },
    start: { island: 'harbour', altitude: 480, heading: Math.PI, offset: [0, -500] },
    parTime: 300, fuel: 100, rewardStamps: 6,
    objectives: [
      { kind: 'reach', label: 'Race north to Mothwood', at: [-900, 520, -7000], radius: 800 },
      { kind: 'land', label: 'Land at Mothwood Clearing', strip: 'forest' },
      { kind: 'reach', label: 'Carry the patient south', at: [0, 520, -2600], radius: 800 },
      { kind: 'land', label: 'Gentle landing at Port Saffron', strip: 'harbour' },
    ],
  },
  {
    id: 'photo-survey', number: 8, name: 'Amber Dunes Photo Survey', island: 'desert',
    tagline: 'Four survey frames over the dune sea.',
    briefing: 'The cartographers want four frames of the Amber Dunes at low level. Pass each marker below 420 metres and the camera fires itself. The dune thermal will try to help; the crosswind will try to help differently.',
    light: 'afternoon', weather: 'breeze', wind: { from: 5.9, speed: 7 },
    start: { island: 'desert', altitude: 520, heading: -0.7, offset: [-2400, 1600] },
    parTime: 210, fuel: 90, rewardStamps: 4,
    objectives: [
      { kind: 'photo', label: 'Survey frame 1 — west dune crest', at: [8100, 0, 100], ceiling: 420, radius: 520 },
      { kind: 'photo', label: 'Survey frame 2 — camel post', at: [9000, 0, -500], ceiling: 420, radius: 520 },
      { kind: 'photo', label: 'Survey frame 3 — amber wells', at: [9500, 0, 900], ceiling: 420, radius: 520 },
      { kind: 'photo', label: 'Survey frame 4 — east erg', at: [10300, 0, 200], ceiling: 420, radius: 520 },
      { kind: 'land', label: 'Land on the Dune Strip', strip: 'desert' },
    ],
  },
  {
    id: 'rival-race', number: 9, name: 'Race the Rival Postie', island: 'harbour',
    tagline: 'Beat the rival ghost around the bay.',
    briefing: 'Every year the rival postie from the mainland races the bay circuit. Her ghost flies the perfect line. Stay with her through five gates and beat her to the harbour ring — engine refits help, courage helps more.',
    light: 'golden', weather: 'calm', wind: { from: 3.0, speed: 3 },
    start: { island: 'harbour', altitude: 420, heading: 0.9, offset: [-1500, 1200] },
    parTime: 170, fuel: 80, rewardStamps: 6,
    objectives: [
      { kind: 'follow', label: 'Stay with the rival ghost', seconds: 95 },
      { kind: 'ring', label: 'Finish ring — harbour mouth', at: [1200, 300, -900], radius: 110 },
      { kind: 'land', label: 'Land at Port Saffron', strip: 'harbour' },
    ],
    rivalRoute: [
      [-1500, 420, 1200], [-600, 380, 300], [500, 340, -500], [1400, 360, -200],
      [1500, 400, 800], [600, 380, 1500], [-500, 400, 900], [1200, 300, -900],
    ],
  },
  {
    id: 'river-run', number: 10, name: 'Mothwood River Run', island: 'forest',
    tagline: 'Rooftop height up the gorge, rings in the mist.',
    briefing: 'The river run is the post route\'s party trick: five rings threaded up the Mothwood gorge at rooftop height. The walls are soft only in the sense that trees bend first.',
    light: 'dawn', weather: 'calm', wind: { from: 1.8, speed: 2 },
    start: { island: 'forest', altitude: 300, heading: Math.PI, offset: [0, 2400] },
    parTime: 160, fuel: 85, rewardStamps: 5,
    objectives: [
      { kind: 'ring', label: 'Gorge ring 1 — river mouth', at: [-850, 150, -6300], radius: 82 },
      { kind: 'ring', label: 'Gorge ring 2 — pine narrows', at: [-1150, 170, -7200], radius: 78 },
      { kind: 'ring', label: 'Gorge ring 3 — mist bend', at: [-620, 185, -8000], radius: 78 },
      { kind: 'ring', label: 'Gorge ring 4 — waterfall shoulder', at: [-1050, 220, -8800], radius: 82 },
      { kind: 'ring', label: 'Gorge ring 5 — gorge head', at: [-900, 300, -9600], radius: 90 },
      { kind: 'land', label: 'Land at Mothwood Clearing', strip: 'forest' },
    ],
  },
  {
    id: 'snow-supply', number: 11, name: 'Pale Summit Supply', island: 'snow',
    tagline: 'Thin air, white horns, one short strip.',
    briefing: 'The Summit Hut is snowed in and hungry. Drop supplies by the hut, then land on the shortest strip on the chart in air too thin for mistakes. The slope thermal is your friend on the way out.',
    light: 'dawn', weather: 'breeze', wind: { from: 4.8, speed: 6 },
    start: { island: 'snow', altitude: 1150, heading: 2.6, offset: [2400, 2200] },
    parTime: 220, fuel: 90, rewardStamps: 6,
    objectives: [
      { kind: 'drop', label: 'Drop supplies at the Summit Hut', at: [LANDMARKS.summitHut.x, 0, LANDMARKS.summitHut.z], radius: 140 },
      { kind: 'land', label: 'Land on the Summit Hut Strip', strip: 'snow' },
    ],
  },
  {
    id: 'dawn-delivery', number: 12, name: 'Final Dawn Delivery', island: 'harbour',
    tagline: 'One last letter, every island in the light.',
    briefing: 'The final letter of the season goes the long way home: volcano thermal, canyon ring, terrace drop, and a dawn landing at Port Saffron as the harbour lights go out. Everything you have refitted, everything you have learned.',
    light: 'dawn', weather: 'breeze', wind: { from: 2.2, speed: 4 },
    start: { island: 'volcano', altitude: 1400, heading: 1.1, offset: [1600, 1600] },
    parTime: 420, fuel: 100, rewardStamps: 10,
    objectives: [
      { kind: 'climb', label: 'Top the Cinder thermal — 1,800 m', altitude: 1800 },
      { kind: 'ring', label: 'Canyon ring at first light', at: [6200, 280, -6100], radius: 95 },
      { kind: 'drop', label: 'Last parcel — Terrace Village', at: [LANDMARKS.terraceDropZone.x, 0, LANDMARKS.terraceDropZone.z], radius: 140 },
      { kind: 'land', label: 'Dawn landing at Port Saffron', strip: 'harbour' },
    ],
  },
];

export const FREE_FLIGHT = {
  id: 'free-flight', number: 0, name: 'Free Flight — Golden Hour',
  tagline: 'The whole archipelago, no paperwork.',
  briefing: 'Nine islands, one post plane, and the longest evening of the year. Chase thermals, buzz the lighthouse, land anywhere with a strip. Press Esc to return to the route board.',
  light: 'golden', weather: 'breeze', wind: { from: 2.6, speed: 4 },
  start: { island: 'harbour', altitude: 620, heading: 0.7, offset: [-1600, 1600] },
  parTime: 0, fuel: 100, rewardStamps: 0, objectives: [],
};

// Expand a sortie definition into runtime objectives with world positions, strip
// references and completion state. Ring facing is derived from the previous
// objective so hoops always present themselves to the approaching pilot.
export function buildSortieObjectives(sortie) {
  const startIsland = islandById(sortie.start.island);
  let prev = { x: startIsland.x + sortie.start.offset[0], z: startIsland.z + sortie.start.offset[1] };
  return sortie.objectives.map((def, index) => {
    const objective = { ...def, index, done: false, result: null };
    if (def.at) {
      objective.x = def.at[0]; objective.y = def.at[1]; objective.z = def.at[2];
      objective.facing = bearingTo(prev.x, prev.z, objective.x, objective.z);
      prev = { x: objective.x, z: objective.z };
    }
    if (def.kind === 'land') {
      objective.strip = stripForIsland(def.strip);
      objective.x = objective.strip.x; objective.y = objective.strip.elevation; objective.z = objective.strip.z;
      prev = { x: objective.x, z: objective.z };
    }
    if (def.kind === 'climb') { objective.x = prev.x; objective.z = prev.z; objective.y = def.altitude; }
    if (def.kind === 'follow') { objective.x = prev.x; objective.z = prev.z; objective.y = 400; }
    return objective;
  });
}

export function sortieStartPose(sortie) {
  const island = islandById(sortie.start.island);
  return {
    x: island.x + sortie.start.offset[0],
    y: sortie.start.altitude,
    z: island.z + sortie.start.offset[1],
    heading: sortie.start.heading,
  };
}

// The rival ghost flies a closed Catmull-Rom loop through her route points at a
// fixed championship pace. Position is a pure function of elapsed time so the race
// is fair and the ghost can be drawn as a translucent twin of your own plane.
export function rivalGhostPose(route, elapsedSeconds) {
  const segmentSeconds = 13.5;
  const total = route.length * segmentSeconds;
  const t = ((elapsedSeconds % total) + total) % total;
  const seg = Math.floor(t / segmentSeconds);
  const local = (t - seg * segmentSeconds) / segmentSeconds;
  const p0 = route[(seg - 1 + route.length) % route.length];
  const p1 = route[seg % route.length];
  const p2 = route[(seg + 1) % route.length];
  const p3 = route[(seg + 2) % route.length];
  const catmull = (a, b, c, d) => {
    const t2 = local * local, t3 = t2 * local;
    return 0.5 * ((2 * b) + (-a + c) * local + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  };
  const x = catmull(p0[0], p1[0], p2[0], p3[0]);
  const y = catmull(p0[1], p1[1], p2[1], p3[1]);
  const z = catmull(p0[2], p1[2], p2[2], p3[2]);
  const ahead = 0.02;
  const nx = catmull(p0[0], p1[0], p2[0], p3[0]) ;
  void nx; void ahead;
  const heading = Math.atan2(p2[0] - p1[0], -(p2[2] - p1[2]));
  return { x, y, z, heading, pitch: 0, bank: 0.35 * Math.sin(elapsedSeconds * 0.7) };
}
