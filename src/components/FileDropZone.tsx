import React, { useRef, useState } from 'react';
import { Upload, FileText, Sparkles } from 'lucide-react';

interface FileDropZoneProps {
  accept: string;
  multiple?: boolean;
  title: string;
  subtitle: string;
  onFilesSelected: (files: File[]) => void;
  sampleAction?: {
    label: string;
    onClick: () => void | Promise<void>;
    loading?: boolean;
  };
  secondarySampleAction?: {
    label: string;
    onClick: () => void | Promise<void>;
    loading?: boolean;
  };
}

export function FileDropZone({
  accept,
  multiple = false,
  title,
  subtitle,
  onFilesSelected,
  sampleAction,
  secondarySampleAction,
}: FileDropZoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    onFilesSelected(Array.from(fileList));
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        handleFiles(e.dataTransfer.files);
      }}
      className={`rounded-xl border border-dashed transition-colors duration-150 p-8 text-center ${
        isDragging
          ? 'border-blue-600 bg-blue-50/60'
          : 'border-slate-300 bg-white hover:border-slate-400'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        onChange={(e) => handleFiles(e.target.files)}
        className="sr-only"
        aria-label={title}
      />

      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
        {multiple ? <FileText className="h-5 w-5" /> : <Upload className="h-5 w-5" />}
      </div>

      <h3 className="mt-4 text-base font-semibold text-slate-900">{title}</h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">{subtitle}</p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 whitespace-nowrap shrink-0"
        >
          <Upload className="h-4 w-4" />
          Choose Local {multiple ? 'Files' : 'File'}
        </button>

        {sampleAction && (
          <button
            type="button"
            disabled={sampleAction.loading}
            onClick={sampleAction.onClick}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-4 w-4 text-slate-500" />
            {sampleAction.loading ? 'Generating...' : sampleAction.label}
          </button>
        )}

        {secondarySampleAction && (
          <button
            type="button"
            disabled={secondarySampleAction.loading}
            onClick={secondarySampleAction.onClick}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-4 w-4 text-slate-500" />
            {secondarySampleAction.loading ? 'Generating...' : secondarySampleAction.label}
          </button>
        )}
      </div>

      <p className="mt-4 text-xs text-slate-400">
        Processed strictly in local browser memory · Zero internet transfer · Zero disk retention
      </p>
    </div>
  );
}
