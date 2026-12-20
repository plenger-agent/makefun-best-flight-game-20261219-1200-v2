// save-game-and-stamps.js — campaign persistence in localStorage.
// Stamps, owned refits, best grade per sortie and settings survive reloads.
// Everything is guarded: a browser that refuses storage still plays, it just
// forgets between visits. No network, no account, no cookies.

const SAVE_KEY = 'golden-hour-post-save-v1';

export function freshSave() {
  return {
    stamps: 0,
    ownedRefits: [],
    bestGrades: {},      // sortieId -> { grade, score, seconds }
    completedSorties: [],
    totalParcelsDelivered: 0,
    totalRingsThreaded: 0,
    settings: { sound: true, camera: 'chase', hudDensity: 'full' },
  };
}

export function loadSave() {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return freshSave();
    const parsed = JSON.parse(raw);
    const save = freshSave();
    if (typeof parsed.stamps === 'number') save.stamps = parsed.stamps;
    if (Array.isArray(parsed.ownedRefits)) save.ownedRefits = parsed.ownedRefits.filter((x) => typeof x === 'string');
    if (parsed.bestGrades && typeof parsed.bestGrades === 'object') save.bestGrades = parsed.bestGrades;
    if (Array.isArray(parsed.completedSorties)) save.completedSorties = parsed.completedSorties;
    if (typeof parsed.totalParcelsDelivered === 'number') save.totalParcelsDelivered = parsed.totalParcelsDelivered;
    if (typeof parsed.totalRingsThreaded === 'number') save.totalRingsThreaded = parsed.totalRingsThreaded;
    if (parsed.settings) Object.assign(save.settings, parsed.settings);
    return save;
  } catch (err) {
    return freshSave();
  }
}

export function storeSave(save) {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    return true;
  } catch (err) {
    return false;
  }
}

export function recordSortieResult(save, sortieId, grade, score, seconds, stampsEarned) {
  const previous = save.bestGrades[sortieId];
  const gradeRank = { S: 5, A: 4, B: 3, C: 2, D: 1 };
  if (!previous || (gradeRank[grade] || 0) > (gradeRank[previous.grade] || 0) ||
      ((gradeRank[grade] || 0) === (gradeRank[previous.grade] || 0) && score > previous.score)) {
    save.bestGrades[sortieId] = { grade, score, seconds: Math.round(seconds) };
  }
  if (!save.completedSorties.includes(sortieId)) save.completedSorties.push(sortieId);
  save.stamps += stampsEarned;
  storeSave(save);
}

export function buyRefit(save, refit) {
  if (save.ownedRefits.includes(refit.id)) return { ok: false, reason: 'already fitted' };
  if (save.stamps < refit.cost) return { ok: false, reason: 'not enough stamps' };
  save.stamps -= refit.cost;
  save.ownedRefits.push(refit.id);
  storeSave(save);
  return { ok: true };
}
