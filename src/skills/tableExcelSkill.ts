import * as XLSX from 'xlsx';
import {
  extractAllPdfLayouts,
  type PdfLayoutTextItem,
  type PdfPageLayout,
} from '../lib/pdfRuntime';

export type CellDataType = 'number' | 'currency' | 'percent' | 'string';

export interface ParsedTableCell {
  raw: string;
  value: string | number;
  type: CellDataType;
  numFmt?: string;
}

export interface ExtractedTable {
  id: string;
  pageNumber: number;
  tableIndexOnPage: number;
  title: string;
  rows: ParsedTableCell[][];
  columnCount: number;
  numericCellCount: number;
}

export interface TableExtractionOptions {
  rowToleranceMultiplier?: number; // default 0.48
  columnGapMultiplier?: number; // default 1.15
  includeSingleColumnText?: boolean;
}

/**
 * Parses raw PDF cell strings into typed values (currency, percentage, accounting negative, number, or string)
 * so Excel cells retain accurate numeric types and formulas work immediately.
 */
export function parseTableCellValue(rawInput: string): ParsedTableCell {
  const raw = rawInput.replace(/\s+/g, ' ').trim();
  if (!raw) {
    return { raw: '', value: '', type: 'string' };
  }

  // Keep IDs / codes with leading zeros (e.g. "00451") or phone/zip strings as text
  if (/^0\d+$/.test(raw) && raw.length > 1) {
    return { raw, value: raw, type: 'string' };
  }

  // Accounting negative currency e.g. ($1,250.50) or (€400.00) or (£12.30)
  const accCurrencyMatch = raw.match(/^\(\s*([$€£¥])\s*([\d,]+(?:\.\d+)?)\s*\)$/);
  if (accCurrencyMatch) {
    const symbol = accCurrencyMatch[1];
    const num = -parseFloat(accCurrencyMatch[2].replace(/,/g, ''));
    if (!Number.isNaN(num)) {
      const hasDecimals = accCurrencyMatch[2].includes('.');
      return {
        raw,
        value: num,
        type: 'currency',
        numFmt: hasDecimals
          ? `${symbol}#,##0.00;(${symbol}#,##0.00)`
          : `${symbol}#,##0;(${symbol}#,##0)`,
      };
    }
  }

  // Standard currency e.g. $1,250.50 or -$45.00 or €900
  const currencyMatch = raw.match(/^([+-]?)\s*([$€£¥])\s*([\d,]+(?:\.\d+)?)$/);
  if (currencyMatch) {
    const sign = currencyMatch[1] === '-' ? -1 : 1;
    const symbol = currencyMatch[2];
    const num = sign * parseFloat(currencyMatch[3].replace(/,/g, ''));
    if (!Number.isNaN(num)) {
      const hasDecimals = currencyMatch[3].includes('.');
      return {
        raw,
        value: num,
        type: 'currency',
        numFmt: hasDecimals
          ? `${symbol}#,##0.00;(${symbol}#,##0.00)`
          : `${symbol}#,##0;(${symbol}#,##0)`,
      };
    }
  }

  // Percentage e.g. 14.5%, -2.3%, (4.2%)
  const pctMatch = raw.match(/^([+-]?|\()\s*([\d,]+(?:\.\d+)?)\s*%\s*(\)?)$/);
  if (pctMatch && (pctMatch[1] !== '(' || pctMatch[3] === ')')) {
    const isNeg = pctMatch[1] === '-' || pctMatch[1] === '(';
    const num = (isNeg ? -1 : 1) * (parseFloat(pctMatch[2].replace(/,/g, '')) / 100);
    if (!Number.isNaN(num)) {
      const decimals = pctMatch[2].includes('.') ? pctMatch[2].split('.')[1].length : 0;
      const fmtDecimals = decimals > 0 ? `.${'0'.repeat(Math.min(decimals, 4))}` : '';
      return {
        raw,
        value: num,
        type: 'percent',
        numFmt: `0${fmtDecimals}%`,
      };
    }
  }

  // Accounting negative plain number e.g. (1,250.50)
  const accNumMatch = raw.match(/^\(\s*([\d,]+(?:\.\d+)?)\s*\)$/);
  if (accNumMatch) {
    const num = -parseFloat(accNumMatch[1].replace(/,/g, ''));
    if (!Number.isNaN(num)) {
      const hasDecimals = accNumMatch[1].includes('.');
      return {
        raw,
        value: num,
        type: 'number',
        numFmt: hasDecimals ? '#,##0.00;(#,##0.00)' : '#,##0;(#,##0)',
      };
    }
  }

  // Plain integer or decimal with optional thousands commas e.g. 1,420,500 or -42.75
  const plainNumMatch = raw.match(/^([+-]?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?$/);
  if (plainNumMatch) {
    const cleaned = raw.replace(/,/g, '');
    const num = Number(cleaned);
    if (Number.isFinite(num)) {
      const hasComma = raw.includes(',');
      const decPart = plainNumMatch[3];
      let numFmt = '0';
      if (hasComma && decPart) numFmt = `#,##0.${'0'.repeat(Math.min(decPart.length, 4))}`;
      else if (hasComma) numFmt = '#,##0';
      else if (decPart) numFmt = `0.${'0'.repeat(Math.min(decPart.length, 4))}`;
      return { raw, value: num, type: 'number', numFmt };
    }
  }

  return { raw, value: raw, type: 'string' };
}

interface TextSegment {
  text: string;
  xStart: number;
  xEnd: number;
  y: number;
  fontSize: number;
  isBold: boolean;
}

interface RowCluster {
  y: number;
  maxFontSize: number;
  segments: TextSegment[];
}

function median(values: number[]): number {
  if (values.length === 0) return 10;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * Groups raw PDF text items into horizontal rows and merges adjacent words within the same cell.
 */
function buildRowClusters(
  items: PdfLayoutTextItem[],
  rowToleranceMultiplier: number,
  columnGapMultiplier: number
): RowCluster[] {
  if (items.length === 0) return [];

  const medianFont = median(items.map((i) => i.fontSize));
  const yTol = Math.max(2.5, medianFont * rowToleranceMultiplier);

  // Sort top-to-bottom, then left-to-right
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const rawRows: { ySum: number; count: number; items: PdfLayoutTextItem[] }[] = [];

  for (const item of sorted) {
    let matchedRow: (typeof rawRows)[number] | null = null;
    for (let r = rawRows.length - 1; r >= 0; r--) {
      const avgY = rawRows[r].ySum / rawRows[r].count;
      if (Math.abs(item.y - avgY) <= yTol) {
        matchedRow = rawRows[r];
        break;
      }
      if (item.y - avgY > yTol * 2) break;
    }
    if (matchedRow) {
      matchedRow.items.push(item);
      matchedRow.ySum += item.y;
      matchedRow.count += 1;
    } else {
      rawRows.push({ ySum: item.y, count: 1, items: [item] });
    }
  }

  // Within each row, merge tightly spaced tokens into logical cell segments
  const gapThreshold = Math.max(6, medianFont * columnGapMultiplier);

  return rawRows
    .map((r) => {
      const rowItems = [...r.items].sort((a, b) => a.x - b.x);
      const segments: TextSegment[] = [];

      for (const item of rowItems) {
        const itemEnd = item.x + Math.max(item.width, item.text.length * item.fontSize * 0.45);
        const prev = segments[segments.length - 1];
        if (prev && item.x - prev.xEnd <= gapThreshold) {
          const needsSpace = item.x - prev.xEnd > item.fontSize * 0.14 && !prev.text.endsWith(' ');
          prev.text = `${prev.text}${needsSpace ? ' ' : ''}${item.text}`;
          prev.xEnd = Math.max(prev.xEnd, itemEnd);
          prev.isBold = prev.isBold || item.isBold;
        } else {
          segments.push({
            text: item.text.trim(),
            xStart: item.x,
            xEnd: itemEnd,
            y: item.y,
            fontSize: item.fontSize,
            isBold: item.isBold,
          });
        }
      }

      return {
        y: r.ySum / r.count,
        maxFontSize: Math.max(...rowItems.map((i) => i.fontSize)),
        segments: segments.filter((s) => s.text.length > 0),
      };
    })
    .filter((r) => r.segments.length > 0)
    .sort((a, b) => a.y - b.y);
}

interface ColumnInterval {
  minX: number;
  maxX: number;
  center: number;
}

/**
 * Projects horizontal intervals across all rows in a table block to discover true column boundaries,
 * ensuring sparse rows (like subtotals or missing entries) align strictly into the right column.
 */
function inferColumnIntervals(rows: RowCluster[]): ColumnInterval[] {
  const allSegs = rows.flatMap((r) => r.segments);
  if (allSegs.length === 0) return [];

  // Build sorted X intervals and merge overlapping ones across rows (using slight inward shrink
  // so tight right-aligned numeric columns don't accidentally fuse)
  const intervals = allSegs
    .map((s) => {
      const pad = Math.min(2, (s.xEnd - s.xStart) * 0.08);
      return { minX: s.xStart + pad, maxX: Math.max(s.xStart + pad + 1, s.xEnd - pad) };
    })
    .sort((a, b) => a.minX - b.minX);

  const merged: ColumnInterval[] = [];
  for (const iv of intervals) {
    const last = merged[merged.length - 1];
    if (last && iv.minX <= last.maxX + 3) {
      last.maxX = Math.max(last.maxX, iv.maxX);
      last.center = (last.minX + last.maxX) / 2;
    } else {
      merged.push({ minX: iv.minX, maxX: iv.maxX, center: (iv.minX + iv.maxX) / 2 });
    }
  }

  return merged;
}

function assignSegmentToColumn(seg: TextSegment, columns: ColumnInterval[]): number {
  let bestIdx = 0;
  let bestScore = -Infinity;
  const segCenter = (seg.xStart + seg.xEnd) / 2;

  for (let c = 0; c < columns.length; c++) {
    const col = columns[c];
    const overlap = Math.max(0, Math.min(seg.xEnd, col.maxX) - Math.max(seg.xStart, col.minX));
    if (overlap > 0) {
      const score = 1000 + overlap;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = c;
      }
    } else {
      const dist = Math.abs(segCenter - col.center);
      const score = -dist;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = c;
      }
    }
  }
  return bestIdx;
}

/**
 * Pure layout-to-table extractor (works identically in browser and Node tests).
 */
export function detectTablesFromPageLayout(
  layout: PdfPageLayout,
  options: TableExtractionOptions = {}
): ExtractedTable[] {
  const rowTol = options.rowToleranceMultiplier ?? 0.48;
  const colGap = options.columnGapMultiplier ?? 1.15;
  const rows = buildRowClusters(layout.items, rowTol, colGap);
  if (rows.length === 0) return [];

  const medianFont = median(layout.items.map((i) => i.fontSize));
  const maxRowGap = Math.max(24, medianFont * 3.2);

  // Partition rows into contiguous multi-column table blocks
  const tableBlocks: { title: string; rows: RowCluster[] }[] = [];
  let currentBlock: RowCluster[] = [];
  let pendingTitle = '';

  const flushBlock = () => {
    if (currentBlock.length >= 2) {
      tableBlocks.push({
        title: pendingTitle || `Page ${layout.pageNumber} Table ${tableBlocks.length + 1}`,
        rows: currentBlock,
      });
    }
    currentBlock = [];
    pendingTitle = '';
  };

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const isMultiCol = row.segments.length >= 2;
    const prevRow = currentBlock[currentBlock.length - 1];
    const verticalGap = prevRow ? row.y - prevRow.y : 0;

    if (isMultiCol) {
      if (currentBlock.length > 0 && verticalGap > maxRowGap) {
        flushBlock();
      }
      currentBlock.push(row);
    } else if (options.includeSingleColumnText && currentBlock.length > 0 && verticalGap <= maxRowGap * 0.7) {
      currentBlock.push(row);
    } else {
      // Single-column line: might be a section/table heading right above a table
      if (currentBlock.length >= 2) {
        flushBlock();
      } else {
        currentBlock = [];
      }
      const lineText = row.segments.map((s) => s.text).join(' ').trim();
      if (lineText.length >= 3 && lineText.length <= 90) {
        pendingTitle = lineText;
      }
    }
  }
  flushBlock();

  // If no multi-column blocks were found but user asked to include single-column text
  if (tableBlocks.length === 0 && options.includeSingleColumnText && rows.length > 0) {
    tableBlocks.push({
      title: `Page ${layout.pageNumber} Data`,
      rows,
    });
  }

  return tableBlocks.map((block, idx) => {
    const columns = inferColumnIntervals(block.rows);
    const colCount = Math.max(1, columns.length);
    let numericCellCount = 0;

    const grid: ParsedTableCell[][] = block.rows.map((r) => {
      const cells: string[] = Array.from({ length: colCount }, () => '');
      for (const seg of r.segments) {
        const colIdx = assignSegmentToColumn(seg, columns);
        cells[colIdx] = cells[colIdx] ? `${cells[colIdx]} ${seg.text}` : seg.text;
      }
      return cells.map((raw) => {
        const parsed = parseTableCellValue(raw);
        if (parsed.type !== 'string') numericCellCount += 1;
        return parsed;
      });
    });

    // Drop completely empty trailing/leading columns if any
    const nonEmptyCols: number[] = [];
    for (let c = 0; c < colCount; c++) {
      if (grid.some((row) => row[c] && row[c].raw.length > 0)) {
        nonEmptyCols.push(c);
      }
    }

    const cleanedGrid =
      nonEmptyCols.length > 0
        ? grid.map((row) => nonEmptyCols.map((c) => row[c]))
        : grid;

    return {
      id: `p${layout.pageNumber}_t${idx + 1}`,
      pageNumber: layout.pageNumber,
      tableIndexOnPage: idx + 1,
      title: block.title,
      rows: cleanedGrid,
      columnCount: cleanedGrid[0]?.length ?? 0,
      numericCellCount,
    };
  });
}

export async function extractTablesFromPdf(
  bytes: Uint8Array,
  options: TableExtractionOptions = {},
  onProgress?: (pct: number, label: string) => void
): Promise<ExtractedTable[]> {
  const layouts = await extractAllPdfLayouts(bytes, undefined, onProgress);
  const allTables: ExtractedTable[] = [];
  for (const layout of layouts) {
    allTables.push(...detectTablesFromPageLayout(layout, options));
  }
  return allTables;
}

function sanitizeSheetName(raw: string, used: Set<string>): string {
  const base = raw
    .replace(/[\\/?*[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 28) || 'Table';
  let candidate = base;
  let counter = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` (${counter})`;
    candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    counter += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

/**
 * Exports extracted tables into a native multi-sheet Excel (.xlsx) workbook with typed numeric,
 * currency, and percentage cells, auto-sized columns, and exact row/column preservation.
 */
export function buildExcelWorkbookBytes(tables: ExtractedTable[]): Uint8Array {
  if (tables.length === 0) {
    throw new Error('No tables available to export to Excel.');
  }

  const wb = XLSX.utils.book_new();
  const usedSheetNames = new Set<string>();

  for (const table of tables) {
    const ws: XLSX.WorkSheet = {};
    const colWidths: number[] = Array.from({ length: table.columnCount }, () => 10);

    for (let r = 0; r < table.rows.length; r++) {
      const row = table.rows[r];
      for (let c = 0; c < row.length; c++) {
        const cell = row[c];
        const ref = XLSX.utils.encode_cell({ r, c });
        const displayLen = Math.min(48, Math.max(8, cell.raw.length + 3));
        if (displayLen > (colWidths[c] ?? 10)) {
          colWidths[c] = displayLen;
        }

        if (cell.type !== 'string' && typeof cell.value === 'number') {
          ws[ref] = {
            t: 'n',
            v: cell.value,
            z: cell.numFmt || '#,##0.00',
          };
        } else {
          ws[ref] = {
            t: 's',
            v: String(cell.value ?? ''),
          };
        }
      }
    }

    const maxR = Math.max(0, table.rows.length - 1);
    const maxC = Math.max(0, table.columnCount - 1);
    ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: maxR, c: maxC } });
    ws['!cols'] = colWidths.map((wch) => ({ wch }));

    const sheetName = sanitizeSheetName(
      `P${table.pageNumber} ${table.title}`,
      usedSheetNames
    );
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  }

  const outArray = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Uint8Array(outArray);
}
