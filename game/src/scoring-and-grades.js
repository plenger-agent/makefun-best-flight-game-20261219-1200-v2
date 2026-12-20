// scoring-and-grades.js — how a sortie becomes a grade and a handful of stamps.
// Accuracy, time against par, fuel left in the tank, hull intact and the final
// landing all count, weighted so flying well beats flying merely fast. The
// debrief shows every line; the stamp press is the reward ceremony.

import { clamp } from './math-and-rng.js';

export function scoreSortie(sortie, run) {
  const lines = [];
  let total = 0;
  const add = (label, points, max) => {
    const earned = Math.round(clamp(points, 0, max));
    lines.push({ label, earned, max });
    total += earned;
    return earned;
  };
  // Objectives: rings and gates are worth most when threaded centrally; drops
  // grade on distance from the green; photo frames on how low and centred.
  const objectiveResults = run.objectiveResults || [];
  if (objectiveResults.length > 0) {
    const qualitySum = objectiveResults.reduce((sum, r) => sum + clamp(r.quality ?? 1, 0, 1), 0);
    add('Objectives flown', (qualitySum / objectiveResults.length) * 420, 420);
  }
  if (sortie.parTime > 0) {
    const timeRatio = sortie.parTime / Math.max(20, run.elapsedSeconds);
    add('Time against par', clamp(timeRatio, 0, 1.25) / 1.25 * 200, 200);
  }
  add('Fuel remaining', clamp(run.fuelRemaining / 100, 0, 1) * 120, 120);
  add('Hull intact', clamp(run.hullRemaining / run.hullMax, 0, 1) * 130, 130);
  if (run.finalLanding) {
    add(`Final landing — ${run.finalLanding.quality.label}`,
      run.finalLanding.quality.score / 100 * 130, 130);
  }
  if (run.rivalBeaten) add('Beat the rival ghost', 90, 90);
  if (run.thermalClimbMetres > 150) {
    add('Thermal climb', clamp(run.thermalClimbMetres / 700, 0, 1) * 60, 60);
  }
  const maxTotal = lines.reduce((sum, line) => sum + line.max, 0) || 1;
  const fraction = total / maxTotal;
  const grade = fraction >= 0.88 ? 'S' : fraction >= 0.74 ? 'A' : fraction >= 0.58 ? 'B'
    : fraction >= 0.42 ? 'C' : 'D';
  const stampMultiplier = { S: 1.6, A: 1.3, B: 1.0, C: 0.7, D: 0.4 }[grade];
  const stampsEarned = Math.max(1, Math.round(sortie.rewardStamps * stampMultiplier));
  return { total, maxTotal, fraction, grade, lines, stampsEarned };
}

export function gradeColour(grade) {
  return { S: '#ffd23c', A: '#7fe08a', B: '#8fd8ff', C: '#ffb84d', D: '#ff8a7a' }[grade] || '#f4e3c2';
}

export function gradeVerdict(grade, sortieName) {
  const verdicts = {
    S: `Postmaster material. ${sortieName} goes in the route book in gold ink.`,
    A: 'A clean evening\'s work. The harbour lights approve.',
    B: 'Delivered, with style points left on the table for next time.',
    C: 'The mail arrived. The plane has opinions about how.',
    D: 'Technically a delivery. The stamp is mostly sympathy.',
  };
  return verdicts[grade] || verdicts.C;
}

// Drop accuracy: full marks inside 25 m of the green's centre, fading to zero
// at the objective radius. The ducks grade on a curve.
export function dropAccuracy(distanceMetres, radius) {
  if (distanceMetres <= 25) return 1;
  return clamp(1 - (distanceMetres - 25) / Math.max(30, radius - 25), 0, 1);
}

export function ringAccuracy(distanceFromCentre, ringRadius) {
  return clamp(1 - distanceFromCentre / ringRadius, 0.25, 1);
}
