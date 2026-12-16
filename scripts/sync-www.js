import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const WWW_DIR = path.join(ROOT, 'www');

const EXCLUDED_ASSET_FILES = new Set([
  'icon-only.png',
  'icon-foreground.png',
  'icon-background.png',
  'icon-monochrome.png',
  'splash.png'
]);

function copyDir(src, dest, excludedFiles = new Set()) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (excludedFiles.has(entry.name)) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

if (fs.existsSync(WWW_DIR)) {
  fs.rmSync(WWW_DIR, { recursive: true, force: true });
}
fs.mkdirSync(WWW_DIR, { recursive: true });

for (const file of ['index.html', 'styles.css', 'manifest.json', 'sw.js', 'icon.svg', 'icon-monochrome.svg', '.nojekyll', 'CNAME']) {
  const srcPath = path.join(ROOT, file);
  if (fs.existsSync(srcPath)) {
    fs.copyFileSync(srcPath, path.join(WWW_DIR, file));
  }
}

copyDir(path.join(ROOT, 'assets'), path.join(WWW_DIR, 'assets'), EXCLUDED_ASSET_FILES);
copyDir(path.join(ROOT, 'data'), path.join(WWW_DIR, 'data'));
copyDir(path.join(ROOT, 'src'), path.join(WWW_DIR, 'src'));

console.log('[DFWSubtemp] www/ synced successfully.');
