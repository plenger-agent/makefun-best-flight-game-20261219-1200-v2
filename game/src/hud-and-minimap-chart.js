// hud-and-minimap-chart.js — the pilot's overlay in chase view, and the chart.
// Speed and altitude tapes flank the centre, a heading ribbon runs along the
// top, attitude and vertical speed sit in the corners, fuel/hull/throttle bars
// anchor the bottom, and the minimap chart shows all nine islands with the
// objective pinned. Everything is amber-on-smoke so it reads at a glance when
// shrunk — which is how the route board (and any screenshot) is judged.

import { clamp, lerp, cssColor, hexColor, headingDegrees, compassPoint, formatClock, formatDistance, TAU } from './math-and-rng.js';
import { ISLANDS, THERMAL_COLUMNS } from './archipelago-world-data.js';

const AMBER = '#ffd98a';
const CREAM = '#f4e3c2';
const PANEL = 'rgba(14,16,26,0.62)';
const PANEL_EDGE = 'rgba(255,190,110,0.45)';

export function hudPanel(ctx, x, y, w, h, radius = 10) {
  ctx.save();
  ctx.fillStyle = PANEL;
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawFlightHud(ctx, width, height, state) {
  const { plane, spec, sortie, objective, objectiveIndex, elapsed, cameraMode } = state;
  drawHeadingRibbon(ctx, width, plane.heading, state.objectiveBearing);
  if (cameraMode === 'chase') {
    drawSpeedTape(ctx, 26, height * 0.3, 92, height * 0.4, plane.speed * 1.94, plane.stallWarning);
    drawAltitudeTape(ctx, width - 118, height * 0.3, 92, height * 0.4, plane.y * 3.281, plane.verticalSpeed);
    drawMiniAttitude(ctx, 74, height - 92, 52, plane.pitch, plane.bank);
    drawVerticalSpeedDial(ctx, width - 74, height - 92, 52, plane.verticalSpeed);
  }
  drawBottomBars(ctx, width, height, plane, spec, cameraMode);
  drawObjectiveBanner(ctx, width, sortie, objective, objectiveIndex, elapsed, state);
  drawWindAndThermalReadout(ctx, width, height, plane, state);
  if (plane.stallWarning || plane.stalled) drawStallWarning(ctx, width, height, state.time);
  if (state.message && state.time < state.messageUntil) {
    drawCentreMessage(ctx, width, height, state.message, state.messageSub);
  }
  if (cameraMode === 'chase') {
    ctx.fillStyle = 'rgba(244,227,194,0.85)';
    ctx.font = 'bold 15px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('GOLDEN HOUR POST', 24, height - 22);
  }
}

function drawHeadingRibbon(ctx, width, heading, objectiveBearing) {
  const w = 460, x = width / 2 - w / 2, y = 16, h = 40;
  hudPanel(ctx, x, y, w, h, 9);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, w - 6, h - 6, 7); ctx.clip();
  const degrees = heading * 180 / Math.PI;
  ctx.font = 'bold 15px Georgia, serif';
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 5) {
    let mark = Math.round((degrees + d) / 5) * 5;
    const offset = (mark - degrees) * 3.4;
    const px = width / 2 + offset;
    if (px < x + 8 || px > x + w - 8) continue;
    let normalised = ((mark % 360) + 360) % 360;
    const major = normalised % 45 === 0;
    ctx.strokeStyle = major ? AMBER : 'rgba(244,227,194,0.55)';
    ctx.lineWidth = major ? 2.4 : 1.4;
    ctx.beginPath();
    ctx.moveTo(px, y + h - 8);
    ctx.lineTo(px, y + h - (major ? 20 : 14));
    ctx.stroke();
    if (normalised % 45 === 0) {
      const label = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[normalised];
      ctx.fillStyle = normalised === 0 ? '#ff8a5c' : CREAM;
      ctx.fillText(label, px, y + 19);
    } else if (normalised % 30 === 0) {
      ctx.fillStyle = 'rgba(244,227,194,0.75)';
      ctx.font = '11px Georgia, serif';
      ctx.fillText(String(normalised / 10), px, y + 17);
      ctx.font = 'bold 15px Georgia, serif';
    }
  }
  if (objectiveBearing !== null && objectiveBearing !== undefined) {
    let delta = (objectiveBearing - heading) * 180 / Math.PI;
    while (delta > 180) delta -= 360;
    while (delta < -180) delta += 360;
    const px = width / 2 + clamp(delta * 3.4, -w / 2 + 16, w / 2 - 16);
    ctx.fillStyle = '#ffd23c';
    ctx.beginPath();
    ctx.moveTo(px, y + h - 4);
    ctx.lineTo(px - 7, y + h - 16);
    ctx.lineTo(px + 7, y + h - 16);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = '#ffd23c';
  ctx.beginPath();
  ctx.moveTo(width / 2 - 8, y - 2);
  ctx.lineTo(width / 2 + 8, y - 2);
  ctx.lineTo(width / 2, y + 9);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = CREAM;
  ctx.font = 'bold 14px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(`${String(headingDegrees(heading)).padStart(3, '0')}° ${compassPoint(heading)}`, x + w + 14, y + 26);
}

function drawSpeedTape(ctx, x, y, w, h, knots, stallWarning) {
  hudPanel(ctx, x, y, w, h);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, w - 6, h - 6, 8); ctx.clip();
  ctx.font = '12px Georgia, serif';
  ctx.textAlign = 'right';
  const pxPerKnot = 2.1;
  for (let kt = Math.floor((knots - 70) / 10) * 10; kt < knots + 80; kt += 10) {
    if (kt < 0) continue;
    const py = y + h / 2 - (kt - knots) * pxPerKnot;
    if (py < y + 6 || py > y + h - 6) continue;
    ctx.strokeStyle = kt < 55 ? '#ff8a7a' : 'rgba(244,227,194,0.7)';
    ctx.lineWidth = kt % 20 === 0 ? 2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x + w - 14, py);
    ctx.lineTo(x + w - (kt % 20 === 0 ? 34 : 24), py);
    ctx.stroke();
    if (kt % 20 === 0) {
      ctx.fillStyle = CREAM;
      ctx.fillText(String(kt), x + w - 40, py + 4);
    }
  }
  ctx.restore();
  ctx.fillStyle = stallWarning ? '#ff5544' : '#14161f';
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.roundRect(x + 8, y + h / 2 - 19, w - 16, 38, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = stallWarning ? '#ffffff' : AMBER;
  ctx.font = 'bold 24px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(knots)), x + w / 2, y + h / 2 + 3);
  ctx.font = '10px Georgia, serif';
  ctx.fillStyle = 'rgba(244,227,194,0.8)';
  ctx.fillText('KNOTS', x + w / 2, y + h / 2 + 16);
}

function drawAltitudeTape(ctx, x, y, w, h, feet, verticalSpeed) {
  hudPanel(ctx, x, y, w, h);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, w - 6, h - 6, 8); ctx.clip();
  ctx.font = '12px Georgia, serif';
  ctx.textAlign = 'left';
  const pxPerFoot = 0.16;
  for (let ft = Math.floor((feet - 900) / 100) * 100; ft < feet + 1000; ft += 100) {
    if (ft < 0) continue;
    const py = y + h / 2 - (ft - feet) * pxPerFoot;
    if (py < y + 6 || py > y + h - 6) continue;
    ctx.strokeStyle = 'rgba(244,227,194,0.7)';
    ctx.lineWidth = ft % 500 === 0 ? 2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x + 14, py);
    ctx.lineTo(x + (ft % 500 === 0 ? 34 : 24), py);
    ctx.stroke();
    if (ft % 500 === 0) {
      ctx.fillStyle = CREAM;
      ctx.fillText(String(ft), x + 40, py + 4);
    }
  }
  ctx.restore();
  ctx.fillStyle = '#14161f';
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.roundRect(x + 6, y + h / 2 - 19, w - 12, 38, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 21px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(Math.round(feet).toLocaleString('en-US'), x + w / 2, y + h / 2 + 2);
  ctx.font = '10px Georgia, serif';
  ctx.fillStyle = 'rgba(244,227,194,0.8)';
  ctx.fillText('FEET', x + w / 2, y + h / 2 + 16);
  const arrow = verticalSpeed > 0.6 ? '▲' : verticalSpeed < -0.6 ? '▼' : '■';
  ctx.fillStyle = verticalSpeed > 0.6 ? '#7fe08a' : verticalSpeed < -2.5 ? '#ff8a7a' : CREAM;
  ctx.font = 'bold 16px Georgia, serif';
  ctx.fillText(`${arrow} ${Math.abs(Math.round(verticalSpeed * 1.97))}`, x + w / 2, y + h - 14);
}

function drawMiniAttitude(ctx, x, y, r, pitch, bank) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-bank);
  const shift = clamp(pitch, -0.7, 0.7) * r * 1.1;
  ctx.fillStyle = '#3d6ea8';
  ctx.fillRect(-r * 1.7, -r * 1.7, r * 3.4, r * 1.7 + shift);
  ctx.fillStyle = '#7a5230';
  ctx.fillRect(-r * 1.7, shift, r * 3.4, r * 1.7);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.7, shift); ctx.lineTo(r * 1.7, shift); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
  ctx.strokeStyle = '#ffd23c'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - r * 0.6, y); ctx.lineTo(x - r * 0.18, y);
  ctx.moveTo(x + r * 0.6, y); ctx.lineTo(x + r * 0.18, y);
  ctx.stroke();
}

function drawVerticalSpeedDial(ctx, x, y, r, verticalSpeed) {
  hudPanel(ctx, x - r, y - r, r * 2, r * 2, r);
  const fraction = clamp(0.5 + verticalSpeed / 16, 0, 1);
  const angle = Math.PI * 0.75 + fraction * Math.PI * 1.5;
  ctx.strokeStyle = 'rgba(244,227,194,0.7)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI * 0.75 + (i / 8) * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * (r - 14), y + Math.sin(a) * (r - 14));
    ctx.lineTo(x + Math.cos(a) * (r - 7), y + Math.sin(a) * (r - 7));
    ctx.stroke();
  }
  ctx.strokeStyle = verticalSpeed >= 0 ? '#7fe08a' : '#ffb84d';
  ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(angle) * (r - 16), y + Math.sin(angle) * (r - 16));
  ctx.stroke();
  ctx.fillStyle = CREAM;
  ctx.font = 'bold 11px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('VSI', x, y + r * 0.62);
  ctx.font = 'bold 14px Georgia, serif';
  ctx.fillText(`${verticalSpeed >= 0 ? '+' : ''}${Math.round(verticalSpeed * 1.97)}`, x, y - r * 0.34);
}

function drawBottomBars(ctx, width, height, plane, spec, cameraMode) {
  if (cameraMode === 'cockpit') return;
  const y = height - 58;
  const bars = [
    { label: 'THR', value: plane.throttle, color: '#ffb84d', text: `${Math.round(plane.throttle * 100)}%` },
    { label: 'FUEL', value: plane.fuel / spec.fuelCapacity, color: plane.fuel < 18 ? '#ff5544' : '#ffd98a', text: String(Math.round(plane.fuel)) },
    { label: 'HULL', value: plane.hull / spec.hullStrength, color: plane.hull < 35 ? '#ff5544' : '#7fe08a', text: String(Math.round(plane.hull)) },
  ];
  const barW = 168;
  const startX = width / 2 - (barW * 3 + 28) / 2;
  bars.forEach((bar, i) => {
    const x = startX + i * (barW + 14);
    hudPanel(ctx, x, y, barW, 40, 8);
    ctx.fillStyle = 'rgba(244,227,194,0.85)';
    ctx.font = 'bold 11px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(bar.label, x + 10, y + 16);
    ctx.textAlign = 'right';
    ctx.fillStyle = CREAM;
    ctx.fillText(bar.text, x + barW - 10, y + 16);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(x + 10, y + 23, barW - 20, 9);
    ctx.fillStyle = bar.color;
    ctx.fillRect(x + 10, y + 23, (barW - 20) * clamp(bar.value, 0, 1), 9);
  });
}

function drawObjectiveBanner(ctx, width, sortie, objective, objectiveIndex, elapsed, state) {
  const w = 560, x = width / 2 - w / 2, y = 66;
  hudPanel(ctx, x, y, w, 58, 10);
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 13px Georgia, serif';
  ctx.textAlign = 'left';
  const total = state.objectivesTotal || 0;
  ctx.fillText(sortie.number ? `SORTIE ${sortie.number} · ${sortie.name.toUpperCase()}` : sortie.name.toUpperCase(), x + 16, y + 21);
  ctx.textAlign = 'right';
  ctx.fillStyle = CREAM;
  ctx.fillText(formatClock(elapsed), x + w - 16, y + 21);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 17px Georgia, serif';
  const label = objective ? objective.label : 'Free flight — press Esc for the route board';
  ctx.fillText(label, x + 16, y + 45);
  if (objective && total > 0) {
    ctx.textAlign = 'right';
    ctx.fillStyle = AMBER;
    ctx.font = 'bold 14px Georgia, serif';
    const distance = state.objectiveDistance !== null && state.objectiveDistance !== undefined
      ? ` · ${formatDistance(state.objectiveDistance)}` : '';
    ctx.fillText(`${objectiveIndex + 1}/${total}${distance}`, x + w - 16, y + 45);
  }
  // Objective pips.
  if (total > 0) {
    for (let i = 0; i < total; i++) {
      const px = x + 16 + i * 18;
      ctx.fillStyle = i < objectiveIndex ? '#7fe08a' : i === objectiveIndex ? '#ffd23c' : 'rgba(244,227,194,0.35)';
      ctx.beginPath(); ctx.arc(px + 5, y + 54, 4, 0, TAU); ctx.fill();
    }
  }
}

function drawWindAndThermalReadout(ctx, width, height, plane, state) {
  const x = width - 252, y = 66;
  hudPanel(ctx, x, y, 228, 58, 10);
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 11px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('WIND', x + 14, y + 20);
  ctx.fillStyle = CREAM;
  ctx.font = 'bold 15px Georgia, serif';
  const windFrom = state.weather ? headingDegrees(state.weather.windFrom) : 0;
  ctx.fillText(`${String(windFrom).padStart(3, '0')}° / ${Math.round(plane.wind.speed * 1.94)} kt`, x + 14, y + 42);
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 11px Georgia, serif';
  ctx.fillText('THERMAL', x + 128, y + 20);
  ctx.fillStyle = plane.thermalLift > 1.5 ? '#7fe08a' : CREAM;
  ctx.font = 'bold 15px Georgia, serif';
  ctx.fillText(plane.thermalLift > 0.4 ? `+${plane.thermalLift.toFixed(1)} m/s` : '—', x + 128, y + 42);
  void height;
}

function drawStallWarning(ctx, width, height, time) {
  if (Math.sin(time * 10) < -0.25) return;
  const w = 210, x = width / 2 - w / 2, y = height * 0.24;
  ctx.save();
  ctx.shadowColor = '#ff4438';
  ctx.shadowBlur = 24;
  ctx.fillStyle = '#c22e22';
  ctx.beginPath(); ctx.roundRect(x, y, w, 46, 9); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x, y, w, 46, 9); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('STALL', width / 2, y + 33);
}

export function drawCentreMessage(ctx, width, height, message, sub) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#ffd23c';
  ctx.font = 'bold 44px Georgia, serif';
  ctx.fillText(message, width / 2, height * 0.34);
  if (sub) {
    ctx.fillStyle = CREAM;
    ctx.font = 'bold 19px Georgia, serif';
    ctx.fillText(sub, width / 2, height * 0.34 + 34);
  }
  ctx.restore();
}

// The chart: nine islands as parchment blobs with names, strips as ticks,
// thermal columns as rising spirals, the plane as a saffron arrow and the
// objective as a pulsing gold pin. North up, always.
export function drawMinimapChart(ctx, x, y, size, plane, objective, options = {}) {
  const extent = 13500;
  const toMap = (wx, wz) => ({
    x: x + size / 2 + (wx / extent) * (size / 2),
    y: y + size / 2 + (wz / extent) * (size / 2),
  });
  ctx.save();
  ctx.fillStyle = options.parchment ? 'rgba(238,222,182,0.96)' : 'rgba(16,34,52,0.78)';
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.roundRect(x, y, size, size, 12); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, size - 6, size - 6, 10); ctx.clip();
  // Lat/long graticule.
  ctx.strokeStyle = options.parchment ? 'rgba(120,90,50,0.25)' : 'rgba(140,190,220,0.18)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 6; i++) {
    ctx.beginPath(); ctx.moveTo(x + (size / 6) * i, y); ctx.lineTo(x + (size / 6) * i, y + size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y + (size / 6) * i); ctx.lineTo(x + size, y + (size / 6) * i); ctx.stroke();
  }
  for (const island of ISLANDS) {
    const centre = toMap(island.x, island.z);
    const radius = (island.radius / extent) * (size / 2);
    const biomeColours = {
      harbour: '#7fae56', volcano: '#5c4a42', canyon: '#c47a45', snow: '#e8f0f2',
      rice: '#8fc95e', forest: '#3f6d36', desert: '#e3b96e', coral: '#a8c66a', lighthouse: '#5f6d5a',
    };
    ctx.fillStyle = biomeColours[island.biome] || '#7fae56';
    ctx.strokeStyle = options.parchment ? 'rgba(90,64,32,0.7)' : 'rgba(255,217,138,0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    // Slightly irregular island outline, hashed from the island id.
    for (let i = 0; i <= 18; i++) {
      const a = (i / 18) * TAU;
      const wobble = 1 + 0.16 * Math.sin(a * 3 + island.x * 0.001) + 0.1 * Math.sin(a * 5 + island.z * 0.001);
      const px = centre.x + Math.cos(a) * radius * wobble;
      const py = centre.y + Math.sin(a) * radius * wobble;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    if (island.biome === 'volcano') {
      ctx.fillStyle = '#ff5a1e';
      ctx.beginPath(); ctx.arc(centre.x, centre.y, Math.max(2.5, radius * 0.16), 0, TAU); ctx.fill();
    }
    if (options.labels) {
      ctx.fillStyle = options.parchment ? '#4a3418' : CREAM;
      ctx.font = `bold ${options.labelSize || 11}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.fillText(island.name, centre.x, centre.y + radius + 13);
    }
  }
  for (const column of THERMAL_COLUMNS) {
    const p = toMap(column.x, column.z);
    ctx.strokeStyle = 'rgba(255,210,60,0.85)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const a = t * TAU * 1.6;
      const r = 2 + t * 8;
      const px = p.x + Math.cos(a) * r, py = p.y + Math.sin(a) * r * 0.7 - t * 6;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  if (objective && objective.x !== undefined) {
    const p = toMap(objective.x, objective.z);
    const pulse = 1 + 0.25 * Math.sin((options.time || 0) * 4);
    ctx.save();
    ctx.shadowColor = '#ffd23c'; ctx.shadowBlur = 12;
    ctx.fillStyle = '#ffd23c';
    ctx.beginPath(); ctx.arc(p.x, p.y, 6 * pulse, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#8a5a10'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(p.x, p.y, 10 * pulse, 0, TAU); ctx.stroke();
  }
  if (plane) {
    const p = toMap(plane.x, plane.z);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(plane.heading);
    ctx.fillStyle = '#e8871e';
    ctx.strokeStyle = '#5d3405';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -11); ctx.lineTo(8, 8); ctx.lineTo(0, 4); ctx.lineTo(-8, 8);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
  // North arrow and frame title.
  ctx.fillStyle = options.parchment ? '#4a3418' : AMBER;
  ctx.font = 'bold 13px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('N ↑', x + 10, y + 20);
  ctx.textAlign = 'right';
  ctx.fillText(options.title || 'POST CHART', x + size - 10, y + 20);
}

export { cssColor, hexColor, lerp };
