// flight-physics.js — the post plane's flight model.
// Arcade-honest: throttle spools, pitch trades speed for height, bank turns the
// nose, the wing stalls with a buzzer and a nose-drop, ground effect floats you
// down the strip, thermals lift, crosswind pushes, fuel burns and the hull
// remembers every tree. Controls answer at every speed but reward discipline:
// the fastest line through the canyon is flown, not held.

import { clamp, lerp, wrapAngle, smoothstep, orientationBasis } from './math-and-rng.js';
import { terrainHeightAt, stripLocalCoords } from './archipelago-world-data.js';
import { windVectorAt, thermalLiftAt } from './weather-thermals-and-light.js';

export function createAircraftState(pose, spec, fuelUnits) {
  return {
    x: pose.x, y: pose.y, z: pose.z,
    heading: pose.heading, pitch: 0, bank: 0,
    speed: 52, verticalSpeed: 0,
    throttle: 0.62, throttleTarget: 0.62,
    fuel: fuelUnits, hull: spec.hullStrength,
    stalled: false, stallWarning: false,
    onGround: false, groundRollSpeed: 0,
    gForce: 1, thermalLift: 0, wind: { x: 0, y: 0, z: 0, speed: 0 },
    damageFlash: 0, smokeRate: 0,
    lastTouchdown: null,
  };
}

// One physics step. `input` is {pitch, roll, throttleDelta, brake} in -1..1 /
// per-second units from the input module; `events` collects one-shot happenings
// (touchdown, scrape, splash) for audio, particles and scoring.
export function stepFlight(plane, spec, input, weather, time, dt, events, strips = []) {
  const wind = windVectorAt(weather, plane.x, plane.y, plane.z, time);
  plane.wind = wind;
  const groundHeight = terrainHeightAt(plane.x, plane.z);
  const heightAboveGround = plane.y - Math.max(groundHeight, 0);

  // Throttle spool and fuel burn. An empty tank is a glider with opinions.
  plane.throttleTarget = clamp(plane.throttleTarget + input.throttleDelta * dt, 0, 1);
  const spool = 1 - Math.exp(-spec.throttleResponse * dt);
  plane.throttle = lerp(plane.throttle, plane.throttleTarget, spool);
  const engineAlive = plane.fuel > 0;
  if (engineAlive) {
    plane.fuel = Math.max(0, plane.fuel - spec.fuelBurn * (0.25 + plane.throttle * 1.15) * dt);
  }
  const thrust = engineAlive ? plane.throttle * spec.maxThrust : 0;

  // Control authority fades at low speed, which is exactly when you want it most.
  const authority = clamp(plane.speed / 46, 0.32, 1.12);
  const pitchInput = input.pitch * authority;
  const rollInput = input.roll * authority;

  plane.bank = clamp(plane.bank + rollInput * 2.1 * dt, -1.25, 1.25);
  if (Math.abs(input.roll) < 0.05) {
    plane.bank = lerp(plane.bank, 0, 1 - Math.exp(-1.15 * dt)); // dihedral self-levels
  }
  plane.pitch = clamp(plane.pitch + pitchInput * spec.pitchRate * dt, -0.72, 0.62);
  if (Math.abs(input.pitch) < 0.05 && !plane.stalled) {
    plane.pitch = lerp(plane.pitch, clamp(plane.pitch, -0.06, 0.1), 1 - Math.exp(-0.7 * dt));
  }

  // Stall: below stall speed with the nose up, the wing lets go — buzzer first,
  // then the nose drops until speed returns. Thermals and ground effect both
  // lower the effective stall speed a little, as they should.
  const groundEffect = smoothstep(26, 4, heightAboveGround);
  const effectiveStall = spec.stallSpeed * (1 - groundEffect * 0.12);
  plane.stallWarning = plane.speed < effectiveStall * 1.22 && plane.pitch > 0.02 && !plane.onGround;
  const wasStalled = plane.stalled;
  plane.stalled = plane.speed < effectiveStall && !plane.onGround && plane.pitch > -0.05;
  if (plane.stalled) {
    plane.pitch = lerp(plane.pitch, -0.42, 1 - Math.exp(-2.4 * dt));
    plane.bank += Math.sin(time * 7.3) * 0.16 * dt; // wing rock
    if (!wasStalled) events.push({ type: 'stall-start' });
  }

  // Turn: banked lift curves the flight path; rudder coordination is automatic.
  const turnRate = (Math.tan(clamp(plane.bank, -1.1, 1.1)) * 9.81 / Math.max(18, plane.speed)) * spec.turnRate;
  plane.heading = wrapAngle(plane.heading + turnRate * dt);
  plane.gForce = 1 / Math.max(0.35, Math.cos(plane.bank));

  // Energy: thrust and gravity along the flight path fight quadratic drag.
  const gravityAlongPath = -Math.sin(plane.pitch) * 9.81 * spec.climbPower;
  const drag = spec.drag * plane.speed * plane.speed * (1 + Math.abs(plane.bank) * 0.35);
  const liftDrag = plane.stalled ? 2.6 : 0;
  plane.speed = clamp(plane.speed + (thrust + gravityAlongPath - drag - liftDrag) * dt, 0, spec.maxSpeed + 34);

  // Vertical: flight-path climb plus thermal lift minus stall sink.
  const lift = thermalLiftAt(plane.x, plane.y, plane.z, wind, spec.thermalGrip);
  plane.thermalLift = lift;
  const stallSink = plane.stalled ? 7.5 : 0;
  const floatSink = groundEffect * 1.6; // ground effect cushions the arrival
  plane.verticalSpeed = Math.sin(plane.pitch) * plane.speed + lift - stallSink + floatSink * clamp(-Math.sin(plane.pitch), 0, 1);

  // Move through the air mass, then let the air mass move you.
  const basis = orientationBasis(plane.heading, plane.pitch, 0);
  plane.x += (basis.forward.x * plane.speed + wind.x) * dt;
  plane.z += (basis.forward.z * plane.speed + wind.z) * dt;
  plane.y += plane.verticalSpeed * dt + wind.y * dt * 0.6;

  // Ground contact: strips, beaches, fields and (with floats) water are landable;
  // steep terrain and fast arrivals cost hull. Touchdown quality is recorded for
  // the debrief grade — sink rate, alignment and speed all count.
  const surface = surfaceAt(plane.x, plane.z, spec, strips);
  if (plane.y <= surface.height + 1.6 && plane.verticalSpeed <= 2.5) {
    const sink = -plane.verticalSpeed;
    if (!plane.onGround) {
      const alignment = surface.strip
        ? Math.abs(wrapAngle(plane.heading - surface.strip.heading)) : 0;
      const quality = touchdownQuality(sink, plane.speed, alignment, surface.kind);
      plane.lastTouchdown = {
        sink, speed: plane.speed, alignment, kind: surface.kind,
        stripName: surface.strip ? surface.strip.name : null,
        islandId: surface.strip ? surface.strip.islandId : null,
        quality, time,
      };
      events.push({ type: 'touchdown', touchdown: plane.lastTouchdown });
      if (quality.damage > 0) damageHull(plane, quality.damage, events, 'hard landing');
      plane.pitch = lerp(plane.pitch, 0.02, 0.7);
      plane.bank = lerp(plane.bank, 0, 0.8);
    }
    plane.onGround = true;
    plane.y = surface.height + 1.6;
    plane.verticalSpeed = 0;
    // Ground roll: throttle accelerates, brakes and grass slow you, steering
    // comes from roll input at taxi speed and rudder authority at roll speed.
    const brake = input.brake ? 7.5 * spec.brakePower : 0;
    const rollingDrag = surface.kind === 'strip' ? 0.55 : surface.kind === 'water' ? 1.6 : 1.15;
    plane.speed = Math.max(0, plane.speed + (thrust * 0.85 - brake - rollingDrag - plane.speed * 0.012) * dt);
    if (plane.speed > 4) {
      plane.heading = wrapAngle(plane.heading + input.roll * clamp(plane.speed / 30, 0.2, 1) * 0.55 * dt);
    }
    if (plane.speed > effectiveStall * 1.06 && input.pitch > 0.25) {
      plane.onGround = false; // rotate and lift off
      plane.pitch = 0.16;
      events.push({ type: 'liftoff' });
    }
    plane.groundRollSpeed = plane.speed;
  } else if (plane.y > surface.height + 4) {
    plane.onGround = false;
  }

  // Terrain strike while airborne and fast: scrape damage and a bounce, or a
  // crash if the hull gives up. The game never hard-ends mid-sortie without a
  // debrief — a wrecked plane still gets its stamp and its story.
  if (!plane.onGround && plane.y < groundHeight + 1.2 && groundHeight > 2) {
    const impact = clamp(plane.speed / 55, 0.4, 2.2);
    damageHull(plane, 16 * impact, events, 'terrain strike');
    plane.y = groundHeight + 6;
    plane.pitch = Math.max(plane.pitch, 0.12);
    plane.speed *= 0.72;
    events.push({ type: 'scrape', x: plane.x, y: plane.y, z: plane.z });
  }
  if (!spec.floats && plane.y < 1.2 && groundHeight <= 0 && !plane.onGround) {
    damageHull(plane, 22, events, 'ditching');
    plane.y = 3; plane.speed *= 0.55; plane.pitch = 0.1;
    events.push({ type: 'splash', x: plane.x, y: 1, z: plane.z });
  }

  plane.damageFlash = Math.max(0, plane.damageFlash - dt * 2.2);
  plane.smokeRate = plane.hull < spec.hullStrength * 0.45
    ? clamp(1 - plane.hull / (spec.hullStrength * 0.45), 0, 1) : 0;
  return plane;
}

export function surfaceAt(x, z, spec, strips = []) {
  const ground = terrainHeightAt(x, z);
  for (const strip of strips) {
    const local = stripLocalCoords(strip, x, z);
    if (Math.abs(local.along) <= strip.length / 2 && Math.abs(local.across) <= strip.width / 2) {
      return { kind: 'strip', height: strip.elevation, strip };
    }
  }
  if (ground <= 0.4) {
    return spec && spec.floats
      ? { kind: 'water', height: 0, strip: null }
      : { kind: 'sea', height: 0, strip: null };
  }
  const slope = Math.abs(terrainHeightAt(x + 24, z) - ground) / 24 +
                Math.abs(terrainHeightAt(x, z + 24) - ground) / 24;
  return { kind: slope > 0.55 ? 'rough' : 'field', height: ground, strip: null };
}

export function touchdownQuality(sink, speed, alignment, surfaceKind) {
  let score = 100;
  score -= clamp((sink - 1.2) * 13, 0, 55);
  score -= clamp((speed - 34) * 1.5, 0, 30);
  score -= clamp(alignment * 46, 0, 34);
  if (surfaceKind === 'rough') score -= 26;
  if (surfaceKind === 'field') score -= 8;
  if (surfaceKind === 'water') score -= 4;
  score = clamp(Math.round(score), 0, 100);
  const label = score >= 88 ? 'greased it' : score >= 72 ? 'smooth' : score >= 52 ? 'firm'
    : score >= 32 ? 'heavy' : 'arrived, technically';
  const damage = sink > 5.2 ? (sink - 5.2) * 7 : surfaceKind === 'rough' && speed > 30 ? 12 : 0;
  return { score, label, damage: Math.round(damage) };
}

export function damageHull(plane, amount, events, cause) {
  if (amount <= 0) return;
  plane.hull = Math.max(0, plane.hull - amount);
  plane.damageFlash = 1;
  events.push({ type: 'damage', amount, cause, hull: plane.hull });
}

// Parcel ballistics: released with the plane's velocity, falls under a parachute
// at the refitted sink rate, drifts with the wind. The drop predictor (radio
// refit) integrates this same function so the predicted marker is honest.
export function stepParcel(parcel, spec, wind, dt) {
  parcel.vy = lerp(parcel.vy, -spec.parcelFallSpeed, 1 - Math.exp(-1.8 * dt));
  parcel.vx = lerp(parcel.vx, wind.x * spec.parcelDrift, 1 - Math.exp(-0.9 * dt));
  parcel.vz = lerp(parcel.vz, wind.z * spec.parcelDrift, 1 - Math.exp(-0.9 * dt));
  parcel.x += parcel.vx * dt;
  parcel.y += parcel.vy * dt;
  parcel.z += parcel.vz * dt;
  parcel.swing = Math.sin(parcel.age * 2.1) * 0.24;
  parcel.age += dt;
  const ground = Math.max(terrainHeightAt(parcel.x, parcel.z), 0);
  if (parcel.y <= ground + 1) {
    parcel.y = ground + 1;
    parcel.landed = true;
  }
  return parcel;
}

export function predictParcelLanding(plane, spec, wind) {
  const ghost = {
    x: plane.x, y: plane.y - 2, z: plane.z,
    vx: Math.sin(plane.heading) * plane.speed * 0.92,
    vy: plane.verticalSpeed, vz: -Math.cos(plane.heading) * plane.speed * 0.92,
    age: 0, swing: 0, landed: false,
  };
  for (let i = 0; i < 900 && !ghost.landed; i++) stepParcel(ghost, spec, wind, 1 / 30);
  return ghost;
}
