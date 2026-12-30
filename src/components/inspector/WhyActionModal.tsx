import React from 'react';
import { motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useWorkspace } from '../../state/WorkspaceContext';
import {
  evaluateWithSimulationAlgorithm,
  formatSafeTrimsLabel,
  getAlgorithmDescriptor,
} from '../../utils/simulationEngineSelector';
import { Button } from '../ui/Button';
import { DecisionStateBadge, EvidenceStateBadge } from '../ui/DecisionBadges';
import { ProvenanceTag } from '../ui/ProvenanceTag';

export const WhyActionModal: React.FC = () => {
  const {
    whyModalOpen,
    setWhyModalOpen,
    currentFrame,
    activeProject,
    activeAlgorithmMode,
  } = useWorkspace();

  if (!whyModalOpen) return null;

  const algoDesc = getAlgorithmDescriptor(activeAlgorithmMode);
  const decision = evaluateWithSimulationAlgorithm(
    currentFrame,
    activeProject,
    activeAlgorithmMode,
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(13, 17, 21, 0.78)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="why-action-title"
    >
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.14, ease: [0.2, 0, 0, 1] }}
        className="w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
        style={{
          backgroundColor: 'var(--surface-elevated)',
          border: '1px solid var(--border-strong)',
          borderRadius: '6px',
          boxShadow: 'var(--shadow-elevated)',
        }}
      >
        <div
          className="flex items-center justify-between px-4 py-3 shrink-0"
          style={{
            backgroundColor: 'var(--surface-secondary)',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <div className="flex items-center gap-2 flex-wrap">
            <h2 id="why-action-title" className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              Why This Action — Explainable Decision Trace
            </h2>
            <span
              className="font-mono-tech text-[11px] tabular-nums px-1.5 py-0.5"
              style={{
                backgroundColor: 'var(--surface-primary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
                color: 'var(--accent-cyan)',
              }}
            >
              T = {decision.timestampSec.toFixed(1)} s
            </span>
            <DecisionStateBadge state={decision.decisionState} />
          </div>
          <button
            type="button"
            onClick={() => setWhyModalOpen(false)}
            aria-label="Close reasoning breakdown"
            className="p-1 cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto">
          <div
            className="p-3 space-y-2"
            style={{
              backgroundColor: 'var(--surface-primary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
            }}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] uppercase tracking-wider font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Simulated Recommendation ({algoDesc.shortLabel})
              </span>
              <div className="flex items-center gap-1.5">
                <EvidenceStateBadge state={decision.evidenceState} />
                <ProvenanceTag provenance="proposed-performance" compact />
              </div>
            </div>
            <div className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              {decision.recommendationTitle}
            </div>
            <div className="font-mono-tech text-[11px] flex flex-wrap items-center justify-between gap-2 pt-1" style={{ color: 'var(--text-secondary)' }}>
              <span>Rule: {algoDesc.ruleVersion}</span>
              <span>Trims: {formatSafeTrimsLabel(decision)}</span>
            </div>
            <p className="text-[12px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {decision.reason}
            </p>
            <p className="text-[11.5px] leading-relaxed pt-1" style={{ color: 'var(--text-secondary)', borderTop: '1px solid var(--border-muted)' }}>
              <strong style={{ color: 'var(--text-primary)' }}>Evidence Assessment:</strong>{' '}
              {decision.evidenceExplanation}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11.5px]">
            <div
              className="p-3 space-y-1.5"
              style={{
                backgroundColor: 'var(--surface-primary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
              }}
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
                Supporting Observations
              </div>
              <ul className="space-y-1 pl-4 list-disc" style={{ color: 'var(--text-secondary)' }}>
                {decision.supportingObservations.map((obs) => (
                  <li key={obs}>{obs}</li>
                ))}
              </ul>
            </div>

            <div
              className="p-3 space-y-1.5"
              style={{
                backgroundColor: 'var(--surface-primary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
              }}
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
                Missing Information &amp; Validity
              </div>
              <div className="font-mono-tech text-[11px]" style={{ color: 'var(--accent-cyan)' }}>
                Validity: {decision.dataValidity}
              </div>
              <ul className="space-y-1 pl-4 list-disc" style={{ color: 'var(--text-muted)' }}>
                {decision.missingInformation.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          </div>

          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider mb-2" style={{ color: 'var(--text-secondary)' }}>
              Transparent Rule Evaluation Trace
            </div>
            <div
              className="overflow-hidden"
              style={{
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
              }}
            >
              <table className="w-full text-left border-collapse text-[12px]">
                <thead>
                  <tr
                    style={{
                      backgroundColor: 'var(--surface-secondary)',
                      borderBottom: '1px solid var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <th className="px-3 py-1.5 font-medium text-[11px]">Rule Check</th>
                    <th className="px-3 py-1.5 font-medium text-[11px]">Synthetic Observation</th>
                    <th className="px-3 py-1.5 font-medium text-[11px]">Threshold</th>
                    <th className="px-3 py-1.5 font-medium text-[11px]">Provenance</th>
                  </tr>
                </thead>
                <tbody>
                  {decision.rulesTrace.map((step) => (
                    <tr
                      key={step.label}
                      style={{
                        backgroundColor: 'var(--surface-primary)',
                        borderBottom: '1px solid var(--border-muted)',
                      }}
                    >
                      <td className="px-3 py-2 font-medium" style={{ color: 'var(--text-primary)' }}>
                        {step.label}
                      </td>
                      <td className="px-3 py-2 font-mono-tech tabular-nums" style={{ color: 'var(--accent-cyan)' }}>
                        {step.observation}
                      </td>
                      <td className="px-3 py-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        {step.threshold}
                      </td>
                      <td className="px-3 py-2">
                        <ProvenanceTag provenance={step.provenance} compact />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div
            className="px-3 py-2 text-[11px] flex items-center justify-between gap-3"
            style={{
              backgroundColor: 'var(--surface-primary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
              color: 'var(--text-secondary)',
            }}
          >
            <span>{decision.disclaimer}</span>
            <ProvenanceTag provenance="measured-unavailable" compact />
          </div>
        </div>

        <div
          className="flex justify-end px-4 py-2.5 shrink-0"
          style={{
            backgroundColor: 'var(--surface-secondary)',
            borderTop: '1px solid var(--border-subtle)',
          }}
        >
          <Button variant="primary" size="sm" onClick={() => setWhyModalOpen(false)}>
            Close Reasoning
          </Button>
        </div>
      </motion.div>
    </div>
  );
};
