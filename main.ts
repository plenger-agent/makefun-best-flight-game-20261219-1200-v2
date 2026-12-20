// main.ts — hand-in program for GOLDEN HOUR POST (make.fun best flight game).
// Copies game/ and screenshots/ from this repository into the output directory
// (MAKEFUN_OUTPUT_DIR outside the grader, /output inside it) and writes
// dossier.json with buildDossier from the vendored makefun-game module.
// Running it twice writes the same bytes: the copy is a plain recursive mirror
// and the dossier is a pure function of the game and screenshot trees.

import { cpSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// Caps from the competition rules: dossier text 160 KiB, at most 4 screenshots
// of at most 256 KiB each.
const DOSSIER_CAPS = {
  text_max_bytes: 163_840,
  screenshots: { max: 4, max_bytes: 262_144 },
};

function mirrorDirectory(source: string, destination: string): void {
  if (existsSync(destination)) {
    rmSync(destination, { recursive: true, force: true });
  }
  cpSync(source, destination, { recursive: true });
}

function main(): void {
  // The dossier is built from the repository tree itself, so it always matches
  // the game/ and screenshots/ that were just mirrored into the output.
  mkdirSync(outputDir, { recursive: true });
  mirrorDirectory(join(repoRoot, 'game'), join(outputDir, 'game'));
  mirrorDirectory(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'));
  const dossier = buildDossier(repoRoot, DOSSIER_CAPS);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(`golden-hour-post: wrote game/, screenshots/ and dossier.json (${dossier.length} bytes) to ${outputDir}`);
}

main();
