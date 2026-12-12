import React, { useState } from 'react';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import {
  PERSONA_ASSESSMENTS,
  UNIFIED_SKILLS,
  type SkillDefinition,
  type SkillId,
} from '../data/skillsAndPersonas';
import { formatBytes, type OfflineSecurityState } from '../lib/security';

export function SkillsCatalogPanel({
  onOpenSkill,
  securityState,
}: {
  onOpenSkill: (id: SkillId) => void;
  securityState: OfflineSecurityState;
}) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | SkillDefinition['category']>('all');

  const filtered =
    categoryFilter === 'all'
      ? UNIFIED_SKILLS
      : UNIFIED_SKILLS.filter((s) => s.category === categoryFilter);

  return (
    <div className="space-y-6">
      {/* Offline & Zero-Retention Verification Strip */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-emerald-700" />
              Unified Air-Gapped Skill Runtime
            </div>
            <p className="mt-1 text-sm text-slate-600">
              All eight document skills share a single zero-persistence local memory runtime backed by a strict Content-Security-Policy and a JavaScript fetch/XHR/sendBeacon blocker. Full architecture specifications are documented in{' '}
              <code className="font-mono text-xs text-slate-800">SKILLS.md</code>.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-6 border-t border-slate-100 pt-4 sm:border-t-0 sm:pt-0">
            <div>
              <div className="text-xs text-slate-500">External Requests</div>
              <div className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {securityState.blockedExternalRequests} blocked
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Volatile RAM</div>
              <div className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {formatBytes(securityState.activeBytesInRam)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Active Skills</div>
              <div className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {UNIFIED_SKILLS.length}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Category Filter */}
      <div className="inline-flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
        {(
          [
            { id: 'all', label: 'All Skills (8)' },
            { id: 'PDF Operations', label: 'PDF Operations' },
            { id: 'Format Conversion', label: 'Format Conversion' },
            { id: 'Optical Recognition', label: 'Optical Recognition' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setCategoryFilter(tab.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              categoryFilter === tab.id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Skills Architecture Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="divide-y divide-slate-200">
          {filtered.map((skill, idx) => (
            <div key={skill.id} className="p-6 transition-colors hover:bg-slate-50/50">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-3xl">
                  <div className="text-xs text-slate-500">
                    {String(idx + 1).padStart(2, '0')} · {skill.category} · {skill.inputs} → {skill.outputs}
                  </div>
                  <h3 className="mt-1 text-base font-semibold text-slate-900">{skill.name}</h3>
                  <p className="mt-1.5 text-sm text-slate-600">{skill.summary}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenSkill(skill.id)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:border-blue-700 hover:text-blue-700 whitespace-nowrap shrink-0"
                >
                  Open Skill
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 text-xs md:grid-cols-3">
                <div>
                  <div className="font-semibold text-slate-700">Offline Engine</div>
                  <div className="mt-1 font-mono text-slate-600">{skill.offlineEngine}</div>
                </div>
                <div>
                  <div className="font-semibold text-slate-700">Fidelity Guarantee</div>
                  <div className="mt-1 text-slate-600">{skill.fidelityGuarantee}</div>
                </div>
                <div>
                  <div className="font-semibold text-slate-700">Security Invariant</div>
                  <div className="mt-1 text-slate-600">{skill.securityInvariant}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function PersonaAssessmentPanel({
  onOpenSkill,
}: {
  onOpenSkill: (id: SkillId) => void;
}) {
  const [selectedPersonaId, setSelectedPersonaId] = useState<string>(PERSONA_ASSESSMENTS[0].id);
  const active =
    PERSONA_ASSESSMENTS.find((p) => p.id === selectedPersonaId) || PERSONA_ASSESSMENTS[0];

  const skillNameMap = new Map(UNIFIED_SKILLS.map((s) => [s.id, s.name]));

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <h3 className="text-base font-semibold text-slate-900">
          Multi-Persona Assessment Matrix
        </h3>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">
          Evaluates FolioVault across six high-sensitivity real-world roles covering legal, financial, clinical, consulting, academic, and air-gapped defense environments. Full markdown documentation is captured in{' '}
          <code className="font-mono text-xs text-slate-800">PERSONA_ASSESSMENT.md</code>.
        </p>

        <div className="mt-4 flex flex-wrap gap-1.5 rounded-lg bg-slate-100 p-1">
          {PERSONA_ASSESSMENTS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedPersonaId(p.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                selectedPersonaId === p.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {p.persona}
            </button>
          ))}
        </div>
      </div>

      {/* Selected Persona Deep Dive */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-5">
          <div className="text-xs text-slate-500">
            {active.role} · {active.industry} · {active.regulatoryContext}
          </div>
          <h3 className="mt-1 text-xl font-bold text-slate-900">{active.persona}</h3>
        </div>

        <div className="grid grid-cols-1 gap-6 p-6 md:grid-cols-2">
          <div>
            <h4 className="text-sm font-semibold text-slate-900">Primary Operational Pain Point</h4>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              {active.primaryPainPoint}
            </p>
          </div>
          <div>
            <h4 className="text-sm font-semibold text-slate-900">Workflow Assessment</h4>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              {active.workflowAssessment}
            </p>
          </div>
          <div>
            <h4 className="text-sm font-semibold text-slate-900">Privacy &amp; Security Verdict</h4>
            <p className="mt-1.5 text-sm leading-relaxed text-emerald-800">
              {active.securityVerdict}
            </p>
          </div>
          <div>
            <h4 className="text-sm font-semibold text-slate-900">
              Residual Risks &amp; Mitigations
            </h4>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              {active.remainingRisksAndMitigations}
            </p>
          </div>
        </div>

        <div className="border-t border-slate-200 bg-slate-50/70 px-6 py-4">
          <div className="text-xs font-semibold text-slate-700">
            Mapped Unified Skills for This Persona
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {active.keySkillsUsed.map((skillId) => (
              <button
                key={skillId}
                type="button"
                onClick={() => onOpenSkill(skillId)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:border-blue-700 hover:text-blue-700 whitespace-nowrap shrink-0"
              >
                {skillNameMap.get(skillId) || skillId}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Compact Cross-Persona Comparison Matrix */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-4">
          <h4 className="text-sm font-semibold text-slate-900">Cross-Persona Coverage Summary</h4>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-6 py-3 font-semibold">Persona</th>
                <th className="px-4 py-3 font-semibold">Compliance Frame</th>
                <th className="px-4 py-3 font-semibold">Primary Skills</th>
                <th className="px-6 py-3 font-semibold">Offline Audit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {PERSONA_ASSESSMENTS.map((p) => (
                <tr
                  key={p.id}
                  onClick={() => setSelectedPersonaId(p.id)}
                  className={`cursor-pointer transition-colors hover:bg-slate-50 ${
                    p.id === selectedPersonaId ? 'bg-blue-50/40' : ''
                  }`}
                >
                  <td className="px-6 py-3.5 font-semibold text-slate-900 whitespace-nowrap">
                    {p.persona}
                  </td>
                  <td className="px-4 py-3.5 text-slate-600">{p.regulatoryContext}</td>
                  <td className="px-4 py-3.5 font-mono text-slate-600">
                    {p.keySkillsUsed.map((id) => skillNameMap.get(id)).join(' · ')}
                  </td>
                  <td className="px-6 py-3.5 font-semibold text-emerald-700 whitespace-nowrap">
                    Verified Local
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
