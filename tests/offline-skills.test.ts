import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';
import * as XLSX from 'xlsx';
import {
  bundleFilesAsZip,
  compressPdf,
  inspectPdfProtection,
  mergePdfs,
  parsePageRangeExpression,
  splitPdf,
  unlockPdf,
} from '../src/skills/pdfCoreSkills';
import {
  buildExcelWorkbookBytes,
  detectTablesFromPageLayout,
  parseTableCellValue,
} from '../src/skills/tableExcelSkill';
import type { PdfPageLayout } from '../src/lib/pdfRuntime';

async function createTestPdf(pageLabels: string[], password?: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const label of pageLabels) {
    const page = doc.addPage([612, 792]);
    page.drawText(label, { x: 50, y: 720, size: 16, font, color: rgb(0, 0, 0) });
  }
  if (password) {
    await doc.encrypt({
      userPassword: password,
      ownerPassword: `${password}_owner`,
    });
  }
  return doc.save({ useObjectStreams: false });
}

async function runTests() {
  console.log('Running FolioVault offline skills test suite...\n');

  // 1. Offline assets & CSP air-gap verification
  const rootDir = process.cwd();
  const requiredAssets = [
    'public/offline-assets/pdfjs/pdf.worker.min.mjs',
    'public/offline-assets/ocr/worker.min.js',
    'public/offline-assets/ocr/core/tesseract-core-lstm.wasm',
    'public/offline-assets/ocr/lang/eng.traineddata.gz',
  ];
  for (const rel of requiredAssets) {
    const full = path.join(rootDir, rel);
    assert.ok(fs.existsSync(full), `Missing local offline asset: ${rel}`);
  }
  const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf-8');
  assert.ok(
    indexHtml.includes("connect-src 'self' blob: data:"),
    'index.html must enforce strict offline Content-Security-Policy'
  );
  assert.ok(
    !indexHtml.includes('fonts.googleapis.com') && !indexHtml.includes('cdn.jsdelivr.net'),
    'index.html must not reference any external CDNs'
  );
  console.log('✓ 1. Offline assets & strict CSP air-gap checks passed');

  // 2. Lossless PDF Compression
  const samplePdf = await createTestPdf(['Page 1 Financial Report', 'Page 2 Operations', 'Page 3 Signoff']);
  const compressed = await compressPdf(samplePdf, { preset: 'lossless', stripMetadata: true });
  assert.equal(compressed.pageCount, 3);
  assert.ok(compressed.compressedSize > 0 && compressed.compressedSize <= samplePdf.byteLength);
  const reloadedCompressed = await PDFDocument.load(compressed.bytes);
  assert.equal(reloadedCompressed.getPageCount(), 3);
  console.log(
    `✓ 2. Lossless PDF compression passed (${samplePdf.byteLength} B -> ${compressed.compressedSize} B)`
  );

  // 3. Merge PDFs with per-file page ranges
  const pdfA = await createTestPdf(['A1', 'A2', 'A3']);
  const pdfB = await createTestPdf(['B1', 'B2']);
  const merged = await mergePdfs([
    { name: 'a.pdf', bytes: pdfA, pageRange: '1-2' },
    { name: 'b.pdf', bytes: pdfB, pageRange: '2' },
  ]);
  assert.equal(merged.totalPages, 3);
  const reloadedMerged = await PDFDocument.load(merged.bytes);
  assert.equal(reloadedMerged.getPageCount(), 3);
  console.log('✓ 3. PDF merging with custom page ranges passed (3 merged pages)');

  // 4. Split PDF (every page, ranges, interval, ZIP archive)
  assert.deepEqual(parsePageRangeExpression('1-2, 4', 5), [0, 1, 3]);
  const splitAll = await splitPdf(samplePdf, 'report.pdf', { mode: 'all' });
  assert.equal(splitAll.length, 3);
  const splitRanges = await splitPdf(samplePdf, 'report.pdf', {
    mode: 'ranges',
    rangesExpression: '1-2, 3',
  });
  assert.equal(splitRanges.length, 2);
  assert.equal(splitRanges[0].pageCount, 2);
  assert.equal(splitRanges[1].pageCount, 1);
  const zipBytes = await bundleFilesAsZip(splitAll);
  assert.ok(zipBytes.byteLength > 200, 'ZIP bundle should contain valid archive bytes');
  console.log('✓ 4. PDF splitting (all/ranges) & local ZIP bundling passed');

  // 5. Password-protected PDF detection & local unlocking
  const encryptedBytes = await createTestPdf(['Confidential Memo Page 1'], 'vault2026');
  const inspection = await inspectPdfProtection(encryptedBytes);
  assert.equal(inspection.isEncrypted, true, 'Encrypted PDF must be detected as encrypted');

  let wrongPasswordRejected = false;
  try {
    await unlockPdf(encryptedBytes, 'wrong_password');
  } catch {
    wrongPasswordRejected = true;
  }
  assert.equal(wrongPasswordRejected, true, 'Wrong password must be rejected');

  const unlocked = await unlockPdf(encryptedBytes, 'vault2026');
  assert.equal(unlocked.pageCount, 1);
  assert.equal(unlocked.method, 'vector-decryption');
  const unlockedInspection = await inspectPdfProtection(unlocked.bytes);
  assert.equal(unlockedInspection.isEncrypted, false, 'Unlocked PDF must have zero encryption');
  console.log('✓ 5. Encrypted PDF detection & lossless vector unlocking passed');

  // 6. Coordinate Table Detection (sparse subtotal alignment) & Typed Excel (.xlsx) Export
  assert.equal(parseTableCellValue('$1,420,500.00').value, 1420500);
  assert.equal(parseTableCellValue('$1,420,500.00').type, 'currency');
  assert.equal(parseTableCellValue('($43,650.00)').value, -43650);
  assert.equal(parseTableCellValue('11.6%').type, 'percent');
  assert.equal(parseTableCellValue('00412').type, 'string'); // Preserves leading-zero SKU code

  const mockLayout: PdfPageLayout = {
    pageNumber: 1,
    width: 612,
    height: 792,
    items: [
      // Section heading
      { text: 'Warehouse Cost Center Allocation', x: 50, y: 80, width: 220, height: 12, fontSize: 12, fontName: 'B', isBold: true, isItalic: false },
      // Row 0: Header
      { text: 'SKU Code', x: 50, y: 110, width: 55, height: 10, fontSize: 10, fontName: 'B', isBold: true, isItalic: false },
      { text: 'Facility', x: 175, y: 110, width: 45, height: 10, fontSize: 10, fontName: 'B', isBold: true, isItalic: false },
      { text: 'Units', x: 290, y: 110, width: 35, height: 10, fontSize: 10, fontName: 'B', isBold: true, isItalic: false },
      { text: 'Unit Cost', x: 395, y: 110, width: 50, height: 10, fontSize: 10, fontName: 'B', isBold: true, isItalic: false },
      { text: 'Extended Value', x: 485, y: 110, width: 75, height: 10, fontSize: 10, fontName: 'B', isBold: true, isItalic: false },
      // Row 1: Full row
      { text: '00412', x: 50, y: 134, width: 32, height: 10, fontSize: 10, fontName: 'R', isBold: false, isItalic: false },
      { text: 'Detroit Plant', x: 175, y: 134, width: 65, height: 10, fontSize: 10, fontName: 'R', isBold: false, isItalic: false },
      { text: '1,240', x: 290, y: 134, width: 28, height: 10, fontSize: 10, fontName: 'R', isBold: false, isItalic: false },
      { text: '$42.50', x: 395, y: 134, width: 36, height: 10, fontSize: 10, fontName: 'R', isBold: false, isItalic: false },
      { text: '$52,700.00', x: 485, y: 134, width: 56, height: 10, fontSize: 10, fontName: 'R', isBold: false, isItalic: false },
      // Row 2: Sparse subtotal row (Columns B and D intentionally empty!)
      { text: 'Subtotal', x: 50, y: 158, width: 45, height: 10, fontSize: 10, fontName: 'B', isBold: true, isItalic: false },
      { text: '1,240', x: 290, y: 158, width: 28, height: 10, fontSize: 10, fontName: 'B', isBold: true, isItalic: false },
      { text: '$52,700.00', x: 485, y: 158, width: 56, height: 10, fontSize: 10, fontName: 'B', isBold: true, isItalic: false },
    ],
  };

  const detectedTables = detectTablesFromPageLayout(mockLayout);
  assert.equal(detectedTables.length, 1);
  assert.equal(detectedTables[0].columnCount, 5);
  assert.equal(detectedTables[0].rows.length, 3);

  // Verify sparse subtotal landed strictly in Col A (0), Col C (2), and Col E (4)
  const subtotalRow = detectedTables[0].rows[2];
  assert.equal(subtotalRow[0].raw, 'Subtotal');
  assert.equal(subtotalRow[1].raw, '');
  assert.equal(subtotalRow[2].value, 1240);
  assert.equal(subtotalRow[3].raw, '');
  assert.equal(subtotalRow[4].value, 52700);

  // Build actual .xlsx bytes and verify workbook integrity via SheetJS readback
  const xlsxBytes = buildExcelWorkbookBytes(detectedTables);
  const wb = XLSX.read(xlsxBytes, { type: 'array' });
  assert.equal(wb.SheetNames.length, 1);
  const ws = wb.Sheets[wb.SheetNames[0]];
  assert.equal(ws['A2'].v, '00412');
  assert.equal(ws['A2'].t, 's');
  assert.equal(ws['C2'].v, 1240);
  assert.equal(ws['C2'].t, 'n');
  assert.equal(ws['E3'].v, 52700);
  assert.equal(ws['E3'].t, 'n');
  assert.equal(ws['B3'].v, '');
  console.log('✓ 6. Spatial table alignment & typed Excel (.xlsx) export passed');

  // 7. Documentation deliverables exist
  assert.ok(fs.existsSync(path.join(rootDir, 'PERSONA_ASSESSMENT.md')));
  assert.ok(fs.existsSync(path.join(rootDir, 'SKILLS.md')));
  assert.ok(fs.existsSync(path.join(rootDir, 'README.md')));
  console.log('✓ 7. Documentation deliverables (PERSONA_ASSESSMENT.md, SKILLS.md, README.md) verified');

  console.log('\nAll 7 offline test suites passed with zero network calls.');
}

runTests().catch((err) => {
  console.error('\nTest failure:', err);
  process.exit(1);
});
