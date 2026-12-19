// Mochi's Paper Skies — entry program.
// Copies game/ and the four named screenshots into the output directory
// (MAKEFUN_OUTPUT_DIR, default /output), then writes dossier.json with the
// kit's buildDossier. Only the entries inside the output directory are
// cleared; the directory itself (a mount point in the grader) is left alone.
import {
  chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync,
  rmSync, statSync, writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// Exactly these four screenshots, by explicit name — never the whole folder,
// so a stray file can never push the entry over the 4-screenshot cap.
const SCREENSHOTS = ['1-play.jpg', '2-storm.jpg', '3-landing.jpg', '4-end.jpg'];

function copyTree(src: string, dst: string): void {
  mkdirSync(dst, { recursive: true });
  chmodSync(dst, 0o755);
  for (const name of readdirSync(src).sort()) {
    const from = join(src, name);
    const to = join(dst, name);
    if (statSync(from).isDirectory()) {
      copyTree(from, to);
    } else {
      copyFileSync(from, to);
      chmodSync(to, 0o644);
    }
  }
}

// Clear stale output contents without removing the output directory itself.
mkdirSync(outDir, { recursive: true });
for (const name of readdirSync(outDir)) {
  rmSync(join(outDir, name), { recursive: true, force: true });
}

copyTree(join(here, 'game'), join(outDir, 'game'));

const shotsOut = join(outDir, 'screenshots');
mkdirSync(shotsOut, { recursive: true });
chmodSync(shotsOut, 0o755);
for (const name of SCREENSHOTS) {
  const from = join(here, 'screenshots', name);
  if (!existsSync(from)) throw new Error(`missing screenshot ${name}`);
  copyFileSync(from, join(shotsOut, name));
  chmodSync(join(shotsOut, name), 0o644);
}

const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});
writeFileSync(join(outDir, 'dossier.json'), dossier, { mode: 0o644 });
chmodSync(join(outDir, 'dossier.json'), 0o644);
console.log(`wrote ${join(outDir, 'dossier.json')} (${dossier.length} bytes)`);
