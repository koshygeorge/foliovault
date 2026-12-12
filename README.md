# FolioVault — Completely Offline Local PDF & Document Workbench

FolioVault is a unified, 100% offline local web application for secure document operations with **zero internet transmission** and **zero data retention**. Every PDF, Word, PowerPoint, Excel, and OCR operation executes strictly inside local browser volatile memory.

## Unified Skills Included

1. **Compress PDF** — Lossless object-stream compaction or configurable DPI/JPEG resampling with exact byte savings.
2. **Merge PDFs** — Reorder multiple PDFs with optional per-file page ranges into one vector PDF.
3. **Split PDF** — Split every page, custom ranges, fixed intervals, or extracted pages (individual downloads or local `.zip`).
4. **Unlock PDF** — Decrypt password-protected PDFs locally and remove user/owner restrictions without storing passwords.
5. **PDF to Word & PowerPoint** — Convert PDFs to `.docx` or `.pptx` in Editable (structured headings/tables) or Exact Layout/Visual Fidelity mode.
6. **Word & PowerPoint to PDF** — Parse `.docx` and `.pptx` OOXML archives offline into selectable vector PDFs.
7. **Tables to Excel** — Coordinate-level spatial table detection with interactive pre-export cell editing and native Excel numeric/currency/percentage typing (`.xlsx`).
8. **Scanned Document OCR** — Bundled local Tesseract LSTM WASM + `eng.traineddata.gz` producing editable text, `.docx`, and **Searchable PDFs** with zero CDN calls and zero IndexedDB caching.

See [`SKILLS.md`](./SKILLS.md) for the complete technical architecture and [`PERSONA_ASSESSMENT.md`](./PERSONA_ASSESSMENT.md) for the multi-persona evaluation.

---

## Privacy & Air-Gap Security Architecture

- **Zero External Network Calls**: Strict HTML `Content-Security-Policy` (`connect-src 'self' blob: data:`) plus a runtime JavaScript network guard blocking non-local `fetch`, `XMLHttpRequest`, and `navigator.sendBeacon`.
- **Locally Bundled Fonts & Workers**: `Plus Jakarta Sans`, `IBM Plex Mono`, `pdfjs-dist` worker/cmaps/standard fonts, and `tesseract.js` WASM cores + `eng.traineddata.gz` are all bundled locally via `scripts/sync-offline-assets.mjs`.
- **Zero Persistence**: No backend database, no `localStorage`, no `IndexedDB` (`cacheMethod: 'none'`). Active `Uint8Array` buffers are explicitly overwritten with zeroes (`fill(0)`) on Clear File, Purge Session Memory, or tab unload.

---

## Local Deployment & Testing

### Prerequisites
- Node.js 20+ and npm

### 1. Install Dependencies & Sync Offline Assets
```bash
npm install
```
`postinstall` automatically runs `scripts/sync-offline-assets.mjs` to copy local PDF.js and Tesseract OCR WASM/language assets from `node_modules/` into `public/offline-assets/`.

### 2. Run Locally (Development Mode)
```bash
npm run dev
```
Open `http://localhost:3000`. Once started, you can disconnect from the internet completely—all 8 skills and built-in sample document generators work 100% offline.

### 3. Production Build & Offline Local Preview
```bash
npm run build
npm run preview
```
The compiled static bundle in `dist/` can be copied to any air-gapped workstation and served over `localhost`.

### 4. Run Automated Local Tests & Type Check
```bash
npm test
npm run lint
```
The local test suite (`tests/offline-skills.test.ts`) validates PDF compression, merging, splitting, ZIP bundling, password encryption/unlocking, coordinate table extraction (including sparse subtotal column alignment and typed Excel `.xlsx` cell verification), and offline asset / CSP air-gap compliance.
