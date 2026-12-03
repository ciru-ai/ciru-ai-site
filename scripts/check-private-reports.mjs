import { access, readFile, stat } from 'node:fs/promises';
try { await access(new URL('../private-content/taw/index.html', import.meta.url)); } catch { throw new Error('Private TAW report payload missing. See PRIVATE_REPORTS.md; do not deploy without restoring it.'); }
try { await access(new URL("../private-content/seven-review/index.html", import.meta.url)); } catch { throw new Error("Private Seven review payload missing. See PRIVATE_REPORTS.md; do not deploy without restoring it."); }

await import("./check-bost-demo.mjs");

const screeningRoom = new URL('../private-content/newlab-minimax/', import.meta.url);
const { rewrites } = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
for (const page of ['/newlab/minimax/interactive/', '/newlab/minimax/video/', '/newlab/minimax/factory/', '/newlab/minimax/factory/interactive/']) {
  if (!rewrites.some(route => route.source === page && route.destination === '/api/newlab-minimax')) {
    throw new Error('Missing private screening room rewrite for ' + page);
  }
}
for (const page of ['/', '/full/interactive/', '/full/video/', '/rocket/interactive/', '/rocket/video/']) {
  const source = '/newlab/from-nothing' + page;
  if (!rewrites.some(route => route.source === source && route.destination === '/api/newlab-minimax')) {
    throw new Error('Missing public From Nothing rewrite for ' + source);
  }
}
for (const name of [
  'login.html', 'index.html', 'public-index.html', 'screen.css', 'player.js', 'geist.woff2', 'poster.jpg', 'review.mp4', 'video/index.html',
  'factory/index.html', 'factory/poster.jpg', 'factory/from-nothing-factory-1080p-music3.mp4',
  'factory/interactive/index.html', 'factory/interactive/styles.css', 'factory/interactive/fonts.css',
  'factory/interactive/film.js', 'factory/interactive/assets/score.m4a',
  'interactive/index.html', 'interactive/styles.css', 'interactive/interactive.css', 'interactive/fonts.css',
  'interactive/scene.js', 'interactive/media/mix.wav', 'interactive/media/tail.mp4', 'interactive/media/tail.webm',
]) {
  const file = await stat(new URL(name, screeningRoom));
  if (!file.isFile() || !file.size) throw new Error('Missing private screening room file: ' + name);
}
for (const location of ['../public/newlab/minimax', '../public/private-content/newlab-minimax']) {
  const exposed = await stat(new URL(location, import.meta.url)).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (exposed) throw new Error('Keep screening room files outside the public directory.');
}
