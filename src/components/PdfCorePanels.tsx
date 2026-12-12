import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  FileArchive,
  KeyRound,
  Lock,
  Scissors,
  Trash2,
  Unlock,
  AlertCircle,
} from 'lucide-react';
import { FileDropZone } from './FileDropZone';
import {
  bundleFilesAsZip,
  compressPdf,
  inspectPdfProtection,
  mergePdfs,
  splitPdf,
  unlockPdf,
  type CompressPdfResult,
  type CompressionPreset,
  type SplitMode,
  type SplitOutputFile,
} from '../skills/pdfCoreSkills';
import {
  generateSampleEncryptedPdf,
  generateSampleFinancialPdf,
} from '../skills/sampleGenerator';
import {
  downloadBytes,
  formatBytes,
  releaseBuffer,
  sanitizeFilenameBase,
  trackBuffer,
} from '../lib/security';
import { PDFDocument } from '@cantoo/pdf-lib';

interface LoadedPdf {
  id: string;
  name: string;
  bytes: Uint8Array;
  pageCount: number;
  pageRange: string;
}

// ============================================================================
// 1. COMPRESS PDF PANEL
// ============================================================================
export function CompressPdfPanel({ resetEpoch }: { resetEpoch: number }) {
  const [file, setFile] = useState<{ name: string; bytes: Uint8Array; pageCount: number } | null>(null);
  const [preset, setPreset] = useState<CompressionPreset>('balanced');
  const [customDpi, setCustomDpi] = useState(110);
  const [customQuality, setCustomQuality] = useState(68);
  const [stripMetadata, setStripMetadata] = useState(true);
  const [progress, setProgress] = useState<{ pct: number; msg: string } | null>(null);
  const [result, setResult] = useState<CompressPdfResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sampleLoading, setSampleLoading] = useState(false);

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

  const loadBytes = async (name: string, rawBytes: Uint8Array) => {
    setError(null);
    if (file) releaseBuffer(file.bytes);
    if (result) releaseBuffer(result.bytes);
    setResult(null);

    try {
      const tracked = trackBuffer(rawBytes);
      const doc = await PDFDocument.load(tracked);
      setFile({ name, bytes: tracked, pageCount: doc.getPageCount() });
    } catch {
      releaseBuffer(rawBytes);
      setError('Unable to read PDF. If it is password-protected, unlock it first in the Unlock PDF skill.');
    }
  };

  const handleFiles = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    const buf = new Uint8Array(await f.arrayBuffer());
    await loadBytes(f.name, buf);
  };

  const handleLoadSample = async () => {
    setSampleLoading(true);
    try {
      const sample = await generateSampleFinancialPdf();
      await loadBytes('Northstar_FY2026_Report.pdf', sample);
    } finally {
      setSampleLoading(false);
    }
  };

  const handleCompress = async () => {
    if (!file) return;
    setError(null);
    if (result) releaseBuffer(result.bytes);
    setResult(null);
    setProgress({ pct: 5, msg: 'Starting local compression...' });

    try {
      const res = await compressPdf(
        file.bytes,
        {
          preset,
          dpi: customDpi,
          jpegQuality: customQuality / 100,
          stripMetadata,
        },
        (pct, msg) => setProgress({ pct, msg })
      );
      trackBuffer(res.bytes);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Compression failed.');
    } finally {
      setProgress(null);
    }
  };

  const clearCurrent = () => {
    if (file) releaseBuffer(file.bytes);
    if (result) releaseBuffer(result.bytes);
    setFile(null);
    setResult(null);
    setError(null);
  };

  return (
    <div className="space-y-6">
      {!file ? (
        <FileDropZone
          accept="application/pdf,.pdf"
          title="Load a PDF to compress offline"
          subtitle="Choose lossless object-stream optimization or configurable DPI resampling to shrink file size locally."
          onFilesSelected={handleFiles}
          sampleAction={{
            label: 'Generate Sample Report PDF',
            onClick: handleLoadSample,
            loading: sampleLoading,
          }}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
            <div className="min-w-0">
              <h3 className="truncate text-base font-semibold text-slate-900">{file.name}</h3>
              <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                {formatBytes(file.bytes.byteLength)} · {file.pageCount} {file.pageCount === 1 ? 'page' : 'pages'} · Loaded in volatile RAM
              </p>
            </div>
            <button
              type="button"
              onClick={clearCurrent}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear File
            </button>
          </div>

          <div className="space-y-6 p-6">
            <div>
              <label className="block text-sm font-semibold text-slate-900">Compression Profile</label>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-4">
                {(
                  [
                    { id: 'lossless', label: 'Lossless', desc: '100% vector text, stream cleanup' },
                    { id: 'balanced', label: 'Balanced', desc: '125 DPI · 72% JPEG quality' },
                    { id: 'compact', label: 'Compact', desc: '85 DPI · 50% JPEG quality' },
                    { id: 'custom', label: 'Custom', desc: 'Manual DPI & JPEG controls' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPreset(item.id)}
                    className={`rounded-lg border p-3 text-left transition-colors ${
                      preset === item.id
                        ? 'border-blue-700 bg-blue-50/50 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-sm font-semibold">{item.label}</div>
                    <div className="mt-0.5 text-xs text-slate-500">{item.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {preset === 'lossless' && (
              <label className="flex items-center gap-2.5 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={stripMetadata}
                  onChange={(e) => setStripMetadata(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
                Strip embedded author, creator, and metadata headers for maximum privacy
              </label>
            )}

            {preset === 'custom' && (
              <div className="grid grid-cols-1 gap-6 border-t border-slate-100 pt-4 sm:grid-cols-2">
                <div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-700">Target Resolution</span>
                    <span className="font-mono text-xs text-slate-600 tabular-nums">{customDpi} DPI</span>
                  </div>
                  <input
                    type="range"
                    min={60}
                    max={200}
                    step={5}
                    value={customDpi}
                    onChange={(e) => setCustomDpi(Number(e.target.value))}
                    className="mt-2 w-full accent-blue-700"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-700">JPEG Quality</span>
                    <span className="font-mono text-xs text-slate-600 tabular-nums">{customQuality}%</span>
                  </div>
                  <input
                    type="range"
                    min={30}
                    max={92}
                    step={2}
                    value={customQuality}
                    onChange={(e) => setCustomQuality(Number(e.target.value))}
                    className="mt-2 w-full accent-blue-700"
                  />
                </div>
              </div>
            )}

            {progress && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>{progress.msg}</span>
                  <span className="font-mono tabular-nums">{progress.pct}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full bg-blue-700 transition-transform duration-150"
                    style={{ width: `${progress.pct}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={Boolean(progress)}
                onClick={handleCompress}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                Compress PDF Locally
              </button>
            </div>
          </div>

          {result && (
            <div className="border-t border-slate-200 bg-slate-50/70 px-6 py-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" />
                    Compression Complete
                  </div>
                  <p className="mt-1 font-mono text-xs text-slate-600 tabular-nums">
                    Original: {formatBytes(result.originalSize)} · Compressed: {formatBytes(result.compressedSize)} ·{' '}
                    {result.savingsPercent >= 0
                      ? `Saved ${result.savingsPercent.toFixed(1)}%`
                      : `Expanded ${Math.abs(result.savingsPercent).toFixed(1)}% (try Lossless for text-only PDFs)`}{' '}
                    · {result.methodUsed}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadBytes(
                      result.bytes,
                      `${sanitizeFilenameBase(file.name)}_compressed.pdf`,
                      'application/pdf'
                    )
                  }
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Download className="h-4 w-4" />
                  Download Compressed PDF
                </button>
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
// 2. MERGE PDFs PANEL
// ============================================================================
export function MergePdfsPanel({ resetEpoch }: { resetEpoch: number }) {
  const [items, setItems] = useState<LoadedPdf[]>([]);
  const [outputName, setOutputName] = useState('merged_document.pdf');
  const [progress, setProgress] = useState<{ pct: number; msg: string } | null>(null);
  const [mergedResult, setMergedResult] = useState<{ bytes: Uint8Array; totalPages: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sampleLoading, setSampleLoading] = useState(false);

  useEffect(() => {
    setItems((prev) => {
      prev.forEach((p) => releaseBuffer(p.bytes));
      return [];
    });
    setMergedResult((prev) => {
      if (prev) releaseBuffer(prev.bytes);
      return null;
    });
    setError(null);
    setProgress(null);
  }, [resetEpoch]);

  const addPdfFiles = async (files: File[]) => {
    setError(null);
    const added: LoadedPdf[] = [];
    for (const f of files) {
      const bytes = trackBuffer(new Uint8Array(await f.arrayBuffer()));
      try {
        const doc = await PDFDocument.load(bytes);
        added.push({
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          name: f.name,
          bytes,
          pageCount: doc.getPageCount(),
          pageRange: '',
        });
      } catch {
        releaseBuffer(bytes);
        setError(`Skipped "${f.name}": encrypted or invalid PDF. Unlock it first before merging.`);
      }
    }
    if (added.length > 0) {
      setItems((prev) => [...prev, ...added]);
      setMergedResult((prev) => {
        if (prev) releaseBuffer(prev.bytes);
        return null;
      });
    }
  };

  const handleLoadTwoSamples = async () => {
    setSampleLoading(true);
    setError(null);
    try {
      const s1 = trackBuffer(await generateSampleFinancialPdf());
      const s2 = trackBuffer(await generateSampleFinancialPdf());
      setItems((prev) => [
        ...prev,
        { id: `s1_${Date.now()}`, name: 'Part_A_Financial_Report.pdf', bytes: s1, pageCount: 3, pageRange: '1-2' },
        { id: `s2_${Date.now()}`, name: 'Part_B_Appendix_Signoff.pdf', bytes: s2, pageCount: 3, pageRange: '3' },
      ]);
    } finally {
      setSampleLoading(false);
    }
  };

  const moveItem = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= items.length) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const removeItem = (idx: number) => {
    setItems((prev) => {
      const removed = prev[idx];
      if (removed) releaseBuffer(removed.bytes);
      return prev.filter((_, i) => i !== idx);
    });
  };

  const updateRange = (idx: number, val: string) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, pageRange: val } : it)));
  };

  const handleMerge = async () => {
    setError(null);
    if (mergedResult) releaseBuffer(mergedResult.bytes);
    setMergedResult(null);
    setProgress({ pct: 5, msg: 'Merging PDFs locally...' });

    try {
      const res = await mergePdfs(
        items.map((it) => ({ name: it.name, bytes: it.bytes, pageRange: it.pageRange })),
        (pct, msg) => setProgress({ pct, msg })
      );
      trackBuffer(res.bytes);
      setMergedResult({ bytes: res.bytes, totalPages: res.totalPages });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to merge PDFs.');
    } finally {
      setProgress(null);
    }
  };

  return (
    <div className="space-y-6">
      <FileDropZone
        accept="application/pdf,.pdf"
        multiple
        title="Add PDF files to merge"
        subtitle="Load two or more PDFs, reorder them, optionally specify page subsets per file, and combine cleanly offline."
        onFilesSelected={addPdfFiles}
        sampleAction={{
          label: 'Generate 2 Sample PDFs',
          onClick: handleLoadTwoSamples,
          loading: sampleLoading,
        }}
      />

      {items.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Merge Queue</h3>
              <p className="font-mono text-xs text-slate-500 tabular-nums">
                {items.length} {items.length === 1 ? 'file' : 'files'} ·{' '}
                {items.reduce((acc, i) => acc + i.pageCount, 0)} total source pages
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                items.forEach((i) => releaseBuffer(i.bytes));
                setItems([]);
                if (mergedResult) releaseBuffer(mergedResult.bytes);
                setMergedResult(null);
              }}
              className="text-xs font-medium text-slate-500 hover:text-slate-900"
            >
              Clear Queue
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {items.map((item, idx) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-4 px-6 py-3.5"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="font-mono text-xs font-semibold text-slate-400 tabular-nums">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-slate-900">{item.name}</div>
                    <div className="font-mono text-xs text-slate-500 tabular-nums">
                      {formatBytes(item.bytes.byteLength)} · {item.pageCount} pages
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={item.pageRange}
                    onChange={(e) => updateRange(idx, e.target.value)}
                    placeholder={`All (1-${item.pageCount})`}
                    aria-label={`Page range for ${item.name}`}
                    className="w-32 rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveItem(idx, -1)}
                    aria-label="Move up"
                    className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === items.length - 1}
                    onClick={() => moveItem(idx, 1)}
                    aria-label="Move down"
                    className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeItem(idx)}
                    aria-label="Remove file"
                    className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4 border-t border-slate-200 px-6 py-4">
            <div className="min-w-[220px] flex-1 max-w-xs">
              <label className="block text-xs font-medium text-slate-600">Output Filename</label>
              <input
                type="text"
                value={outputName}
                onChange={(e) => setOutputName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <button
              type="button"
              disabled={items.length < 2 || Boolean(progress)}
              onClick={handleMerge}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              Merge {items.length} PDFs
            </button>
          </div>

          {progress && (
            <div className="border-t border-slate-100 px-6 py-3">
              <div className="flex justify-between text-xs text-slate-600">
                <span>{progress.msg}</span>
                <span className="font-mono tabular-nums">{progress.pct}%</span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full bg-blue-700" style={{ width: `${progress.pct}%` }} />
              </div>
            </div>
          )}

          {mergedResult && (
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 bg-slate-50/70 px-6 py-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                  Merged PDF Ready
                </div>
                <p className="mt-0.5 font-mono text-xs text-slate-600 tabular-nums">
                  {mergedResult.totalPages} pages · {formatBytes(mergedResult.bytes.byteLength)}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  downloadBytes(
                    mergedResult.bytes,
                    outputName.endsWith('.pdf') ? outputName : `${outputName}.pdf`,
                    'application/pdf'
                  )
                }
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4" />
                Download Merged PDF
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
// 3. SPLIT PDF PANEL
// ============================================================================
export function SplitPdfPanel({ resetEpoch }: { resetEpoch: number }) {
  const [file, setFile] = useState<{ name: string; bytes: Uint8Array; pageCount: number } | null>(null);
  const [mode, setMode] = useState<SplitMode>('all');
  const [rangesExpr, setRangesExpr] = useState('1-2, 3');
  const [interval, setInterval] = useState(1);
  const [selectedPages, setSelectedPages] = useState<number[]>([1]);
  const [outputs, setOutputs] = useState<SplitOutputFile[]>([]);
  const [progress, setProgress] = useState<{ pct: number; msg: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sampleLoading, setSampleLoading] = useState(false);

  useEffect(() => {
    setFile((prev) => {
      if (prev) releaseBuffer(prev.bytes);
      return null;
    });
    setOutputs((prev) => {
      prev.forEach((o) => releaseBuffer(o.bytes));
      return [];
    });
    setError(null);
    setProgress(null);
  }, [resetEpoch]);

  const loadBytes = async (name: string, rawBytes: Uint8Array) => {
    setError(null);
    if (file) releaseBuffer(file.bytes);
    outputs.forEach((o) => releaseBuffer(o.bytes));
    setOutputs([]);
    try {
      const tracked = trackBuffer(rawBytes);
      const doc = await PDFDocument.load(tracked);
      const count = doc.getPageCount();
      setFile({ name, bytes: tracked, pageCount: count });
      setRangesExpr(count >= 3 ? `1-2, 3-${count}` : `1, ${count}`);
      setSelectedPages([1]);
    } catch {
      releaseBuffer(rawBytes);
      setError('Unable to open PDF. Unlock encrypted PDFs before splitting.');
    }
  };

  const handleSplit = async () => {
    if (!file) return;
    setError(null);
    outputs.forEach((o) => releaseBuffer(o.bytes));
    setOutputs([]);
    setProgress({ pct: 10, msg: 'Splitting PDF locally...' });
    try {
      const res = await splitPdf(
        file.bytes,
        file.name,
        {
          mode,
          rangesExpression: rangesExpr,
          interval,
          selectedPages,
        },
        (pct, msg) => setProgress({ pct, msg })
      );
      res.forEach((o) => trackBuffer(o.bytes));
      setOutputs(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Split operation failed.');
    } finally {
      setProgress(null);
    }
  };

  const handleDownloadZip = async () => {
    if (!file || outputs.length === 0) return;
    const zipBytes = await bundleFilesAsZip(outputs);
    downloadBytes(zipBytes, `${sanitizeFilenameBase(file.name)}_split.zip`, 'application/zip');
  };

  const togglePage = (p: number) => {
    setSelectedPages((prev) =>
      prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p].sort((a, b) => a - b)
    );
  };

  return (
    <div className="space-y-6">
      {!file ? (
        <FileDropZone
          accept="application/pdf,.pdf"
          title="Load a PDF to split into separate files"
          subtitle="Split every page individually, divide by custom page ranges, chunk at fixed intervals, or extract specific pages."
          onFilesSelected={async (files) => {
            if (!files[0]) return;
            await loadBytes(files[0].name, new Uint8Array(await files[0].arrayBuffer()));
          }}
          sampleAction={{
            label: 'Generate 3-Page Sample PDF',
            loading: sampleLoading,
            onClick: async () => {
              setSampleLoading(true);
              try {
                await loadBytes('Northstar_3Page_Report.pdf', await generateSampleFinancialPdf());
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
                {formatBytes(file.bytes.byteLength)} · {file.pageCount} pages
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                releaseBuffer(file.bytes);
                outputs.forEach((o) => releaseBuffer(o.bytes));
                setFile(null);
                setOutputs([]);
              }}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear File
            </button>
          </div>

          <div className="space-y-5 p-6">
            <div className="inline-flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  { id: 'all', label: 'Every Page' },
                  { id: 'ranges', label: 'Custom Ranges' },
                  { id: 'interval', label: 'Fixed Interval' },
                  { id: 'extract', label: 'Extract Pages' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMode(tab.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    mode === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {mode === 'ranges' && (
              <div className="max-w-md">
                <label className="block text-sm font-medium text-slate-700">
                  Page Range Groups (separated by commas or semicolons)
                </label>
                <input
                  type="text"
                  value={rangesExpr}
                  onChange={(e) => setRangesExpr(e.target.value)}
                  placeholder="1-2, 3-5, 6"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
                <p className="mt-1 text-xs text-slate-500">
                  Each group produces a separate PDF file (1 to {file.pageCount}).
                </p>
              </div>
            )}

            {mode === 'interval' && (
              <div className="max-w-xs">
                <label className="block text-sm font-medium text-slate-700">Pages per Output File</label>
                <input
                  type="number"
                  min={1}
                  max={file.pageCount}
                  value={interval}
                  onChange={(e) => setInterval(Math.max(1, Number(e.target.value)))}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>
            )}

            {mode === 'extract' && (
              <div>
                <p className="text-sm font-medium text-slate-700">
                  Select pages to extract into a single new PDF
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {Array.from({ length: file.pageCount }, (_, i) => i + 1).map((p) => {
                    const active = selectedPages.includes(p);
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => togglePage(p)}
                        className={`h-9 min-w-[40px] rounded-lg border px-2 font-mono text-xs font-semibold transition-colors tabular-nums ${
                          active
                            ? 'border-blue-700 bg-blue-700 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {p}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={Boolean(progress)}
              onClick={handleSplit}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Scissors className="h-4 w-4" />
              Split PDF Locally
            </button>
          </div>

          {outputs.length > 0 && (
            <div className="border-t border-slate-200 bg-slate-50/70">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
                <div className="text-sm font-semibold text-slate-900">
                  Generated {outputs.length} {outputs.length === 1 ? 'File' : 'Separate Files'}
                </div>
                {outputs.length > 1 && (
                  <button
                    type="button"
                    onClick={handleDownloadZip}
                    className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <FileArchive className="h-4 w-4" />
                    Download All as ZIP
                  </button>
                )}
              </div>
              <div className="divide-y divide-slate-200/70">
                {outputs.map((out) => (
                  <div
                    key={out.filename}
                    className="flex flex-wrap items-center justify-between gap-3 px-6 py-3"
                  >
                    <div>
                      <div className="text-sm font-medium text-slate-900">{out.filename}</div>
                      <div className="font-mono text-xs text-slate-500 tabular-nums">
                        Pages {out.pageRangeLabel} · {formatBytes(out.bytes.byteLength)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => downloadBytes(out.bytes, out.filename, 'application/pdf')}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </button>
                  </div>
                ))}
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
// 4. UNLOCK PASSWORD-PROTECTED PDF PANEL
// ============================================================================
export function UnlockPdfPanel({ resetEpoch }: { resetEpoch: number }) {
  const [file, setFile] = useState<{
    name: string;
    bytes: Uint8Array;
    isEncrypted: boolean;
    requiresPassword: boolean;
  } | null>(null);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [progress, setProgress] = useState<{ pct: number; msg: string } | null>(null);
  const [unlocked, setUnlocked] = useState<{
    bytes: Uint8Array;
    pageCount: number;
    method: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sampleLoading, setSampleLoading] = useState(false);

  useEffect(() => {
    setFile((prev) => {
      if (prev) releaseBuffer(prev.bytes);
      return null;
    });
    setUnlocked((prev) => {
      if (prev) releaseBuffer(prev.bytes);
      return null;
    });
    setPassword('');
    setError(null);
    setProgress(null);
  }, [resetEpoch]);

  const loadBytes = async (name: string, rawBytes: Uint8Array, prefillHint?: string) => {
    setError(null);
    if (file) releaseBuffer(file.bytes);
    if (unlocked) releaseBuffer(unlocked.bytes);
    setUnlocked(null);
    setPassword(prefillHint || '');

    const tracked = trackBuffer(rawBytes);
    try {
      const inspection = await inspectPdfProtection(tracked);
      setFile({
        name,
        bytes: tracked,
        isEncrypted: inspection.isEncrypted,
        requiresPassword: inspection.requiresUserPassword,
      });
    } catch {
      releaseBuffer(tracked);
      setError('Could not inspect file. Ensure it is a valid PDF.');
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setError(null);
    if (unlocked) releaseBuffer(unlocked.bytes);
    setUnlocked(null);
    setProgress({ pct: 15, msg: 'Decrypting PDF locally...' });

    try {
      const res = await unlockPdf(file.bytes, password, (pct, msg) => setProgress({ pct, msg }));
      trackBuffer(res.bytes);
      setUnlocked(res);
      setPassword(''); // Immediately clear password from component state
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to unlock PDF.');
    } finally {
      setProgress(null);
    }
  };

  return (
    <div className="space-y-6">
      {!file ? (
        <FileDropZone
          accept="application/pdf,.pdf"
          title="Load a password-protected PDF to unlock"
          subtitle="Decrypts user passwords and strips printing/copying restrictions completely offline. Passwords are never saved or sent anywhere."
          onFilesSelected={async (files) => {
            if (!files[0]) return;
            await loadBytes(files[0].name, new Uint8Array(await files[0].arrayBuffer()));
          }}
          sampleAction={{
            label: 'Generate Locked Sample PDF (pw: vault2026)',
            loading: sampleLoading,
            onClick: async () => {
              setSampleLoading(true);
              try {
                const locked = await generateSampleEncryptedPdf('vault2026');
                await loadBytes('Board_Briefing_Locked.pdf', locked, 'vault2026');
              } finally {
                setSampleLoading(false);
              }
            },
          }}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
                {file.isEncrypted ? <Lock className="h-5 w-5 text-amber-600" /> : <Unlock className="h-5 w-5 text-emerald-600" />}
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900">{file.name}</h3>
                <p className="font-mono text-xs text-slate-500 tabular-nums">
                  {formatBytes(file.bytes.byteLength)} ·{' '}
                  {file.isEncrypted ? 'Encrypted / Password-Protected' : 'No user password detected (owner restrictions check available)'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                releaseBuffer(file.bytes);
                if (unlocked) releaseBuffer(unlocked.bytes);
                setFile(null);
                setUnlocked(null);
                setPassword('');
              }}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear File
            </button>
          </div>

          <form onSubmit={handleUnlock} className="space-y-4 p-6">
            <div className="max-w-md">
              <label htmlFor="pdf-password-input" className="block text-sm font-medium text-slate-700">
                Document Password
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="pdf-password-input"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="off"
                  placeholder={file.requiresPassword ? 'Enter PDF open password' : 'Optional owner password'}
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                The password is wiped from memory immediately after decryption succeeds.
              </p>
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
              type="submit"
              disabled={Boolean(progress)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <KeyRound className="h-4 w-4" />
              Unlock &amp; Remove Protection
            </button>
          </form>

          {unlocked && (
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 bg-slate-50/70 px-6 py-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                  PDF Successfully Unlocked
                </div>
                <p className="mt-0.5 font-mono text-xs text-slate-600 tabular-nums">
                  {unlocked.pageCount} pages · {formatBytes(unlocked.bytes.byteLength)} ·{' '}
                  {unlocked.method === 'vector-decryption'
                    ? 'Lossless vector decryption'
                    : 'Extended AES-256 reconstruction'}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  downloadBytes(
                    unlocked.bytes,
                    `${sanitizeFilenameBase(file.name)}_unlocked.pdf`,
                    'application/pdf'
                  )
                }
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4" />
                Download Unlocked PDF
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
