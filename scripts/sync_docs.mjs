import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const srcDir = path.join(root, 'src');
const docsLibDir = path.join(root, 'docs', 'lib');

await fs.mkdir(docsLibDir, { recursive: true });
const entries = await fs.readdir(srcDir);
let count = 0;
for (const file of entries) {
  if (!file.endsWith('.mjs')) continue;
  await fs.copyFile(path.join(srcDir, file), path.join(docsLibDir, file));
  count += 1;
}
console.log(`[sync_docs] Synced ${count} isomorphic ESM modules from src/ -> docs/lib/`);
