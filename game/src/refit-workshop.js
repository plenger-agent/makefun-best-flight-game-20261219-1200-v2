// refit-workshop.js — between sorties the post plane goes into the hangar.
// Stamps earned on the route buy one refit at a time from a choice of three, so
// every pilot's plane diverges: a racer, a hauler, a storm-runner. Refits are
// real — each one changes the numbers the physics module flies with.

export const REFIT_CATALOGUE = [
  {
    id: 'engine-2', name: 'Kestrel Engine Mk II', cost: 4, slot: 'engine', tier: 2,
    blurb: '+18% thrust, crisper throttle. The canyon walls get further apart.',
    apply: (spec) => { spec.maxThrust *= 1.18; spec.throttleResponse *= 1.25; },
  },
  {
    id: 'engine-3', name: 'Kestrel Engine Mk III', cost: 8, slot: 'engine', tier: 3,
    blurb: '+38% thrust and a supercharger whine the rival can hear.',
    apply: (spec) => { spec.maxThrust *= 1.38; spec.throttleResponse *= 1.4; spec.fuelBurn *= 1.12; },
  },
  {
    id: 'tank-2', name: 'Long-Range Tank', cost: 3, slot: 'tank', tier: 2,
    blurb: '+45% fuel. The dawn delivery stops being arithmetic.',
    apply: (spec) => { spec.fuelCapacity *= 1.45; },
  },
  {
    id: 'tank-3', name: 'Ferry Tank + Drop Tank', cost: 6, slot: 'tank', tier: 3,
    blurb: 'Double fuel, slight drag. Fly the whole chart in one evening.',
    apply: (spec) => { spec.fuelCapacity *= 2.0; spec.drag *= 1.06; },
  },
  {
    id: 'wing-2', name: 'Albatross Wing', cost: 4, slot: 'wing', tier: 2,
    blurb: 'Lower stall speed, stronger thermal grip, gentler turns.',
    apply: (spec) => { spec.stallSpeed *= 0.86; spec.thermalGrip *= 1.35; spec.turnRate *= 0.94; },
  },
  {
    id: 'wing-3', name: 'Albatross Wing + Spoilers', cost: 7, slot: 'wing', tier: 3,
    blurb: 'Stall 24% slower and spoilers for short strips. Float in, stop short.',
    apply: (spec) => { spec.stallSpeed *= 0.76; spec.thermalGrip *= 1.5; spec.brakePower *= 1.7; },
  },
  {
    id: 'radio-2', name: 'Harbour Radio Set', cost: 2, slot: 'radio', tier: 2,
    blurb: 'Objective bearing needle on the HUD and drop-drift prediction.',
    apply: (spec) => { spec.radioNav = true; spec.dropPredictor = true; },
  },
  {
    id: 'floats', name: 'Lagoon Floats', cost: 5, slot: 'gear', tier: 2,
    blurb: 'Land on water anywhere. The atoll stops being a threat.',
    apply: (spec) => { spec.floats = true; spec.drag *= 1.08; },
  },
  {
    id: 'hull-2', name: 'Reinforced Hull', cost: 4, slot: 'hull', tier: 2,
    blurb: 'Twice the hull. Trees, spray and hard arrivals hurt half as much.',
    apply: (spec) => { spec.hullStrength *= 2; },
  },
  {
    id: 'prop-2', name: 'Three-Blade Prop', cost: 3, slot: 'prop', tier: 2,
    blurb: 'Better climb and acceleration out of short strips.',
    apply: (spec) => { spec.climbPower *= 1.22; spec.maxThrust *= 1.07; },
  },
  {
    id: 'lights-2', name: 'Lantern Landing Lights', cost: 2, slot: 'lights', tier: 2,
    blurb: 'Brighter beam and strip edge lights seen from twice as far.',
    apply: (spec) => { spec.landingLights = true; spec.stripLightRange *= 2; },
  },
  {
    id: 'parachute-2', name: 'Steerable Parcel Chute', cost: 3, slot: 'chute', tier: 2,
    blurb: 'Parcels drift half as far and settle faster. Ducks approve.',
    apply: (spec) => { spec.parcelDrift *= 0.5; spec.parcelFallSpeed *= 1.3; },
  },
];

// The stock post plane. Physics reads exactly these fields; refits mutate a copy.
export function baseAircraftSpec() {
  return {
    name: 'Post Plane “Saffron”',
    maxThrust: 9.5,          // m/s^2 at full throttle, sea level
    throttleResponse: 1.6,   // spool rate
    drag: 0.00115,           // quadratic drag coefficient
    stallSpeed: 24,          // m/s
    cruiseSpeed: 58,
    maxSpeed: 92,
    turnRate: 1.0,           // bank-to-turn authority multiplier
    pitchRate: 0.85,
    climbPower: 1.0,
    fuelCapacity: 100,
    fuelBurn: 0.34,          // units per second at full throttle
    hullStrength: 100,
    thermalGrip: 1.0,
    brakePower: 1.0,
    radioNav: false,
    dropPredictor: false,
    floats: false,
    landingLights: false,
    stripLightRange: 2600,
    parcelDrift: 1.0,
    parcelFallSpeed: 9,
  };
}

export function specWithRefits(ownedRefitIds) {
  const spec = baseAircraftSpec();
  const fitted = [];
  for (const id of ownedRefitIds) {
    const refit = REFIT_CATALOGUE.find((r) => r.id === id);
    if (refit) { refit.apply(spec); fitted.push(refit); }
  }
  spec.fittedRefits = fitted;
  return spec;
}

// Offer three refits the pilot does not own yet, preferring the next tier in slots
// they have started, seeded by sortie count so the offer is stable within a visit
// to the hangar but changes across the campaign.
export function refitOffers(ownedRefitIds, stamps, seed) {
  const owned = new Set(ownedRefitIds);
  const available = REFIT_CATALOGUE.filter((r) => !owned.has(r.id));
  const scored = available.map((refit, i) => {
    const slotOwned = REFIT_CATALOGUE.some((r) => r.slot === refit.slot && owned.has(r.id));
    const affordable = refit.cost <= stamps ? 0 : 2;
    const jitter = ((seed * 31 + i * 17) % 13) / 13;
    return { refit, score: affordable + (slotOwned ? 0 : 0.6) + jitter };
  });
  scored.sort((a, b) => a.score - b.score);
  return scored.slice(0, 3).map((s) => s.refit);
}

export function refitById(id) { return REFIT_CATALOGUE.find((r) => r.id === id) || null; }
