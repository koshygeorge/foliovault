import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';
import {
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import PptxGenJS from 'pptxgenjs';
import { canvasToImageBytes } from '../lib/pdfRuntime';

/**
 * Generates a 3-page financial & operational report PDF completely offline in RAM,
 * containing structured headings, prose, and aligned numerical tables (currencies, percentages,
 * accounting negatives, and sparse subtotal rows) for testing Compress, Split, Merge, Word/PPT, and Excel skills.
 */
export async function generateSampleFinancialPdf(): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  // Page 1: Executive Summary + Q1-Q4 Financial Table
  const p1 = pdfDoc.addPage([612, 792]);
  p1.drawText('Northstar Industrial Holdings', { x: 50, y: 736, size: 20, font: bold, color: rgb(0.06, 0.09, 0.16) });
  p1.drawText('FY 2026 Consolidated Financial & Operations Summary', { x: 50, y: 714, size: 12, font, color: rgb(0.35, 0.4, 0.48) });

  p1.drawText('Executive Overview', { x: 50, y: 676, size: 14, font: bold, color: rgb(0.06, 0.09, 0.16) });
  p1.drawText(
    'Operating revenue expanded across all four quarters driven by higher plant utilization and',
    { x: 50, y: 656, size: 10.5, font, color: rgb(0.18, 0.22, 0.28) }
  );
  p1.drawText(
    'lower material scrap rates. All financial figures below are verified for offline audit review.',
    { x: 50, y: 641, size: 10.5, font, color: rgb(0.18, 0.22, 0.28) }
  );

  p1.drawText('Quarterly Revenue & Margin Schedule', { x: 50, y: 602, size: 13, font: bold, color: rgb(0.06, 0.09, 0.16) });

  const colX = [50, 210, 300, 390, 480];
  const headers = ['Business Unit', 'Q1 Revenue', 'Q2 Revenue', 'YoY Growth', 'Net Variance'];
  const rows = [
    ['Precision Hydraulics', '$1,420,500.00', '$1,585,200.00', '11.6%', '$164,700.00'],
    ['Thermal Systems', '$890,000.00', '$942,400.00', '5.9%', '$52,400.00'],
    ['Automated Actuators', '$1,105,750.00', '$1,062,100.00', '-3.9%', '($43,650.00)'],
    ['Field Services', '$640,250.00', '$718,900.00', '12.3%', '$78,650.00'],
    ['Consolidated Total', '$4,056,500.00', '$4,308,600.00', '6.2%', '$252,100.00'],
  ];

  // Header bar
  p1.drawRectangle({ x: 46, y: 572, width: 516, height: 22, color: rgb(0.94, 0.96, 0.98) });
  headers.forEach((h, idx) => {
    p1.drawText(h, { x: colX[idx], y: 579, size: 9.5, font: bold, color: rgb(0.06, 0.09, 0.16) });
  });

  rows.forEach((row, rIdx) => {
    const y = 550 - rIdx * 24;
    const isTotal = rIdx === rows.length - 1;
    if (isTotal) {
      p1.drawLine({ start: { x: 46, y: y + 16 }, end: { x: 562, y: y + 16 }, thickness: 0.8, color: rgb(0.6, 0.65, 0.72) });
    }
    row.forEach((cell, cIdx) => {
      p1.drawText(cell, {
        x: colX[cIdx],
        y,
        size: 9.5,
        font: isTotal ? bold : font,
        color: rgb(0.1, 0.13, 0.2),
      });
    });
  });

  // Page 2: Regional Inventory & Cost Allocation Table (with sparse cells)
  const p2 = pdfDoc.addPage([612, 792]);
  p2.drawText('Regional Inventory & Unit Economics', { x: 50, y: 736, size: 16, font: bold, color: rgb(0.06, 0.09, 0.16) });
  p2.drawText('Warehouse Cost Center Allocation', { x: 50, y: 702, size: 12, font: bold, color: rgb(0.15, 0.2, 0.28) });

  const regColX = [50, 175, 290, 395, 485];
  const regHeaders = ['SKU Code', 'Facility', 'Units On Hand', 'Unit Cost', 'Extended Value'];
  const regRows = [
    ['00412', 'Detroit Plant', '1,240', '$42.50', '$52,700.00'],
    ['00419', 'Munich Depot', '860', '$68.00', '$58,480.00'],
    ['00508', 'Osaka Hub', '2,150', '$19.75', '$42,462.50'],
    ['00614', 'Chicago Central', '540', '$115.00', '$62,100.00'],
    ['Subtotal', '', '4,790', '', '$215,742.50'],
  ];

  p2.drawRectangle({ x: 46, y: 672, width: 516, height: 22, color: rgb(0.94, 0.96, 0.98) });
  regHeaders.forEach((h, idx) => {
    p2.drawText(h, { x: regColX[idx], y: 679, size: 9.5, font: bold, color: rgb(0.06, 0.09, 0.16) });
  });
  regRows.forEach((row, rIdx) => {
    const y = 650 - rIdx * 24;
    const isSub = rIdx === regRows.length - 1;
    row.forEach((cell, cIdx) => {
      if (!cell) return;
      p2.drawText(cell, {
        x: regColX[cIdx],
        y,
        size: 9.5,
        font: isSub ? bold : font,
        color: rgb(0.1, 0.13, 0.2),
      });
    });
  });

  // Page 3: Audit Notes & Sign-Off
  const p3 = pdfDoc.addPage([612, 792]);
  p3.drawText('Compliance & Zero-Retention Sign-Off', { x: 50, y: 736, size: 16, font: bold, color: rgb(0.06, 0.09, 0.16) });
  p3.drawText(
    'This document was generated locally for offline processing verification. No network endpoints',
    { x: 50, y: 706, size: 10.5, font, color: rgb(0.18, 0.22, 0.28) }
  );
  p3.drawText(
    'were contacted and no personal or financial records were stored outside volatile browser memory.',
    { x: 50, y: 691, size: 10.5, font, color: rgb(0.18, 0.22, 0.28) }
  );

  return pdfDoc.save({ useObjectStreams: false });
}

/**
 * Generates a genuinely password-protected sample PDF ("vault2026") locally in RAM.
 */
export async function generateSampleEncryptedPdf(password = 'vault2026'): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const page = pdfDoc.addPage([612, 792]);
  page.drawText('CONFIDENTIAL BOARD BRIEFING', { x: 54, y: 720, size: 18, font: bold, color: rgb(0.06, 0.09, 0.16) });
  page.drawText('This sample PDF was encrypted offline with password: ' + password, {
    x: 54,
    y: 690,
    size: 11,
    font,
    color: rgb(0.2, 0.25, 0.33),
  });
  page.drawText('Once unlocked by FolioVault, full selectable text and vector fidelity are preserved.', {
    x: 54,
    y: 668,
    size: 11,
    font,
    color: rgb(0.2, 0.25, 0.33),
  });

  await pdfDoc.encrypt({
    userPassword: password,
    ownerPassword: `${password}_owner`,
    permissions: {
      printing: 'highResolution',
      modifying: false,
      copying: false,
    },
  });

  return pdfDoc.save();
}

/**
 * Generates an image-only scanned-style PDF (no embedded text layer) to verify Offline OCR.
 */
export async function generateSampleScannedPdf(): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 1550;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Unable to initialize canvas for sample scan.');

  ctx.fillStyle = '#fbfbfa';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#111827';
  ctx.font = 'bold 42px sans-serif';
  ctx.fillText('SCANNED COMPLIANCE RECEIPT', 90, 140);

  ctx.fillStyle = '#334155';
  ctx.font = '26px sans-serif';
  ctx.fillText('Document ID: FV-2026-88412', 90, 210);
  ctx.fillText('Date Issued: December 11, 2026', 90, 255);
  ctx.fillText('Department: Internal Audit & Records', 90, 300);

  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(90, 340);
  ctx.lineTo(1110, 340);
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = '28px sans-serif';
  const lines = [
    'This page is rendered purely as a raster image with zero embedded',
    'PDF text objects. Offline optical character recognition (OCR)',
    'extracts all readable paragraphs and builds a searchable PDF.',
    '',
    'Approved Total Amount: $18,450.00',
    'Verification Status: Air-Gapped Local Processing Verified',
  ];
  lines.forEach((line, idx) => {
    ctx.fillText(line, 90, 420 + idx * 54);
  });

  const pngBytes = await canvasToImageBytes(canvas, 'image/png');
  canvas.width = 0;
  canvas.height = 0;

  const pdfDoc = await PDFDocument.create();
  const img = await pdfDoc.embedPng(pngBytes);
  const page = pdfDoc.addPage([612, 792]);
  page.drawImage(img, { x: 0, y: 0, width: 612, height: 792 });
  return pdfDoc.save();
}

/**
 * Generates a structured sample .docx Word file locally for Word -> PDF testing.
 */
export async function generateSampleDocx(): Promise<Uint8Array> {
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            children: [new TextRun({ text: 'Offline Security Review Memo', bold: true })],
          }),
          new Paragraph({
            spacing: { after: 160 },
            children: [
              new TextRun({
                text: 'Prepared for local verification of Word-to-PDF conversion without cloud uploads or external font servers.',
              }),
            ],
          }),
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            children: [new TextRun({ text: 'Key Compliance Controls', bold: true })],
          }),
          new Paragraph({
            children: [new TextRun({ text: 'All files remain strictly inside browser volatile memory and are wiped upon session clear.' })],
          }),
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
            rows: [
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Control', bold: true })] })] }),
                  new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Enforcement Mechanism', bold: true })] })] }),
                  new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Status', bold: true })] })] }),
                ],
              }),
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph('Network Isolation')] }),
                  new TableCell({ children: [new Paragraph('Strict CSP + runtime fetch/XHR guard')] }),
                  new TableCell({ children: [new Paragraph('Active')] }),
                ],
              }),
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph('Zero Persistence')] }),
                  new TableCell({ children: [new Paragraph('No IndexedDB, no server storage, zeroed RAM buffers')] }),
                  new TableCell({ children: [new Paragraph('Active')] }),
                ],
              }),
            ],
          }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Generates a structured 2-slide .pptx presentation locally for PPTX -> PDF testing.
 */
export async function generateSamplePptx(): Promise<Uint8Array> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';

  const s1 = pptx.addSlide();
  s1.addText('Air-Gapped Document Operations', {
    x: 0.7,
    y: 1.4,
    w: 8.6,
    h: 1.0,
    fontSize: 32,
    bold: true,
    color: '0F172A',
  });
  s1.addText('Local PowerPoint-to-PDF conversion verified with zero network dependencies.', {
    x: 0.7,
    y: 2.5,
    w: 8.2,
    h: 0.8,
    fontSize: 18,
    color: '475569',
  });

  const s2 = pptx.addSlide();
  s2.addText('Quarterly Benchmark Summary', {
    x: 0.7,
    y: 0.5,
    w: 8.5,
    h: 0.7,
    fontSize: 24,
    bold: true,
    color: '0F172A',
  });
  s2.addTable(
    [
      [
        { text: 'Workflow', options: { bold: true, fill: { color: 'F1F5F9' } } },
        { text: 'Cloud Risk', options: { bold: true, fill: { color: 'F1F5F9' } } },
        { text: 'Local Execution', options: { bold: true, fill: { color: 'F1F5F9' } } },
      ],
      [{ text: 'PDF Compression' }, { text: 'Eliminated' }, { text: '100% Browser RAM' }],
      [{ text: 'Table to Excel' }, { text: 'Eliminated' }, { text: 'Coordinate Grid Engine' }],
      [{ text: 'Scanned OCR' }, { text: 'Eliminated' }, { text: 'Local WASM Model' }],
    ],
    { x: 0.7, y: 1.5, w: 8.6, fontSize: 13 }
  );

  const buf = (await pptx.write({ outputType: 'arraybuffer' })) as ArrayBuffer;
  return new Uint8Array(buf);
}
