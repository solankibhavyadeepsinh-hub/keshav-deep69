import React, { useState } from 'react';

type HeroCaseId = 'attenuation' | 'shift' | 'occlusion';

interface HeroCaseConfig {
  id: HeroCaseId;
  tabLabel: string;
  brightnessPct: string;
  markerUrad: string;
  decision: string;
  evidence: string;
  accentColor: string;
  beamEndY: number;
  mirrorAngleDeg: number;
  occluded: boolean;
  markerVisible: boolean;
  caption: string;
}

const HERO_CASES: Record<HeroCaseId, HeroCaseConfig> = {
  attenuation: {
    id: 'attenuation',
    tabLabel: 'A · Attenuation Only',
    brightnessPct: '60.0%',
    markerUrad: '+6.0 µrad',
    decision: 'HOLD',
    evidence: 'Sufficient evidence',
    accentColor: '#72C6A1',
    beamEndY: 141,
    mirrorAngleDeg: 0,
    occluded: false,
    markerVisible: true,
    caption: 'Brightness drops from 92% to 60% without marker shift. Steering the mirror would induce artificial error.',
  },
  shift: {
    id: 'shift',
    tabLabel: 'B · True Axis Shift',
    brightnessPct: '44.0%',
    markerUrad: '+148.0 µrad',
    decision: 'CORRECTION SUGGESTED',
    evidence: 'Sufficient evidence',
    accentColor: '#61C8D5',
    beamEndY: 174,
    mirrorAngleDeg: -8,
    occluded: false,
    markerVisible: true,
    caption: 'Identical brightness drop accompanied by displaced receiver marker corroborates pointing drift.',
  },
  occlusion: {
    id: 'occlusion',
    tabLabel: 'C · Path Occluded',
    brightnessPct: '0.0%',
    markerUrad: 'UNAVAILABLE',
    decision: 'INSPECT',
    evidence: 'Insufficient data',
    accentColor: '#E07878',
    beamEndY: 140,
    mirrorAngleDeg: 0,
    occluded: true,
    markerVisible: false,
    caption: 'Temporary channel obstruction removes marker telemetry; actuation remains locked.',
  },
};

export const HeroOpticalDiagram: React.FC = () => {
  const [selectedId, setSelectedId] = useState<HeroCaseId>('shift');
  const active = HERO_CASES[selectedId];

  return (
    <div
      className="flex flex-col"
      style={{
        backgroundColor: 'var(--surface-primary)',
        border: '1px solid var(--border-subtle)',
        borderRadius: '6px',
      }}
    >
      {/* Instrument Header Bar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
        style={{
          backgroundColor: 'var(--surface-secondary)',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-2">
          <span className="font-mono-tech text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
            OPTICAL CHANNEL SCHEMATIC · 1550 nm / 1.2 km
          </span>
        </div>
        <span
          className="font-mono-tech px-1.5 py-0.5 text-[10px]"
          style={{
            backgroundColor: 'var(--status-warning-dim)',
            border: '1px solid var(--status-warning-border)',
            borderRadius: '4px',
            color: 'var(--status-warning)',
          }}
        >
          ILLUSTRATIVE STATIC DIAGRAM
        </span>
      </div>

      {/* Mode Switcher */}
      <div
        className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#303941]"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
        role="tablist"
        aria-label="Hero optical condition comparison"
      >
        {(Object.values(HERO_CASES) as HeroCaseConfig[]).map((item) => {
          const isSelected = item.id === selectedId;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setSelectedId(item.id)}
              className="px-3 py-2 text-left cursor-pointer transition-colors duration-150"
              style={{
                backgroundColor: isSelected ? 'var(--surface-elevated)' : 'var(--surface-primary)',
                color: isSelected ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              <div className="font-mono-tech text-[10.5px] font-medium flex items-center justify-between gap-2">
                <span>{item.tabLabel}</span>
                <span
                  className="w-1.5 h-1.5 shrink-0"
                  style={{
                    backgroundColor: isSelected ? item.accentColor : 'var(--border-strong)',
                    borderRadius: '1px',
                  }}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Technical Linework SVG */}
      <div className="p-3" style={{ backgroundColor: 'var(--bg-app)' }}>
        <svg
          viewBox="0 0 640 280"
          className="w-full h-auto block"
          role="img"
          aria-label={`Synthetic optical path schematic showing ${active.tabLabel}: brightness ${active.brightnessPct}, marker ${active.markerUrad}, decision ${active.decision}`}
        >
          <defs>
            <pattern id="hero-grid" width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#182028" strokeWidth="0.75" />
            </pattern>
          </defs>

          <rect x="0" y="0" width="640" height="280" fill="#0D1115" />
          <rect x="0" y="0" width="640" height="280" fill="url(#hero-grid)" />

          {/* Z-Axis Engineering Reference Ticks */}
          <line x1="48" y1="244" x2="592" y2="244" stroke="#303941" strokeWidth="1" />
          {[
            { x: 64, label: 'Z = 0.0 km (TX)' },
            { x: 200, label: '0.3 km' },
            { x: 320, label: '0.6 km (CHANNEL)' },
            { x: 440, label: '0.9 km' },
            { x: 564, label: '1.2 km (RX)' },
          ].map((tick) => (
            <g key={tick.label}>
              <line x1={tick.x} y1="240" x2={tick.x} y2="248" stroke="#414D58" strokeWidth="1" />
              <text
                x={tick.x}
                y="262"
                textAnchor="middle"
                fill="#76838F"
                fontSize="9"
                fontFamily="IBM Plex Mono, monospace"
              >
                {tick.label}
              </text>
            </g>
          ))}

          {/* Nominal Zero-Error Axis */}
          <line
            x1="88"
            y1="140"
            x2="564"
            y2="140"
            stroke="#414D58"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
          <text
            x="198"
            y="129"
            fill="#8A97A4"
            fontSize="8.5"
            fontFamily="IBM Plex Mono, monospace"
          >
            NOMINAL AXIS (0.0 µrad)
          </text>

          {/* Transmitter Assembly */}
          <g>
            <rect
              x="28"
              y="98"
              width="58"
              height="84"
              rx="3"
              fill="#14191E"
              stroke="#303941"
              strokeWidth="1.25"
            />
            <rect
              x="86"
              y="112"
              width="10"
              height="56"
              fill="#1A2026"
              stroke="#414D58"
              strokeWidth="1"
            />
            <line
              x1="96"
              y1="112"
              x2="96"
              y2="168"
              stroke="#61C8D5"
              strokeWidth="1.5"
              transform={`rotate(${active.mirrorAngleDeg} 96 140)`}
              style={{ transition: 'transform 180ms cubic-bezier(0.2, 0, 0, 1)' }}
            />
            <text
              x="57"
              y="88"
              textAnchor="middle"
              fill="#A1ADB7"
              fontSize="9"
              fontFamily="IBM Plex Mono, monospace"
            >
              TX · FSM
            </text>
          </g>

          {/* Optical Beam Envelope & Ray */}
          {active.occluded ? (
            <>
              <line x1="96" y1="140" x2="314" y2="140" stroke="#61C8D5" strokeWidth="1.75" />
              <line
                x1="326"
                y1="140"
                x2="554"
                y2="140"
                stroke="#E07878"
                strokeWidth="1"
                strokeDasharray="3 4"
              />
            </>
          ) : (
            <>
              <polygon
                points={`96,128 554,${active.beamEndY - 14} 554,${active.beamEndY + 14} 96,152`}
                fill={active.accentColor}
                fillOpacity={active.id === 'attenuation' ? '0.07' : '0.11'}
                style={{ transition: 'all 180ms cubic-bezier(0.2, 0, 0, 1)' }}
              />
              <line
                x1="96"
                y1="140"
                x2="554"
                y2={active.beamEndY}
                stroke={active.accentColor}
                strokeWidth="1.75"
                style={{ transition: 'all 180ms cubic-bezier(0.2, 0, 0, 1)' }}
              />
            </>
          )}

          {/* Mid-Span Channel Plane (placed right of telemetry box to avoid overlap) */}
          <g>
            <line
              x1="364"
              y1="56"
              x2="364"
              y2="224"
              stroke={active.occluded ? '#E07878' : '#303941'}
              strokeWidth={active.occluded ? '1.5' : '1'}
              strokeDasharray={active.occluded ? 'none' : '3 3'}
            />
            {active.occluded && (
              <rect
                x="356"
                y="102"
                width="16"
                height="76"
                rx="2"
                fill="rgba(224, 120, 120, 0.22)"
                stroke="#E07878"
                strokeWidth="1.25"
              />
            )}
            <text
              x="364"
              y="44"
              textAnchor="middle"
              fill={active.occluded ? '#E07878' : '#A1ADB7'}
              fontSize="9"
              fontFamily="IBM Plex Mono, monospace"
            >
              {active.occluded ? 'SIMULATED OBSTRUCTION (BLOCKED)' : 'ATMOSPHERIC / ATTENUATION PLANE'}
            </text>
          </g>

          {/* Receiver + QPD Marker Plane */}
          <g>
            <rect
              x="554"
              y="88"
              width="58"
              height="104"
              rx="3"
              fill="#14191E"
              stroke="#303941"
              strokeWidth="1.25"
            />
            <line x1="562" y1="140" x2="604" y2="140" stroke="#303941" strokeWidth="1" />
            <line x1="583" y1="100" x2="583" y2="180" stroke="#303941" strokeWidth="1" />

            {/* Synthetic Marker Spot */}
            {active.markerVisible ? (
              <g
                style={{ transition: 'transform 180ms cubic-bezier(0.2, 0, 0, 1)' }}
                transform={`translate(0, ${active.beamEndY - 140})`}
              >
                <circle
                  cx="583"
                  cy="140"
                  r="10"
                  fill="none"
                  stroke={active.accentColor}
                  strokeWidth="1.2"
                />
                <circle cx="583" cy="140" r="3" fill={active.accentColor} />
                <line x1="540" y1="140" x2="564" y2="140" stroke={active.accentColor} strokeWidth="1" />
              </g>
            ) : (
              <text
                x="583"
                y="144"
                textAnchor="middle"
                fill="#E07878"
                fontSize="8.5"
                fontFamily="IBM Plex Mono, monospace"
              >
                NO SPOT
              </text>
            )}

            <text
              x="583"
              y="78"
              textAnchor="middle"
              fill="#A1ADB7"
              fontSize="9"
              fontFamily="IBM Plex Mono, monospace"
            >
              RX · MARKER
            </text>
          </g>

          {/* Top-Left Telemetry Block */}
          <g transform="translate(20, 16)">
            <rect
              x="0"
              y="0"
              width="184"
              height="44"
              rx="3"
              fill="#14191E"
              stroke="#303941"
              strokeWidth="1"
            />
            <text x="10" y="17" fill="#A1ADB7" fontSize="9.5" fontFamily="IBM Plex Mono, monospace">
              BRIGHTNESS: {active.brightnessPct}
            </text>
            <text x="10" y="33" fill={active.accentColor} fontSize="9.5" fontFamily="IBM Plex Mono, monospace">
              MARKER Δθ: {active.markerUrad}
            </text>
          </g>
        </svg>
      </div>

      {/* Output Summary Bar */}
      <div
        className="px-3.5 py-3 flex flex-wrap items-center justify-between gap-3 text-[12px]"
        style={{ borderTop: '1px solid var(--border-subtle)' }}
      >
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono-tech text-[10px] uppercase" style={{ color: 'var(--text-muted)' }}>
              ILLUSTRATIVE CONCEPT (NOT LIVE ENGINE):
            </span>
            <span
              className="font-mono-tech px-2 py-0.5 text-[10.5px] font-semibold"
              style={{
                borderRadius: '4px',
                backgroundColor: 'var(--surface-secondary)',
                border: `1px solid ${active.accentColor}`,
                color: active.accentColor,
              }}
            >
              {active.decision}
            </span>
            <span className="font-mono-tech text-[10.5px]" style={{ color: 'var(--text-secondary)' }}>
              · {active.evidence}
            </span>
          </div>
          <p className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
            {active.caption} Illustrative static schematic only — use the Interactive Demo below for live Safety-First V2.2-65 evaluations (at 60% brightness, V2.2-65 returns VERIFY).
          </p>
        </div>
      </div>
    </div>
  );
};
