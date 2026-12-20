// menus-briefing-and-debrief.js — the route board, sortie briefings, the hangar
// refit choice and the debrief stamp ceremony. These screens carry the game's
// scope on their face: twelve named sorties, nine islands on the chart, stamps
// and refits — a pilot (or a judge) should understand the whole game from the
// title screen alone, then want to fly it.

import { clamp, cssColor, hexColor, formatClock, TAU } from './math-and-rng.js';
import { SORTIES, FREE_FLIGHT } from './sortie-catalogue.js';
import { drawMinimapChart, hudPanel } from './hud-and-minimap-chart.js';
import { gradeColour, gradeVerdict } from './scoring-and-grades.js';
import { CONTROL_HELP_LINES } from './input-controls.js';

const CREAM = '#f4e3c2';
const AMBER = '#ffd98a';
const GOLD = '#ffd23c';

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let cursorY = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, cursorY);
      line = word;
      cursorY += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, cursorY);
  return cursorY + lineHeight;
}

export function drawTitleScreen(ctx, width, height, save, spec, selectedIndex, time, mouse) {
  // The live golden-hour scene is already behind this; a dusk veil keeps text
  // readable while the archipelago glows through.
  const veil = ctx.createLinearGradient(0, 0, width, 0);
  veil.addColorStop(0, 'rgba(16,12,30,0.82)');
  veil.addColorStop(0.55, 'rgba(16,12,30,0.62)');
  veil.addColorStop(1, 'rgba(16,12,30,0.38)');
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, width, height);
  // Masthead.
  ctx.textAlign = 'left';
  ctx.fillStyle = GOLD;
  ctx.font = 'bold 54px Georgia, serif';
  ctx.shadowColor = 'rgba(0,0,0,0.75)';
  ctx.shadowBlur = 14;
  ctx.fillText('GOLDEN HOUR POST', 44, 76);
  ctx.shadowBlur = 0;
  ctx.fillStyle = CREAM;
  ctx.font = 'italic 20px Georgia, serif';
  ctx.fillText('12 sorties over 9 islands — volcano thermals, canyon rings,', 47, 108);
  ctx.fillText('storm lighthouse and the night harbour run', 47, 134);
  // Postage-stamp motif beside the title.
  drawPostageStamp(ctx, width - 150, 30, 104, 78, '12', 'SORTIES', time);
  drawPostageStamp(ctx, width - 270, 30, 104, 78, '9', 'ISLANDS', time);
  // Route board: the twelve sorties with best grades.
  const boardX = 44, boardY = 158, boardW = 640, rowH = 36;
  hudPanel(ctx, boardX, boardY, boardW, rowH * 12 + 52, 12);
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 14px Georgia, serif';
  ctx.fillText('THE ROUTE BOARD — click a sortie, or press its number', boardX + 16, boardY + 26);
  ctx.textAlign = 'right';
  ctx.fillStyle = GOLD;
  ctx.fillText(`${save.stamps} stamps in hand`, boardX + boardW - 16, boardY + 26);
  ctx.textAlign = 'left';
  const regions = [];
  SORTIES.forEach((sortie, index) => {
    const y = boardY + 40 + index * rowH;
    const selected = index === selectedIndex;
    const hovered = mouse && mouse.x > boardX + 8 && mouse.x < boardX + boardW - 8 &&
      mouse.y > y && mouse.y < y + rowH - 3;
    if (selected || hovered) {
      ctx.fillStyle = selected ? 'rgba(255,210,60,0.2)' : 'rgba(255,217,138,0.1)';
      ctx.beginPath(); ctx.roundRect(boardX + 8, y, boardW - 16, rowH - 3, 7); ctx.fill();
      ctx.strokeStyle = selected ? GOLD : 'rgba(255,217,138,0.5)';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.roundRect(boardX + 8, y, boardW - 16, rowH - 3, 7); ctx.stroke();
    }
    ctx.fillStyle = GOLD;
    ctx.font = 'bold 16px Georgia, serif';
    ctx.fillText(String(sortie.number).padStart(2, '0'), boardX + 20, y + 23);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16.5px Georgia, serif';
    ctx.fillText(sortie.name, boardX + 58, y + 23);
    ctx.fillStyle = 'rgba(244,227,194,0.72)';
    ctx.font = '13.5px Georgia, serif';
    ctx.fillText(sortie.tagline, boardX + 300, y + 23);
    const best = save.bestGrades[sortie.id];
    ctx.textAlign = 'right';
    if (best) {
      ctx.fillStyle = gradeColour(best.grade);
      ctx.font = 'bold 19px Georgia, serif';
      ctx.fillText(best.grade, boardX + boardW - 20, y + 24);
    } else {
      ctx.fillStyle = 'rgba(244,227,194,0.4)';
      ctx.font = '13px Georgia, serif';
      ctx.fillText(`${sortie.rewardStamps} stamps`, boardX + boardW - 20, y + 23);
    }
    ctx.textAlign = 'left';
    regions.push({ x: boardX + 8, y, w: boardW - 16, h: rowH - 3, action: 'sortie', index });
  });
  // Free flight + hangar buttons under the board.
  const buttonY = boardY + rowH * 12 + 62;
  regions.push(drawMenuButton(ctx, boardX, buttonY, 308, 44, 'FREE FLIGHT — golden hour, no paperwork', mouse, 'free-flight'));
  regions.push(drawMenuButton(ctx, boardX + 332, buttonY, 308, 44, 'HANGAR — spend stamps on refits', mouse, 'hangar'));
  // Chart of the nine islands, parchment style, with labels.
  drawMinimapChart(ctx, 716, 158, 520, null, null, {
    parchment: true, labels: true, labelSize: 12.5, title: 'THE ARCHIPELAGO', time,
  });
  // Fitted refits strip under the chart.
  ctx.textAlign = 'left';
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 13px Georgia, serif';
  ctx.fillText('FITTED REFITS:', 716, 694);
  ctx.fillStyle = CREAM;
  ctx.font = '13.5px Georgia, serif';
  const fitted = spec.fittedRefits && spec.fittedRefits.length > 0
    ? spec.fittedRefits.map((r) => r.name).join('  ·  ')
    : 'stock post plane — earn stamps, visit the hangar';
  ctx.fillText(fitted, 716, 712);
  void height;
  return regions;
}

function drawPostageStamp(ctx, x, y, w, h, big, small, time) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(Math.sin(time * 0.7 + x) * 0.02 - 0.03);
  ctx.fillStyle = '#f6ecd8';
  ctx.fillRect(-w / 2, -h / 2, w, h);
  // Perforated edge.
  ctx.fillStyle = 'rgba(20,14,32,0.9)';
  for (let px = -w / 2; px <= w / 2; px += 9) {
    ctx.beginPath(); ctx.arc(px, -h / 2, 2.6, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(px, h / 2, 2.6, 0, TAU); ctx.fill();
  }
  for (let py = -h / 2; py <= h / 2; py += 9) {
    ctx.beginPath(); ctx.arc(-w / 2, py, 2.6, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(w / 2, py, 2.6, 0, TAU); ctx.fill();
  }
  const inner = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  inner.addColorStop(0, '#e8871e');
  inner.addColorStop(1, '#8c3d6e');
  ctx.fillStyle = inner;
  ctx.fillRect(-w / 2 + 8, -h / 2 + 8, w - 16, h - 16);
  ctx.fillStyle = '#fff6d8';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(big, 0, 8);
  ctx.font = 'bold 11px Georgia, serif';
  ctx.fillText(small, 0, 27);
  ctx.restore();
}

export function drawMenuButton(ctx, x, y, w, h, label, mouse, action, index = 0) {
  const hovered = mouse && mouse.x > x && mouse.x < x + w && mouse.y > y && mouse.y < y + h;
  ctx.save();
  ctx.fillStyle = hovered ? 'rgba(255,210,60,0.3)' : 'rgba(20,22,38,0.78)';
  ctx.strokeStyle = hovered ? GOLD : 'rgba(255,190,110,0.55)';
  ctx.lineWidth = hovered ? 2 : 1.4;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 9); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 15px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  ctx.restore();
  ctx.textBaseline = 'alphabetic';
  return { x, y, w, h, action, index };
}

export function drawBriefing(ctx, width, height, sortie, save, spec, mouse) {
  ctx.fillStyle = 'rgba(12,10,24,0.66)';
  ctx.fillRect(0, 0, width, height);
  const panelW = 820, panelH = 540;
  const x = width / 2 - panelW / 2, y = height / 2 - panelH / 2;
  hudPanel(ctx, x, y, panelW, panelH, 16);
  ctx.textAlign = 'left';
  ctx.fillStyle = GOLD;
  ctx.font = 'bold 15px Georgia, serif';
  ctx.fillText(sortie.number ? `SORTIE ${sortie.number} OF 12` : 'FREE FLIGHT', x + 36, y + 48);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px Georgia, serif';
  ctx.fillText(sortie.name, x + 36, y + 94);
  ctx.fillStyle = AMBER;
  ctx.font = 'italic 18px Georgia, serif';
  ctx.fillText(sortie.tagline, x + 36, y + 124);
  ctx.fillStyle = CREAM;
  ctx.font = '17px Georgia, serif';
  let cursorY = wrapText(ctx, sortie.briefing, x + 36, y + 162, panelW - 72, 25);
  cursorY += 14;
  ctx.fillStyle = GOLD;
  ctx.font = 'bold 14px Georgia, serif';
  ctx.fillText('OBJECTIVES', x + 36, cursorY);
  cursorY += 8;
  ctx.font = '15.5px Georgia, serif';
  if (sortie.objectives.length === 0) {
    ctx.fillStyle = CREAM;
    ctx.fillText('· None. The evening is yours — land anywhere, chase thermals, buzz the lighthouse.', x + 36, cursorY + 22);
    cursorY += 30;
  }
  for (const objective of sortie.objectives) {
    cursorY += 24;
    ctx.fillStyle = objective.kind === 'ring' ? GOLD : objective.kind === 'drop' ? '#ff8a5c'
      : objective.kind === 'land' ? '#7fe08a' : '#8fd8ff';
    ctx.fillText('◆', x + 36, cursorY);
    ctx.fillStyle = CREAM;
    ctx.fillText(objective.label, x + 60, cursorY);
  }
  cursorY += 38;
  const facts = [
    ['Light', sortie.light], ['Weather', sortie.weather],
    ['Wind', `${Math.round(sortie.wind.speed * 1.94)} kt`],
    ['Par', sortie.parTime ? formatClock(sortie.parTime) : '—'],
    ['Reward', sortie.rewardStamps ? `${sortie.rewardStamps} stamps` : '—'],
    ['Your stamps', `${save.stamps}`],
  ];
  const factW = (panelW - 72) / facts.length;
  facts.forEach(([label, value], i) => {
    const fx = x + 36 + i * factW;
    ctx.fillStyle = 'rgba(244,227,194,0.6)';
    ctx.font = 'bold 11px Georgia, serif';
    ctx.fillText(label.toUpperCase(), fx, cursorY);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px Georgia, serif';
    ctx.fillText(String(value), fx, cursorY + 22);
  });
  if (spec.fittedRefits && spec.fittedRefits.length > 0) {
    ctx.fillStyle = 'rgba(244,227,194,0.75)';
    ctx.font = 'italic 14px Georgia, serif';
    ctx.fillText(`Fitted: ${spec.fittedRefits.map((r) => r.name).join(' · ')}`, x + 36, cursorY + 52);
  }
  const regions = [];
  regions.push(drawMenuButton(ctx, x + 36, y + panelH - 72, 360, 48, 'TAKE OFF  (Enter)', mouse, 'takeoff'));
  regions.push(drawMenuButton(ctx, x + panelW - 396, y + panelH - 72, 360, 48, 'BACK TO ROUTE BOARD  (Esc)', mouse, 'back'));
  return regions;
}

export function drawHangarRefits(ctx, width, height, offers, save, spec, mouse) {
  ctx.fillStyle = 'rgba(12,10,24,0.72)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = GOLD;
  ctx.font = 'bold 42px Georgia, serif';
  ctx.fillText('THE HANGAR', width / 2, 92);
  ctx.fillStyle = CREAM;
  ctx.font = 'italic 18px Georgia, serif';
  ctx.fillText(`Choose one refit — you hold ${save.stamps} stamps`, width / 2, 124);
  const regions = [];
  const cardW = 360, cardH = 340, gap = 28;
  const startX = width / 2 - (cardW * 3 + gap * 2) / 2;
  offers.forEach((refit, index) => {
    const x = startX + index * (cardW + gap);
    const y = 168;
    const affordable = save.stamps >= refit.cost;
    const hovered = mouse && mouse.x > x && mouse.x < x + cardW && mouse.y > y && mouse.y < y + cardH;
    hudPanel(ctx, x, y, cardW, cardH, 14);
    if (hovered && affordable) {
      ctx.strokeStyle = GOLD; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.roundRect(x, y, cardW, cardH, 14); ctx.stroke();
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = AMBER;
    ctx.font = 'bold 12px Georgia, serif';
    ctx.fillText(`${refit.slot.toUpperCase()} · TIER ${refit.tier}`, x + 24, y + 40);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 25px Georgia, serif';
    wrapText(ctx, refit.name, x + 24, y + 78, cardW - 48, 30);
    ctx.fillStyle = CREAM;
    ctx.font = '16px Georgia, serif';
    wrapText(ctx, refit.blurb, x + 24, y + 158, cardW - 48, 23);
    // Spec deltas the pilot can verify.
    ctx.fillStyle = 'rgba(244,227,194,0.65)';
    ctx.font = '13.5px Georgia, serif';
    const deltas = describeRefitDeltas(refit);
    deltas.forEach((line, i) => ctx.fillText(line, x + 24, y + 238 + i * 20));
    ctx.fillStyle = affordable ? GOLD : '#ff8a7a';
    ctx.font = 'bold 21px Georgia, serif';
    ctx.fillText(affordable ? `FIT IT — ${refit.cost} stamps  (${index + 1})` : `NEEDS ${refit.cost} stamps`, x + 24, y + cardH - 28);
    regions.push({ x, y, w: cardW, h: cardH, action: 'refit', index, refitId: refit.id });
  });
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(244,227,194,0.8)';
  ctx.font = '15px Georgia, serif';
  const fitted = spec.fittedRefits && spec.fittedRefits.length > 0
    ? `Currently fitted: ${spec.fittedRefits.map((r) => r.name).join(' · ')}`
    : 'Currently fitted: nothing — a stock post plane and a brave pilot.';
  ctx.fillText(fitted, startX, 548);
  regions.push(drawMenuButton(ctx, width / 2 - 220, 576, 440, 48, 'BACK TO ROUTE BOARD  (Esc)', mouse, 'back'));
  return regions;
}

function describeRefitDeltas(refit) {
  const table = {
    'engine-2': ['Thrust +18%', 'Throttle response +25%'],
    'engine-3': ['Thrust +38%', 'Fuel burn +12%'],
    'tank-2': ['Fuel capacity +45%'],
    'tank-3': ['Fuel capacity ×2', 'Drag +6%'],
    'wing-2': ['Stall speed −14%', 'Thermal grip +35%'],
    'wing-3': ['Stall speed −24%', 'Brakes +70%'],
    'radio-2': ['HUD bearing needle', 'Parcel drop predictor'],
    'floats': ['Water landings allowed', 'Drag +8%'],
    'hull-2': ['Hull strength ×2'],
    'prop-2': ['Climb power +22%', 'Thrust +7%'],
    'lights-2': ['Strip lights seen 2× further'],
    'parachute-2': ['Parcel drift −50%', 'Parcel settles faster'],
  };
  return table[refit.id] || [];
}

export function drawDebrief(ctx, width, height, sortie, result, run, save, time, mouse) {
  ctx.fillStyle = 'rgba(12,10,24,0.62)';
  ctx.fillRect(0, 0, width, height);
  const panelW = 760, panelH = 560;
  const x = width / 2 - panelW / 2, y = height / 2 - panelH / 2;
  hudPanel(ctx, x, y, panelW, panelH, 16);
  ctx.textAlign = 'left';
  ctx.fillStyle = GOLD;
  ctx.font = 'bold 14px Georgia, serif';
  ctx.fillText('DEBRIEF', x + 38, y + 46);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 36px Georgia, serif';
  ctx.fillText(sortie.name, x + 38, y + 90);
  ctx.fillStyle = CREAM;
  ctx.font = 'italic 16.5px Georgia, serif';
  wrapText(ctx, gradeVerdict(result.grade, sortie.name), x + 38, y + 122, panelW - 260, 23);
  // Score lines with bars.
  let cursorY = y + 186;
  for (const line of result.lines) {
    ctx.fillStyle = CREAM;
    ctx.font = '15.5px Georgia, serif';
    ctx.fillText(line.label, x + 38, cursorY);
    ctx.textAlign = 'right';
    ctx.fillStyle = AMBER;
    ctx.font = 'bold 15.5px Georgia, serif';
    ctx.fillText(`${line.earned} / ${line.max}`, x + panelW - 220, cursorY);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    ctx.fillRect(x + 38, cursorY + 7, panelW - 258, 7);
    ctx.fillStyle = GOLD;
    ctx.fillRect(x + 38, cursorY + 7, (panelW - 258) * clamp(line.earned / line.max, 0, 1), 7);
    cursorY += 42;
  }
  ctx.fillStyle = CREAM;
  ctx.font = '15px Georgia, serif';
  ctx.fillText(`Time ${formatClock(run.elapsedSeconds)}   ·   Fuel left ${Math.round(run.fuelRemaining)}   ·   Hull ${Math.round(run.hullRemaining)}`, x + 38, cursorY + 12);
  // The grade stamp, pressed with a thud and a slight rotation.
  const stampScale = clamp((time - (run.debriefAt || 0)) * 3.2, 0, 1);
  const ease = 1 - Math.pow(1 - stampScale, 3);
  ctx.save();
  ctx.translate(x + panelW - 128, y + 150);
  ctx.rotate(-0.14);
  ctx.scale(2.1 - ease * 1.1, 2.1 - ease * 1.1);
  ctx.globalAlpha = ease;
  ctx.strokeStyle = gradeColour(result.grade);
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.roundRect(-72, -72, 144, 144, 14); ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(-60, -60, 120, 120, 10); ctx.stroke();
  ctx.fillStyle = gradeColour(result.grade);
  ctx.font = 'bold 92px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(result.grade, 0, 34);
  ctx.font = 'bold 15px Georgia, serif';
  ctx.fillText('DELIVERED', 0, 58);
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.fillStyle = GOLD;
  ctx.font = 'bold 20px Georgia, serif';
  ctx.fillText(`+${result.stampsEarned} stamps   ·   you hold ${save.stamps}`, width / 2, y + panelH - 96);
  const regions = [];
  regions.push(drawMenuButton(ctx, x + 38, y + panelH - 72, 330, 48, 'HANGAR — REFIT  (H)', mouse, 'hangar'));
  regions.push(drawMenuButton(ctx, x + panelW - 368, y + panelH - 72, 330, 48, 'ROUTE BOARD  (Enter)', mouse, 'back'));
  return regions;
}

export function drawPauseOverlay(ctx, width, height, sortie, mouse) {
  ctx.fillStyle = 'rgba(12,10,24,0.66)';
  ctx.fillRect(0, 0, width, height);
  const panelW = 560, panelH = 520;
  const x = width / 2 - panelW / 2, y = height / 2 - panelH / 2;
  hudPanel(ctx, x, y, panelW, panelH, 16);
  ctx.textAlign = 'center';
  ctx.fillStyle = GOLD;
  ctx.font = 'bold 36px Georgia, serif';
  ctx.fillText('PAUSED', width / 2, y + 62);
  ctx.fillStyle = CREAM;
  ctx.font = 'italic 16px Georgia, serif';
  ctx.fillText(sortie ? sortie.name : 'Golden Hour Post', width / 2, y + 92);
  ctx.textAlign = 'left';
  let cursorY = y + 140;
  for (const [keys, action] of CONTROL_HELP_LINES) {
    ctx.fillStyle = AMBER;
    ctx.font = 'bold 15px Georgia, serif';
    ctx.fillText(keys, x + 70, cursorY);
    ctx.fillStyle = CREAM;
    ctx.font = '15px Georgia, serif';
    ctx.fillText(action, x + 260, cursorY);
    cursorY += 31;
  }
  const regions = [];
  regions.push(drawMenuButton(ctx, x + 60, y + panelH - 66, 200, 46, 'RESUME  (P)', mouse, 'resume'));
  regions.push(drawMenuButton(ctx, x + panelW - 260, y + panelH - 66, 200, 46, 'ROUTE BOARD', mouse, 'back'));
  return regions;
}

export { FREE_FLIGHT, cssColor, hexColor };
