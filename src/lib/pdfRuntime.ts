import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';

let workerConfigured = false;

export function ensureOfflinePdfJsWorker(): void {
  if (workerConfigured) return;
  if (typeof window !== 'undefined') {
    pdfjsLib.GlobalWorkerOptions.workerSrc = '/offline-assets/pdfjs/pdf.worker.min.mjs';
  }
  workerConfigured = true;
}

export interface PdfLayoutTextItem {
  text: string;
  x: number; // left offset in PDF points
  y: number; // top-down offset in PDF points (0 = top of page)
  width: number;
  height: number;
  fontSize: number;
  fontName: string;
  isBold: boolean;
  isItalic: boolean;
}

export interface PdfPageLayout {
  pageNumber: number;
  width: number;
  height: number;
  items: PdfLayoutTextItem[];
}

export async function loadPdfJsDocument(
  bytes: Uint8Array,
  password?: string
): Promise<PDFDocumentProxy> {
  ensureOfflinePdfJsWorker();
  // Always clone bytes so transferring to the PDF.js worker does not detach caller memory.
  const copy = bytes.slice();
  const loadingTask = pdfjsLib.getDocument({
    data: copy,
    password: password || undefined,
    cMapUrl: typeof window !== 'undefined' ? '/offline-assets/pdfjs/cmaps/' : undefined,
    cMapPacked: true,
    standardFontDataUrl:
      typeof window !== 'undefined' ? '/offline-assets/pdfjs/standard_fonts/' : undefined,
    useSystemFonts: false,
    disableFontFace: false,
  });
  return loadingTask.promise;
}

export async function renderPdfPageToCanvas(
  pdfDoc: PDFDocumentProxy,
  pageNumber: number,
  scale = 1.5
): Promise<{ canvas: HTMLCanvasElement; widthPt: number; heightPt: number }> {
  const page = await pdfDoc.getPage(pageNumber);
  const baseViewport = page.getViewport({ scale: 1 });
  const renderViewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(renderViewport.width));
  canvas.height = Math.max(1, Math.round(renderViewport.height));

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('Unable to initialize 2D canvas context for local PDF rendering.');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvasContext: ctx,
    canvas,
    viewport: renderViewport,
  }).promise;

  page.cleanup();
  return {
    canvas,
    widthPt: baseViewport.width,
    heightPt: baseViewport.height,
  };
}

export async function canvasToImageBytes(
  canvas: HTMLCanvasElement,
  mimeType: 'image/jpeg' | 'image/png',
  quality = 0.85
): Promise<Uint8Array> {
  return new Promise<Uint8Array>((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode rendered PDF page canvas.'));
          return;
        }
        const buf = await blob.arrayBuffer();
        resolve(new Uint8Array(buf));
      },
      mimeType,
      mimeType === 'image/jpeg' ? quality : undefined
    );
  });
}

export async function extractPdfPageLayout(
  pdfDoc: PDFDocumentProxy,
  pageNumber: number
): Promise<PdfPageLayout> {
  const page = await pdfDoc.getPage(pageNumber);
  const viewport = page.getViewport({ scale: 1 });
  const textContent = await page.getTextContent();
  const styles = (textContent.styles || {}) as Record<
    string,
    { fontFamily?: string; ascent?: number; descent?: number }
  >;

  const items: PdfLayoutTextItem[] = [];

  for (const rawItem of textContent.items) {
    if (!('str' in rawItem)) continue;
    const str = rawItem.str;
    if (!str || !str.trim()) continue;

    const tx = rawItem.transform;
    const scaleX = Math.hypot(tx[0], tx[1]);
    const scaleY = Math.hypot(tx[2], tx[3]);
    const fontSize = Math.max(4, Math.round((scaleY || scaleX || 10) * 10) / 10);
    const x = tx[4];
    const baselineY = tx[5];
    const height = rawItem.height > 0 ? rawItem.height : fontSize;
    const width = rawItem.width > 0 ? rawItem.width : str.length * fontSize * 0.52;
    const topY = viewport.height - baselineY - height * 0.85;

    const fontName = rawItem.fontName || '';
    const styleFamily = styles[fontName]?.fontFamily || '';
    const combinedFont = `${fontName} ${styleFamily}`.toLowerCase();
    const isBold = /bold|black|heavy|semibold|demi|medi/.test(combinedFont);
    const isItalic = /italic|oblique|slant/.test(combinedFont);

    items.push({
      text: str,
      x,
      y: topY,
      width,
      height,
      fontSize,
      fontName,
      isBold,
      isItalic,
    });
  }

  page.cleanup();
  return {
    pageNumber,
    width: viewport.width,
    height: viewport.height,
    items,
  };
}

export async function destroyPdfJsDocument(pdfDoc: PDFDocumentProxy): Promise<void> {
  const disposable = pdfDoc as unknown as {
    destroy?: () => Promise<void>;
    cleanup?: () => Promise<void>;
  };
  if (typeof disposable.destroy === 'function') {
    await disposable.destroy();
  } else if (typeof disposable.cleanup === 'function') {
    await disposable.cleanup();
  }
}

export async function extractAllPdfLayouts(
  bytes: Uint8Array,
  password?: string,
  onProgress?: (pct: number, label: string) => void
): Promise<PdfPageLayout[]> {
  const pdfDoc = await loadPdfJsDocument(bytes, password);
  const layouts: PdfPageLayout[] = [];
  try {
    for (let p = 1; p <= pdfDoc.numPages; p++) {
      onProgress?.(Math.round((p / pdfDoc.numPages) * 100), `Analyzing page ${p} of ${pdfDoc.numPages}`);
      layouts.push(await extractPdfPageLayout(pdfDoc, p));
    }
  } finally {
    await destroyPdfJsDocument(pdfDoc);
  }
  return layouts;
}
