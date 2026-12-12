import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Combine,
  FileDown,
  FileOutput,
  FileSpreadsheet,
  FileUp,
  Menu,
  ScanText,
  Scissors,
  ShieldAlert,
  Trash2,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import {
  CompressPdfPanel,
  MergePdfsPanel,
  SplitPdfPanel,
  UnlockPdfPanel,
} from './components/PdfCorePanels';
import {
  OfflineOcrPanel,
  OfficeToPdfPanel,
  PdfToExcelPanel,
  PdfToOfficePanel,
} from './components/ConversionPanels';
import {
  PersonaAssessmentPanel,
  SkillsCatalogPanel,
} from './components/GovernancePanels';
import { type SkillId } from './data/skillsAndPersonas';
import {
  formatBytes,
  getSecurityState,
  installOfflineNetworkGuard,
  purgeAllSessionMemory,
  subscribeSecurityState,
  type OfflineSecurityState,
} from './lib/security';

interface NavGroup {
  label: string;
  items: {
    id: SkillId;
    label: string;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
  }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'PDF Operations',
    items: [
      {
        id: 'compress',
        label: 'Compress PDF',
        description: 'Shrink PDF size locally via lossless stream cleanup or DPI resampling.',
        icon: FileDown,
      },
      {
        id: 'merge',
        label: 'Merge PDFs',
        description: 'Combine multiple PDFs in custom order with optional per-file page ranges.',
        icon: Combine,
      },
      {
        id: 'split',
        label: 'Split PDF',
        description: 'Split into individual pages, custom ranges, fixed intervals, or extracted pages.',
        icon: Scissors,
      },
      {
        id: 'unlock',
        label: 'Unlock PDF',
        description: 'Decrypt password-protected PDFs locally and remove user/owner restrictions.',
        icon: Unlock,
      },
    ],
  },
  {
    label: 'Format Conversion',
    items: [
      {
        id: 'pdf-to-office',
        label: 'PDF to Word & PPT',
        description: 'Convert PDFs into editable .docx or .pptx files or exact layout formats.',
        icon: FileOutput,
      },
      {
        id: 'office-to-pdf',
        label: 'Word & PPT to PDF',
        description: 'Convert .docx documents and .pptx decks into vector PDFs offline.',
        icon: FileUp,
      },
      {
        id: 'pdf-to-excel',
        label: 'Tables to Excel',
        description: 'Extract aligned rows, columns, and typed numerical cells into native .xlsx.',
        icon: FileSpreadsheet,
      },
    ],
  },
  {
    label: 'Optical Recognition',
    items: [
      {
        id: 'ocr',
        label: 'Scanned OCR',
        description: 'Recognize text from scanned PDFs and images using bundled local WASM models.',
        icon: ScanText,
      },
    ],
  },
  {
    label: 'Architecture & Governance',
    items: [
      {
        id: 'skills-catalog',
        label: 'Skills Registry',
        description: 'Unified modular skill architecture, offline engines, and security invariants.',
        icon: BookOpen,
      },
      {
        id: 'persona-assessment',
        label: 'Persona Assessment',
        description: 'Workflow, compliance, and risk evaluation across six real-world user personas.',
        icon: Users,
      },
    ],
  },
];

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

export default function App() {
  const [activeSkill, setActiveSkill] = useState<SkillId>('compress');
  const [resetEpoch, setResetEpoch] = useState(0);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [purgeBanner, setPurgeBanner] = useState<string | null>(null);
  const [securityState, setSecurityState] = useState<OfflineSecurityState>(() =>
    getSecurityState()
  );

  useEffect(() => {
    installOfflineNetworkGuard();
    return subscribeSecurityState(setSecurityState);
  }, []);

  const currentMeta =
    ALL_NAV_ITEMS.find((item) => item.id === activeSkill) || ALL_NAV_ITEMS[0];

  const handlePurgeSession = () => {
    const { wipedBuffers, revokedUrls } = purgeAllSessionMemory();
    setResetEpoch((n) => n + 1);
    setPurgeBanner(
      `Session memory purged (${wipedBuffers} buffers zeroed, ${revokedUrls} temporary URLs revoked).`
    );
    window.setTimeout(() => setPurgeBanner(null), 3500);
  };

  const selectSkill = (id: SkillId) => {
    setActiveSkill(id);
    setMobileNavOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Sidebar Navigation (256px desktop) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-150 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-6">
          <button
            type="button"
            onClick={() => selectSkill('compress')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            FolioVault
          </button>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6" aria-label="Document Skills">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <div className="px-3 text-xs font-semibold text-slate-400">
                {group.label}
              </div>
              <div className="mt-1.5 space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeSkill === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectSkill(item.id)}
                      className={`flex w-full min-h-[40px] items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-blue-50 font-semibold text-blue-800'
                          : 'font-medium text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          isActive ? 'text-blue-700' : 'text-slate-400'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-slate-200 p-4 space-y-2.5">
          <div className="px-1 font-mono text-[11px] text-slate-500 tabular-nums">
            RAM in use: {formatBytes(securityState.activeBytesInRam)}
          </div>
          <button
            type="button"
            onClick={handlePurgeSession}
            className="flex w-full min-h-[38px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Purge Session Memory
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar Contract: 3 zones (Breadcrumb | 4 concise links | 1 primary action) */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-8 border-b border-slate-200 bg-white px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="font-semibold text-slate-400 whitespace-nowrap shrink-0">
                FolioVault
              </span>
              <span className="text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="truncate font-semibold text-slate-900">
                {currentMeta.label}
              </span>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => selectSkill('compress')}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              PDF Tools
            </button>
            <button
              type="button"
              onClick={() => selectSkill('pdf-to-excel')}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Conversions
            </button>
            <button
              type="button"
              onClick={() => selectSkill('skills-catalog')}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Skills
            </button>
            <button
              type="button"
              onClick={() => selectSkill('persona-assessment')}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Personas
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handlePurgeSession}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              Clear Session
            </button>
          </div>
        </header>

        {/* Main Workspace Viewport */}
        <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-8">
          <div className="mb-6">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {currentMeta.label}
            </h1>
            <p className="mt-1 text-sm text-slate-600">{currentMeta.description}</p>
            <p className="mt-2 text-xs text-slate-400">
              100% Offline Execution · Local Browser RAM Only · Zero Persistent Storage
            </p>
          </div>

          {purgeBanner && (
            <div className="mb-6 rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs font-medium text-slate-700">
              {purgeBanner}
            </div>
          )}

          {securityState.blockedExternalRequests > 0 && (
            <div className="mb-6 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>
                Air-Gap Guard blocked {securityState.blockedExternalRequests} external network{' '}
                {securityState.blockedExternalRequests === 1 ? 'request' : 'requests'} (
                {securityState.lastBlockedUrl}).
              </span>
            </div>
          )}

          {activeSkill === 'compress' && <CompressPdfPanel resetEpoch={resetEpoch} />}
          {activeSkill === 'merge' && <MergePdfsPanel resetEpoch={resetEpoch} />}
          {activeSkill === 'split' && <SplitPdfPanel resetEpoch={resetEpoch} />}
          {activeSkill === 'unlock' && <UnlockPdfPanel resetEpoch={resetEpoch} />}
          {activeSkill === 'pdf-to-office' && <PdfToOfficePanel resetEpoch={resetEpoch} />}
          {activeSkill === 'office-to-pdf' && <OfficeToPdfPanel resetEpoch={resetEpoch} />}
          {activeSkill === 'pdf-to-excel' && <PdfToExcelPanel resetEpoch={resetEpoch} />}
          {activeSkill === 'ocr' && <OfflineOcrPanel resetEpoch={resetEpoch} />}
          {activeSkill === 'skills-catalog' && (
            <SkillsCatalogPanel onOpenSkill={selectSkill} securityState={securityState} />
          )}
          {activeSkill === 'persona-assessment' && (
            <PersonaAssessmentPanel onOpenSkill={selectSkill} />
          )}
        </main>
      </div>
    </div>
  );
}
