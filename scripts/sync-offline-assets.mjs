import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const outBase = path.join(rootDir, 'public', 'offline-assets');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyFileSafe(src, dest) {
  if (!fs.existsSync(src)) {
    console.warn(`[sync-offline-assets] Missing source file: ${src}`);
    return;
  }
  ensureDir(path.dirname(dest));
  fs.copyFileSync(src, dest);
}

function copyDirSafe(src, dest) {
  if (!fs.existsSync(src)) return;
  ensureDir(dest);
  fs.cpSync(src, dest, { recursive: true, force: true });
}

// 1. PDF.js worker, cmaps, and standard fonts (100% local, zero CDN)
const pdfjsRoot = path.join(rootDir, 'node_modules', 'pdfjs-dist');
copyFileSafe(
  path.join(pdfjsRoot, 'build', 'pdf.worker.min.mjs'),
  path.join(outBase, 'pdfjs', 'pdf.worker.min.mjs')
);
copyDirSafe(
  path.join(pdfjsRoot, 'cmaps'),
  path.join(outBase, 'pdfjs', 'cmaps')
);
copyDirSafe(
  path.join(pdfjsRoot, 'standard_fonts'),
  path.join(outBase, 'pdfjs', 'standard_fonts')
);

// 2. Tesseract.js worker, WASM cores, and local English traineddata (100% local, zero CDN)
const tessWorkerSrc = path.join(rootDir, 'node_modules', 'tesseract.js', 'dist', 'worker.min.js');
copyFileSafe(tessWorkerSrc, path.join(outBase, 'ocr', 'worker.min.js'));

const tessCoreDir = path.join(rootDir, 'node_modules', 'tesseract.js-core');
const coreFiles = [
  'tesseract-core.wasm.js',
  'tesseract-core.wasm',
  'tesseract-core-lstm.wasm.js',
  'tesseract-core-lstm.wasm',
  'tesseract-core-simd.wasm.js',
  'tesseract-core-simd.wasm',
  'tesseract-core-simd-lstm.wasm.js',
  'tesseract-core-simd-lstm.wasm',
];
for (const file of coreFiles) {
  copyFileSafe(path.join(tessCoreDir, file), path.join(outBase, 'ocr', 'core', file));
}

const langBestSrc = path.join(
  rootDir,
  'node_modules',
  '@tesseract.js-data',
  'eng',
  '4.0.0_best_int',
  'eng.traineddata.gz'
);
copyFileSafe(langBestSrc, path.join(outBase, 'ocr', 'lang', 'eng.traineddata.gz'));

console.log('[sync-offline-assets] Bundled all PDF.js and Tesseract OCR assets locally into public/offline-assets.');
