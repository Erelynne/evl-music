import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const wwwDir = path.join(root, 'www');

const filesToCopy = [
  'index.html',
  'styles.css',
  'app.js',
  'audio-engine.js',
  'effects.js',
  'features.js',
  'lyrics.js',
  'search.js',
  'spotify.js',
  'manifest.json',
  'icon-192.png',
  'icon-512.png',
];

fs.mkdirSync(wwwDir, { recursive: true });

for (const file of filesToCopy) {
  const src = path.join(root, file);
  const dst = path.join(wwwDir, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dst);
  }
}

console.log('Synced evl web assets into www/');
