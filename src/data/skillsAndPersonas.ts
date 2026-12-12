export type SkillId =
  | 'compress'
  | 'merge'
  | 'split'
  | 'unlock'
  | 'pdf-to-office'
  | 'office-to-pdf'
  | 'pdf-to-excel'
  | 'ocr'
  | 'skills-catalog'
  | 'persona-assessment';

export interface SkillDefinition {
  id: SkillId;
  name: string;
  category: 'PDF Operations' | 'Format Conversion' | 'Optical Recognition';
  summary: string;
  inputs: string;
  outputs: string;
  offlineEngine: string;
  fidelityGuarantee: string;
  securityInvariant: string;
}

export interface PersonaAssessmentItem {
  id: string;
  persona: string;
  role: string;
  industry: string;
  primaryPainPoint: string;
  regulatoryContext: string;
  keySkillsUsed: SkillId[];
  workflowAssessment: string;
  securityVerdict: string;
  remainingRisksAndMitigations: string;
}

export const UNIFIED_SKILLS: SkillDefinition[] = [
  {
    id: 'compress',
    name: 'Compress PDF',
    category: 'PDF Operations',
    summary:
      'Reduces PDF file size locally using either lossless object-stream compaction or configurable DPI/JPEG resampling.',
    inputs: 'Single PDF (.pdf)',
    outputs: 'Compressed PDF (.pdf) with byte-level savings verification',
    offlineEngine: '@cantoo/pdf-lib object-stream serializer + pdfjs-dist canvas resampler',
    fidelityGuarantee:
      'Lossless mode retains 100% vector text and never outputs a larger file; balanced and compact modes preserve exact page point dimensions.',
    securityInvariant: 'Transient Uint8Array in browser RAM; zeroed on clear or session purge.',
  },
  {
    id: 'merge',
    name: 'Merge PDFs',
    category: 'PDF Operations',
    summary:
      'Combines multiple PDFs in a user-defined order with optional per-file page ranges into one unified PDF.',
    inputs: '2+ PDF files (.pdf) + optional page ranges per file',
    outputs: 'Single consolidated PDF (.pdf)',
    offlineEngine: '@cantoo/pdf-lib copyPages vector compositor',
    fidelityGuarantee: '100% vector preservation across mixed page sizes and orientations.',
    securityInvariant: 'Source buffers stay strictly local; never uploaded or cached.',
  },
  {
    id: 'split',
    name: 'Split PDF',
    category: 'PDF Operations',
    summary:
      'Divides a multi-page PDF into individual pages, custom page ranges, fixed-page intervals, or selected page extracts.',
    inputs: 'Single PDF (.pdf) + split strategy',
    outputs: 'Individual PDF files or bundled .zip archive',
    offlineEngine: '@cantoo/pdf-lib + JSZip local DEFLATE packager',
    fidelityGuarantee: 'Bit-accurate vector page extraction with zero re-encoding degradation.',
    securityInvariant: 'ZIP archive constructed solely in browser memory; URLs revoked immediately after download.',
  },
  {
    id: 'unlock',
    name: 'Unlock PDF',
    category: 'PDF Operations',
    summary:
      'Detects password protection and strips user/owner encryption locally using the authorized password.',
    inputs: 'Password-protected PDF (.pdf) + user password',
    outputs: 'Unprotected PDF (.pdf) with restrictions removed',
    offlineEngine: '@cantoo/pdf-lib native decryption + pdfjs-dist AES-256 fallback',
    fidelityGuarantee:
      'Primary vector path preserves selectable text and layout; extended fallback handles AES-256 R6 revisions.',
    securityInvariant: 'Passwords exist only in React component state, are never logged or stored, and clear immediately after unlock.',
  },
  {
    id: 'pdf-to-office',
    name: 'PDF to Word & PowerPoint',
    category: 'Format Conversion',
    summary:
      'Converts PDFs to editable .docx or .pptx files while preserving headings, styling, tables, or exact page layouts.',
    inputs: 'Single PDF (.pdf) + Editable or Exact Layout mode',
    outputs: 'Word (.docx) or PowerPoint (.pptx)',
    offlineEngine: 'pdfjs-dist layout extractor + docx + PptxGenJS',
    fidelityGuarantee:
      'Editable mode maps headings, inline styles, and native tables; Layout/Visual mode preserves exact graphics plus speaker notes.',
    securityInvariant: '100% client-side OOXML archive packaging with zero remote templates or fonts.',
  },
  {
    id: 'office-to-pdf',
    name: 'Word & PowerPoint to PDF',
    category: 'Format Conversion',
    summary:
      'Converts .docx documents and .pptx slide decks into clean, selectable-text vector PDFs completely offline.',
    inputs: 'Word (.docx) or PowerPoint (.pptx)',
    outputs: 'Vector PDF (.pdf) matching document or slide geometry',
    offlineEngine: 'JSZip OOXML XML parser + @cantoo/pdf-lib vector compositor',
    fidelityGuarantee:
      'Preserves headings, paragraphs, bold/italic styles, native tables with gridlines, slide dimensions, and embedded PNG/JPEG images.',
    securityInvariant: 'No LibreOffice server or cloud conversion API; XML parsed safely via browser DOMParser.',
  },
  {
    id: 'pdf-to-excel',
    name: 'Tables to Excel',
    category: 'Format Conversion',
    summary:
      'Extracts tabular and numerical data from PDFs using spatial coordinate clustering and exports typed .xlsx workbooks.',
    inputs: 'Single PDF (.pdf) + adjustable row/column sensitivity',
    outputs: 'Multi-sheet Excel workbook (.xlsx) with editable pre-export grid',
    offlineEngine: 'Coordinate interval projection engine + SheetJS (xlsx)',
    fidelityGuarantee:
      'Preserves exact row/column cell alignment (including sparse subtotal rows) and casts currencies, percentages, and accounting negatives to native Excel number formats.',
    securityInvariant: 'All cell previews and spreadsheet generation run strictly in RAM.',
  },
  {
    id: 'ocr',
    name: 'Scanned Document OCR',
    category: 'Optical Recognition',
    summary:
      'Performs optical character recognition on scanned PDFs or images using bundled local WASM language models.',
    inputs: 'Scanned PDF (.pdf) or image (.png, .jpg, .webp)',
    outputs: 'Plain Text (.txt), Searchable PDF (.pdf), or Word (.docx)',
    offlineEngine: 'Tesseract.js LSTM WASM + local eng.traineddata.gz (cacheMethod: none)',
    fidelityGuarantee:
      'Produces word-level bounding boxes to embed an invisible selectable text layer directly over scanned PDF pages.',
    securityInvariant: 'Zero CDN downloads and zero IndexedDB caching of traineddata or scanned pages.',
  },
];

export const PERSONA_ASSESSMENTS: PersonaAssessmentItem[] = [
  {
    id: 'legal-counsel',
    persona: 'Senior Legal Counsel',
    role: 'M&A and Litigation Partner',
    industry: 'Law / Corporate Governance',
    primaryPainPoint:
      'Strict attorney-client privilege forbids uploading contracts, discovery packets, or court filings to online PDF tools.',
    regulatoryContext: 'Attorney-client privilege, ABA Model Rule 1.6, SOC 2 confidentiality',
    keySkillsUsed: ['merge', 'split', 'unlock', 'ocr', 'pdf-to-office'],
    workflowAssessment:
      'Merges exhibit binders with exact page ranges, splits discovery bundles into per-exhibit PDFs, unlocks encrypted counterparty disclosures, and runs local OCR on scanned wet-ink agreements into searchable PDFs.',
    securityVerdict:
      'Pass — Strict CSP, runtime fetch/XHR blocking, and zero IndexedDB/localStorage persistence eliminate third-party subprocessor exposure.',
    remainingRisksAndMitigations:
      'Risk: Downloaded files remain in OS Downloads folder after browser tab closes. Mitigation: Local endpoint disk encryption and explicit Purge Session control inside the app.',
  },
  {
    id: 'financial-analyst',
    persona: 'Financial Auditor & FP&A Analyst',
    role: 'VP Financial Reporting',
    industry: 'Banking / Accounting / Private Equity',
    primaryPainPoint:
      'Quarterly reports, bank statements, and tax filings arrive as locked or flat PDFs where manual Excel re-entry causes formula errors and mis-aligned columns.',
    regulatoryContext: 'SOX, Material Non-Public Information (MNPI), PCI-DSS',
    keySkillsUsed: ['pdf-to-excel', 'unlock', 'compress', 'office-to-pdf'],
    workflowAssessment:
      'Unlocks encrypted statements locally, extracts multi-page schedules via coordinate column projection with editable preview verification, and exports native Excel currency/percentage/accounting-negative cells ready for SUM formulas.',
    securityVerdict:
      'Pass — MNPI financial tables never touch external APIs or telemetry collectors; numeric fidelity verified before download.',
    remainingRisksAndMitigations:
      'Risk: Irregular multi-line wrapped table headers in legacy PDFs can split rows. Mitigation: Interactive row/column sensitivity sliders and inline cell editing prior to .xlsx export.',
  },
  {
    id: 'healthcare-admin',
    persona: 'Healthcare Privacy & Records Officer',
    role: 'Health Information Manager',
    industry: 'Healthcare / Clinical Operations',
    primaryPainPoint:
      'Faxed referrals, lab panels, and patient charts contain PHI that cannot leave hospital networks yet require splitting, compression, and OCR indexing.',
    regulatoryContext: 'HIPAA Privacy & Security Rules, HITECH Act',
    keySkillsUsed: ['ocr', 'split', 'compress', 'merge'],
    workflowAssessment:
      'Converts scanned paper intake packets into searchable PDFs using local WASM OCR, splits multi-patient fax batches into individual patient charts, and compresses high-DPI scans for local EHR ingestion.',
    securityVerdict:
      'Pass — Zero Business Associate Agreement (BAA) required because no vendor server ever receives PHI; Tesseract IndexedDB caching is explicitly disabled.',
    remainingRisksAndMitigations:
      'Risk: Shared clinical workstations could leave active files in an open tab. Mitigation: One-click Purge Session Memory zeroes all Uint8Array buffers immediately.',
  },
  {
    id: 'exec-operations',
    persona: 'Strategy Consultant & Operations Lead',
    role: 'Director of Strategy',
    industry: 'Management Consulting / Enterprise Ops',
    primaryPainPoint:
      'Frequently converts board decks and proposals back and forth between PDF, Word, and PowerPoint while traveling on flights or restricted client networks.',
    regulatoryContext: 'Client NDA, Air-Gapped / In-Flight Offline Execution',
    keySkillsUsed: ['pdf-to-office', 'office-to-pdf', 'compress', 'merge'],
    workflowAssessment:
      'Converts client PDF decks into editable PowerPoint slides or visual-fidelity decks with speaker notes, exports Word memos to vector PDFs, and compresses oversized deliverables for email attachment limits—even with Wi-Fi disabled.',
    securityVerdict:
      'Pass — All fonts, PDF.js workers, and OOXML converters are bundled locally so the app runs identically with zero internet connectivity.',
    remainingRisksAndMitigations:
      'Risk: Complex PowerPoint animations or custom corporate fonts fall back to standard vector fonts during PPTX-to-PDF conversion. Mitigation: Layout/Visual mode guarantees zero visual distortion for PDF-to-Office.',
  },
  {
    id: 'academic-archivist',
    persona: 'Academic Researcher & Archivist',
    role: 'Digital Collections Librarian',
    industry: 'Higher Education / Research',
    primaryPainPoint:
      'Historical monographs, grant appendices, and scanned lab notebooks need text extraction, chapter splitting, and structured citation tables without cloud paywalls.',
    regulatoryContext: 'IRB Human Subjects Data, Institutional Archival Standards',
    keySkillsUsed: ['ocr', 'split', 'pdf-to-excel', 'pdf-to-office'],
    workflowAssessment:
      'Runs offline OCR on scanned archival PDFs to generate searchable PDFs and editable Word manuscripts, splits full journals into individual chapter files, and extracts empirical tables into Excel.',
    securityVerdict:
      'Pass — Runs indefinitely as a local git-deployed tool with zero subscription lock-in or external API deprecation risk.',
    remainingRisksAndMitigations:
      'Risk: Current offline bundle ships with English LSTM model (eng.traineddata.gz). Mitigation: Architecture supports dropping additional .traineddata.gz packs into local offline-assets without code changes.',
  },
  {
    id: 'security-engineer',
    persona: 'Air-Gapped Security & Defense Engineer',
    role: 'Principal Information Assurance Engineer',
    industry: 'Defense / Critical Infrastructure / Gov',
    primaryPainPoint:
      'Classified or SCIF/air-gapped workstations require verifiable open-source tooling deployable via git with auditable offline builds and zero hidden network calls.',
    regulatoryContext: 'NIST SP 800-171, ISO 27001, Air-Gapped Enclave Policy',
    keySkillsUsed: ['unlock', 'compress', 'merge', 'split', 'ocr'],
    workflowAssessment:
      'Clones git repository into an isolated build environment, runs automated local unit tests (npm test), verifies CSP headers and runtime network guard, and deploys static dist/ artifacts locally.',
    securityVerdict:
      'Pass — Dual defense-in-depth (HTML Content-Security-Policy + JS runtime fetch/XHR/sendBeacon blocker) and zero persistent client storage.',
    remainingRisksAndMitigations:
      'Risk: Browser process memory reclamation depends on JS garbage collection after buffer zeroing. Mitigation: Explicit Uint8Array.fill(0) overwrites raw file bytes deterministically before dropping references.',
  },
];
