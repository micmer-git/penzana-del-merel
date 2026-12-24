// Copia in public/ i due file con cui MediaPipe riconosce le mani nel browser
// (gioco «Mani in pasta»). Stanno in node_modules e pesano 14 MB: non si
// versionano, si ricopiano prima di ogni build e di ogni `npm run dev`.
// Il modello (public/mani-in-pasta/modelli/hand_landmarker.task) invece è versionato:
// viene da https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task
import { copyFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const da = join(radice, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const a = join(radice, 'public', 'mani-in-pasta', 'wasm');
mkdirSync(a, { recursive: true });
for (const file of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
  if (!existsSync(join(da, file))) {
    console.error(`copia-mani: manca ${file} in node_modules. Lancia prima npm install.`);
    process.exit(1);
  }
  copyFileSync(join(da, file), join(a, file));
}
const modello = join(radice, 'public', 'mani-in-pasta', 'modelli', 'hand_landmarker.task');
if (!existsSync(modello) || statSync(modello).size < 1e6) {
  console.error('copia-mani: manca il modello delle mani in public/mani-in-pasta/modelli/.');
  process.exit(1);
}
console.log('copia-mani: file del riconoscimento mani al loro posto.');
