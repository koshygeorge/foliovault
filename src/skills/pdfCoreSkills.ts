import { PDFDocument } from '@cantoo/pdf-lib';
import JSZip from 'jszip';
import {
  canvasToImageBytes,
  destroyPdfJsDocument,
  loadPdfJsDocument,
  renderPdfPageToCanvas,
} from '../lib/pdfRuntime';
import { sanitizeFilenameBase } from '../lib/security';

export type CompressionPreset = 'lossless' | 'balanced' | 'compact' | 'custom';

export interface CompressPdfOptions {
  preset: CompressionPreset;
  dpi?: number;
  jpegQuality?: number;
  stripMetadata?: boolean;
}

export interface CompressPdfResult {
  bytes: Uint8Array;
  originalSize: number;
  compressedSize: number;
  savingsPercent: number;
  pageCount: number;
  methodUsed: string;
  keptOriginal: boolean;
}

export async function compressPdf(
  bytes: Uint8Array,
  options: CompressPdfOptions,
  onProgress?: (pct: number, message: string) => void
): Promise<CompressPdfResult> {
  const originalSize = bytes.byteLength;

  if (options.preset === 'lossless') {
    onProgress?.(25, 'Rebuilding internal PDF object streams...');
    const pdfDoc = await PDFDocument.load(bytes, { updateMetadata: false });
    const pageCount = pdfDoc.getPageCount();
    if (options.stripMetadata !== false) {
      pdfDoc.setTitle('');
      pdfDoc.setAuthor('');
      pdfDoc.setSubject('');
      pdfDoc.setKeywords([]);
      pdfDoc.setCreator('');
      pdfDoc.setProducer('');
    }
    onProgress?.(70, 'Serializing compressed streams...');
    const optimized = await pdfDoc.save({
      useObjectStreams: true,
      addDefaultPage: false,
      objectsPerTick: 100,
    });
    onProgress?.(100, 'Optimization complete.');

    const keptOriginal = optimized.byteLength >= originalSize;
    const finalBytes = keptOriginal ? bytes.slice() : optimized;
    const savingsPercent =
      originalSize > 0
        ? Math.max(0, ((originalSize - finalBytes.byteLength) / originalSize) * 100)
        : 0;

    return {
      bytes: finalBytes,
      originalSize,
      compressedSize: finalBytes.byteLength,
      savingsPercent,
      pageCount,
      methodUsed: keptOriginal
        ? 'Lossless stream check (already optimal)'
        : 'Lossless object-stream optimization',
      keptOriginal,
    };
  }

  // Rasterized resampling compression (Balanced, Compact, or Custom DPI/Quality)
  const dpi =
    options.preset === 'balanced'
      ? 125
      : options.preset === 'compact'
        ? 85
        : Math.max(50, Math.min(220, options.dpi ?? 110));
  const quality =
    options.preset === 'balanced'
      ? 0.72
      : options.preset === 'compact'
        ? 0.5
        : Math.max(0.25, Math.min(0.95, options.jpegQuality ?? 0.68));
  const scale = dpi / 72;

  const pdfJsDoc = await loadPdfJsDocument(bytes);
  const outDoc = await PDFDocument.create();
  const pageCount = pdfJsDoc.numPages;

  try {
    for (let i = 1; i <= pageCount; i++) {
      onProgress?.(
        Math.round(((i - 0.5) / pageCount) * 85),
        `Resampling page ${i} of ${pageCount} at ${dpi} DPI...`
      );
      const { canvas, widthPt, heightPt } = await renderPdfPageToCanvas(pdfJsDoc, i, scale);
      const jpegBytes = await canvasToImageBytes(canvas, 'image/jpeg', quality);
      // Immediately release canvas backing store
      canvas.width = 0;
      canvas.height = 0;

      const embedded = await outDoc.embedJpg(jpegBytes);
      const page = outDoc.addPage([widthPt, heightPt]);
      page.drawImage(embedded, {
        x: 0,
        y: 0,
        width: widthPt,
        height: heightPt,
      });
    }
  } finally {
    await destroyPdfJsDocument(pdfJsDoc);
  }

  onProgress?.(92, 'Packing compressed PDF...');
  const compressed = await outDoc.save({ useObjectStreams: true });
  onProgress?.(100, 'Compression complete.');

  const savingsPercent =
    originalSize > 0
      ? ((originalSize - compressed.byteLength) / originalSize) * 100
      : 0;

  return {
    bytes: compressed,
    originalSize,
    compressedSize: compressed.byteLength,
    savingsPercent,
    pageCount,
    methodUsed: `Resampled at ${dpi} DPI · JPEG ${Math.round(quality * 100)}%`,
    keptOriginal: false,
  };
}

/**
 * Parses 1-indexed page ranges like "1-3, 5, 8-10" into sorted, unique 0-indexed page numbers.
 */
export function parsePageRangeExpression(expr: string, maxPages: number): number[] {
  const cleaned = expr.trim();
  if (!cleaned) {
    return Array.from({ length: maxPages }, (_, idx) => idx);
  }
  const indices = new Set<number>();
  const parts = cleaned.split(',').map((s) => s.trim()).filter(Boolean);

  for (const part of parts) {
    if (part.includes('-')) {
      const [startRaw, endRaw] = part.split('-').map((s) => s.trim());
      const start = Math.max(1, parseInt(startRaw, 10));
      const end = Math.min(maxPages, endRaw ? parseInt(endRaw, 10) : maxPages);
      if (Number.isNaN(start) || Number.isNaN(end) || start > end) {
        throw new Error(`Invalid page range "${part}" (document has ${maxPages} pages).`);
      }
      for (let p = start; p <= end; p++) {
        indices.add(p - 1);
      }
    } else {
      const pageNum = parseInt(part, 10);
      if (Number.isNaN(pageNum) || pageNum < 1 || pageNum > maxPages) {
        throw new Error(`Page "${part}" is out of range (1–${maxPages}).`);
      }
      indices.add(pageNum - 1);
    }
  }

  if (indices.size === 0) {
    throw new Error('No valid pages matched the specified range.');
  }
  return Array.from(indices).sort((a, b) => a - b);
}

export interface MergeSourceInput {
  name: string;
  bytes: Uint8Array;
  pageRange?: string;
}

export interface MergePdfResult {
  bytes: Uint8Array;
  totalPages: number;
  sourceCount: number;
}

export async function mergePdfs(
  sources: MergeSourceInput[],
  onProgress?: (pct: number, message: string) => void
): Promise<MergePdfResult> {
  if (sources.length < 2) {
    throw new Error('Add at least two PDF files to merge.');
  }

  const mergedDoc = await PDFDocument.create();
  let totalPages = 0;

  for (let i = 0; i < sources.length; i++) {
    const src = sources[i];
    onProgress?.(
      Math.round(((i + 0.5) / sources.length) * 85),
      `Merging ${src.name} (${i + 1} of ${sources.length})...`
    );
    const srcDoc = await PDFDocument.load(src.bytes);
    const pageIndices = parsePageRangeExpression(src.pageRange || '', srcDoc.getPageCount());
    const copiedPages = await mergedDoc.copyPages(srcDoc, pageIndices);
    copiedPages.forEach((p) => mergedDoc.addPage(p));
    totalPages += copiedPages.length;
  }

  onProgress?.(94, 'Writing merged PDF...');
  const mergedBytes = await mergedDoc.save({ useObjectStreams: true });
  onProgress?.(100, 'Merge complete.');

  return {
    bytes: mergedBytes,
    totalPages,
    sourceCount: sources.length,
  };
}

export type SplitMode = 'all' | 'ranges' | 'interval' | 'extract';

export interface SplitPdfOptions {
  mode: SplitMode;
  rangesExpression?: string; // e.g., "1-3; 4-6; 7-10" or "1-3, 4-6"
  interval?: number;
  selectedPages?: number[]; // 1-based page numbers for 'extract'
}

export interface SplitOutputFile {
  filename: string;
  bytes: Uint8Array;
  pageRangeLabel: string;
  pageCount: number;
}

export async function splitPdf(
  bytes: Uint8Array,
  originalFilename: string,
  options: SplitPdfOptions,
  onProgress?: (pct: number, message: string) => void
): Promise<SplitOutputFile[]> {
  const srcDoc = await PDFDocument.load(bytes);
  const totalPages = srcDoc.getPageCount();
  const baseName = sanitizeFilenameBase(originalFilename);
  const groups: { label: string; indices: number[] }[] = [];

  if (options.mode === 'all') {
    for (let i = 0; i < totalPages; i++) {
      groups.push({ label: `page_${String(i + 1).padStart(3, '0')}`, indices: [i] });
    }
  } else if (options.mode === 'interval') {
    const step = Math.max(1, Math.floor(options.interval || 1));
    for (let start = 0; start < totalPages; start += step) {
      const end = Math.min(totalPages - 1, start + step - 1);
      const indices: number[] = [];
      for (let k = start; k <= end; k++) indices.push(k);
      groups.push({
        label: start === end ? `p${start + 1}` : `p${start + 1}-p${end + 1}`,
        indices,
      });
    }
  } else if (options.mode === 'extract') {
    const selected = (options.selectedPages || [])
      .filter((p) => p >= 1 && p <= totalPages)
      .sort((a, b) => a - b);
    if (selected.length === 0) {
      throw new Error('Select at least one page to extract.');
    }
    groups.push({
      label: `extracted_${selected.length}p`,
      indices: selected.map((p) => p - 1),
    });
  } else {
    // 'ranges': separate files by semicolon or comma groups
    const raw = (options.rangesExpression || '').trim();
    if (!raw) {
      throw new Error('Enter page ranges such as "1-2, 3-5" or "1-3; 4,6".');
    }
    const segments = raw.includes(';')
      ? raw.split(';').map((s) => s.trim()).filter(Boolean)
      : raw.split(',').map((s) => s.trim()).filter(Boolean);

    segments.forEach((seg, idx) => {
      const indices = parsePageRangeExpression(seg, totalPages);
      const cleanLabel = seg.replace(/\s+/g, '').replace(/[^0-9,-]/g, '') || `part${idx + 1}`;
      groups.push({ label: `pages_${cleanLabel}`, indices });
    });
  }

  const outputs: SplitOutputFile[] = [];
  for (let i = 0; i < groups.length; i++) {
    const grp = groups[i];
    onProgress?.(
      Math.round(((i + 1) / groups.length) * 100),
      `Creating split file ${i + 1} of ${groups.length}...`
    );
    const outDoc = await PDFDocument.create();
    const copied = await outDoc.copyPages(srcDoc, grp.indices);
    copied.forEach((p) => outDoc.addPage(p));
    const outBytes = await outDoc.save({ useObjectStreams: true });
    outputs.push({
      filename: `${baseName}_${grp.label}.pdf`,
      bytes: outBytes,
      pageRangeLabel: grp.indices.map((idx) => idx + 1).join(', '),
      pageCount: grp.indices.length,
    });
  }

  return outputs;
}

export async function bundleFilesAsZip(
  files: { filename: string; bytes: Uint8Array }[]
): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const file of files) {
    zip.file(file.filename, file.bytes);
  }
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export interface PdfInspectionResult {
  isEncrypted: boolean;
  requiresUserPassword: boolean;
  pageCount: number | null;
}

export async function inspectPdfProtection(bytes: Uint8Array): Promise<PdfInspectionResult> {
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: false });
    return {
      isEncrypted: doc.isEncrypted,
      requiresUserPassword: false,
      pageCount: doc.getPageCount(),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message.toLowerCase() : '';
    if (message.includes('encrypt') || message.includes('password') || message.includes('decrypt')) {
      return {
        isEncrypted: true,
        requiresUserPassword: true,
        pageCount: null,
      };
    }
    // Try loading with ignoreEncryption to see if owner-restricted only
    try {
      const ignored = await PDFDocument.load(bytes, { ignoreEncryption: true });
      return {
        isEncrypted: true,
        requiresUserPassword: true,
        pageCount: ignored.getPageCount(),
      };
    } catch {
      throw err;
    }
  }
}

export interface UnlockPdfResult {
  bytes: Uint8Array;
  pageCount: number;
  method: 'vector-decryption' | 'rendered-fallback';
}

export async function unlockPdf(
  bytes: Uint8Array,
  password: string,
  onProgress?: (pct: number, message: string) => void
): Promise<UnlockPdfResult> {
  onProgress?.(20, 'Verifying password locally in memory...');

  // Strategy 1: Lossless vector decryption via @cantoo/pdf-lib (preserves selectable text, forms, vectors)
  try {
    const encryptedDoc = await PDFDocument.load(bytes, {
      password: password || undefined,
      ignoreEncryption: false,
    });
    const pageCount = encryptedDoc.getPageCount();
    onProgress?.(60, `Decrypting ${pageCount} pages into clean unprotected PDF...`);

    const unlockedDoc = await PDFDocument.create();
    const indices = Array.from({ length: pageCount }, (_, i) => i);
    const copiedPages = await unlockedDoc.copyPages(encryptedDoc, indices);
    copiedPages.forEach((p) => unlockedDoc.addPage(p));

    const outBytes = await unlockedDoc.save({ useObjectStreams: true });
    onProgress?.(100, 'PDF unlocked cleanly without quality loss.');
    return {
      bytes: outBytes,
      pageCount,
      method: 'vector-decryption',
    };
  } catch (primaryErr) {
    const msg = primaryErr instanceof Error ? primaryErr.message.toLowerCase() : '';
    if (msg.includes('password') && !password) {
      throw new Error('This PDF requires a user password to unlock.');
    }

    // Strategy 2: Fallback using PDF.js decryption engine (supports AES-256 R6 revisions)
    if (typeof document === 'undefined') {
      throw new Error('Incorrect password or unsupported encryption algorithm.');
    }

    onProgress?.(40, 'Using extended AES-256 decryption engine...');
    let pdfJsDoc;
    try {
      pdfJsDoc = await loadPdfJsDocument(bytes, password);
    } catch {
      throw new Error('Incorrect password. Please verify the password and try again.');
    }

    const unlockedDoc = await PDFDocument.create();
    const pageCount = pdfJsDoc.numPages;

    try {
      for (let i = 1; i <= pageCount; i++) {
        onProgress?.(
          40 + Math.round((i / pageCount) * 55),
          `Reconstructing decrypted page ${i} of ${pageCount}...`
        );
        const { canvas, widthPt, heightPt } = await renderPdfPageToCanvas(pdfJsDoc, i, 2.0);
        const pngBytes = await canvasToImageBytes(canvas, 'image/png');
        canvas.width = 0;
        canvas.height = 0;

        const img = await unlockedDoc.embedPng(pngBytes);
        const page = unlockedDoc.addPage([widthPt, heightPt]);
        page.drawImage(img, { x: 0, y: 0, width: widthPt, height: heightPt });
      }
    } finally {
      await destroyPdfJsDocument(pdfJsDoc);
    }

    const outBytes = await unlockedDoc.save({ useObjectStreams: true });
    onProgress?.(100, 'PDF unlocked.');
    return {
      bytes: outBytes,
      pageCount,
      method: 'rendered-fallback',
    };
  }
}
