# FolioVault — Multi-Persona Assessment

This document captures a comprehensive assessment of **FolioVault** (a unified, completely offline, zero-retention local PDF and document workbench) across six high-sensitivity real-world user personas.

---

## 1. Executive Summary & Evaluation Criteria

Each persona was evaluated against five non-negotiable criteria:

1. **Zero-Network Privacy Posture**: No document bytes, filenames, passwords, fonts, or OCR language models may leave the local machine.
2. **Zero Data Retention**: No server storage, no `localStorage`, no `IndexedDB`, and deterministic RAM buffer zeroing (`Uint8Array.fill(0)`) on purge or tab unload.
3. **Data & Formatting Fidelity**: Preserving vector quality in PDF operations, exact row/column cell alignment and numeric types in Excel conversion, and editable/layout fidelity in Word and PowerPoint conversions.
4. **Unified Skill Discoverability**: Delivering all eight capabilities inside one consistent, low-friction local workspace rather than fragmented CLI utilities.
5. **Local Deployment & Auditability**: Full Git-managed source tree, reproducible local build (`npm run build`), and automated local test suite (`npm test`).

---

## 2. Persona-by-Persona Assessment

### Persona 1: Senior Legal Counsel (M&A & Litigation Partner)
- **Industry / Context**: Law Firms, Corporate Legal Departments
- **Compliance & Privacy Frame**: Attorney-client privilege, ABA Model Rule 1.6, SOC 2 confidentiality, court protective orders
- **Primary Pain Point**: Online PDF utilities violate client confidentiality agreements; paralegals and attorneys routinely need to merge exhibit binders, split discovery bundles, unlock counterparty-encrypted filings, and run OCR on scanned wet-ink agreements.
- **Mapped Unified Skills**:
  - `Merge PDFs` (combine exhibits with per-file page ranges)
  - `Split PDF` (separate multi-exhibit PDFs into individual files or ZIP bundles)
  - `Unlock PDF` (remove password locks from authorized counterparty disclosures)
  - `Scanned Document OCR` (convert scanned paper contracts into searchable PDFs and editable `.docx`)
  - `PDF to Word & PowerPoint` (convert executed PDFs back into editable Word drafts)
- **Workflow Fit**: High. All core discovery and closing-binder tasks execute in-browser with zero subprocessor exposure.
- **Security Verdict**: **Pass** — Strict HTML Content-Security-Policy plus JavaScript `fetch`/`XHR`/`sendBeacon` interception guarantees zero external traffic.
- **Residual Risks & Mitigations**:
  - *Risk*: Downloaded output files persist in the user's local OS Downloads directory.
  - *Mitigation*: Pair with standard endpoint disk encryption (FileVault/BitLocker) and use the in-app **Purge Session Memory** action when switching client matters.

---

### Persona 2: Financial Auditor & FP&A Analyst
- **Industry / Context**: Investment Banking, Accounting, Private Equity, Corporate Treasury
- **Compliance & Privacy Frame**: SOX internal controls, Material Non-Public Information (MNPI), PCI-DSS
- **Primary Pain Point**: Quarterly statements, bank schedules, and audit footnotes arrive as locked or flat PDFs. Manual re-keying into Excel introduces transcription errors, misaligned columns on sparse subtotal rows, and text-formatted numbers that break `SUM` formulas.
- **Mapped Unified Skills**:
  - `Tables to Excel` (coordinate interval projection, sparse row alignment, native currency/percentage/accounting-negative numeric casting, pre-export editable grid)
  - `Unlock PDF` (unlock password-protected bank or brokerage statements locally)
  - `Compress PDF` (shrink board packets for internal email attachment caps)
  - `Word & PowerPoint to PDF` (export financial commentary memos and decks to vector PDF)
- **Workflow Fit**: High. Interactive Row Tolerance and Column Split Gap controls plus inline cell editing allow auditors to verify 100% accuracy before downloading `.xlsx`.
- **Security Verdict**: **Pass** — MNPI tables remain exclusively inside transient RAM.
- **Residual Risks & Mitigations**:
  - *Risk*: Multi-line wrapped headers in legacy scanned financial filings may split across two adjacent rows.
  - *Mitigation*: Run `Scanned Document OCR` first if the PDF is rasterized, then adjust Row Tolerance or refine header cells directly in the interactive preview table prior to `.xlsx` export.

---

### Persona 3: Healthcare Privacy & Records Officer (HIM)
- **Industry / Context**: Hospitals, Clinical Networks, Health Insurance Operations
- **Compliance & Privacy Frame**: HIPAA Privacy & Security Rules, HITECH Act
- **Primary Pain Point**: Inbound fax packets and clinical referrals contain Protected Health Information (PHI) that cannot legally be transmitted to third-party cloud tools without a Business Associate Agreement (BAA).
- **Mapped Unified Skills**:
  - `Scanned Document OCR` (index faxed referrals and lab reports into searchable PDFs locally)
  - `Split PDF` (separate multi-patient fax batches into individual patient chart files)
  - `Compress PDF` (reduce high-DPI scan size before local EHR upload)
  - `Merge PDFs` (assemble longitudinal patient record packets)
- **Workflow Fit**: High. Eliminates BAA procurement delays because no remote server processes PHI.
- **Security Verdict**: **Pass** — Tesseract `cacheMethod: 'none'` explicitly disables IndexedDB caching so clinical document artifacts never persist inside browser storage.
- **Residual Risks & Mitigations**:
  - *Risk*: Shared clinical workstations could leave sensitive charts open in an unattended tab.
  - *Mitigation*: One-click **Purge Session Memory** / **Clear Session** deterministically overwrites every active `Uint8Array` buffer with zeroes and clears React state; automatic `beforeunload` hook wipes buffers when closing the tab.

---

### Persona 4: Strategy Consultant & Executive Operations Lead
- **Industry / Context**: Management Consulting, Corporate Strategy, Executive Staff
- **Compliance & Privacy Frame**: Strict client NDAs, frequent in-flight or restricted-network offline travel
- **Primary Pain Point**: Needs rapid bidirectional conversion between PDF, PowerPoint, and Word while offline on aircraft or inside restricted client sites without sacrificing deck aesthetics.
- **Mapped Unified Skills**:
  - `PDF to Word & PowerPoint` (both Editable Slides mode and Visual Fidelity + Speaker Notes mode)
  - `Word & PowerPoint to PDF` (offline OOXML to vector PDF conversion)
  - `Compress PDF` (reduce pitch-deck file sizes for executive distribution)
  - `Merge PDFs` (combine executive summaries with financial appendices)
- **Workflow Fit**: High. All fonts (`Plus Jakarta Sans`, `IBM Plex Mono`), PDF.js workers, cmaps, and OOXML packagers are bundled locally—works identically with Wi-Fi completely turned off.
- **Security Verdict**: **Pass** — Zero external font CDNs, zero analytics, zero cloud APIs.
- **Residual Risks & Mitigations**:
  - *Risk*: Proprietary corporate PowerPoint fonts and complex slide animations are approximated using standard vector PDF fonts in `PPTX -> PDF`.
  - *Mitigation*: For graphics-heavy `PDF -> PPTX` workflows, the **Visual Fidelity + Speaker Notes** mode preserves 100% visual layout while embedding all searchable text in slide speaker notes.

---

### Persona 5: Academic Researcher & Digital Archivist
- **Industry / Context**: Universities, Research Institutes, Libraries
- **Compliance & Privacy Frame**: IRB Human Subjects Confidentiality, Open Archival Standards
- **Primary Pain Point**: Digitizing scanned historical documents, extracting empirical data tables from published PDFs, and splitting long monographs without paying recurring SaaS cloud fees or uploading IRB-protected interview transcripts.
- **Mapped Unified Skills**:
  - `Scanned Document OCR` (extract editable text and create searchable archival PDFs)
  - `Tables to Excel` (capture statistical tables into typed spreadsheets)
  - `Split PDF` (extract individual book chapters or journal articles)
  - `PDF to Word & PowerPoint` (repurpose legacy PDFs into editable manuscripts)
- **Workflow Fit**: High. Self-hosted Git deployment ensures long-term reproducibility without external API deprecation.
- **Security Verdict**: **Pass** — Fully auditable local open-source stack.
- **Residual Risks & Mitigations**:
  - *Risk*: Default offline bundle includes the English LSTM OCR model (`eng.traineddata.gz`).
  - *Mitigation*: The modular `scripts/sync-offline-assets.mjs` bundler supports adding additional `@tesseract.js-data/<lang>` packages offline with minimal configuration.

---

### Persona 6: Air-Gapped Security & Defense Engineer
- **Industry / Context**: Defense Contractors, Critical Infrastructure, Government Enclaves
- **Compliance & Privacy Frame**: NIST SP 800-171, ISO 27001, Air-Gapped Network Policies
- **Primary Pain Point**: Requires a unified document utility that can be inspected in Git, built deterministically in an isolated enclave, verified via automated tests, and run with zero outbound socket capability.
- **Mapped Unified Skills**:
  - All 8 unified skills + `Skills Registry` & `Persona Assessment` governance views
- **Workflow Fit**: High. Single Git repository with automated `npm test`, static `dist/` output deployable on any local HTTP server or localhost preview, and built-in runtime air-gap monitoring.
- **Security Verdict**: **Pass** — Dual-layer isolation (HTML CSP `connect-src 'self' blob: data:` + JS runtime network guard) prevents accidental supply-chain exfiltration.
- **Residual Risks & Mitigations**:
  - *Risk*: Browser JavaScript engines manage final heap page reclamation asynchronously via garbage collection.
  - *Mitigation*: Active `Uint8Array.fill(0)` overwriting clears sensitive file payload bytes deterministically before references are dropped.

---

## 3. Cross-Persona Summary Matrix

| Persona | Regulatory Driver | Primary Skills | Offline & Privacy Verdict |
| :--- | :--- | :--- | :--- |
| **Senior Legal Counsel** | Attorney-Client Privilege | Merge, Split, Unlock, OCR, PDF→Word | Verified Local (Zero Retention) |
| **Financial Auditor / FP&A** | SOX, MNPI, PCI-DSS | Tables→Excel, Unlock, Compress, Office→PDF | Verified Local (Typed Numeric Grid) |
| **Healthcare Privacy Officer** | HIPAA / HITECH (PHI) | OCR, Split, Compress, Merge | Verified Local (No BAA Needed) |
| **Strategy & Operations Lead** | Client NDA, In-Flight Offline | PDF↔Word/PPTX, Compress, Merge | Verified Local (Zero CDN Fonts/Workers) |
| **Academic Researcher** | IRB, Archival Permanence | OCR, Split, Tables→Excel, PDF→Word | Verified Local (Self-Hostable Git Repo) |
| **Air-Gapped Security Engineer** | NIST 800-171, Air-Gap | All 8 Skills + Automated Local Tests | Verified Local (CSP + Runtime Guard) |
