// main.js — Golden Hour Post: boot, game state machine, mission runner, camera.
// Twelve sorties over nine islands in a hand-written software-3D world: chase
// and cockpit views, stall and thermals, parcel drops, a rival ghost, refits
// bought with stamps, and a debrief grade pressed into the route book.
// Screens: title route board -> briefing -> flying -> debrief -> hangar.

import { clamp, lerp, wrapAngle, bearingTo, distance3D, makeRng } from './math-and-rng.js';
import { generateIslandProps, ALL_STRIPS, stripForIsland, terrainHeightAt, THERMAL_COLUMNS } from './archipelago-world-data.js';
import { SORTIES, FREE_FLIGHT, buildSortieObjectives, sortieStartPose, rivalGhostPose } from './sortie-catalogue.js';
import { specWithRefits, refitOffers } from './refit-workshop.js';
import { loadSave, storeSave, recordSortieResult, buyRefit } from './save-game-and-stamps.js';
import { paletteForLight, createWeather, stepWeather, generateCloudField, driftClouds, windVectorAt, makeLightningBolt } from './weather-thermals-and-light.js';
import { createAircraftState, stepFlight, stepParcel, predictParcelLanding, surfaceAt } from './flight-physics.js';
import { Camera, PolygonBatch, clampScreenPoint } from './software-3d-renderer.js';
import {
  drawSkyAndSun, drawLightningBolt, pushOcean, pushTerrain, pushProps, pushStrips,
  pushObjectiveRings, pushThermalPillars, pushClouds, drawRain, pushDropTarget, pushParcel,
} from './terrain-ocean-and-props.js';
import { pushAircraftModel, drawCockpit } from './aircraft-model-and-cockpit.js';
import { ParticleSystem, createBirdFlocks, pushBirds } from './particles-and-effects.js';
import { drawFlightHud, drawMinimapChart } from './hud-and-minimap-chart.js';
import { drawTitleScreen, drawBriefing, drawHangarRefits, drawDebrief, drawPauseOverlay } from './menus-briefing-and-debrief.js';
import { scoreSortie, dropAccuracy, ringAccuracy } from './scoring-and-grades.js';
import { SynthAudio } from './synth-audio.js';
import { InputControls } from './input-controls.js';

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const WIDTH = canvas.width;
const HEIGHT = canvas.height;

const game = {
  screen: 'title', // title | briefing | flying | paused | debrief | hangar
  save: loadSave(),
  spec: null,
  props: generateIslandProps(),
  clouds: generateCloudField(7),
  birds: createBirdFlocks(),
  particles: new ParticleSystem(99),
  audio: new SynthAudio(),
  input: new InputControls(canvas),
  camera: new Camera(WIDTH, HEIGHT),
  selectedSortieIndex: 0,
  sortie: FREE_FLIGHT,
  objectives: [],
  objectiveIndex: 0,
  plane: null,
  weather: null,
  palette: paletteForLight('golden'),
  cameraMode: 'chase',
  time: 0,
  elapsed: 0,
  parcels: [],
  objectiveResults: [],
  message: '',
  messageSub: '',
  messageUntil: 0,
  debriefResult: null,
  debriefRun: null,
  hangarOffers: [],
  hangarReturn: 'title',
  menuRegions: [],
  rivalBeaten: false,
  followSecondsNear: 0,
  thermalClimbMetres: 0,
  lastAltitude: 0,
  finishTimer: 0,
  menuNoteAt: { value: 0 },
  titleOrbitAngle: 0.6,
  shotMode: null,
};
game.spec = specWithRefits(game.save.ownedRefits);
game.audio.enabled = game.save.settings.sound !== false;

// ---------------------------------------------------------------------------
// Sortie lifecycle
// ---------------------------------------------------------------------------
function startSortie(sortie) {
  game.sortie = sortie;
  game.spec = specWithRefits(game.save.ownedRefits);
  game.objectives = buildSortieObjectives(sortie);
  game.objectiveIndex = 0;
  game.objectiveResults = [];
  game.parcels = [];
  game.elapsed = 0;
  game.finishTimer = 0;
  game.rivalBeaten = false;
  game.followSecondsNear = 0;
  game.thermalClimbMetres = 0;
  const pose = sortieStartPose(sortie);
  const fuel = game.spec.fuelCapacity * (sortie.fuel / 100);
  game.plane = createAircraftState(pose, game.spec, fuel);
  game.lastAltitude = pose.y;
  game.weather = createWeather(sortie);
  game.palette = paletteForLight(sortie.light);
  game.screen = 'flying';
  showMessage(sortie.name, sortie.tagline, 3.4);
  game.audio.radioBlip();
}

function currentObjective() {
  return game.objectives[game.objectiveIndex] || null;
}

function showMessage(message, sub = '', seconds = 2.6) {
  game.message = message;
  game.messageSub = sub;
  game.messageUntil = game.time + seconds;
}

function completeObjective(objective, quality, note) {
  objective.done = true;
  objective.result = { quality, note };
  game.objectiveResults.push({ kind: objective.kind, quality, label: objective.label });
  game.objectiveIndex += 1;
  const next = currentObjective();
  if (next) {
    showMessage('Objective complete', next.label, 2.8);
    game.audio.objectiveComplete();
  } else if (game.sortie.objectives.length > 0) {
    showMessage('Route complete', 'Bringing her home to the debrief…', 2.6);
    game.finishTimer = 1.6;
    game.audio.objectiveComplete();
  }
}

function finishSortie(reason) {
  const plane = game.plane;
  const run = {
    elapsedSeconds: Math.max(1, game.elapsed),
    fuelRemaining: plane.fuel,
    hullRemaining: plane.hull,
    hullMax: game.spec.hullStrength,
    objectiveResults: game.objectiveResults,
    finalLanding: plane.lastTouchdown,
    rivalBeaten: game.rivalBeaten,
    thermalClimbMetres: game.thermalClimbMetres,
    debriefAt: game.time,
    reason,
  };
  const result = scoreSortie(game.sortie, run);
  if (reason === 'wrecked') {
    result.grade = 'D';
    result.stampsEarned = 1;
  }
  game.debriefRun = run;
  game.debriefResult = result;
  recordSortieResult(game.save, game.sortie.id, result.grade, result.total,
    run.elapsedSeconds, result.stampsEarned);
  game.screen = 'debrief';
  game.audio.stampThud();
  game.audio.fanfare(result.grade);
}

// ---------------------------------------------------------------------------
// Mission runner: rings, drops, photos, climbs, landings, the rival.
// ---------------------------------------------------------------------------
function stepMission(dt) {
  const plane = game.plane;
  const objective = currentObjective();
  game.elapsed += dt;
  if (plane.thermalLift > 2 && plane.throttle < 0.45) {
    game.thermalClimbMetres += Math.max(0, plane.y - game.lastAltitude);
  }
  game.lastAltitude = plane.y;
  // Parcels always simulate, whatever the objective.
  const wind = windVectorAt(game.weather, plane.x, plane.y, plane.z, game.time);
  for (const parcel of game.parcels) {
    if (parcel.landed) continue;
    stepParcel(parcel, game.spec, wind, dt);
    if (parcel.landed) onParcelLanded(parcel);
  }
  if (!objective) return;
  const distToObjective = objective.x !== undefined
    ? Math.hypot(plane.x - objective.x, plane.z - objective.z) : null;
  if (objective.kind === 'ring') {
    const dist3d = distance3D(plane, objective);
    if (dist3d < objective.radius * 0.98) {
      game.particles.ringSparks(objective);
      game.save.totalRingsThreaded += 1;
      storeSave(game.save);
      game.audio.ringChime(game.objectiveIndex);
      completeObjective(objective, ringAccuracy(dist3d, objective.radius), 'threaded');
    }
  } else if (objective.kind === 'reach') {
    if (distToObjective < objective.radius) {
      completeObjective(objective, 0.9, 'arrived');
    }
  } else if (objective.kind === 'photo') {
    if (distToObjective < objective.radius && plane.y < objective.ceiling) {
      game.audio.cameraShutter();
      showMessage('Survey frame captured', objective.label, 2.2);
      const quality = clamp(1.15 - plane.y / (objective.ceiling * 1.6), 0.45, 1);
      completeObjective(objective, quality, 'photographed');
    }
  } else if (objective.kind === 'climb') {
    if (plane.y >= objective.altitude) {
      showMessage(`${objective.altitude.toLocaleString('en-US')} m`, 'The volcano did the heavy lifting', 2.6);
      completeObjective(objective, 1, 'climbed');
    }
  } else if (objective.kind === 'follow') {
    const ghost = rivalGhostPose(game.sortie.rivalRoute, game.elapsed);
    const gap = distance3D(plane, ghost);
    if (gap < 620) game.followSecondsNear += dt;
    if (game.followSecondsNear >= objective.seconds * 0.55 || game.elapsed > objective.seconds + 45) {
      game.rivalBeaten = game.followSecondsNear >= objective.seconds * 0.55;
      showMessage(game.rivalBeaten ? 'You held her line' : 'The ghost pulls away',
        'Finish ring ahead', 2.6);
      completeObjective(objective, game.rivalBeaten ? 1 : 0.45, 'raced');
    }
  } else if (objective.kind === 'land') {
    const surface = surfaceAt(plane.x, plane.z, game.spec, ALL_STRIPS);
    if (plane.onGround && surface.kind === 'strip' &&
        surface.strip.islandId === objective.strip.islandId && plane.speed < 9) {
      const quality = plane.lastTouchdown ? plane.lastTouchdown.quality.score / 100 : 0.7;
      completeObjective(objective, quality, 'landed');
      // Medevac-style sorties continue after a mid-route landing: spool back up
      // is the pilot's job, the next objective is already on the banner.
      if (currentObjective()) showMessage('Patient aboard', 'Throttle up — gentle hands home', 3);
    }
  }
  if (game.finishTimer > 0) {
    game.finishTimer -= dt;
    if (game.finishTimer <= 0) finishSortie('complete');
  }
  if (plane.hull <= 0) finishSortie('wrecked');
  if (plane.fuel <= 0 && plane.onGround && plane.speed < 2 && game.sortie.objectives.length > 0) {
    finishSortie('out of fuel');
  }
}

function releaseParcel() {
  const plane = game.plane;
  if (plane.onGround) return;
  const parcel = {
    x: plane.x, y: plane.y - 2.4, z: plane.z,
    vx: Math.sin(plane.heading) * plane.speed * 0.92,
    vy: plane.verticalSpeed - 1,
    vz: -Math.cos(plane.heading) * plane.speed * 0.92,
    age: 0, swing: 0, landed: false,
  };
  game.parcels.push(parcel);
  game.audio.parcelRelease();
  showMessage('Parcel away', 'Watch the chute drift', 1.6);
}

function onParcelLanded(parcel) {
  const objective = currentObjective();
  game.particles.landingDust(parcel.x, parcel.y, parcel.z, 10);
  if (objective && objective.kind === 'drop') {
    const distance = Math.hypot(parcel.x - objective.x, parcel.z - objective.z);
    const accuracy = dropAccuracy(distance, objective.radius);
    game.audio.parcelLanded(accuracy);
    if (distance <= objective.radius * 1.7) {
      game.particles.parcelConfetti(parcel);
      game.save.totalParcelsDelivered += 1;
      storeSave(game.save);
      showMessage(distance <= 40 ? 'Right on the green!' : 'Delivered',
        `${Math.round(distance)} m from the flag`, 2.8);
      completeObjective(objective, Math.max(0.3, accuracy), 'dropped');
    } else {
      showMessage('Wide of the green', `${Math.round(distance)} m out — circle and drop again`, 3);
    }
  } else {
    game.audio.parcelLanded(0.4);
  }
}

// ---------------------------------------------------------------------------
// Flight events -> sound, particles, camera shake
// ---------------------------------------------------------------------------
function handleFlightEvents(events) {
  for (const event of events) {
    if (event.type === 'touchdown') {
      game.audio.touchdownThump(event.touchdown.sink);
      game.camera.addShake(clamp(event.touchdown.sink / 14, 0.08, 0.6));
      const surface = surfaceAt(game.plane.x, game.plane.z, game.spec, ALL_STRIPS);
      if (surface.kind === 'water' || surface.kind === 'sea') {
        game.particles.waterSpray(game.plane.x, 1, game.plane.z, event.touchdown.speed);
      } else {
        game.particles.landingDust(game.plane.x, game.plane.y - 1, game.plane.z, event.touchdown.speed);
      }
      if (game.sortie.objectives.length > 0) {
        showMessage(`Touchdown — ${event.touchdown.quality.label}`,
          event.touchdown.stripName || 'off-strip arrival', 2.4);
      }
    } else if (event.type === 'scrape' || event.type === 'splash') {
      game.audio.scrapeCrash();
      game.camera.addShake(0.55);
      if (event.type === 'scrape') game.particles.scrapeSparks(event);
      else game.particles.waterSpray(event.x, 1, event.z, 26);
    } else if (event.type === 'damage') {
      showMessage('Hull damage', event.cause, 1.8);
    } else if (event.type === 'liftoff') {
      showMessage('Airborne', '', 1.2);
    }
  }
}

// ---------------------------------------------------------------------------
// Camera: chase rig that lags the bank, cockpit at the pilot's eyes.
// ---------------------------------------------------------------------------
const chaseState = { heading: 0, pitch: 0, bank: 0, initialised: false };
function updateCamera(dt) {
  const plane = game.plane;
  if (!plane) return;
  if (game.cameraMode === 'cockpit') {
    const basisForward = {
      x: Math.sin(plane.heading) * Math.cos(plane.pitch),
      y: Math.sin(plane.pitch),
      z: -Math.cos(plane.heading) * Math.cos(plane.pitch),
    };
    game.camera.setPose({
      x: plane.x + basisForward.x * 1.4,
      y: plane.y + 1.55,
      z: plane.z + basisForward.z * 1.4,
    }, plane.heading, plane.pitch - 0.035, plane.bank);
    chaseState.initialised = false;
    return;
  }
  if (!chaseState.initialised) {
    chaseState.heading = plane.heading;
    chaseState.pitch = plane.pitch;
    chaseState.bank = plane.bank;
    chaseState.initialised = true;
  }
  const lag = 1 - Math.exp(-3.4 * dt);
  chaseState.heading += wrapAngle(plane.heading - chaseState.heading) * lag;
  chaseState.pitch = lerp(chaseState.pitch, plane.pitch, lag);
  chaseState.bank = lerp(chaseState.bank, plane.bank, lag);
  const distance = 21 + clamp(plane.speed - 50, 0, 40) * 0.08;
  const backX = -Math.sin(chaseState.heading) * Math.cos(chaseState.pitch * 0.55);
  const backZ = Math.cos(chaseState.heading) * Math.cos(chaseState.pitch * 0.55);
  game.camera.setPose({
    x: plane.x + backX * distance,
    y: plane.y + 5.6 - chaseState.pitch * 9,
    z: plane.z + backZ * distance,
  }, chaseState.heading, chaseState.pitch * 0.62 - 0.055, chaseState.bank * 0.52);
}

// Title backdrop: the post plane circles Port Saffron in the last light.
function stepTitleBackdrop(dt) {
  game.titleOrbitAngle += dt * 0.055;
  const radius = 2400;
  const x = Math.cos(game.titleOrbitAngle) * radius - 300;
  const z = Math.sin(game.titleOrbitAngle) * radius + 300;
  const heading = Math.atan2(-Math.sin(game.titleOrbitAngle), -Math.cos(game.titleOrbitAngle)) + Math.PI / 2;
  if (!game.plane) {
    game.plane = createAircraftState({ x, y: 520, z, heading }, game.spec, 80);
    game.weather = createWeather(FREE_FLIGHT);
    game.palette = paletteForLight('golden');
  }
  game.plane.x = x; game.plane.z = z;
  game.plane.y = 520 + Math.sin(game.time * 0.4) * 26;
  game.plane.heading = heading + Math.PI;
  game.plane.bank = -0.42;
  game.plane.pitch = 0.03;
  game.plane.speed = 56;
  game.plane.throttle = 0.66;
  game.cameraMode = 'chase';
  updateCamera(dt);
}

// ---------------------------------------------------------------------------
// Rendering one frame
// ---------------------------------------------------------------------------
function renderFrame() {
  const plane = game.plane;
  const palette = game.palette;
  const sunDir = drawSkyAndSun(ctx, WIDTH, HEIGHT, game.camera, palette, game.time,
    game.weather ? game.weather.lightningFlash : 0);
  const batch = new PolygonBatch(game.camera);
  const stormy = game.weather && game.weather.kind === 'storm';
  pushOcean(batch, game.camera, palette, sunDir, game.time, stormy);
  pushTerrain(batch, game.camera, palette, sunDir);
  pushProps(batch, game.props, game.camera, palette, sunDir, game.time);
  const objective = currentObjective();
  const activeStrip = objective && objective.kind === 'land' ? objective.strip : null;
  pushStrips(batch, game.camera, palette, sunDir, game.time, activeStrip, plane, game.spec.stripLightRange);
  pushThermalPillars(batch, game.camera, game.time, objective && objective.kind === 'climb');
  pushObjectiveRings(batch, game.objectives, game.objectiveIndex, palette, game.time);
  if (objective && objective.kind === 'drop') pushDropTarget(batch, objective, game.time);
  for (const parcel of game.parcels) pushParcel(batch, parcel, palette, sunDir);
  pushBirds(batch, game.birds, game.time, palette);
  pushClouds(batch, game.clouds, game.camera, palette, sunDir, stormy);
  if (game.sortie && game.sortie.rivalRoute && game.screen === 'flying') {
    const ghost = rivalGhostPose(game.sortie.rivalRoute, game.elapsed);
    pushAircraftModel(batch, { ...ghost, throttle: 0.85 }, game.spec, palette, sunDir, game.time, { ghost: true });
  }
  if (plane && game.cameraMode === 'chase') {
    pushAircraftModel(batch, plane, game.spec, palette, sunDir, game.time);
  }
  game.particles.pushToBatch(batch);
  batch.flush(ctx);
  if (stormy && game.weather.lightningBolt) {
    drawLightningBolt(ctx, WIDTH, HEIGHT, game.weather.lightningBolt, game.weather.lightningFlash);
  }
  if (stormy) {
    drawRain(ctx, WIDTH, HEIGHT, game.time, 1, plane ? plane.wind.x : 6);
  }
  if (plane && game.cameraMode === 'cockpit' && game.screen !== 'title') {
    drawCockpit(ctx, WIDTH, HEIGHT, plane, game.spec, palette, game.time);
  }
  if (game.screen === 'flying' || game.screen === 'paused') {
    drawObjectiveMarker(objective);
    drawDropPredictor(objective);
    drawFlightHud(ctx, WIDTH, HEIGHT, {
      plane, spec: game.spec, sortie: game.sortie, objective,
      objectiveIndex: game.objectiveIndex, objectivesTotal: game.objectives.length,
      elapsed: game.elapsed, cameraMode: game.cameraMode, time: game.time,
      weather: game.weather,
      objectiveBearing: objective && objective.x !== undefined
        ? bearingTo(plane.x, plane.z, objective.x, objective.z) : null,
      objectiveDistance: objective && objective.x !== undefined
        ? Math.hypot(plane.x - objective.x, plane.z - objective.z) : null,
      message: game.message, messageSub: game.messageSub, messageUntil: game.messageUntil,
    });
    drawMinimapChart(ctx, 22, 64, 186, plane, objective, { time: game.time, title: 'POST CHART' });
  }
}

function drawObjectiveMarker(objective) {
  if (!objective || objective.x === undefined || objective.kind === 'land') {
    if (objective && objective.kind === 'land') {
      // Strip marker still helps on final.
    } else return;
  }
  const target = { x: objective.x, y: (objective.y || 0) + 26, z: objective.z };
  const screen = game.camera.projectWorld(target);
  const plane = game.plane;
  const distance = Math.hypot(plane.x - objective.x, plane.z - objective.z);
  let point;
  if (screen && screen.x > 30 && screen.x < WIDTH - 30 && screen.y > 30 && screen.y < HEIGHT - 30) {
    point = screen;
  } else {
    // Edge-clamped direction diamond.
    const bearing = bearingTo(plane.x, plane.z, objective.x, objective.z);
    const delta = wrapAngle(bearing - game.camera.heading);
    point = clampScreenPoint({
      x: WIDTH / 2 + Math.sin(delta) * WIDTH * 0.46,
      y: HEIGHT / 2 - Math.cos(delta) * HEIGHT * 0.3 + 60,
    }, WIDTH, HEIGHT, 54);
  }
  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#ffd23c';
  ctx.strokeStyle = '#6e4a05';
  ctx.lineWidth = 1.6;
  const size = 11 + Math.sin(game.time * 4) * 1.6;
  ctx.fillRect(-size / 2, -size / 2, size, size);
  ctx.strokeRect(-size / 2, -size / 2, size, size);
  ctx.restore();
  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 13px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = 6;
  ctx.fillText(distance >= 1000 ? `${(distance / 1000).toFixed(1)} km` : `${Math.round(distance)} m`,
    point.x, point.y + 28);
  ctx.shadowBlur = 0;
}

function drawDropPredictor(objective) {
  if (!game.spec.dropPredictor || !objective || objective.kind !== 'drop') return;
  const wind = windVectorAt(game.weather, game.plane.x, game.plane.y, game.plane.z, game.time);
  const predicted = predictParcelLanding(game.plane, game.spec, wind);
  const screen = game.camera.projectWorld({ x: predicted.x, y: predicted.y + 4, z: predicted.z });
  if (!screen) return;
  ctx.save();
  ctx.strokeStyle = '#7fe08a';
  ctx.lineWidth = 3;
  ctx.shadowColor = '#7fe08a';
  ctx.shadowBlur = 10;
  const r = 15;
  ctx.beginPath();
  ctx.moveTo(screen.x - r, screen.y - r); ctx.lineTo(screen.x + r, screen.y + r);
  ctx.moveTo(screen.x + r, screen.y - r); ctx.lineTo(screen.x - r, screen.y + r);
  ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Input routing per screen
// ---------------------------------------------------------------------------
function handleMenuClick(regions) {
  const click = game.input.consumeClick();
  if (!click) return;
  for (const region of regions) {
    if (click.x >= region.x && click.x <= region.x + region.w &&
        click.y >= region.y && click.y <= region.y + region.h) {
      activateMenuAction(region);
      return;
    }
  }
}

function activateMenuAction(region) {
  game.audio.ensureStarted();
  game.audio.uiClick();
  if (region.action === 'sortie') {
    game.selectedSortieIndex = region.index;
    game.sortie = SORTIES[region.index];
    game.screen = 'briefing';
  } else if (region.action === 'free-flight') {
    game.sortie = FREE_FLIGHT;
    game.screen = 'briefing';
  } else if (region.action === 'hangar') {
    game.hangarReturn = game.screen === 'debrief' ? 'debrief' : 'title';
    game.hangarOffers = refitOffers(game.save.ownedRefits, game.save.stamps,
      game.save.completedSorties.length + 3);
    game.screen = 'hangar';
  } else if (region.action === 'refit') {
    const offer = game.hangarOffers[region.index];
    const outcome = buyRefit(game.save, offer);
    if (outcome.ok) {
      game.spec = specWithRefits(game.save.ownedRefits);
      game.audio.refitClank();
      game.hangarOffers = refitOffers(game.save.ownedRefits, game.save.stamps,
        game.save.completedSorties.length + 7);
    } else {
      game.audio.radioBlip();
    }
  } else if (region.action === 'takeoff') {
    startSortie(game.sortie);
  } else if (region.action === 'back') {
    game.screen = 'title';
    game.plane = null;
    chaseState.initialised = false;
  } else if (region.action === 'resume') {
    game.screen = 'flying';
  }
}

function handleKeyboard() {
  const input = game.input;
  if (input.wasPressed('KeyM')) {
    game.audio.setEnabled(!game.audio.enabled);
    game.save.settings.sound = game.audio.enabled;
    storeSave(game.save);
  }
  if (game.screen === 'title') {
    const numberKeys = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6',
      'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal'];
    numberKeys.forEach((code, index) => {
      if (input.wasPressed(code)) {
        game.selectedSortieIndex = index;
        game.sortie = SORTIES[index];
        game.screen = 'briefing';
        game.audio.ensureStarted();
      }
    });
    if (input.wasPressed('ArrowDown')) {
      game.selectedSortieIndex = Math.min(SORTIES.length - 1, game.selectedSortieIndex + 1);
    }
    if (input.wasPressed('ArrowUp')) {
      game.selectedSortieIndex = Math.max(0, game.selectedSortieIndex - 1);
    }
    if (input.wasPressed('Enter')) {
      game.sortie = SORTIES[game.selectedSortieIndex];
      game.screen = 'briefing';
      game.audio.ensureStarted();
    }
    if (input.wasPressed('KeyF')) { game.sortie = FREE_FLIGHT; game.screen = 'briefing'; }
    if (input.wasPressed('KeyH')) activateMenuAction({ action: 'hangar' });
  } else if (game.screen === 'briefing') {
    if (input.wasPressed('Enter') || input.wasPressed('Space')) {
      game.audio.ensureStarted();
      startSortie(game.sortie);
    }
    if (input.wasPressed('Escape')) { game.screen = 'title'; game.plane = null; }
  } else if (game.screen === 'flying') {
    if (input.wasPressed('KeyC')) {
      game.cameraMode = game.cameraMode === 'chase' ? 'cockpit' : 'chase';
      showMessage(game.cameraMode === 'cockpit' ? 'Cockpit view' : 'Chase view', '', 1.2);
    }
    if (input.wasPressed('KeyP') || input.wasPressed('Escape')) game.screen = 'paused';
    if (input.wasPressed('KeyR')) startSortie(game.sortie);
  } else if (game.screen === 'paused') {
    if (input.wasPressed('KeyP') || input.wasPressed('Escape')) game.screen = 'flying';
  } else if (game.screen === 'debrief') {
    if (input.wasPressed('Enter') || input.wasPressed('Escape')) {
      game.screen = 'title'; game.plane = null; chaseState.initialised = false;
    }
    if (input.wasPressed('KeyH')) activateMenuAction({ action: 'hangar' });
  } else if (game.screen === 'hangar') {
    if (input.wasPressed('Escape') || input.wasPressed('Enter')) {
      game.screen = game.hangarReturn === 'debrief' ? 'title' : 'title';
      game.plane = null;
    }
    ['Digit1', 'Digit2', 'Digit3'].forEach((code, index) => {
      if (input.wasPressed(code)) activateMenuAction({ action: 'refit', index });
    });
  }
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
let lastTimestamp = performance.now();
function frame(timestamp) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;
  if (game.shotFreeze) {
    // Staged screenshot moment: render the identical frame, simulate nothing.
    renderFrame();
    const mouse = { x: -99, y: -99 };
    if (game.screen === 'title') {
      drawTitleScreen(ctx, WIDTH, HEIGHT, game.save, game.spec,
        game.selectedSortieIndex, game.time, mouse);
    }
    return;
  }
  game.time += dt;
  handleKeyboard();
  if (game.input.anyGesture) game.audio.ensureStarted();

  if (game.screen === 'title' || game.screen === 'briefing' || game.screen === 'hangar') {
    if (!game.plane || game.screen === 'title') stepTitleBackdrop(dt);
    else updateCamera(dt);
    game.audio.maybePlayMenuNote(game.time, game.menuNoteAt);
    game.audio.updateFlightVoices(game.plane, false);
  } else if (game.screen === 'flying') {
    const flightInput = game.input.flightInput();
    if (flightInput.dropParcel) releaseParcel();
    const events = [];
    stepWeather(game.weather, dt, game.time);
    if (game.weather.lightningFlash > 0.92 && game.weather.kind === 'storm') {
      game.audio.thunder();
    }
    stepFlight(game.plane, game.spec, flightInput, game.weather, game.time, dt, events, ALL_STRIPS);
    handleFlightEvents(events);
    stepMission(dt);
    updateCamera(dt);
    game.audio.updateFlightVoices(game.plane, true);
    // Ambient emitters: volcano smoke, thermal motes, engine smoke trail.
    const vent = { x: -6800, y: terrainHeightAt(-6800, -5200) + 30, z: -5200 };
    if (Math.hypot(game.plane.x - vent.x, game.plane.z - vent.z) < 9000) {
      game.particles.volcanoSmoke(vent, game.plane.wind);
    }
    for (const column of THERMAL_COLUMNS) {
      if (Math.hypot(game.plane.x - column.x, game.plane.z - column.z) < 4200 &&
          Math.random() < 0.5) {
        game.particles.thermalMotes(column);
      }
    }
    if (game.plane.smokeRate > 0) game.particles.engineSmoke(game.plane, game.plane.smokeRate);
    if (game.plane.onGround && game.plane.speed > 16) {
      game.particles.landingDust(game.plane.x, game.plane.y - 1, game.plane.z, game.plane.speed * 0.4);
    }
  } else if (game.screen === 'paused' || game.screen === 'debrief') {
    updateCamera(dt);
    game.audio.updateFlightVoices(game.plane, false);
  }
  if (game.weather) {
    driftClouds(game.clouds, windVectorAt(game.weather, 0, 900, 0, game.time), dt);
  }
  game.particles.step(dt, game.plane ? game.plane.wind : { x: 0, z: 0 });
  game.camera.stepShake(dt);

  renderFrame();
  const mouse = { x: game.input.mouse.x, y: game.input.mouse.y };
  if (game.screen === 'title') {
    game.menuRegions = drawTitleScreen(ctx, WIDTH, HEIGHT, game.save, game.spec,
      game.selectedSortieIndex, game.time, mouse);
    handleMenuClick(game.menuRegions);
  } else if (game.screen === 'briefing') {
    game.menuRegions = drawBriefing(ctx, WIDTH, HEIGHT, game.sortie, game.save, game.spec, mouse);
    handleMenuClick(game.menuRegions);
  } else if (game.screen === 'hangar') {
    game.menuRegions = drawHangarRefits(ctx, WIDTH, HEIGHT, game.hangarOffers, game.save, game.spec, mouse);
    handleMenuClick(game.menuRegions);
  } else if (game.screen === 'debrief') {
    game.menuRegions = drawDebrief(ctx, WIDTH, HEIGHT, game.sortie, game.debriefResult,
      game.debriefRun, game.save, game.time, mouse);
    handleMenuClick(game.menuRegions);
  } else if (game.screen === 'paused') {
    game.menuRegions = drawPauseOverlay(ctx, WIDTH, HEIGHT, game.sortie, mouse);
    handleMenuClick(game.menuRegions);
  }
  game.input.endFrame();
}

// ---------------------------------------------------------------------------
// Deterministic screenshot staging (?shot=cover|cockpit|title|storm&seed=1).
// Each shot places the real game in a real moment: same physics, same renderer,
// no compositing. Used to capture screenshots/ from a headless browser.
// ---------------------------------------------------------------------------
function stageScreenshot(shot) {
  game.shotMode = shot;
  game.time = 42;
  if (shot === 'cover') {
    startSortie(SORTIES[0]); // Redletter Ring Run, golden hour
    game.objectiveIndex = 5;
    for (let i = 0; i < 5; i++) game.objectives[i].done = true;
    game.objectiveResults = [0.92, 0.85, 0.9, 0.88, 0.94].map((quality) => ({ kind: 'ring', quality }));
    // Bursting out of the canyon mouth toward ring 6, town and strip beyond,
    // sun low on the right shoulder.
    Object.assign(game.plane, {
      x: 6105, y: 322, z: -4040, heading: Math.PI - 0.12, pitch: 0.03,
      bank: -0.32, speed: 63, throttle: 0.82, throttleTarget: 0.82, fuel: 88,
    });
    game.plane.wind = windVectorAt(game.weather, game.plane.x, game.plane.y, game.plane.z, game.time);
    game.elapsed = 74;
    chaseState.initialised = false;
    updateCamera(1);
    showMessage('', '', 0);
    game.messageUntil = 0;
  } else if (shot === 'cockpit') {
    startSortie(SORTIES[4]); // Night Harbour Circuit, staged at dusk
    game.palette = paletteForLight('dusk');
    game.objectiveIndex = 4;
    for (let i = 0; i < 4; i++) game.objectives[i].done = true;
    game.objectiveResults = [0.9, 0.85, 0.95, 0.8].map((quality) => ({ kind: 'ring', quality }));
    const strip = stripForIsland('harbour');
    const backAlong = strip.length / 2 + 190;
    const fx = Math.sin(strip.heading), fz = -Math.cos(strip.heading);
    Object.assign(game.plane, {
      x: strip.x - fx * backAlong, y: strip.elevation + 31, z: strip.z - fz * backAlong,
      heading: strip.heading, pitch: -0.045, bank: 0.02, speed: 39,
      throttle: 0.34, throttleTarget: 0.34, fuel: 61, verticalSpeed: -2.1,
    });
    game.plane.wind = windVectorAt(game.weather, game.plane.x, game.plane.y, game.plane.z, game.time);
    game.cameraMode = 'cockpit';
    game.elapsed = 168;
    updateCamera(1);
    game.messageUntil = 0;
  } else if (shot === 'title') {
    // A progressed pilot's route board: grades, stamps and fitted refits.
    game.save = {
      ...game.save,
      stamps: 17,
      ownedRefits: ['engine-2', 'wing-2', 'radio-2'],
      bestGrades: {
        'canyon-rings': { grade: 'S', score: 940, seconds: 138 },
        'terrace-drop': { grade: 'A', score: 812, seconds: 226 },
        'atoll-short-strip': { grade: 'A', score: 798, seconds: 161 },
        'storm-lighthouse': { grade: 'B', score: 701, seconds: 251 },
        'night-harbour': { grade: 'S', score: 955, seconds: 187 },
        'volcano-thermal': { grade: 'A', score: 830, seconds: 219 },
      },
      completedSorties: ['canyon-rings', 'terrace-drop', 'atoll-short-strip',
        'storm-lighthouse', 'night-harbour', 'volcano-thermal'],
    };
    game.spec = specWithRefits(game.save.ownedRefits);
    game.selectedSortieIndex = 3;
    game.screen = 'title';
    game.plane = null;
    game.titleOrbitAngle = 2.35;
    stepTitleBackdrop(0.016);
  } else if (shot === 'storm') {
    startSortie(SORTIES[3]); // Storm Lantern Run
    game.objectiveIndex = 1;
    game.objectives[0].done = true;
    game.objectiveResults = [{ kind: 'reach', quality: 0.9 }];
    game.time = 40.2; // lighthouse beam sweeping toward the plane
    Object.assign(game.plane, {
      x: 2540, y: 392, z: -10130, heading: -0.18, pitch: 0.02,
      bank: 0.3, speed: 57, throttle: 0.88, throttleTarget: 0.88, fuel: 72,
    });
    game.plane.wind = windVectorAt(game.weather, game.plane.x, game.plane.y, game.plane.z, game.time);
    game.parcels = [{
      x: 2405, y: 318, z: -10330, vx: -6, vy: -9, vz: -14,
      age: 2.4, swing: 0.4, landed: false,
    }];
    game.weather.lightningFlash = 0.8;
    game.weather.lightningBolt = makeLightningBolt(makeRng(1234));
    game.elapsed = 141;
    chaseState.initialised = false;
    updateCamera(1);
    game.messageUntil = 0;
  }
  // Freeze the staged moment: render identical frames for the capture.
  game.shotFreeze = true;
}

const params = new URLSearchParams(window.location.search);
const shotParam = params.get('shot');
if (shotParam) stageScreenshot(shotParam);
requestAnimationFrame(frame);

// Exposed for smoke tests and curious pilots in the console.
window.GOLDEN_HOUR_POST = { game, SORTIES, startSortie };
