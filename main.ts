// Kestrel Reach — the entry program (Node 22, standard library only).
// Copies the game and its screenshots into the output directory and
// writes the dossier buildDossier derives from them. Runs twice in the
// grader and must write the same bytes both times, so everything here is
// a plain deterministic copy: no timestamps, no randomness, no network.

import { buildDossier } from './vendor/makefun-game.ts';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  writeFileSync,
  chmodSync,
} from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// The caps the bounty's scorer hands buildDossier, from its gate.json.
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
};

function copyTree(src, dst) {
  mkdirSync(dst, { recursive: true });
  chmodSync(dst, 0o755);
  for (const name of readdirSync(src).sort()) {
    const from = join(src, name);
    const to = join(dst, name);
    const st = statSync(from);
    if (st.isDirectory()) {
      copyTree(from, to);
    } else if (st.isFile()) {
      cpSync(from, to);
      // The grader reads the outputs as another user: leave every file
      // world-readable, and every directory traversable.
      chmodSync(to, 0o644);
    }
  }
}

function main() {
  const gameSrc = join(HERE, 'game');
  const shotsSrc = join(HERE, 'screenshots');
  if (!existsSync(gameSrc)) throw new Error('game/ is missing from the repository');
  if (!existsSync(shotsSrc)) throw new Error('screenshots/ is missing from the repository');

  mkdirSync(OUT, { recursive: true });
  copyTree(gameSrc, join(OUT, 'game'));
  copyTree(shotsSrc, join(OUT, 'screenshots'));

  // The dossier is derived from the copied tree, so it matches exactly
  // what the scorer rebuilds from the same directory.
  const dossier = buildDossier(OUT, CAPS);
  const dossierPath = join(OUT, 'dossier.json');
  writeFileSync(dossierPath, dossier);
  chmodSync(dossierPath, 0o644);
}

main();
