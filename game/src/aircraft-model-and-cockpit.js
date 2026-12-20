// aircraft-model-and-cockpit.js — the post plane “Saffron” as a polygon model,
// and the lit cockpit you fly her from. The model is built from named parts
// (fuselage, parasol wing, tail feathers, floats, parcel pod, prop disc) so the
// chase camera shows a built aircraft, not a triangle with ambitions. The
// cockpit is drawn in screen space: glareshield, six-pack gauges with live
// needles, throttle quadrant, compass ball and warning lamps.

import { clamp, lerp, orientationBasis, cssColor, hexColor, mixColor } from './math-and-rng.js';
import { polygonNormal } from './software-3d-renderer.js';
import { shadeBySun, applyFog } from './weather-thermals-and-light.js';

export const AIRCRAFT_PAINT = {
  cream: hexColor('#f6e7c8'),
  saffron: hexColor('#e8871e'),
  deepOrange: hexColor('#c25e10'),
  teal: hexColor('#17616b'),
  darkMetal: hexColor('#33383f'),
  canopyGlass: hexColor('#9fd4e8'),
  tyre: hexColor('#1c1e22'),
  parcelBrown: hexColor('#a9743f'),
  rivalViolet: hexColor('#8d7fd6'),
};

// Local space: x right, y up, z backward (nose at negative z), metres. The
// transform below rotates local points by the plane's heading/pitch/bank basis.
function localToWorld(pose, basis, p) {
  return {
    x: pose.x + basis.right.x * p[0] + basis.up.x * p[1] - basis.forward.x * p[2],
    y: pose.y + basis.right.y * p[0] + basis.up.y * p[1] - basis.forward.y * p[2],
    z: pose.z + basis.right.z * p[0] + basis.up.z * p[1] - basis.forward.z * p[2],
  };
}

function pushPart(batch, pose, basis, localPoints, color, palette, sunDir, options = {}) {
  const world = localPoints.map((p) => localToWorld(pose, basis, p));
  const normal = polygonNormal(world);
  let shaded = shadeBySun(color, palette, normal, sunDir);
  const distance = Math.hypot(pose.x - batch.camera.position.x, pose.z - batch.camera.position.z);
  shaded = applyFog(shaded, palette, distance * 0.35);
  batch.push(world, shaded, options);
}

// Fuselage as a tapered octagonal tube: rings of cross-sections from spinner to
// tail post. Each quad is shaded by its own normal, which is what gives the
// cream-and-saffron body its roundness in flat facets.
function fuselageSections() {
  return [
    { z: -4.6, r: 0.34, y: 0.05 },  // spinner backplate
    { z: -4.1, r: 0.78, y: 0.05 },  // cowling
    { z: -2.9, r: 0.92, y: 0.12 },  // engine bay
    { z: -1.2, r: 0.98, y: 0.22 },  // cockpit tub
    { z: 0.6, r: 0.88, y: 0.26 },   // parcel bay
    { z: 2.4, r: 0.62, y: 0.34 },   // rear fuselage
    { z: 4.0, r: 0.36, y: 0.46 },   // tail cone
    { z: 5.0, r: 0.14, y: 0.55 },   // tail post
  ];
}

export function pushAircraftModel(batch, pose, spec, palette, sunDir, time, options = {}) {
  const basis = orientationBasis(pose.heading, pose.pitch || 0, pose.bank || 0);
  const paint = options.ghost
    ? { ...AIRCRAFT_PAINT, cream: AIRCRAFT_PAINT.rivalViolet, saffron: hexColor('#5d4fa8'), teal: hexColor('#3c3480') }
    : AIRCRAFT_PAINT;
  const alpha = options.ghost ? 0.55 : 1;
  const sections = fuselageSections();
  const sides = 10;
  for (let s = 0; s < sections.length - 1; s++) {
    const a = sections[s], b = sections[s + 1];
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2;
      const quad = [
        [Math.cos(a0) * a.r, a.y + Math.sin(a0) * a.r * 0.92, a.z],
        [Math.cos(a1) * a.r, a.y + Math.sin(a1) * a.r * 0.92, a.z],
        [Math.cos(a1) * b.r, b.y + Math.sin(a1) * b.r * 0.92, b.z],
        [Math.cos(a0) * b.r, b.y + Math.sin(a0) * b.r * 0.92, b.z],
      ];
      // Saffron cheatline along the flanks, cream above, teal belly.
      const midSin = Math.sin((a0 + a1) / 2);
      const color = midSin > 0.45 ? paint.cream : midSin > -0.25 ? paint.saffron : paint.teal;
      pushPart(batch, pose, basis, quad, s === 0 ? paint.darkMetal : color, palette, sunDir, { alpha });
    }
  }
  // Parasol wing: two tapered panels with saffron tips and a cream centre
  // section, held above the cockpit on cabane struts.
  const wingY = 1.55, wingZ = -0.9, halfSpan = 7.6, rootChord = 2.5, tipChord = 1.5;
  for (const side of [-1, 1]) {
    const rootX = side * 0.7, tipX = side * halfSpan;
    const panel = [
      [rootX, wingY, wingZ - rootChord / 2],
      [tipX, wingY + 0.55, wingZ - tipChord / 2 + 0.3],
      [tipX, wingY + 0.55, wingZ + tipChord / 2 + 0.3],
      [rootX, wingY, wingZ + rootChord / 2],
    ];
    pushPart(batch, pose, basis, panel, paint.cream, palette, sunDir, { alpha });
    const tipPanel = [
      [side * (halfSpan - 1.9), wingY + 0.42, wingZ - 0.72],
      [tipX, wingY + 0.55, wingZ - tipChord / 2 + 0.3],
      [tipX, wingY + 0.55, wingZ + tipChord / 2 + 0.3],
      [side * (halfSpan - 1.9), wingY + 0.42, wingZ + 1.05],
    ];
    pushPart(batch, pose, basis, tipPanel, paint.saffron, palette, sunDir, { alpha, layer: 0 });
    // Aileron hinge line as a thin dark quad.
    const aileron = [
      [side * 3.4, wingY + 0.24, wingZ + 0.86],
      [side * 7.2, wingY + 0.52, wingZ + 0.98],
      [side * 7.2, wingY + 0.5, wingZ + 1.06],
      [side * 3.4, wingY + 0.22, wingZ + 0.95],
    ];
    pushPart(batch, pose, basis, aileron, paint.deepOrange, palette, sunDir, { alpha });
    // Cabane + wing struts.
    for (const strutZ of [-1.7, -0.1]) {
      const strut = [
        [side * 0.55, 0.75, strutZ], [side * 0.75, 0.75, strutZ],
        [side * 3.1, wingY + 0.18, strutZ + 0.25], [side * 2.9, wingY + 0.18, strutZ + 0.25],
      ];
      pushPart(batch, pose, basis, strut, paint.darkMetal, palette, sunDir, { alpha });
    }
  }
  // Tail feathers: fin with saffron flash, rudder, stabiliser with elevator.
  const fin = [[0, 0.55, 3.6], [0, 2.35, 4.55], [0, 2.5, 5.15], [0, 0.6, 5.15]];
  pushPart(batch, pose, basis, fin, paint.saffron, palette, sunDir, { alpha });
  const finFlash = [[0.02, 1.5, 4.35], [0.02, 2.3, 4.7], [0.02, 2.42, 5.1], [0.02, 1.55, 5.1]];
  pushPart(batch, pose, basis, finFlash, paint.cream, palette, sunDir, { alpha });
  for (const side of [-1, 1]) {
    const stab = [
      [side * 0.25, 0.72, 4.05], [side * 3.1, 0.92, 4.45],
      [side * 3.1, 0.92, 5.25], [side * 0.25, 0.72, 5.3],
    ];
    pushPart(batch, pose, basis, stab, paint.cream, palette, sunDir, { alpha });
  }
  // Canopy: faceted glasshouse with a cream frame spine.
  const canopy = [
    [-0.62, 0.95, -2.15], [0.62, 0.95, -2.15], [0.55, 1.52, -1.15], [-0.55, 1.52, -1.15],
  ];
  pushPart(batch, pose, basis, canopy, paint.canopyGlass, palette, sunDir, { alpha: alpha * 0.82 });
  const canopyRear = [
    [-0.55, 1.52, -1.15], [0.55, 1.52, -1.15], [0.6, 1.05, 0.25], [-0.6, 1.05, 0.25],
  ];
  pushPart(batch, pose, basis, canopyRear, paint.canopyGlass, palette, sunDir, { alpha: alpha * 0.82 });
  for (const side of [-1, 1]) {
    const sideGlass = [
      [side * 0.62, 0.95, -2.15], [side * 0.55, 1.52, -1.15],
      [side * 0.6, 1.05, 0.25], [side * 0.78, 0.7, 0.1],
    ];
    pushPart(batch, pose, basis, sideGlass, mixColor(paint.canopyGlass, paint.teal, 0.35), palette, sunDir, { alpha: alpha * 0.85 });
  }
  // Parcel pod under the belly with the mail sack visible — the whole point.
  const pod = [
    [-0.55, -1.15, -0.4], [0.55, -1.15, -0.4], [0.55, -1.15, 1.5], [-0.55, -1.15, 1.5],
  ];
  pushPart(batch, pose, basis, pod, paint.parcelBrown, palette, sunDir, { alpha });
  for (const side of [-1, 1]) {
    const podSide = [
      [side * 0.55, -0.72, -0.4], [side * 0.55, -1.15, -0.4],
      [side * 0.55, -1.15, 1.5], [side * 0.55, -0.72, 1.5],
    ];
    pushPart(batch, pose, basis, podSide, paint.parcelBrown, palette, sunDir, { alpha });
  }
  // Landing gear: spatted legs and wheels, or floats when refitted.
  if (spec && spec.floats) {
    for (const side of [-1, 1]) {
      const floatTop = [
        [side * 1.25 - 0.32, -2.05, -2.6], [side * 1.25 + 0.32, -2.05, -2.6],
        [side * 1.25 + 0.32, -2.05, 2.2], [side * 1.25 - 0.32, -2.05, 2.2],
      ];
      pushPart(batch, pose, basis, floatTop, paint.teal, palette, sunDir, { alpha });
      const floatSide = [
        [side * 1.57, -2.05, -2.6], [side * 1.57, -2.6, -1.6],
        [side * 1.57, -2.6, 2.2], [side * 1.57, -2.05, 2.2],
      ];
      pushPart(batch, pose, basis, floatSide, paint.saffron, palette, sunDir, { alpha });
      const leg = [
        [side * 0.5, -0.7, -0.9], [side * 0.7, -0.7, -0.9],
        [side * 1.35, -2.05, -0.7], [side * 1.15, -2.05, -0.7],
      ];
      pushPart(batch, pose, basis, leg, paint.darkMetal, palette, sunDir, { alpha });
    }
  } else {
    for (const side of [-1, 1]) {
      const leg = [
        [side * 0.55, -0.7, -1.5], [side * 0.8, -0.7, -1.5],
        [side * 1.35, -2.0, -1.15], [side * 1.1, -2.0, -1.15],
      ];
      pushPart(batch, pose, basis, leg, paint.darkMetal, palette, sunDir, { alpha });
      const spat = [
        [side * 1.28, -1.55, -1.95], [side * 1.28, -1.55, -0.35],
        [side * 1.28, -2.45, -0.55], [side * 1.28, -2.45, -1.75],
      ];
      pushPart(batch, pose, basis, spat, paint.saffron, palette, sunDir, { alpha });
    }
  }
  // Propeller: blurred disc plus two blades whose angle follows the throttle,
  // so a screenshot still reads "engine running".
  const propAngle = time * (14 + (pose.throttle || 0.6) * 46);
  const discPoints = [];
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    discPoints.push([Math.cos(a) * 2.05, 0.08 + Math.sin(a) * 2.05, -4.72]);
  }
  pushPart(batch, pose, basis, discPoints, hexColor('#2a2d33'), palette, sunDir, { alpha: alpha * 0.16 });
  for (const flip of [0, Math.PI]) {
    const a = propAngle + flip;
    const blade = [
      [Math.cos(a) * 0.25, 0.08 + Math.sin(a) * 0.25, -4.78],
      [Math.cos(a + 0.16) * 2.0, 0.08 + Math.sin(a + 0.16) * 2.0, -4.78],
      [Math.cos(a - 0.1) * 2.0, 0.08 + Math.sin(a - 0.1) * 2.0, -4.78],
    ];
    pushPart(batch, pose, basis, blade, paint.darkMetal, palette, sunDir, { alpha: alpha * 0.85 });
  }
  const spinner = [[-0.3, -0.22, -4.65], [0.3, -0.22, -4.65], [0, 0.08, -5.35]];
  pushPart(batch, pose, basis, spinner, paint.saffron, palette, sunDir, { alpha });
  // Navigation lights: red port, green starboard, white tail — they matter at dusk.
  const navLights = [
    { p: [-7.6, 2.1, -0.6], c: hexColor('#ff4444') },
    { p: [7.6, 2.1, -0.6], c: hexColor('#44ff88') },
    { p: [0, 0.7, 5.2], c: hexColor('#ffffff') },
  ];
  for (const light of navLights) {
    const world = localToWorld(pose, basis, light.p);
    batch.pushSprite(world, 0.2, (ctx, screen, radius) => {
      ctx.save();
      ctx.shadowColor = cssColor(light.c);
      ctx.shadowBlur = 12;
      ctx.fillStyle = cssColor(light.c, 0.95);
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, Math.min(6, Math.max(2, radius)), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }, 2);
  }
}

// ---------------------------------------------------------------------------
// Cockpit: screen-space dashboard. Drawn after the 3D scene in cockpit view.
// Gauges are live: airspeed, altimeter, attitude, heading, vertical speed and
// fuel, plus throttle quadrant, warning lamps and the parcel-release handle.
// ---------------------------------------------------------------------------
export function drawCockpit(ctx, width, height, plane, spec, palette, time) {
  const dashTop = height * 0.635;
  const night = palette.windowGlow;
  // Glareshield and panel body.
  const panelGrad = ctx.createLinearGradient(0, dashTop, 0, height);
  panelGrad.addColorStop(0, cssColor(mixColor(hexColor('#2c2f36'), hexColor('#14161c'), night * 0.5)));
  panelGrad.addColorStop(1, '#0b0c10');
  ctx.fillStyle = panelGrad;
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(0, dashTop + 46);
  ctx.quadraticCurveTo(width * 0.5, dashTop - 58, width, dashTop + 46);
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,110,0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Windscreen pillars and centre post — the frame the world is seen through.
  ctx.fillStyle = 'rgba(16,17,22,0.92)';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    const x0 = side < 0 ? 0 : width;
    ctx.moveTo(x0, 0);
    ctx.lineTo(x0 + side * -118, 0);
    ctx.lineTo(width / 2 + side * (width * 0.34), dashTop + 30);
    ctx.lineTo(x0, dashTop + 90);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillRect(width / 2 - 5, 0, 10, dashTop - 40);
  // Rivet line along the glareshield.
  ctx.fillStyle = 'rgba(255,214,150,0.5)';
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const x = lerp(30, width - 30, t);
    const y = dashTop + 34 - Math.sin(t * Math.PI) * 62;
    ctx.beginPath(); ctx.arc(x, y, 2.4, 0, Math.PI * 2); ctx.fill();
  }
  const gaugeY = dashTop + 118;
  const gaugeR = 57;
  drawGauge(ctx, width * 0.5 - 330, gaugeY, gaugeR, 'AIRSPEED', 'kt',
    clamp(plane.speed * 1.94 / 200, 0, 1), Math.round(plane.speed * 1.94), night,
    [[0.12, '#ff5544'], [0.3, '#ffcc55'], [0.75, '#7fe08a']]);
  drawAltimeter(ctx, width * 0.5 - 165, gaugeY, gaugeR, plane.y * 3.281, night);
  drawAttitudeIndicator(ctx, width * 0.5, gaugeY, gaugeR + 6, plane.pitch, plane.bank, night);
  drawHeadingIndicator(ctx, width * 0.5 + 165, gaugeY, gaugeR, plane.heading, night);
  drawGauge(ctx, width * 0.5 + 330, gaugeY, gaugeR, 'VERT SPEED', 'x100 fpm',
    clamp(0.5 + plane.verticalSpeed * 1.97 / 20, 0, 1), Math.round(plane.verticalSpeed * 1.97), night,
    [[0.5, '#8fd8ff']]);
  // Fuel and hull as lit bar gauges under the six-pack.
  drawBarGauge(ctx, width * 0.5 - 330, gaugeY + 92, 220, 'FUEL', plane.fuel / spec.fuelCapacity,
    plane.fuel < 18 ? '#ff5544' : '#ffb84d', `${Math.round(plane.fuel)}`);
  drawBarGauge(ctx, width * 0.5 + 110, gaugeY + 92, 220, 'HULL', plane.hull / spec.hullStrength,
    plane.hull < 35 ? '#ff5544' : '#7fe08a', `${Math.round(plane.hull)}`);
  // Throttle quadrant on the left, parcel handle on the right.
  drawThrottleQuadrant(ctx, 92, gaugeY + 30, plane.throttle);
  drawParcelHandle(ctx, width - 92, gaugeY + 30, time);
  // Warning lamps: stall, low fuel, thermal lift.
  drawWarningLamp(ctx, width * 0.5 - 175, dashTop + 30, 'STALL', plane.stallWarning || plane.stalled, '#ff4438', time);
  drawWarningLamp(ctx, width * 0.5, dashTop + 34, 'FUEL', plane.fuel < 18, '#ffb84d', time);
  drawWarningLamp(ctx, width * 0.5 + 175, dashTop + 30, 'LIFT', plane.thermalLift > 2.2, '#7fe08a', time);
  // Compass ball on top of the glareshield.
  drawCompassBall(ctx, width * 0.5, dashTop - 34, plane.heading);
}

function gaugeFace(ctx, x, y, r, label, sublabel, night) {
  ctx.save();
  const grad = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.15, x, y, r);
  grad.addColorStop(0, night > 0.6 ? '#232733' : '#2e333f');
  grad.addColorStop(1, '#101218');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,140,0.75)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.8)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(x, y, r - 4, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#f4e3c2';
  ctx.font = 'bold 11px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x, y + r * 0.52);
  ctx.font = '10px Georgia, serif';
  ctx.fillStyle = 'rgba(244,227,194,0.65)';
  ctx.fillText(sublabel, x, y + r * 0.72);
  ctx.restore();
}

function drawGauge(ctx, x, y, r, label, sublabel, fraction, readout, night, arcs) {
  gaugeFace(ctx, x, y, r, label, sublabel, night);
  const start = Math.PI * 0.75, sweep = Math.PI * 1.5;
  for (const [at, color] of arcs) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(x, y, r - 11, start + sweep * Math.max(0, at - 0.09), start + sweep * Math.min(1, at + 0.09));
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(244,227,194,0.85)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 10; i++) {
    const a = start + (i / 10) * sweep;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * (r - 16), y + Math.sin(a) * (r - 16));
    ctx.lineTo(x + Math.cos(a) * (r - 8), y + Math.sin(a) * (r - 8));
    ctx.stroke();
  }
  const needle = start + clamp(fraction, 0, 1) * sweep;
  ctx.strokeStyle = '#ffd98a';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - Math.cos(needle) * 12, y - Math.sin(needle) * 12);
  ctx.lineTo(x + Math.cos(needle) * (r - 18), y + Math.sin(needle) * (r - 18));
  ctx.stroke();
  ctx.fillStyle = '#f4e3c2';
  ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
  ctx.font = 'bold 19px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(readout), x, y - r * 0.34);
}

function drawAltimeter(ctx, x, y, r, feet, night) {
  gaugeFace(ctx, x, y, r, 'ALTITUDE', 'feet', night);
  const hundreds = (feet % 1000) / 1000;
  const thousands = (feet % 10000) / 10000;
  const needle = (fraction, length, width, color) => {
    const a = -Math.PI / 2 + fraction * Math.PI * 2;
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * length, y + Math.sin(a) * length); ctx.stroke();
  };
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
    ctx.fillStyle = '#f4e3c2';
    ctx.font = 'bold 15px Georgia, serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(i), x + Math.cos(a) * (r - 17), y + Math.sin(a) * (r - 17));
  }
  ctx.textBaseline = 'alphabetic';
  needle(thousands, r - 30, 6, '#ffb84d');
  needle(hundreds, r - 14, 3.5, '#ffd98a');
  ctx.fillStyle = '#f4e3c2';
  ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
  ctx.font = 'bold 14px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${Math.round(feet).toLocaleString('en-US')} ft`, x, y + r * 0.2);
}

function drawAttitudeIndicator(ctx, x, y, r, pitch, bank, night) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-bank);
  const horizonShift = clamp(pitch, -0.7, 0.7) * r * 1.15;
  const sky = ctx.createLinearGradient(0, -r, 0, r);
  sky.addColorStop(0, '#3d6ea8'); sky.addColorStop(0.5, '#7db8dd');
  ctx.fillStyle = sky;
  ctx.fillRect(-r * 1.6, -r * 1.6, r * 3.2, r * 1.6 + horizonShift);
  ctx.fillStyle = '#7a5230';
  ctx.fillRect(-r * 1.6, horizonShift, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, horizonShift); ctx.lineTo(r * 1.6, horizonShift); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2;
  for (const step of [-20, -10, 10, 20]) {
    const yy = horizonShift - step * r / 42;
    const w = step % 20 === 0 ? r * 0.42 : r * 0.26;
    ctx.beginPath(); ctx.moveTo(-w, yy); ctx.lineTo(w, yy); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,205,140,0.85)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = '#ffd23c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - r * 0.62, y); ctx.lineTo(x - r * 0.2, y); ctx.lineTo(x - r * 0.2, y + 8);
  ctx.moveTo(x + r * 0.62, y); ctx.lineTo(x + r * 0.2, y); ctx.lineTo(x + r * 0.2, y + 8);
  ctx.stroke();
  ctx.fillStyle = '#ffd23c';
  ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f4e3c2';
  ctx.font = 'bold 11px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('ATTITUDE', x, y + r * 0.78);
  void night;
}

function drawHeadingIndicator(ctx, x, y, r, heading, night) {
  gaugeFace(ctx, x, y, r, 'HEADING', 'degrees', night);
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r - 6, 0, Math.PI * 2); ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-heading);
  const points = [['N', 0]];
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    ctx.strokeStyle = 'rgba(244,227,194,0.8)';
    ctx.lineWidth = i % 9 === 0 ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(Math.sin(a) * (r - 22), -Math.cos(a) * (r - 22));
    ctx.lineTo(Math.sin(a) * (r - 12), -Math.cos(a) * (r - 12));
    ctx.stroke();
  }
  ctx.font = 'bold 17px Georgia, serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const [letter, a] of points) {
    ctx.fillStyle = letter === 'N' ? '#ff8a5c' : '#f4e3c2';
    ctx.fillText(letter, Math.sin(a) * (r - 34), -Math.cos(a) * (r - 34));
  }
  ctx.restore();
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffd23c';
  ctx.beginPath();
  ctx.moveTo(x - 8, y - r + 2); ctx.lineTo(x + 8, y - r + 2); ctx.lineTo(x, y - r + 15);
  ctx.closePath(); ctx.fill();
  let degrees = Math.round(heading * 180 / Math.PI) % 360;
  if (degrees < 0) degrees += 360;
  ctx.fillStyle = '#f4e3c2';
  ctx.font = 'bold 17px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText(`${String(degrees).padStart(3, '0')}°`, x, y + 6);
}

function drawBarGauge(ctx, x, y, w, label, fraction, color, readout) {
  ctx.fillStyle = 'rgba(10,11,16,0.85)';
  ctx.fillRect(x, y, w, 26);
  ctx.strokeStyle = 'rgba(255,205,140,0.6)'; ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, w, 26);
  ctx.fillStyle = color;
  ctx.fillRect(x + 3, y + 3, (w - 6) * clamp(fraction, 0, 1), 20);
  ctx.fillStyle = '#f4e3c2';
  ctx.font = 'bold 13px Georgia, serif'; ctx.textAlign = 'left';
  ctx.fillText(`${label}  ${readout}`, x + 10, y + 18);
}

function drawThrottleQuadrant(ctx, x, y, throttle) {
  ctx.fillStyle = 'rgba(10,11,16,0.9)';
  ctx.fillRect(x - 34, y - 86, 68, 172);
  ctx.strokeStyle = 'rgba(255,205,140,0.6)'; ctx.lineWidth = 1.5;
  ctx.strokeRect(x - 34, y - 86, 68, 172);
  ctx.fillStyle = '#f4e3c2';
  ctx.font = 'bold 11px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('THROTTLE', x, y - 96);
  const leverY = lerp(y + 66, y - 66, throttle);
  ctx.strokeStyle = '#8a8f9a'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(x, y + 72); ctx.lineTo(x, leverY); ctx.stroke();
  ctx.fillStyle = '#c25e10';
  ctx.beginPath(); ctx.arc(x, leverY, 17, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 13px Georgia, serif';
  ctx.fillText(`${Math.round(throttle * 100)}%`, x, y + 104);
}

function drawParcelHandle(ctx, x, y, time) {
  ctx.fillStyle = 'rgba(10,11,16,0.9)';
  ctx.fillRect(x - 44, y - 86, 88, 172);
  ctx.strokeStyle = 'rgba(255,205,140,0.6)'; ctx.lineWidth = 1.5;
  ctx.strokeRect(x - 44, y - 86, 88, 172);
  ctx.fillStyle = '#f4e3c2';
  ctx.font = 'bold 11px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('PARCEL', x, y - 96);
  const sway = Math.sin(time * 1.7) * 4;
  ctx.strokeStyle = '#c9b18a'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(x, y - 70); ctx.lineTo(x + sway, y - 18); ctx.stroke();
  ctx.fillStyle = '#a9743f';
  ctx.fillRect(x + sway - 24, y - 18, 48, 38);
  ctx.strokeStyle = '#6e4a26'; ctx.lineWidth = 2;
  ctx.strokeRect(x + sway - 24, y - 18, 48, 38);
  ctx.beginPath();
  ctx.moveTo(x + sway - 24, y + 1); ctx.lineTo(x + sway + 24, y + 1);
  ctx.moveTo(x + sway, y - 18); ctx.lineTo(x + sway, y + 20);
  ctx.stroke();
  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 12px Georgia, serif';
  ctx.fillText('SPACE', x, y + 52);
  ctx.fillStyle = 'rgba(244,227,194,0.7)';
  ctx.font = '11px Georgia, serif';
  ctx.fillText('to drop', x, y + 70);
}

function drawWarningLamp(ctx, x, y, label, lit, color, time) {
  const flash = lit && (label !== 'LIFT' ? Math.sin(time * 9) > -0.2 : true);
  ctx.save();
  if (flash) { ctx.shadowColor = color; ctx.shadowBlur = 18; }
  ctx.fillStyle = flash ? color : 'rgba(40,42,50,0.9)';
  const w = 92, h = 30;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h / 2, w, h, 7);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,205,140,0.55)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, 7); ctx.stroke();
  ctx.fillStyle = flash ? '#1a1206' : 'rgba(244,227,194,0.45)';
  ctx.font = 'bold 14px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y + 1);
  ctx.textBaseline = 'alphabetic';
}

function drawCompassBall(ctx, x, y, heading) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, 30, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = '#10131c';
  ctx.fillRect(x - 30, y - 30, 60, 60);
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  ctx.font = 'bold 15px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  // Only the nearest compass point shows, centred — a real compass ball
  // presents one card face to the pilot at a time.
  let nearest = 0, nearestDelta = Infinity;
  for (let i = 0; i < 8; i++) {
    let delta = Math.abs(((i * Math.PI / 4 - heading) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
    if (delta < nearestDelta) { nearestDelta = delta; nearest = i; }
  }
  ctx.fillStyle = points[nearest] === 'N' ? '#ff8a5c' : 'rgba(244,227,194,0.95)';
  ctx.fillText(points[nearest], x, y);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4 - heading;
    const px = x + Math.sin(a) * 24;
    if (Math.cos(a) < 0.25) continue;
    ctx.fillStyle = 'rgba(255,217,138,0.8)';
    ctx.fillRect(px - 1, y + 13, 2, 6);
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,205,140,0.8)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(x, y, 30, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#ffd23c';
  ctx.beginPath();
  ctx.moveTo(x - 6, y - 36); ctx.lineTo(x + 6, y - 36); ctx.lineTo(x, y - 26);
  ctx.closePath(); ctx.fill();
  ctx.textBaseline = 'alphabetic';
}
