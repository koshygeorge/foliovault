# FolioVault — Unified Skills Architecture

FolioVault is architected as a **single unified offline application** composed of **eight modular document skills** running on a shared zero-persistence, air-gapped client runtime.

---

## 1. Shared Offline & Security Runtime

All skills execute strictly inside local browser volatile memory (`Uint8Array` / `ArrayBuffer`) and inherit three platform-level guarantees:

| Control | Implementation | Purpose |
| :--- | :--- | :--- |
| **Strict Content Security Policy** | `index.html` (`default-src 'self' blob: data:; connect-src 'self' blob: data:;`) | Blocks external network connections at the browser engine level. |
| **Runtime Air-Gap Network Guard** | `src/lib/security.ts` (`installOfflineNetworkGuard`) | Intercepts `fetch`, `XMLHttpRequest`, and `navigator.sendBeacon` to reject any non-local origin and record violations. |
| **Zero-Persistence Memory Registry** | `src/lib/security.ts` (`trackBuffer`, `releaseBuffer`, `purgeAllSessionMemory`) | Tracks every active byte buffer and Object URL; zeroes bytes (`fill(0)`) and clears browser storage on Clear File, Purge Session Memory, or tab unload. |
| **Local Asset Bundling** | `scripts/sync-offline-assets.mjs` | Copies PDF.js workers, cmaps, standard fonts, Tesseract workers, WASM cores, and `eng.traineddata.gz` into `public/offline-assets/` so zero CDN requests occur. |

---

## 2. Unified Skill Catalog

### Skill 01 — Compress PDF (`src/skills/pdfCoreSkills.ts :: compressPdf`)
- **Category**: PDF Operations
- **Inputs**: Single `.pdf` file + preset (`lossless`, `balanced`, `compact`, `custom` DPI/JPEG quality) + optional metadata stripping.
- **Outputs**: Compressed `.pdf` file with exact original vs. compressed byte metrics and savings percentage.
- **Offline Engine**: `@cantoo/pdf-lib` object-stream compaction (`useObjectStreams: true`) and `pdfjs-dist` offscreen `<canvas>` JPEG resampling.
- **Fidelity Guarantee**: Lossless mode retains 100% vector text and automatically keeps the original if the PDF is already optimal. Resampling modes preserve exact original page point dimensions.

### Skill 02 — Merge PDFs (`src/skills/pdfCoreSkills.ts :: mergePdfs`)
- **Category**: PDF Operations
- **Inputs**: 2 or more `.pdf` files, drag/button ordering, and optional per-file page range expressions (e.g., `1-3, 5`).
- **Outputs**: Single consolidated `.pdf` file.
- **Offline Engine**: `@cantoo/pdf-lib` (`copyPages`) vector compositor.
- **Fidelity Guarantee**: 100% lossless vector merging across mixed page orientations and sizes.

### Skill 03 — Split PDF (`src/skills/pdfCoreSkills.ts :: splitPdf`)
- **Category**: PDF Operations
- **Inputs**: Single `.pdf` file + strategy (`all` individual pages, `ranges` custom groups, `interval` fixed page chunks, or `extract` selected pages).
- **Outputs**: Separate `.pdf` files downloadable individually or as a single locally generated `.zip` archive (`bundleFilesAsZip`).
- **Offline Engine**: `@cantoo/pdf-lib` + `JSZip` DEFLATE archiver.
- **Fidelity Guarantee**: Exact vector page extraction with zero rasterization loss.

### Skill 04 — Unlock Password-Protected PDF (`src/skills/pdfCoreSkills.ts :: unlockPdf`)
- **Category**: PDF Operations
- **Inputs**: Encrypted `.pdf` file + authorized password.
- **Outputs**: Permanently unlocked `.pdf` with user/owner passwords and copying/printing restrictions removed.
- **Offline Engine**: Dual-path decryption — primary lossless vector decryption via `@cantoo/pdf-lib`, with automatic fallback to `pdfjs-dist` extended AES-256 R6 decryption.
- **Security Invariant**: Password stays solely in transient component state and is cleared immediately upon successful unlock; never logged or stored.

### Skill 05 — PDF to Word & PowerPoint (`src/skills/officeConversionSkills.ts :: convertPdfToWord, convertPdfToPptx`)
- **Category**: Format Conversion
- **Inputs**: Single `.pdf` file + fidelity mode (`editable` vs. `layout`/`visual`).
- **Outputs**: Native `.docx` Word document or `.pptx` PowerPoint presentation.
- **Offline Engine**: `pdfjs-dist` coordinate text/style extractor + `docx` + `PptxGenJS`.
- **Fidelity Guarantee**:
  - **Editable Mode**: Preserves headings, bold/italic runs, positioned slide text frames, and native editable Word/PowerPoint tables.
  - **Layout / Visual Mode**: Guarantees zero graphical distortion by matching exact page/slide dimensions and attaching full extracted text into PowerPoint speaker notes.

### Skill 06 — Word & PowerPoint to PDF (`src/skills/officeConversionSkills.ts :: convertWordToPdf, convertPptxToPdf`)
- **Category**: Format Conversion
- **Inputs**: `.docx` Word document or `.pptx` PowerPoint presentation.
- **Outputs**: Clean selectable-text vector `.pdf` matching document or slide geometry.
- **Offline Engine**: `JSZip` + browser XML `DOMParser` OOXML reader (`word/document.xml`, `ppt/presentation.xml`, `ppt/slides/slide*.xml`, embedded media relationships) + `@cantoo/pdf-lib` vector renderer.
- **Fidelity Guarantee**: Preserves heading hierarchy, word-wrapped paragraphs, bold/italic styles, bordered native tables, exact slide EMU aspect ratios, and embedded PNG/JPEG images.

### Skill 07 — PDF Tables & Numerical Data to Excel (`src/skills/tableExcelSkill.ts`)
- **Category**: Format Conversion
- **Inputs**: Single `.pdf` file + interactive Row Tolerance and Column Split Gap controls + inline pre-export cell editing.
- **Outputs**: Multi-sheet `.xlsx` Excel workbook with auto-sized columns.
- **Offline Engine**: Coordinate interval-projection table detector + typed value parser + `xlsx` (SheetJS).
- **Fidelity Guarantee**:
  - Projects horizontal X-intervals across all table rows so sparse subtotal rows place every value in its exact column.
  - Converts currencies (`$1,250.50`, `($43,650.00)`), percentages (`11.6%`), and formatted numbers into native Excel numeric cells (`t: 'n'`) with matching number format codes (`numFmt`) while preserving leading-zero IDs (e.g., `00412`) as strings.

### Skill 08 — Offline Scanned Document OCR (`src/skills/ocrSkill.ts`)
- **Category**: Optical Recognition
- **Inputs**: Scanned image-only `.pdf` (single or multi-page) or scanned image (`.png`, `.jpg`, `.webp`).
- **Outputs**: Editable recognized text, `.txt` download, `.docx` Word document, and **Searchable PDF** (original scanned page image overlaid with invisible selectable OCR text positioned at word bounding boxes).
- **Offline Engine**: Local `tesseract.js` LSTM WASM core + bundled `eng.traineddata.gz` served strictly from `/offline-assets/ocr/` with `cacheMethod: 'none'`.
- **Security Invariant**: Zero CDN fetches and zero IndexedDB persistence of scanned pages or language models.

---

## 3. Built-In Offline Sample Generator (`src/skills/sampleGenerator.ts`)

To streamline local verification and air-gapped testing without external test files, FolioVault includes an offline in-RAM generator for:
- Multi-page Financial Report PDF (with aligned currency/percentage/sparse subtotal tables)
- Encrypted Password-Protected PDF (`password: vault2026`)
- Rasterized Scanned Receipt PDF (zero embedded text layer for OCR testing)
- Structured Word `.docx` document
- Multi-slide PowerPoint `.pptx` deck
