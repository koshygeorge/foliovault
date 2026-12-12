import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Presentation,
  RefreshCw,
  ScanText,
  Trash2,
} from 'lucide-react';
import { FileDropZone } from './FileDropZone';
import {
  convertPdfToPptx,
  convertPdfToWord,
  convertPptxToPdf,
  convertWordToPdf,
  type PdfToPptxMode,
  type PdfToWordMode,
} from '../skills/officeConversionSkills';
import {
  buildExcelWorkbookBytes,
  extractTablesFromPdf,
  parseTableCellValue,
  type ExtractedTable,
} from '../skills/tableExcelSkill';
import {
  buildSearchablePdfFromOcr,
  buildWordFromOcr,
  runOfflineOcr,
  type OcrDocumentResult,
} from '../skills/ocrSkill';
import {
  generateSampleDocx,
  generateSampleFinancialPdf,
  generateSamplePptx,
  generateSampleScannedPdf,
} from '../skills/sampleGenerator';
import {
  downloadBytes,
  formatBytes,
  releaseBuffer,
  sanitizeFilenameBase,
  trackBuffer,
} from '../lib/security';

// ============================================================================
// 5. PDF -> WORD (.docx) & POWERPOINT (.pptx)
// ============================================================================
export function PdfToOfficePanel({ resetEpoch }: { resetEpoch: number }) {
  const [file, setFile] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [target, setTarget] = useState<'docx' | 'pptx'>('docx');
  const [wordMode, setWordMode] = useState<PdfToWordMode>('editable');
  const [pptxMode, setPptxMode] = useState<PdfToPptxMode>('editable');
  const [progress, setProgress] = useState<{ pct: number; msg: string } | null>(null);
  const [output, setOutput] = useState<{
    bytes: Uint8Array;
    filename: string;
    mime: string;
    summary: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sampleLoading, setSampleLoading] = useState(false);

  useEffect(() => {
    setFile((prev) => {
      if (prev) releaseBuffer(prev.bytes);
      return null;
    });
    setOutput((prev) => {
      if (prev) releaseBuffer(prev.bytes);
      return null;
    });
    setProgress(null);
    setError(null);
  }, [resetEpoch]);

  const loadFile = (name: string, bytes: Uint8Array) => {
    if (file) releaseBuffer(file.bytes);
    if (output) releaseBuffer(output.bytes);
    setOutput(null);
    setError(null);
    setFile({ name, bytes: trackBuffer(bytes) });
  };

  const handleConvert = async () => {
    if (!file) return;
    setError(null);
    if (output) releaseBuffer(output.bytes);
    setOutput(null);
    setProgress({ pct: 5, msg: 'Preparing local conversion...' });

    try {
      const base = sanitizeFilenameBase(file.name);
      if (target === 'docx') {
        const res = await convertPdfToWord(file.bytes, wordMode, (pct, msg) =>
          setProgress({ pct, msg })
        );
        trackBuffer(res.bytes);
        setOutput({
          bytes: res.bytes,
          filename: `${base}.docx`,
          mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          summary: `${res.pageCount} pages converted · ${
            wordMode === 'editable'
              ? `${res.tablesPreserved} native Word tables preserved`
              : 'Exact page-layout preservation'
          }`,
        });
      } else {
        const res = await convertPdfToPptx(file.bytes, pptxMode, (pct, msg) =>
          setProgress({ pct, msg })
        );
        trackBuffer(res.bytes);
        setOutput({
          bytes: res.bytes,
          filename: `${base}.pptx`,
          mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          summary: `${res.slideCount} slides generated · ${
            pptxMode === 'editable'
              ? 'Editable positioned text frames & native tables'
              : 'Visual fidelity slides + searchable speaker notes'
          }`,
        });
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Conversion failed. If the PDF is encrypted, unlock it first.'
      );
    } finally {
      setProgress(null);
    }
  };

  return (
    <div className="space-y-6">
      {!file ? (
        <FileDropZone
          accept="application/pdf,.pdf"
          title="Load a PDF to convert to Word or PowerPoint"
          subtitle="Choose structured editable conversion (preserving headings, styles, and tables) or exact page-layout fidelity."
          onFilesSelected={async (files) => {
            if (!files[0]) return;
            loadFile(files[0].name, new Uint8Array(await files[0].arrayBuffer()));
          }}
          sampleAction={{
            label: 'Generate Sample Report PDF',
            loading: sampleLoading,
            onClick: async () => {
              setSampleLoading(true);
              try {
                loadFile('Northstar_FY2026_Report.pdf', await generateSampleFinancialPdf());
              } finally {
                setSampleLoading(false);
              }
            },
          }}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">{file.name}</h3>
              <p className="font-mono text-xs text-slate-500 tabular-nums">
                {formatBytes(file.bytes.byteLength)} · Source PDF
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                releaseBuffer(file.bytes);
                if (output) releaseBuffer(output.bytes);
                setFile(null);
                setOutput(null);
              }}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear File
            </button>
          </div>

          <div className="space-y-6 p-6">
            <div>
              <label className="block text-sm font-semibold text-slate-900">Target Format</label>
              <div className="mt-2 inline-flex gap-1 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setTarget('docx')}
                  className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    target === 'docx'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" />
                  Word Document (.docx)
                </button>
                <button
                  type="button"
                  onClick={() => setTarget('pptx')}
                  className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    target === 'pptx'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Presentation className="h-3.5 w-3.5" />
                  PowerPoint (.pptx)
                </button>
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-900">Fidelity Strategy</label>
              {target === 'docx' ? (
                <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setWordMode('editable')}
                    className={`rounded-lg border p-4 text-left transition-colors ${
                      wordMode === 'editable'
                        ? 'border-blue-700 bg-blue-50/50'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-sm font-semibold text-slate-900">
                      Editable Document (Structured)
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Reconstructs headings, paragraphs, bold/italic styles, and native editable Word tables.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setWordMode('layout')}
                    className={`rounded-lg border p-4 text-left transition-colors ${
                      wordMode === 'layout'
                        ? 'border-blue-700 bg-blue-50/50'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-sm font-semibold text-slate-900">
                      Exact Layout Preservation
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Preserves pixel-exact visual layout for design-heavy brochures, diagrams, or complex forms.
                    </p>
                  </button>
                </div>
              ) : (
                <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setPptxMode('editable')}
                    className={`rounded-lg border p-4 text-left transition-colors ${
                      pptxMode === 'editable'
                        ? 'border-blue-700 bg-blue-50/50'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-sm font-semibold text-slate-900">
                      Editable Slides
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Maps PDF text coordinates and tables into editable PowerPoint text frames and native tables.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPptxMode('visual')}
                    className={`rounded-lg border p-4 text-left transition-colors ${
                      pptxMode === 'visual'
                        ? 'border-blue-700 bg-blue-50/50'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-sm font-semibold text-slate-900">
                      Visual Fidelity + Speaker Notes
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Zero visual formatting loss per slide with full extracted text saved inside PowerPoint notes.
                    </p>
                  </button>
                </div>
              )}
            </div>

            {progress && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs text-slate-600">
                  <span>{progress.msg}</span>
                  <span className="font-mono tabular-nums">{progress.pct}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full bg-blue-700" style={{ width: `${progress.pct}%` }} />
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={Boolean(progress)}
              onClick={handleConvert}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              Convert to {target === 'docx' ? 'Word (.docx)' : 'PowerPoint (.pptx)'}
            </button>
          </div>

          {output && (
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 bg-slate-50/70 px-6 py-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                  {output.filename} Ready
                </div>
                <p className="mt-0.5 font-mono text-xs text-slate-600 tabular-nums">
                  {formatBytes(output.bytes.byteLength)} · {output.summary}
                </p>
              </div>
              <button
                type="button"
                onClick={() => downloadBytes(output.bytes, output.filename, output.mime)}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4" />
                Download {target === 'docx' ? '.docx' : '.pptx'}
              </button>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 6. WORD (.docx) & POWERPOINT (.pptx) -> PDF
// ============================================================================
export function OfficeToPdfPanel({ resetEpoch }: { resetEpoch: number }) {
  const [file, setFile] = useState<{
    name: string;
    kind: 'docx' | 'pptx';
    bytes: Uint8Array;
  } | null>(null);
  const [progress, setProgress] = useState<{ pct: number; msg: string } | null>(null);
  const [result, setResult] = useState<{ bytes: Uint8Array; pageCount: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sampleLoading, setSampleLoading] = useState<'docx' | 'pptx' | null>(null);

  useEffect(() => {
    setFile((prev) => {
      if (prev) releaseBuffer(prev.bytes);
      return null;
    });
    setResult((prev) => {
      if (prev) releaseBuffer(prev.bytes);
      return null;
    });
    setProgress(null);
    setError(null);
  }, [resetEpoch]);

  const loadOfficeFile = (name: string, bytes: Uint8Array) => {
    const lower = name.toLowerCase();
    const kind: 'docx' | 'pptx' | null = lower.endsWith('.docx')
      ? 'docx'
      : lower.endsWith('.pptx')
        ? 'pptx'
        : null;
    if (!kind) {
      setError('Please select a valid .docx (Word) or .pptx (PowerPoint) file.');
      return;
    }
    if (file) releaseBuffer(file.bytes);
    if (result) releaseBuffer(result.bytes);
    setResult(null);
    setError(null);
    setFile({ name, kind, bytes: trackBuffer(bytes) });
  };

  const handleConvert = async () => {
    if (!file) return;
    setError(null);
    if (result) releaseBuffer(result.bytes);
    setResult(null);
    setProgress({ pct: 10, msg: 'Parsing OOXML document offline...' });

    try {
      const res =
        file.kind === 'docx'
          ? await convertWordToPdf(file.bytes, (pct, msg) => setProgress({ pct, msg }))
          : await convertPptxToPdf(file.bytes, (pct, msg) => setProgress({ pct, msg }));
      trackBuffer(res.bytes);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conversion to PDF failed.');
    } finally {
      setProgress(null);
    }
  };

  return (
    <div className="space-y-6">
      {!file ? (
        <FileDropZone
          accept=".docx,.pptx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation"
          title="Load a Word (.docx) or PowerPoint (.pptx) file to convert to PDF"
          subtitle="Direct offline OOXML parser builds crisp vector PDFs preserving headings, tables, slide aspect ratios, and embedded images."
          onFilesSelected={async (files) => {
            if (!files[0]) return;
            loadOfficeFile(files[0].name, new Uint8Array(await files[0].arrayBuffer()));
          }}
          sampleAction={{
            label: 'Generate Sample Word (.docx)',
            loading: sampleLoading === 'docx',
            onClick: async () => {
              setSampleLoading('docx');
              try {
                loadOfficeFile('Security_Review_Memo.docx', await generateSampleDocx());
              } finally {
                setSampleLoading(null);
              }
            },
          }}
          secondarySampleAction={{
            label: 'Generate Sample Deck (.pptx)',
            loading: sampleLoading === 'pptx',
            onClick: async () => {
              setSampleLoading('pptx');
              try {
                loadOfficeFile('AirGapped_Operations.pptx', await generateSamplePptx());
              } finally {
                setSampleLoading(null);
              }
            },
          }}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">{file.name}</h3>
              <p className="font-mono text-xs text-slate-500 tabular-nums">
                {formatBytes(file.bytes.byteLength)} ·{' '}
                {file.kind === 'docx' ? 'Word OOXML Document' : 'PowerPoint OOXML Presentation'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                releaseBuffer(file.bytes);
                if (result) releaseBuffer(result.bytes);
                setFile(null);
                setResult(null);
              }}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear File
            </button>
          </div>

          <div className="space-y-4 p-6">
            <p className="text-sm text-slate-600">
              {file.kind === 'docx'
                ? 'Preserves heading hierarchy, inline bold/italic runs, native tables with gridlines, and embedded images into a selectable vector PDF.'
                : 'Matches exact slide dimensions from presentation.xml and renders positioned text boxes, native tables, and embedded slide imagery.'}
            </p>

            {progress && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs text-slate-600">
                  <span>{progress.msg}</span>
                  <span className="font-mono tabular-nums">{progress.pct}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full bg-blue-700" style={{ width: `${progress.pct}%` }} />
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={Boolean(progress)}
              onClick={handleConvert}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              Convert to Vector PDF
            </button>
          </div>

          {result && (
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 bg-slate-50/70 px-6 py-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                  PDF Ready
                </div>
                <p className="mt-0.5 font-mono text-xs text-slate-600 tabular-nums">
                  {result.pageCount} {result.pageCount === 1 ? 'page' : 'pages'} ·{' '}
                  {formatBytes(result.bytes.byteLength)}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  downloadBytes(
                    result.bytes,
                    `${sanitizeFilenameBase(file.name)}.pdf`,
                    'application/pdf'
                  )
                }
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4" />
                Download PDF
              </button>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 7. PDF TABLES & NUMERICAL DATA -> EXCEL (.xlsx)
// ============================================================================
export function PdfToExcelPanel({ resetEpoch }: { resetEpoch: number }) {
  const [file, setFile] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [tables, setTables] = useState<ExtractedTable[]>([]);
  const [activeTableIdx, setActiveTableIdx] = useState(0);
  const [rowTol, setRowTol] = useState(0.48);
  const [colGap, setColGap] = useState(1.15);
  const [includeSingleCol, setIncludeSingleCol] = useState(false);
  const [progress, setProgress] = useState<{ pct: number; msg: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sampleLoading, setSampleLoading] = useState(false);

  useEffect(() => {
    setFile((prev) => {
      if (prev) releaseBuffer(prev.bytes);
      return null;
    });
    setTables([]);
    setActiveTableIdx(0);
    setProgress(null);
    setError(null);
  }, [resetEpoch]);

  const runExtraction = async (
    targetBytes: Uint8Array,
    opts = { rowToleranceMultiplier: rowTol, columnGapMultiplier: colGap, includeSingleColumnText: includeSingleCol }
  ) => {
    setError(null);
    setProgress({ pct: 10, msg: 'Detecting coordinate tables and numerical columns...' });
    try {
      const detected = await extractTablesFromPdf(targetBytes, opts, (pct, msg) =>
        setProgress({ pct, msg })
      );
      setTables(detected);
      setActiveTableIdx(0);
      if (detected.length === 0) {
        setError(
          'No multi-column tables were detected automatically. Try enabling "Include single-column rows" or lowering Column Gap Sensitivity.'
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to extract tables. Unlock password-protected PDFs first.'
      );
    } finally {
      setProgress(null);
    }
  };

  const loadPdf = async (name: string, bytes: Uint8Array) => {
    if (file) releaseBuffer(file.bytes);
    const tracked = trackBuffer(bytes);
    setFile({ name, bytes: tracked });
    await runExtraction(tracked);
  };

  const updateCell = (tableIdx: number, rowIdx: number, colIdx: number, newText: string) => {
    setTables((prev) =>
      prev.map((tbl, tIdx) => {
        if (tIdx !== tableIdx) return tbl;
        const nextRows = tbl.rows.map((r, rIdx) =>
          rIdx === rowIdx
            ? r.map((c, cIdx) => (cIdx === colIdx ? parseTableCellValue(newText) : c))
            : r
        );
        const numericCellCount = nextRows
          .flat()
          .filter((cell) => cell.type !== 'string').length;
        return { ...tbl, rows: nextRows, numericCellCount };
      })
    );
  };

  const handleExportExcel = () => {
    if (!file || tables.length === 0) return;
    try {
      const xlsxBytes = buildExcelWorkbookBytes(tables);
      downloadBytes(
        xlsxBytes,
        `${sanitizeFilenameBase(file.name)}_tables.xlsx`,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Excel export failed.');
    }
  };

  const activeTable = tables[activeTableIdx] || null;

  return (
    <div className="space-y-6">
      {!file ? (
        <FileDropZone
          accept="application/pdf,.pdf"
          title="Load a PDF with tables or financial schedules"
          subtitle="Coordinate-level column projection keeps every value in its exact row and column and casts currencies, percentages, and accounting negatives into real Excel numbers."
          onFilesSelected={async (files) => {
            if (!files[0]) return;
            await loadPdf(files[0].name, new Uint8Array(await files[0].arrayBuffer()));
          }}
          sampleAction={{
            label: 'Generate Sample Financial Tables PDF',
            loading: sampleLoading,
            onClick: async () => {
              setSampleLoading(true);
              try {
                await loadPdf('Northstar_Financial_Tables.pdf', await generateSampleFinancialPdf());
              } finally {
                setSampleLoading(false);
              }
            },
          }}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">{file.name}</h3>
              <p className="font-mono text-xs text-slate-500 tabular-nums">
                {formatBytes(file.bytes.byteLength)} · {tables.length} detected{' '}
                {tables.length === 1 ? 'table' : 'tables'} ·{' '}
                {tables.reduce((acc, t) => acc + t.numericCellCount, 0)} typed numeric cells
              </p>
            </div>
            <div className="flex items-center gap-2">
              {tables.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  Export Excel (.xlsx)
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  releaseBuffer(file.bytes);
                  setFile(null);
                  setTables([]);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            </div>
          </div>

          {/* Extraction tuning toolbar */}
          <div className="flex flex-wrap items-end gap-6 border-b border-slate-200 bg-slate-50/60 px-6 py-4">
            <div className="min-w-[160px]">
              <div className="flex justify-between text-xs font-medium text-slate-700">
                <span>Row Tolerance</span>
                <span className="font-mono text-slate-500 tabular-nums">{rowTol.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.25}
                max={0.95}
                step={0.05}
                value={rowTol}
                onChange={(e) => setRowTol(Number(e.target.value))}
                className="mt-1.5 w-full accent-blue-700"
              />
            </div>

            <div className="min-w-[160px]">
              <div className="flex justify-between text-xs font-medium text-slate-700">
                <span>Column Split Gap</span>
                <span className="font-mono text-slate-500 tabular-nums">{colGap.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={2.4}
                step={0.05}
                value={colGap}
                onChange={(e) => setColGap(Number(e.target.value))}
                className="mt-1.5 w-full accent-blue-700"
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={includeSingleCol}
                onChange={(e) => setIncludeSingleCol(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
              Include single-column rows
            </label>

            <button
              type="button"
              disabled={Boolean(progress)}
              onClick={() =>
                runExtraction(file.bytes, {
                  rowToleranceMultiplier: rowTol,
                  columnGapMultiplier: colGap,
                  includeSingleColumnText: includeSingleCol,
                })
              }
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Re-detect Tables
            </button>
          </div>

          {progress && (
            <div className="px-6 py-4">
              <div className="flex justify-between text-xs text-slate-600">
                <span>{progress.msg}</span>
                <span className="font-mono tabular-nums">{progress.pct}%</span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full bg-blue-700" style={{ width: `${progress.pct}%` }} />
              </div>
            </div>
          )}

          {tables.length > 0 && activeTable && (
            <div className="p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
                  {tables.map((tbl, idx) => (
                    <button
                      key={tbl.id}
                      type="button"
                      onClick={() => setActiveTableIdx(idx)}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        idx === activeTableIdx
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Page {tbl.pageNumber} · Table {tbl.tableIndexOnPage}
                    </button>
                  ))}
                </div>
                <p className="font-mono text-xs text-slate-500 tabular-nums">
                  {activeTable.rows.length} rows × {activeTable.columnCount} columns · Click any cell to edit before export
                </p>
              </div>

              <div className="text-sm font-semibold text-slate-800">{activeTable.title}</div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <th className="w-10 border-r border-slate-200 px-2.5 py-2 text-center font-mono font-medium">
                        #
                      </th>
                      {Array.from({ length: activeTable.columnCount }, (_, c) => (
                        <th
                          key={c}
                          className="border-r border-slate-200 px-3 py-2 font-mono font-semibold last:border-r-0"
                        >
                          Col {String.fromCharCode(65 + (c % 26))}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {activeTable.rows.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className={rIdx === 0 ? 'bg-slate-50/70 font-semibold' : 'hover:bg-slate-50/60'}
                      >
                        <td className="border-r border-slate-200 bg-slate-50/40 px-2.5 py-2 text-center font-mono text-[11px] text-slate-400 tabular-nums">
                          {rIdx + 1}
                        </td>
                        {row.map((cell, cIdx) => {
                          const isNumeric = cell.type !== 'string';
                          return (
                            <td
                              key={cIdx}
                              className="border-r border-slate-200 p-0 last:border-r-0"
                            >
                              <input
                                type="text"
                                value={cell.raw}
                                onChange={(e) => updateCell(activeTableIdx, rIdx, cIdx, e.target.value)}
                                aria-label={`Row ${rIdx + 1} Column ${cIdx + 1}`}
                                className={`w-full min-w-[110px] bg-transparent px-3 py-2 text-xs text-slate-900 focus:bg-blue-50/60 focus:outline-none ${
                                  isNumeric ? 'text-right font-mono tabular-nums text-blue-950' : 'text-left'
                                }`}
                              />
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 8. OFFLINE SCANNED DOCUMENT OCR PANEL
// ============================================================================
export function OfflineOcrPanel({ resetEpoch }: { resetEpoch: number }) {
  const [file, setFile] = useState<{ name: string; mime: string; bytes: Uint8Array } | null>(null);
  const [progress, setProgress] = useState<{ pct: number; msg: string } | null>(null);
  const [ocrResult, setOcrResult] = useState<OcrDocumentResult | null>(null);
  const [editableText, setEditableText] = useState('');
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState<'pdf' | 'docx' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sampleLoading, setSampleLoading] = useState(false);

  useEffect(() => {
    setFile((prev) => {
      if (prev) releaseBuffer(prev.bytes);
      return null;
    });
    setOcrResult((prev) => {
      prev?.pages.forEach((p) => releaseBuffer(p.imageBytes));
      return null;
    });
    setEditableText('');
    setProgress(null);
    setError(null);
  }, [resetEpoch]);

  const loadSource = (name: string, mime: string, bytes: Uint8Array) => {
    if (file) releaseBuffer(file.bytes);
    if (ocrResult) ocrResult.pages.forEach((p) => releaseBuffer(p.imageBytes));
    setOcrResult(null);
    setEditableText('');
    setError(null);
    setFile({ name, mime, bytes: trackBuffer(bytes) });
  };

  const handleRunOcr = async () => {
    if (!file) return;
    setError(null);
    if (ocrResult) ocrResult.pages.forEach((p) => releaseBuffer(p.imageBytes));
    setOcrResult(null);
    setProgress({ pct: 5, msg: 'Starting local WASM OCR engine...' });

    try {
      const res = await runOfflineOcr(file.bytes, file.mime, {}, (pct, msg) =>
        setProgress({ pct, msg })
      );
      res.pages.forEach((p) => trackBuffer(p.imageBytes));
      setOcrResult(res);
      setEditableText(res.combinedText);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Offline OCR failed.');
    } finally {
      setProgress(null);
    }
  };

  const handleDownloadSearchablePdf = async () => {
    if (!file || !ocrResult) return;
    setExporting('pdf');
    try {
      const pdfBytes = await buildSearchablePdfFromOcr(ocrResult);
      downloadBytes(
        pdfBytes,
        `${sanitizeFilenameBase(file.name)}_searchable.pdf`,
        'application/pdf'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to build searchable PDF.');
    } finally {
      setExporting(null);
    }
  };

  const handleDownloadWord = async () => {
    if (!file || !ocrResult) return;
    setExporting('docx');
    try {
      const docxBytes = await buildWordFromOcr(ocrResult);
      downloadBytes(
        docxBytes,
        `${sanitizeFilenameBase(file.name)}_ocr.docx`,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export OCR text to Word.');
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-6">
      {!file ? (
        <FileDropZone
          accept="application/pdf,.pdf,image/png,image/jpeg,image/webp"
          title="Load a scanned PDF or document image for offline OCR"
          subtitle="Uses bundled local Tesseract LSTM WASM and English traineddata with zero CDN downloads and zero IndexedDB caching."
          onFilesSelected={async (files) => {
            if (!files[0]) return;
            const f = files[0];
            const mime =
              f.type || (f.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/png');
            loadSource(f.name, mime, new Uint8Array(await f.arrayBuffer()));
          }}
          sampleAction={{
            label: 'Generate Sample Scanned PDF',
            loading: sampleLoading,
            onClick: async () => {
              setSampleLoading(true);
              try {
                const scan = await generateSampleScannedPdf();
                loadSource('Scanned_Compliance_Receipt.pdf', 'application/pdf', scan);
              } finally {
                setSampleLoading(false);
              }
            },
          }}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">{file.name}</h3>
              <p className="font-mono text-xs text-slate-500 tabular-nums">
                {formatBytes(file.bytes.byteLength)} · {file.mime === 'application/pdf' ? 'Scanned PDF' : 'Scanned Image'} · Local English LSTM model
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                releaseBuffer(file.bytes);
                if (ocrResult) ocrResult.pages.forEach((p) => releaseBuffer(p.imageBytes));
                setFile(null);
                setOcrResult(null);
                setEditableText('');
              }}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear File
            </button>
          </div>

          <div className="space-y-4 p-6">
            {progress && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs text-slate-600">
                  <span>{progress.msg}</span>
                  <span className="font-mono tabular-nums">{progress.pct}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full bg-blue-700" style={{ width: `${progress.pct}%` }} />
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={Boolean(progress)}
              onClick={handleRunOcr}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <ScanText className="h-4 w-4" />
              Run Offline OCR
            </button>
          </div>

          {ocrResult && (
            <div className="border-t border-slate-200 bg-slate-50/70 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" />
                    Recognition Complete
                  </div>
                  <p className="mt-0.5 font-mono text-xs text-slate-600 tabular-nums">
                    {ocrResult.pages.length} {ocrResult.pages.length === 1 ? 'page' : 'pages'} ·{' '}
                    Mean confidence {ocrResult.averageConfidence}% ·{' '}
                    {ocrResult.pages.reduce((sum, p) => sum + p.words.length, 0)} word boxes indexed
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(editableText);
                      setCopied(true);
                      window.setTimeout(() => setCopied(false), 1800);
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {copied ? 'Copied' : 'Copy Text'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const bytes = new TextEncoder().encode(editableText);
                      downloadBytes(
                        bytes,
                        `${sanitizeFilenameBase(file.name)}_ocr.txt`,
                        'text/plain;charset=utf-8'
                      );
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    .txt
                  </button>
                  <button
                    type="button"
                    disabled={exporting === 'docx'}
                    onClick={handleDownloadWord}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {exporting === 'docx' ? 'Exporting...' : '.docx'}
                  </button>
                  <button
                    type="button"
                    disabled={exporting === 'pdf'}
                    onClick={handleDownloadSearchablePdf}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {exporting === 'pdf' ? 'Building PDF...' : 'Download Searchable PDF'}
                  </button>
                </div>
              </div>

              <textarea
                value={editableText}
                onChange={(e) => setEditableText(e.target.value)}
                rows={12}
                aria-label="Recognized OCR text"
                className="w-full rounded-lg border border-slate-300 bg-white p-4 font-mono text-xs leading-relaxed text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
