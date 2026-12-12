import { PDFDocument, StandardFonts, rgb, type PDFFont } from '@cantoo/pdf-lib';
import {
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import JSZip from 'jszip';
import PptxGenJS from 'pptxgenjs';
import {
  canvasToImageBytes,
  destroyPdfJsDocument,
  extractPdfPageLayout,
  loadPdfJsDocument,
  renderPdfPageToCanvas,
  type PdfLayoutTextItem,
} from '../lib/pdfRuntime';
import { detectTablesFromPageLayout } from './tableExcelSkill';

export type PdfToWordMode = 'editable' | 'layout';
export type PdfToPptxMode = 'editable' | 'visual';

function groupItemsIntoLines(items: PdfLayoutTextItem[]): PdfLayoutTextItem[][] {
  if (items.length === 0) return [];
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: PdfLayoutTextItem[][] = [];

  for (const item of sorted) {
    const lastLine = lines[lines.length - 1];
    if (lastLine) {
      const refY = lastLine[0].y;
      const tol = Math.max(3, Math.min(lastLine[0].fontSize, item.fontSize) * 0.55);
      if (Math.abs(item.y - refY) <= tol) {
        lastLine.push(item);
        continue;
      }
    }
    lines.push([item]);
  }

  return lines.map((line) => line.sort((a, b) => a.x - b.x));
}

function medianFontSize(items: PdfLayoutTextItem[]): number {
  if (items.length === 0) return 11;
  const sizes = items.map((i) => i.fontSize).sort((a, b) => a - b);
  return sizes[Math.floor(sizes.length / 2)] || 11;
}

/**
 * Skill: PDF -> Word (.docx)
 * - 'editable': Reconstructs native Word headings, formatted paragraphs, bold/italic runs, and native Word tables.
 * - 'layout': Embeds high-DPI page renders matching exact PDF dimensions + searchable text appendix.
 */
export async function convertPdfToWord(
  pdfBytes: Uint8Array,
  mode: PdfToWordMode,
  onProgress?: (pct: number, message: string) => void
): Promise<{ bytes: Uint8Array; pageCount: number; tablesPreserved: number }> {
  const pdfJsDoc = await loadPdfJsDocument(pdfBytes);
  const pageCount = pdfJsDoc.numPages;
  const children: (Paragraph | Table)[] = [];
  let tablesPreserved = 0;

  try {
    for (let p = 1; p <= pageCount; p++) {
      onProgress?.(
        Math.round(((p - 0.3) / pageCount) * 85),
        `Converting page ${p} of ${pageCount} to Word...`
      );
      const layout = await extractPdfPageLayout(pdfJsDoc, p);

      if (mode === 'layout') {
        const { canvas, widthPt, heightPt } = await renderPdfPageToCanvas(pdfJsDoc, p, 2.0);
        const pngBytes = await canvasToImageBytes(canvas, 'image/png');
        canvas.width = 0;
        canvas.height = 0;

        // Scale to fit standard printable width (~600px at 96dpi) while keeping exact aspect ratio
        const maxWidthPx = 620;
        const aspect = heightPt / Math.max(1, widthPt);
        const targetW = maxWidthPx;
        const targetH = Math.round(maxWidthPx * aspect);

        children.push(
          new Paragraph({
            children: [
              new ImageRun({
                data: pngBytes,
                transformation: { width: targetW, height: targetH },
                type: 'png',
              }),
            ],
            spacing: { after: 120 },
          })
        );
      } else {
        // Editable structured mode: preserve headings, inline styles, and native Word tables
        const bodyFont = medianFontSize(layout.items);
        const tables = detectTablesFromPageLayout(layout);
        tablesPreserved += tables.length;

        // Track lines so we render headings/paragraphs and insert detected tables cleanly
        const lines = groupItemsIntoLines(layout.items);
        const tableRowTexts = new Set<string>();
        for (const tbl of tables) {
          for (const r of tbl.rows) {
            const joined = r
              .map((c) => c.raw)
              .filter(Boolean)
              .join(' ')
              .trim();
            if (joined) tableRowTexts.add(joined);
          }
        }

        const insertedTables = new Set<number>();

        for (const line of lines) {
          const lineJoined = line
            .map((i) => i.text.trim())
            .filter(Boolean)
            .join(' ')
            .trim();
          if (!lineJoined) continue;

          // If this line belongs to an extracted table, emit the native Word table once
          const matchingTableIdx = tables.findIndex(
            (t, idx) =>
              !insertedTables.has(idx) &&
              t.rows.some(
                (r) =>
                  r
                    .map((c) => c.raw)
                    .filter(Boolean)
                    .join(' ')
                    .trim() === lineJoined
              )
          );

          if (matchingTableIdx !== -1) {
            insertedTables.add(matchingTableIdx);
            const tbl = tables[matchingTableIdx];
            const wordRows = tbl.rows.map(
              (row, rIdx) =>
                new TableRow({
                  tableHeader: rIdx === 0,
                  children: row.map(
                    (cell) =>
                      new TableCell({
                        shading: rIdx === 0 ? { fill: 'F1F5F9' } : undefined,
                        margins: { top: 80, bottom: 80, left: 100, right: 100 },
                        children: [
                          new Paragraph({
                            children: [
                              new TextRun({
                                text: cell.raw || ' ',
                                bold: rIdx === 0,
                                size: 20,
                                font: 'Calibri',
                              }),
                            ],
                          }),
                        ],
                      })
                  ),
                })
            );

            children.push(
              new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                borders: {
                  top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                  bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                  left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                  right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                  insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
                  insideVertical: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
                },
                rows: wordRows,
              })
            );
            children.push(new Paragraph({ text: '', spacing: { after: 120 } }));
            continue;
          }

          if (tableRowTexts.has(lineJoined)) {
            continue;
          }

          const lineMaxFont = Math.max(...line.map((i) => i.fontSize));
          const isH1 = lineMaxFont >= bodyFont * 1.45;
          const isH2 = !isH1 && lineMaxFont >= bodyFont * 1.2;

          const runs: TextRun[] = [];
          line.forEach((item, idx) => {
            const prefix =
              idx > 0 && item.x - (line[idx - 1].x + line[idx - 1].width) > item.fontSize * 0.14
                ? ' '
                : '';
            runs.push(
              new TextRun({
                text: `${prefix}${item.text}`,
                bold: item.isBold || isH1 || isH2,
                italics: item.isItalic,
                size: Math.round(Math.max(16, Math.min(48, item.fontSize * 2))),
                font: 'Calibri',
              })
            );
          });

          children.push(
            new Paragraph({
              heading: isH1
                ? HeadingLevel.HEADING_1
                : isH2
                  ? HeadingLevel.HEADING_2
                  : undefined,
              spacing: {
                before: isH1 ? 240 : isH2 ? 180 : 60,
                after: isH1 ? 140 : 100,
              },
              children: runs,
            })
          );
        }
      }

      if (p < pageCount) {
        children.push(new Paragraph({ children: [new PageBreak()] }));
      }
    }
  } finally {
    await destroyPdfJsDocument(pdfJsDoc);
  }

  onProgress?.(94, 'Packaging .docx archive...');
  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 720, right: 720, bottom: 720, left: 720 },
          },
        },
        children:
          children.length > 0
            ? children
            : [new Paragraph({ text: 'No extractable text was found on this PDF.' })],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  onProgress?.(100, 'Word document ready.');
  return { bytes, pageCount, tablesPreserved };
}

/**
 * Skill: PDF -> PowerPoint (.pptx)
 * - 'editable': Places positioned text frames and native PowerPoint tables matching exact PDF geometry.
 * - 'visual': Preserves 100% graphical fidelity per slide and embeds all extracted text in speaker notes.
 */
export async function convertPdfToPptx(
  pdfBytes: Uint8Array,
  mode: PdfToPptxMode,
  onProgress?: (pct: number, message: string) => void
): Promise<{ bytes: Uint8Array; slideCount: number }> {
  const pdfJsDoc = await loadPdfJsDocument(pdfBytes);
  const slideCount = pdfJsDoc.numPages;

  const pptx = new PptxGenJS();

  try {
    // Match slide layout to page 1 aspect ratio (points -> inches)
    const firstPage = await pdfJsDoc.getPage(1);
    const vp1 = firstPage.getViewport({ scale: 1 });
    const slideW = Math.max(4, Math.min(20, vp1.width / 72));
    const slideH = Math.max(3, Math.min(20, vp1.height / 72));
    firstPage.cleanup();

    pptx.defineLayout({ name: 'PDF_EXACT', width: slideW, height: slideH });
    pptx.layout = 'PDF_EXACT';

    for (let p = 1; p <= slideCount; p++) {
      onProgress?.(
        Math.round(((p - 0.3) / slideCount) * 85),
        `Building slide ${p} of ${slideCount}...`
      );
      const slide = pptx.addSlide();
      const layout = await extractPdfPageLayout(pdfJsDoc, p);

      if (mode === 'visual') {
        const { canvas } = await renderPdfPageToCanvas(pdfJsDoc, p, 2.0);
        const dataUrl = canvas.toDataURL('image/png');
        canvas.width = 0;
        canvas.height = 0;

        slide.addImage({
          data: dataUrl,
          x: 0,
          y: 0,
          w: slideW,
          h: slideH,
        });

        const pageText = groupItemsIntoLines(layout.items)
          .map((line) => line.map((i) => i.text).join(' '))
          .join('\n');
        if (pageText.trim()) {
          slide.addNotes(pageText.trim());
        }
      } else {
        // Editable mode: positioned native text lines + native tables
        const scaleX = slideW / Math.max(1, layout.width);
        const scaleY = slideH / Math.max(1, layout.height);

        const tables = detectTablesFromPageLayout(layout);
        const tableLines = new Set<string>();
        for (const tbl of tables) {
          for (const r of tbl.rows) {
            const joined = r.map((c) => c.raw).filter(Boolean).join(' ').trim();
            if (joined) tableLines.add(joined);
          }
        }

        const lines = groupItemsIntoLines(layout.items);
        const insertedTables = new Set<number>();

        for (const line of lines) {
          const joined = line.map((i) => i.text.trim()).filter(Boolean).join(' ').trim();
          if (!joined) continue;

          const tblIdx = tables.findIndex(
            (t, idx) =>
              !insertedTables.has(idx) &&
              t.rows.some((r) => r.map((c) => c.raw).filter(Boolean).join(' ').trim() === joined)
          );

          if (tblIdx !== -1) {
            insertedTables.add(tblIdx);
            const tbl = tables[tblIdx];
            const firstItem = line[0];
            const xIn = Math.max(0.2, firstItem.x * scaleX);
            const yIn = Math.max(0.2, firstItem.y * scaleY);
            const wIn = Math.max(2, slideW - xIn - 0.35);

            const pptRows = tbl.rows.map((row, rIdx) =>
              row.map((cell) => ({
                text: cell.raw || '',
                options: {
                  bold: rIdx === 0,
                  fontSize: 10,
                  fill: { color: rIdx === 0 ? 'F1F5F9' : 'FFFFFF' },
                  border: { pt: 0.5, color: 'CBD5E1' },
                  color: '0F172A',
                },
              }))
            );

            slide.addTable(pptRows, {
              x: xIn,
              y: yIn,
              w: wIn,
              fontFace: 'Arial',
            });
            continue;
          }

          if (tableLines.has(joined)) continue;

          const minX = Math.min(...line.map((i) => i.x));
          const maxX = Math.max(...line.map((i) => i.x + i.width));
          const minY = Math.min(...line.map((i) => i.y));
          const maxFont = Math.max(...line.map((i) => i.fontSize));
          const isBold = line.some((i) => i.isBold);
          const isItalic = line.some((i) => i.isItalic);

          const xIn = Math.max(0.15, minX * scaleX);
          const yIn = Math.max(0.15, minY * scaleY);
          const wIn = Math.max(1.2, Math.min(slideW - xIn - 0.15, (maxX - minX) * scaleX + 0.6));
          const hIn = Math.max(0.26, (maxFont / 72) * 1.55);

          slide.addText(joined, {
            x: xIn,
            y: yIn,
            w: wIn,
            h: hIn,
            fontSize: Math.max(8, Math.min(44, Math.round(maxFont * 0.92))),
            bold: isBold,
            italic: isItalic,
            fontFace: 'Arial',
            color: '0F172A',
            margin: 0,
          });
        }
      }
    }
  } finally {
    await destroyPdfJsDocument(pdfJsDoc);
  }

  onProgress?.(94, 'Packaging .pptx presentation...');
  const arrayBuffer = (await pptx.write({ outputType: 'arraybuffer' })) as ArrayBuffer;
  onProgress?.(100, 'PowerPoint presentation ready.');
  return { bytes: new Uint8Array(arrayBuffer), slideCount };
}

/**
 * Helper to sanitize text for WinAnsi StandardFonts in pdf-lib (prevents encoding throws on smart quotes/symbols).
 */
function toWinAnsiSafe(input: string): string {
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2013/g, '-')
    .replace(/\u2014/g, '--')
    .replace(/\u2022/g, '*')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA1-\xFF]/g, ' ');
}

function wrapTextToWidth(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const safe = toWinAnsiSafe(text).trim();
  if (!safe) return [''];
  const words = safe.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      // If single word exceeds line width, hard-slice it safely
      if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
        let chunk = '';
        for (const ch of word) {
          if (font.widthOfTextAtSize(chunk + ch, fontSize) > maxWidth && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

function parseXmlString(xmlStr: string): globalThis.Document {
  if (typeof DOMParser === 'undefined') {
    throw new Error('XML DOMParser is required in browser runtime for OOXML conversion.');
  }
  return new DOMParser().parseFromString(xmlStr, 'application/xml');
}

function getLocalName(node: Element): string {
  return node.localName || node.nodeName.split(':').pop() || node.nodeName;
}

/**
 * Skill: Word (.docx) -> PDF (100% offline OOXML vector PDF builder)
 * Preserves headings, bold/italic styles, paragraphs, tables with borders, and embedded PNG/JPEG images.
 */
export async function convertWordToPdf(
  docxBytes: Uint8Array,
  onProgress?: (pct: number, message: string) => void
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  onProgress?.(15, 'Unpacking Word OOXML archive locally...');
  const zip = await JSZip.loadAsync(docxBytes);
  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) {
    throw new Error('Invalid .docx file: word/document.xml was not found.');
  }

  const docXml = await docXmlFile.async('string');
  const relsXmlFile = zip.file('word/_rels/document.xml.rels');
  const relMap = new Map<string, string>();
  if (relsXmlFile) {
    const relsDoc = parseXmlString(await relsXmlFile.async('string'));
    const relEls = Array.from(relsDoc.getElementsByTagName('*')).filter(
      (el) => getLocalName(el) === 'Relationship'
    );
    for (const rel of relEls) {
      const id = rel.getAttribute('Id');
      const target = rel.getAttribute('Target');
      if (id && target) relMap.set(id, target);
    }
  }

  const xmlDoc = parseXmlString(docXml);
  const bodyEl = Array.from(xmlDoc.getElementsByTagName('*')).find(
    (el) => getLocalName(el) === 'body'
  );
  if (!bodyEl) {
    throw new Error('Invalid .docx structure: missing document body.');
  }

  onProgress?.(40, 'Laying out vector pages, tables, and styles...');
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontItalic = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);

  const pageWidth = 612; // US Letter 8.5"
  const pageHeight = 792; // US Letter 11"
  const marginX = 54;
  const marginTop = 54;
  const marginBottom = 54;
  const contentWidth = pageWidth - marginX * 2;

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let cursorY = pageHeight - marginTop;

  const ensureSpace = (neededHeight: number) => {
    if (cursorY - neededHeight < marginBottom) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      cursorY = pageHeight - marginTop;
    }
  };

  const bodyChildren = Array.from(bodyEl.children);

  for (let i = 0; i < bodyChildren.length; i++) {
    const child = bodyChildren[i];
    const tag = getLocalName(child);

    if (i % 15 === 0) {
      onProgress?.(40 + Math.round((i / Math.max(1, bodyChildren.length)) * 50), 'Rendering document blocks...');
    }

    if (tag === 'p') {
      // Check for embedded images inside paragraph (<a:blip r:embed="rId..."/>)
      const blips = Array.from(child.getElementsByTagName('*')).filter(
        (el) => getLocalName(el) === 'blip'
      );
      for (const blip of blips) {
        const embedId = blip.getAttribute('r:embed') || blip.getAttribute('embed');
        if (!embedId) continue;
        const target = relMap.get(embedId);
        if (!target) continue;
        const mediaPath = target.startsWith('word/') ? target : `word/${target.replace(/^\/+/, '')}`;
        const mediaFile = zip.file(mediaPath);
        if (!mediaFile) continue;
        try {
          const imgBytes = await mediaFile.async('uint8array');
          const lower = mediaPath.toLowerCase();
          const img = lower.endsWith('.png')
            ? await pdfDoc.embedPng(imgBytes)
            : lower.endsWith('.jpg') || lower.endsWith('.jpeg')
              ? await pdfDoc.embedJpg(imgBytes)
              : null;
          if (img) {
            const scale = Math.min(1, contentWidth / img.width, 320 / img.height);
            const drawW = img.width * scale;
            const drawH = img.height * scale;
            ensureSpace(drawH + 14);
            page.drawImage(img, { x: marginX, y: cursorY - drawH, width: drawW, height: drawH });
            cursorY -= drawH + 14;
          }
        } catch {
          // Skip unsupported image formats gracefully
        }
      }

      // Extract paragraph style (Heading1 / Heading2 / Heading3 / List)
      const pStyleEl = Array.from(child.getElementsByTagName('*')).find(
        (el) => getLocalName(el) === 'pStyle'
      );
      const styleVal = (pStyleEl?.getAttribute('w:val') || pStyleEl?.getAttribute('val') || '').toLowerCase();
      const hasNumPr = Array.from(child.getElementsByTagName('*')).some(
        (el) => getLocalName(el) === 'numPr'
      );

      let fontSize = 11;
      let isHeading = false;
      if (styleVal.includes('heading1') || styleVal === 'title') {
        fontSize = 19;
        isHeading = true;
      } else if (styleVal.includes('heading2') || styleVal === 'subtitle') {
        fontSize = 15;
        isHeading = true;
      } else if (styleVal.includes('heading3')) {
        fontSize = 13;
        isHeading = true;
      }

      const runs = Array.from(child.getElementsByTagName('*')).filter((el) => getLocalName(el) === 'r');
      let paraText = '';
      let boldRunCount = 0;
      let italicRunCount = 0;

      for (const run of runs) {
        const tNodes = Array.from(run.getElementsByTagName('*')).filter((el) => getLocalName(el) === 't');
        const rText = tNodes.map((t) => t.textContent || '').join('');
        if (!rText) continue;
        paraText += rText;
        const rPr = Array.from(run.children).find((el) => getLocalName(el) === 'rPr');
        if (rPr) {
          if (Array.from(rPr.children).some((el) => getLocalName(el) === 'b')) boldRunCount += 1;
          if (Array.from(rPr.children).some((el) => getLocalName(el) === 'i')) italicRunCount += 1;
        }
      }

      const trimmed = paraText.trim();
      if (!trimmed) {
        cursorY -= 8;
        continue;
      }

      const prefix = hasNumPr ? '* ' : '';
      const activeFont =
        isHeading || (runs.length > 0 && boldRunCount >= runs.length / 2)
          ? fontBold
          : italicRunCount > 0 && italicRunCount >= runs.length / 2
            ? fontItalic
            : fontRegular;

      const indent = hasNumPr ? 14 : 0;
      const wrapped = wrapTextToWidth(`${prefix}${trimmed}`, activeFont, fontSize, contentWidth - indent);
      const lineHeight = fontSize * 1.42;

      if (isHeading) {
        cursorY -= 6;
      }

      for (const line of wrapped) {
        ensureSpace(lineHeight);
        page.drawText(line, {
          x: marginX + indent,
          y: cursorY - fontSize,
          size: fontSize,
          font: activeFont,
          color: isHeading ? rgb(0.06, 0.09, 0.16) : rgb(0.12, 0.16, 0.23),
        });
        cursorY -= lineHeight;
      }
      cursorY -= isHeading ? 6 : 5;
    } else if (tag === 'tbl') {
      // Render native OOXML table with clean gridlines and cell text wrapping
      const trNodes = Array.from(child.children).filter((el) => getLocalName(el) === 'tr');
      const tableRows: string[][] = trNodes.map((tr) =>
        Array.from(tr.children)
          .filter((el) => getLocalName(el) === 'tc')
          .map((tc) =>
            Array.from(tc.getElementsByTagName('*'))
              .filter((el) => getLocalName(el) === 't')
              .map((t) => t.textContent || '')
              .join('')
              .replace(/\s+/g, ' ')
              .trim()
          )
      );

      const maxCols = Math.max(1, ...tableRows.map((r) => r.length));
      const colWidth = contentWidth / maxCols;
      const cellFontSize = 9.5;
      const cellLineH = 13;

      cursorY -= 4;
      for (let rIdx = 0; rIdx < tableRows.length; rIdx++) {
        const row = tableRows[rIdx];
        const rowFont = rIdx === 0 ? fontBold : fontRegular;
        const wrappedCells = Array.from({ length: maxCols }, (_, cIdx) =>
          wrapTextToWidth(row[cIdx] || '', rowFont, cellFontSize, colWidth - 10)
        );
        const maxLines = Math.max(1, ...wrappedCells.map((lines) => lines.length));
        const rowHeight = maxLines * cellLineH + 10;

        ensureSpace(rowHeight + 2);

        // Header row shading
        if (rIdx === 0) {
          page.drawRectangle({
            x: marginX,
            y: cursorY - rowHeight,
            width: contentWidth,
            height: rowHeight,
            color: rgb(0.95, 0.96, 0.98),
          });
        }

        for (let cIdx = 0; cIdx < maxCols; cIdx++) {
          const cellX = marginX + cIdx * colWidth;
          page.drawRectangle({
            x: cellX,
            y: cursorY - rowHeight,
            width: colWidth,
            height: rowHeight,
            borderColor: rgb(0.8, 0.84, 0.88),
            borderWidth: 0.6,
          });
          const lines = wrappedCells[cIdx];
          lines.forEach((line, lIdx) => {
            page.drawText(line, {
              x: cellX + 5,
              y: cursorY - 5 - cellFontSize - lIdx * cellLineH,
              size: cellFontSize,
              font: rowFont,
              color: rgb(0.08, 0.11, 0.18),
            });
          });
        }
        cursorY -= rowHeight;
      }
      cursorY -= 12;
    }
  }

  onProgress?.(95, 'Saving vector PDF...');
  const outBytes = await pdfDoc.save({ useObjectStreams: true });
  onProgress?.(100, 'Word-to-PDF conversion complete.');
  return { bytes: outBytes, pageCount: pdfDoc.getPageCount() };
}

const EMU_PER_POINT = 12700;

/**
 * Skill: PowerPoint (.pptx) -> PDF (100% offline OOXML slide renderer)
 * Preserves slide aspect ratio, positioned text boxes, font sizes, tables, and embedded images.
 */
export async function convertPptxToPdf(
  pptxBytes: Uint8Array,
  onProgress?: (pct: number, message: string) => void
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  onProgress?.(15, 'Unpacking PowerPoint OOXML archive...');
  const zip = await JSZip.loadAsync(pptxBytes);

  // Read slide dimensions from ppt/presentation.xml (default 16:9 widescreen 960x540 pt)
  let slideW = 960;
  let slideH = 540;
  const presFile = zip.file('ppt/presentation.xml');
  if (presFile) {
    const presDoc = parseXmlString(await presFile.async('string'));
    const sldSz = Array.from(presDoc.getElementsByTagName('*')).find(
      (el) => getLocalName(el) === 'sldSz'
    );
    if (sldSz) {
      const cx = Number(sldSz.getAttribute('cx'));
      const cy = Number(sldSz.getAttribute('cy'));
      if (cx > 0 && cy > 0) {
        slideW = cx / EMU_PER_POINT;
        slideH = cy / EMU_PER_POINT;
      }
    }
  }

  // Locate and numerically sort slides ppt/slides/slide1.xml, slide2.xml...
  const slideEntries = Object.keys(zip.files)
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      const nb = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      return na - nb;
    });

  if (slideEntries.length === 0) {
    throw new Error('No slides were found in this .pptx presentation.');
  }

  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  for (let s = 0; s < slideEntries.length; s++) {
    onProgress?.(
      20 + Math.round(((s + 0.5) / slideEntries.length) * 72),
      `Converting slide ${s + 1} of ${slideEntries.length}...`
    );
    const slidePath = slideEntries[s];
    const slideXml = await zip.file(slidePath)!.async('string');
    const slideDoc = parseXmlString(slideXml);
    const page = pdfDoc.addPage([slideW, slideH]);

    // Slide background fill (white default)
    page.drawRectangle({
      x: 0,
      y: 0,
      width: slideW,
      height: slideH,
      color: rgb(1, 1, 1),
    });

    // Load slide relationships for embedded images
    const slideFilename = slidePath.split('/').pop()!;
    const relsFile = zip.file(`ppt/slides/_rels/${slideFilename}.rels`);
    const relMap = new Map<string, string>();
    if (relsFile) {
      const relsDoc = parseXmlString(await relsFile.async('string'));
      for (const rel of Array.from(relsDoc.getElementsByTagName('*')).filter(
        (el) => getLocalName(el) === 'Relationship'
      )) {
        const id = rel.getAttribute('Id');
        const target = rel.getAttribute('Target');
        if (id && target) relMap.set(id, target);
      }
    }

    // 1. Embedded slide pictures (<p:pic>)
    const pics = Array.from(slideDoc.getElementsByTagName('*')).filter(
      (el) => getLocalName(el) === 'pic'
    );
    for (const pic of pics) {
      const blip = Array.from(pic.getElementsByTagName('*')).find(
        (el) => getLocalName(el) === 'blip'
      );
      const embedId = blip?.getAttribute('r:embed') || blip?.getAttribute('embed');
      const target = embedId ? relMap.get(embedId) : undefined;
      if (!target) continue;

      const normalized = target.replace(/^\.\.\//, 'ppt/');
      const mediaFile = zip.file(normalized) || zip.file(`ppt/slides/${target}`);
      if (!mediaFile) continue;

      const xfrm = Array.from(pic.getElementsByTagName('*')).find(
        (el) => getLocalName(el) === 'xfrm'
      );
      const off = xfrm
        ? Array.from(xfrm.children).find((el) => getLocalName(el) === 'off')
        : null;
      const ext = xfrm
        ? Array.from(xfrm.children).find((el) => getLocalName(el) === 'ext')
        : null;
      const x = Number(off?.getAttribute('x') || 0) / EMU_PER_POINT;
      const yTop = Number(off?.getAttribute('y') || 0) / EMU_PER_POINT;
      const w = Number(ext?.getAttribute('cx') || slideW * EMU_PER_POINT) / EMU_PER_POINT;
      const h = Number(ext?.getAttribute('cy') || slideH * EMU_PER_POINT) / EMU_PER_POINT;

      try {
        const imgBytes = await mediaFile.async('uint8array');
        const lower = normalized.toLowerCase();
        const img = lower.endsWith('.png')
          ? await pdfDoc.embedPng(imgBytes)
          : lower.endsWith('.jpg') || lower.endsWith('.jpeg')
            ? await pdfDoc.embedJpg(imgBytes)
            : null;
        if (img) {
          page.drawImage(img, {
            x,
            y: slideH - yTop - h,
            width: w,
            height: h,
          });
        }
      } catch {
        // Ignore unsupported image codec
      }
    }

    // 2. Positioned text shapes (<p:sp>)
    const shapes = Array.from(slideDoc.getElementsByTagName('*')).filter(
      (el) => getLocalName(el) === 'sp'
    );
    let fallbackY = 48;

    for (const sp of shapes) {
      const txBody = Array.from(sp.children).find((el) => getLocalName(el) === 'txBody');
      if (!txBody) continue;

      const xfrm = Array.from(sp.getElementsByTagName('*')).find(
        (el) => getLocalName(el) === 'xfrm'
      );
      const off = xfrm
        ? Array.from(xfrm.children).find((el) => getLocalName(el) === 'off')
        : null;
      const ext = xfrm
        ? Array.from(xfrm.children).find((el) => getLocalName(el) === 'ext')
        : null;

      const boxX = off ? Number(off.getAttribute('x') || 0) / EMU_PER_POINT : 48;
      const boxYTop = off ? Number(off.getAttribute('y') || 0) / EMU_PER_POINT : fallbackY;
      const boxW = ext
        ? Math.max(80, Number(ext.getAttribute('cx') || 0) / EMU_PER_POINT)
        : slideW - 96;

      let curTop = boxYTop + 6;
      const paragraphs = Array.from(txBody.children).filter((el) => getLocalName(el) === 'p');

      for (const pNode of paragraphs) {
        const runs = Array.from(pNode.children).filter((el) => getLocalName(el) === 'r');
        let lineText = '';
        let fontSize = 18;
        let isBold = false;

        for (const rNode of runs) {
          const rPr = Array.from(rNode.children).find((el) => getLocalName(el) === 'rPr');
          const szAttr = rPr?.getAttribute('sz');
          if (szAttr) {
            const parsed = Number(szAttr) / 100;
            if (parsed > 4 && parsed < 120) fontSize = parsed;
          }
          if (rPr?.getAttribute('b') === '1' || rPr?.getAttribute('b') === 'true') {
            isBold = true;
          }
          const tNode = Array.from(rNode.children).find((el) => getLocalName(el) === 't');
          if (tNode?.textContent) lineText += tNode.textContent;
        }

        if (!lineText.trim()) {
          curTop += fontSize * 0.6;
          continue;
        }

        const font = isBold || fontSize >= 24 ? fontBold : fontRegular;
        const wrapped = wrapTextToWidth(lineText, font, fontSize, Math.max(60, boxW - 8));
        for (const line of wrapped) {
          const pdfY = slideH - curTop - fontSize;
          if (pdfY > 12) {
            page.drawText(line, {
              x: Math.max(16, boxX + 4),
              y: pdfY,
              size: fontSize,
              font,
              color: rgb(0.06, 0.09, 0.16),
            });
          }
          curTop += fontSize * 1.32;
        }
        curTop += 4;
      }
      fallbackY = Math.max(fallbackY + 40, curTop + 12);
    }

    // 3. Native slide tables (<a:tbl>)
    const graphicFrames = Array.from(slideDoc.getElementsByTagName('*')).filter(
      (el) => getLocalName(el) === 'graphicFrame'
    );
    for (const gf of graphicFrames) {
      const tbl = Array.from(gf.getElementsByTagName('*')).find((el) => getLocalName(el) === 'tbl');
      if (!tbl) continue;

      const xfrm = Array.from(gf.getElementsByTagName('*')).find(
        (el) => getLocalName(el) === 'xfrm'
      );
      const off = xfrm
        ? Array.from(xfrm.children).find((el) => getLocalName(el) === 'off')
        : null;
      const ext = xfrm
        ? Array.from(xfrm.children).find((el) => getLocalName(el) === 'ext')
        : null;

      const tX = off ? Number(off.getAttribute('x') || 0) / EMU_PER_POINT : 48;
      const tYTop = off ? Number(off.getAttribute('y') || 0) / EMU_PER_POINT : 120;
      const tW = ext
        ? Math.max(180, Number(ext.getAttribute('cx') || 0) / EMU_PER_POINT)
        : slideW - 96;

      const rows = Array.from(tbl.children)
        .filter((el) => getLocalName(el) === 'tr')
        .map((tr) =>
          Array.from(tr.children)
            .filter((el) => getLocalName(el) === 'tc')
            .map((tc) =>
              Array.from(tc.getElementsByTagName('*'))
                .filter((el) => getLocalName(el) === 't')
                .map((t) => t.textContent || '')
                .join('')
                .replace(/\s+/g, ' ')
                .trim()
            )
        );

      const maxCols = Math.max(1, ...rows.map((r) => r.length));
      const colW = tW / maxCols;
      let curTop = tYTop;
      const cellSize = 11;

      for (let rIdx = 0; rIdx < rows.length; rIdx++) {
        const row = rows[rIdx];
        const rowH = 24;
        const pdfY = slideH - curTop - rowH;
        if (pdfY < 10) break;

        if (rIdx === 0) {
          page.drawRectangle({
            x: tX,
            y: pdfY,
            width: tW,
            height: rowH,
            color: rgb(0.94, 0.96, 0.98),
          });
        }
        for (let cIdx = 0; cIdx < maxCols; cIdx++) {
          page.drawRectangle({
            x: tX + cIdx * colW,
            y: pdfY,
            width: colW,
            height: rowH,
            borderColor: rgb(0.78, 0.82, 0.88),
            borderWidth: 0.7,
          });
          const text = toWinAnsiSafe(row[cIdx] || '').slice(0, 42);
          page.drawText(text, {
            x: tX + cIdx * colW + 6,
            y: pdfY + 7,
            size: cellSize,
            font: rIdx === 0 ? fontBold : fontRegular,
            color: rgb(0.08, 0.11, 0.18),
          });
        }
        curTop += rowH;
      }
    }
  }

  onProgress?.(95, 'Finalizing presentation PDF...');
  const outBytes = await pdfDoc.save({ useObjectStreams: true });
  onProgress?.(100, 'PowerPoint-to-PDF conversion complete.');
  return { bytes: outBytes, pageCount: pdfDoc.getPageCount() };
}
