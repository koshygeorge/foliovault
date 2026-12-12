import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';
import { Document, Packer, PageBreak, Paragraph, TextRun } from 'docx';
import { createWorker, OEM } from 'tesseract.js';
import {
  canvasToImageBytes,
  destroyPdfJsDocument,
  loadPdfJsDocument,
  renderPdfPageToCanvas,
} from '../lib/pdfRuntime';

export interface OcrWordBox {
  text: string;
  bbox: { x0: number; y0: number; x1: number; y1: number };
  confidence: number;
}

export interface OcrPageResult {
  pageNumber: number;
  text: string;
  confidence: number;
  widthPx: number;
  heightPx: number;
  widthPt: number;
  heightPt: number;
  imageBytes: Uint8Array;
  words: OcrWordBox[];
}

export interface OcrDocumentResult {
  pages: OcrPageResult[];
  combinedText: string;
  averageConfidence: number;
}

interface RenderableSourcePage {
  pageNumber: number;
  imageBytes: Uint8Array;
  widthPx: number;
  heightPx: number;
  widthPt: number;
  heightPt: number;
}

async function decodeImageFileToPng(bytes: Uint8Array, mimeType: string): Promise<RenderableSourcePage> {
  const safeCopy = new Uint8Array(bytes.byteLength);
  safeCopy.set(bytes);
  const blob = new Blob([safeCopy], { type: mimeType || 'image/png' });
  const url = URL.createObjectURL(blob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode scanned image file.'));
      el.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || 1000;
    canvas.height = img.naturalHeight || 1000;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Unable to initialize canvas for OCR image preprocessing.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);

    const pngBytes = await canvasToImageBytes(canvas, 'image/png');
    const widthPx = canvas.width;
    const heightPx = canvas.height;
    canvas.width = 0;
    canvas.height = 0;

    // Normalize points around 150 DPI equivalent
    const widthPt = (widthPx / 150) * 72;
    const heightPt = (heightPx / 150) * 72;
    return {
      pageNumber: 1,
      imageBytes: pngBytes,
      widthPx,
      heightPx,
      widthPt,
      heightPt,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Runs 100% offline OCR using strictly bundled local worker, WASM core, and English traineddata
 * with zero IndexedDB caching (cacheMethod: 'none') and zero network requests.
 */
export async function runOfflineOcr(
  fileBytes: Uint8Array,
  mimeType: string,
  options: { dpiScale?: number } = {},
  onProgress?: (pct: number, message: string) => void
): Promise<OcrDocumentResult> {
  const sourcePages: RenderableSourcePage[] = [];
  const isPdf = mimeType === 'application/pdf';

  if (isPdf) {
    onProgress?.(5, 'Rendering scanned PDF pages locally...');
    const pdfJsDoc = await loadPdfJsDocument(fileBytes);
    const scale = options.dpiScale ?? 2.1; // ~150 DPI crisp OCR input
    try {
      for (let p = 1; p <= pdfJsDoc.numPages; p++) {
        onProgress?.(
          5 + Math.round((p / pdfJsDoc.numPages) * 20),
          `Rasterizing page ${p} of ${pdfJsDoc.numPages} for OCR...`
        );
        const { canvas, widthPt, heightPt } = await renderPdfPageToCanvas(pdfJsDoc, p, scale);
        const pngBytes = await canvasToImageBytes(canvas, 'image/png');
        const widthPx = canvas.width;
        const heightPx = canvas.height;
        canvas.width = 0;
        canvas.height = 0;
        sourcePages.push({
          pageNumber: p,
          imageBytes: pngBytes,
          widthPx,
          heightPx,
          widthPt,
          heightPt,
        });
      }
    } finally {
      await destroyPdfJsDocument(pdfJsDoc);
    }
  } else {
    onProgress?.(10, 'Preparing scanned image for offline OCR...');
    sourcePages.push(await decodeImageFileToPng(fileBytes, mimeType));
  }

  onProgress?.(28, 'Initializing local Tesseract WASM engine...');
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const worker = await createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: `${origin}/offline-assets/ocr/worker.min.js`,
    corePath: `${origin}/offline-assets/ocr/core`,
    langPath: `${origin}/offline-assets/ocr/lang`,
    workerBlobURL: false,
    cacheMethod: 'none',
    gzip: true,
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        // Progress is updated per page loop below
      }
    },
  });

  const results: OcrPageResult[] = [];
  try {
    for (let i = 0; i < sourcePages.length; i++) {
      const sp = sourcePages[i];
      onProgress?.(
        30 + Math.round((i / sourcePages.length) * 65),
        `Recognizing text on page ${sp.pageNumber} of ${sourcePages.length}...`
      );

      const safeCopy = new Uint8Array(sp.imageBytes.byteLength);
      safeCopy.set(sp.imageBytes);
      const blob = new Blob([safeCopy], { type: 'image/png' });

      const { data } = await worker.recognize(blob, {}, { blocks: true });

      const words: OcrWordBox[] = [];
      const blocks = data.blocks || [];
      for (const block of blocks) {
        for (const para of block.paragraphs || []) {
          for (const line of para.lines || []) {
            for (const word of line.words || []) {
              if (word.text && word.text.trim()) {
                words.push({
                  text: word.text.trim(),
                  bbox: word.bbox,
                  confidence: word.confidence,
                });
              }
            }
          }
        }
      }

      results.push({
        pageNumber: sp.pageNumber,
        text: (data.text || '').trim(),
        confidence: Math.round((data.confidence || 0) * 10) / 10,
        widthPx: sp.widthPx,
        heightPx: sp.heightPx,
        widthPt: sp.widthPt,
        heightPt: sp.heightPt,
        imageBytes: sp.imageBytes,
        words,
      });
    }
  } finally {
    await worker.terminate();
  }

  onProgress?.(100, 'Offline OCR complete.');
  const combinedText = results
    .map((p) => (results.length > 1 ? `--- Page ${p.pageNumber} ---\n${p.text}` : p.text))
    .join('\n\n');
  const averageConfidence =
    results.length > 0
      ? Math.round(
          (results.reduce((sum, p) => sum + p.confidence, 0) / results.length) * 10
        ) / 10
      : 0;

  return {
    pages: results,
    combinedText,
    averageConfidence,
  };
}

function toSafeAscii(str: string): string {
  return str.replace(/[^\x20-\x7E]/g, ' ').trim();
}

/**
 * Builds a Searchable PDF by placing the original scanned page image and overlaying
 * an invisible selectable OCR text layer positioned at each recognized word's bounding box.
 */
export async function buildSearchablePdfFromOcr(ocr: OcrDocumentResult): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

  for (const p of ocr.pages) {
    const page = pdfDoc.addPage([p.widthPt, p.heightPt]);
    const embeddedImg = await pdfDoc.embedPng(p.imageBytes);

    page.drawImage(embeddedImg, {
      x: 0,
      y: 0,
      width: p.widthPt,
      height: p.heightPt,
    });

    const scaleX = p.widthPt / Math.max(1, p.widthPx);
    const scaleY = p.heightPt / Math.max(1, p.heightPx);

    for (const word of p.words) {
      const safe = toSafeAscii(word.text);
      if (!safe) continue;
      const x = word.bbox.x0 * scaleX;
      const boxH = Math.max(6, (word.bbox.y1 - word.bbox.y0) * scaleY);
      const y = p.heightPt - word.bbox.y1 * scaleY;
      const fontSize = Math.max(6, Math.min(36, boxH * 0.85));

      page.drawText(safe, {
        x: Math.max(0, x),
        y: Math.max(0, y),
        size: fontSize,
        font,
        color: rgb(0, 0, 0),
        opacity: 0.001, // Invisible visually while remaining selectable & searchable in PDF viewers
      });
    }
  }

  return pdfDoc.save({ useObjectStreams: true });
}

export async function buildWordFromOcr(ocr: OcrDocumentResult): Promise<Uint8Array> {
  const children: Paragraph[] = [];
  ocr.pages.forEach((p, idx) => {
    const lines = p.text.split(/\r?\n/);
    for (const line of lines) {
      children.push(
        new Paragraph({
          spacing: { after: 100 },
          children: [new TextRun({ text: line, size: 22, font: 'Calibri' })],
        })
      );
    }
    if (idx < ocr.pages.length - 1) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }
  });

  const doc = new Document({ sections: [{ children }] });
  const blob = await Packer.toBlob(doc);
  return new Uint8Array(await blob.arrayBuffer());
}
