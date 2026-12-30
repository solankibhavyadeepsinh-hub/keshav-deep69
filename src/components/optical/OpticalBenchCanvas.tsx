import React, { useCallback, useRef, useState } from 'react';
import {
  Crosshair,
  Expand,
  Grid3X3,
  Minimize2,
  RotateCcw,
  Tag,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { OpticalProject, TelemetryFrame } from '../../types/optialign';
import { Button } from '../ui/Button';
import { ProvenanceTag } from '../ui/ProvenanceTag';
import { Tooltip } from '../ui/Tooltip';

interface OpticalBenchCanvasProps {
  project: OpticalProject;
  frame: TelemetryFrame;
  controlLoopEnabled: boolean;
  showGrid?: boolean;
  showAnnotations?: boolean;
  showVectorOverlay?: boolean;
  onToggleGrid?: () => void;
  onToggleAnnotations?: () => void;
  onToggleVectors?: () => void;
  compactMode?: boolean;
  headerLabel?: string;
  hideToolbar?: boolean;
}

export const OpticalBenchCanvas: React.FC<OpticalBenchCanvasProps> = ({
  project,
  frame,
  controlLoopEnabled,
  showGrid = true,
  showAnnotations = true,
  showVectorOverlay = true,
  onToggleGrid,
  onToggleAnnotations,
  onToggleVectors,
  compactMode = false,
  headerLabel,
  hideToolbar = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const [isFullscreen, setIsFullscreen] = useState(false);

  const handleZoomIn = () => setZoom((z) => Math.min(2.2, Number((z + 0.2).toFixed(2))));
  const handleZoomOut = () => setZoom((z) => Math.max(0.6, Number((z - 0.2).toFixed(2))));
  const handleReset = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await containerRef.current.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      setIsFullscreen(false);
    }
  };

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    setDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({
      x: Math.max(-280, Math.min(280, dragStartRef.current.panX + dx)),
      y: Math.max(-180, Math.min(180, dragStartRef.current.panY + dy)),
    });
  };

  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging) return;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer already released
    }
  };

  // Geometric mapping for synthetic beam deflection
  // Scale angular error (urad) to visual deflection on the 960x480 schematic
  const clampedPitch = Math.max(-320, Math.min(320, frame.pitchErrUrad));

  const benchCenterY = 232;
  const txMirrorX = 186;
  const midPlaneX = 424;
  const rxLensX = 656;
  const rxQpdX = 716;

  // Visual deflection in SVG units (exaggerated geometrically for schematic readability)
  const midDeflectY = clampedPitch * 0.13;
  const rxDeflectY = clampedPitch * 0.22;
  const mirrorAngleDeg = (frame.fsmPitchCmdUrad * 0.018).toFixed(2);

  // QPD spot inside reticle centered at (854, 125)
  const reticleCx = 854;
  const reticleCy = 125;
  const reticleRadius = 50;
  const spotScale = reticleRadius / Math.max(150, project.qpdRadiusUm);
  const spotX = Math.max(
    -reticleRadius + 5,
    Math.min(reticleRadius - 5, frame.qpdOffsetXUm * spotScale),
  );
  const spotY = Math.max(
    -reticleRadius + 5,
    Math.min(reticleRadius - 5, -frame.qpdOffsetYUm * spotScale),
  );

  const stateStroke =
    !frame.observationAvailable || frame.obstructionActive
      ? '#E07878'
      : !frame.dataValid || frame.trackingState === 'THRESHOLD_EXCEEDED'
        ? '#E07878'
        : frame.trackingState === 'DEGRADED'
          ? '#E3AF64'
          : frame.trackingState === 'TRANSIENT'
            ? '#61C8D5'
            : '#72C6A1';

  const stateLabel = !frame.observationAvailable
    ? 'OBSERVATION UNAVAILABLE'
    : frame.obstructionActive
      ? 'SIMULATED OBSTRUCTION'
      : !frame.dataValid
        ? 'OUT OF LINEAR RANGE'
        : frame.trackingState === 'THRESHOLD_EXCEEDED'
          ? 'THRESHOLD EXCEEDED'
          : frame.trackingState;

  const brightnessFactor =
    frame.relativeBrightnessPct !== null
      ? Math.max(0.12, Math.min(1, frame.relativeBrightnessPct / 100))
      : 0.28;
  const markerOffsetY = Math.max(-68, Math.min(68, frame.expectedMarkerUrad * 0.22));

  return (
    <div
      ref={containerRef}
      className="relative flex flex-col w-full h-full overflow-hidden select-none"
      style={{ backgroundColor: 'var(--bg-app)' }}
    >
      {/* Top Optical Bench Sub-Toolbar */}
      {!hideToolbar && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 shrink-0"
          style={{
            backgroundColor: 'var(--surface-primary)',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="font-mono-tech text-[11px] font-medium uppercase tracking-wider truncate"
              style={{ color: 'var(--text-primary)' }}
            >
              {headerLabel ?? `OPTICAL AXIS SCHEMATIC · ${project.code}`}
            </span>
            <ProvenanceTag provenance="simulated-input" compact />
            <span
              className="font-mono-tech text-[11px] px-1.5 py-0.5 tabular-nums"
              style={{
                color: stateStroke,
                backgroundColor: 'var(--surface-secondary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
              }}
            >
              {stateLabel}
            </span>
          </div>

          <div className="flex items-center gap-1">
            {onToggleGrid && (
              <Tooltip content="Toggle coordinate reference grid" side="bottom">
                <Button
                  size="xs"
                  variant="ghost"
                  active={showGrid}
                  onClick={onToggleGrid}
                  aria-label="Toggle coordinate grid"
                >
                  <Grid3X3 size={13} strokeWidth={1.75} />
                </Button>
              </Tooltip>
            )}
            {onToggleAnnotations && (
              <Tooltip content="Toggle engineering annotations" side="bottom">
                <Button
                  size="xs"
                  variant="ghost"
                  active={showAnnotations}
                  onClick={onToggleAnnotations}
                  aria-label="Toggle engineering annotations"
                >
                  <Tag size={13} strokeWidth={1.75} />
                </Button>
              </Tooltip>
            )}
            {onToggleVectors && (
              <Tooltip content="Toggle FSM compensation vectors" side="bottom">
                <Button
                  size="xs"
                  variant="ghost"
                  active={showVectorOverlay}
                  onClick={onToggleVectors}
                  aria-label="Toggle compensation vectors"
                >
                  <Crosshair size={13} strokeWidth={1.75} />
                </Button>
              </Tooltip>
            )}

            <span className="mx-1 h-4 w-[1px]" style={{ backgroundColor: 'var(--border-subtle)' }} />

            <Tooltip content="Zoom out" side="bottom">
              <Button size="xs" variant="default" onClick={handleZoomOut} aria-label="Zoom out">
                <ZoomOut size={13} strokeWidth={1.75} />
              </Button>
            </Tooltip>
            <span
              className="font-mono-tech text-[11px] w-11 text-center tabular-nums"
              style={{ color: 'var(--text-secondary)' }}
            >
              {Math.round(zoom * 100)}%
            </span>
            <Tooltip content="Zoom in" side="bottom">
              <Button size="xs" variant="default" onClick={handleZoomIn} aria-label="Zoom in">
                <ZoomIn size={13} strokeWidth={1.75} />
              </Button>
            </Tooltip>
            <Tooltip content="Reset view (100%)" side="bottom">
              <Button size="xs" variant="default" onClick={handleReset} aria-label="Reset optical view">
                <RotateCcw size={12} strokeWidth={1.75} />
              </Button>
            </Tooltip>
            <Tooltip content={isFullscreen ? 'Exit fullscreen' : 'Fullscreen optical bench'} side="bottom">
              <Button
                size="xs"
                variant="default"
                onClick={toggleFullscreen}
                aria-label="Toggle fullscreen optical canvas"
              >
                {isFullscreen ? (
                  <Minimize2 size={12} strokeWidth={1.75} />
                ) : (
                  <Expand size={12} strokeWidth={1.75} />
                )}
              </Button>
            </Tooltip>
          </div>
        </div>
      )}

      {/* Main SVG Schematic Canvas */}
      <div className="relative flex-1 min-h-0 overflow-hidden">
        <svg
          viewBox="0 0 960 440"
          preserveAspectRatio="xMidYMid meet"
          className={`w-full h-full ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          role="img"
          aria-label={`Free-space optical alignment diagram at synthetic timestamp ${frame.tSec.toFixed(1)} seconds`}
        >
          <defs>
            <pattern id="optialign-minor-grid" width="24" height="24" patternUnits="userSpaceOnUse">
              <path
                d="M 24 0 L 0 0 0 24"
                fill="none"
                stroke="#182028"
                strokeWidth="0.75"
              />
            </pattern>
            <pattern id="optialign-major-grid" width="96" height="96" patternUnits="userSpaceOnUse">
              <rect width="96" height="96" fill="url(#optialign-minor-grid)" />
              <path
                d="M 96 0 L 0 0 0 96"
                fill="none"
                stroke="#222B35"
                strokeWidth="1"
              />
            </pattern>
            <marker
              id="tick-arrow"
              viewBox="0 0 8 8"
              refX="6"
              refY="4"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 1 1 L 7 4 L 1 7 z" fill="#61C8D5" />
            </marker>
          </defs>

          {/* Background Layer */}
          <rect width="960" height="440" fill="#0D1115" />
          {showGrid && <rect width="960" height="440" fill="url(#optialign-major-grid)" />}

          {/* Transformed Technical Schematic Group */}
          <g transform={`translate(${480 + pan.x}, ${220 + pan.y}) scale(${zoom}) translate(-480, -220)`}>
            {/* Frame Calibration Border & Corner Fiducials */}
            <rect
              x="18"
              y="18"
              width="924"
              height="404"
              fill="none"
              stroke="#242C35"
              strokeWidth="1"
            />
            {/* Top Axis Scale Ticks */}
            {[100, 220, 340, 460, 580, 700, 820].map((xPos, idx) => (
              <g key={xPos}>
                <line x1={xPos} y1="18" x2={xPos} y2="25" stroke="#303941" strokeWidth="1" />
                {showAnnotations && (
                  <text
                    x={xPos}
                    y="35"
                    textAnchor="middle"
                    fill="#76838F"
                    fontSize="9"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    Z{(idx * (project.linkSpanKm / 6)).toFixed(2)}
                  </text>
                )}
              </g>
            ))}

            {/* Nominal Optical Datum Reference Line (0.00 mrad) */}
            <line
              x1="56"
              y1={benchCenterY}
              x2="758"
              y2={benchCenterY}
              stroke="#414D58"
              strokeWidth="1"
              strokeDasharray="6 4"
            />
            {showAnnotations && (
              <text
                x="438"
                y={benchCenterY + 112}
                textAnchor="middle"
                fill="#76838F"
                fontSize="9.5"
                fontFamily="IBM Plex Mono, monospace"
              >
                NOMINAL OPTICAL DATUM AXIS (0.00 mrad)
              </text>
            )}

            {/* Measurement Dimension Line: Tx to Rx Span */}
            <g stroke="#303941" strokeWidth="1">
              <line x1={txMirrorX} y1="364" x2={rxLensX} y2="364" />
              <line x1={txMirrorX} y1="358" x2={txMirrorX} y2="370" />
              <line x1={rxLensX} y1="358" x2={rxLensX} y2="370" />
            </g>
            <rect x="348" y="355" width="180" height="16" fill="#0D1115" />
            <text
              x="438"
              y="366"
              textAnchor="middle"
              fill="#A1ADB7"
              fontSize="10"
              fontFamily="IBM Plex Mono, monospace"
            >
              SPAN {project.linkSpanKm.toFixed(2)} km · λ {project.wavelengthNm} nm
            </text>

            {/* ================= TRANSMITTER ASSEMBLY (TX) ================= */}
            <g>
              {/* Optical Bench Baseplate */}
              <rect
                x="44"
                y="168"
                width="164"
                height="128"
                rx="4"
                fill="#14191E"
                stroke="#303941"
                strokeWidth="1.25"
              />
              <text
                x="54"
                y="185"
                fill="#E6EBEF"
                fontSize="10"
                fontWeight="600"
                fontFamily="IBM Plex Mono, monospace"
              >
                TX-01 · SIM COLLIMATOR
              </text>

              {/* Laser Diode Source Block */}
              <rect
                x="58"
                y="214"
                width="38"
                height="36"
                rx="2"
                fill="#1A2026"
                stroke="#414D58"
                strokeWidth="1"
              />
              <circle
                cx="91"
                cy="221"
                r="2.5"
                fill={frame.expectedBrightnessPct > 0 ? '#61C8D5' : '#76838F'}
                fillOpacity={Math.max(0.2, frame.expectedBrightnessPct / 100)}
              />
              <text
                x="77"
                y="235"
                textAnchor="middle"
                fill="#A1ADB7"
                fontSize="8.5"
                fontFamily="IBM Plex Mono, monospace"
              >
                SIM LD
              </text>

              {/* Collimating Lens Pair */}
              <path
                d={`M 114 ${benchCenterY - 22} Q 121 ${benchCenterY} 114 ${benchCenterY + 22} Q 107 ${benchCenterY} 114 ${benchCenterY - 22}`}
                fill="#1F2933"
                stroke="#61C8D5"
                strokeWidth="1.2"
              />
              <path
                d={`M 144 ${benchCenterY - 28} Q 151 ${benchCenterY} 144 ${benchCenterY + 28} Q 137 ${benchCenterY} 144 ${benchCenterY - 28}`}
                fill="#1F2933"
                stroke="#61C8D5"
                strokeWidth="1.2"
              />

              {/* Internal Source Ray */}
              <line
                x1="96"
                y1={benchCenterY}
                x2={txMirrorX}
                y2={benchCenterY}
                stroke="#61C8D5"
                strokeWidth="1.75"
              />

              {/* Fast Steering Mirror (FSM) */}
              <g transform={`translate(${txMirrorX}, ${benchCenterY}) rotate(${mirrorAngleDeg})`}>
                <rect
                  x="-4"
                  y="-30"
                  width="8"
                  height="60"
                  rx="1"
                  fill="#20272E"
                  stroke="#E6EBEF"
                  strokeWidth="1.25"
                />
                <line x1="4" y1="-26" x2="4" y2="26" stroke="#61C8D5" strokeWidth="1.5" />
              </g>

              {/* FSM Reference Marker */}
              <circle cx={txMirrorX} cy={benchCenterY} r="2.5" fill="#E6EBEF" />
              {showAnnotations && (
                <text
                  x={txMirrorX}
                  y="284"
                  textAnchor="middle"
                  fill="#A1ADB7"
                  fontSize="9"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  FSM {controlLoopEnabled ? 'SIM LOOP' : 'SIM OPEN'}
                </text>
              )}
            </g>

            {/* ================= FREE-SPACE CHANNEL & OPTICAL PATH ================= */}
            <g>
              {/* Mid-span Atmospheric Perturbation Reference Plane */}
              <line
                x1={midPlaneX}
                y1="106"
                x2={midPlaneX}
                y2="342"
                stroke="#303941"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <circle cx={midPlaneX} cy={benchCenterY} r="3" fill="none" stroke="#414D58" strokeWidth="1" />
              {showAnnotations && (
                <text
                  x={midPlaneX}
                  y="98"
                  textAnchor="middle"
                  fill="#8A97A4"
                  fontSize="9"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  CHANNEL PLANE · σ_I² {frame.scintillationIndex.toFixed(2)}
                </text>
              )}

              {/* Beam Waist / Divergence Envelope (Responds to brightness & obstruction) */}
              {frame.obstructionActive ? (
                <>
                  {/* Beam blocked at mid-channel shutter */}
                  <polygon
                    points={`${txMirrorX},${benchCenterY - 8} ${midPlaneX - 6},${benchCenterY + midDeflectY - 17} ${midPlaneX - 6},${benchCenterY + midDeflectY + 17} ${txMirrorX},${benchCenterY + 8}`}
                    fill="#E07878"
                    fillOpacity="0.12"
                    stroke="#E07878"
                    strokeOpacity="0.45"
                    strokeWidth="0.9"
                  />
                  <line
                    x1={txMirrorX}
                    y1={benchCenterY}
                    x2={midPlaneX - 6}
                    y2={benchCenterY + midDeflectY}
                    stroke="#E07878"
                    strokeWidth="2"
                  />
                  {/* Simulated Obstruction Shutter Element */}
                  <rect
                    x={midPlaneX - 6}
                    y={benchCenterY - 56}
                    width="12"
                    height="112"
                    rx="2"
                    fill="#2A1A1D"
                    stroke="#E07878"
                    strokeWidth="1.5"
                  />
                  <line
                    x1={midPlaneX - 4}
                    y1={benchCenterY - 50}
                    x2={midPlaneX + 4}
                    y2={benchCenterY + 50}
                    stroke="#E07878"
                    strokeWidth="1"
                    strokeOpacity="0.6"
                  />
                  {showAnnotations && (
                    <text
                      x={midPlaneX}
                      y={benchCenterY - 64}
                      textAnchor="middle"
                      fill="#E07878"
                      fontSize="9.5"
                      fontWeight="600"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      SIMULATED OBSTRUCTION
                    </text>
                  )}
                </>
              ) : (
                <>
                  <polygon
                    points={`${txMirrorX},${benchCenterY - 8} ${midPlaneX},${benchCenterY + midDeflectY - 17} ${rxLensX},${benchCenterY + rxDeflectY - 27} ${rxLensX},${benchCenterY + rxDeflectY + 27} ${midPlaneX},${benchCenterY + midDeflectY + 17} ${txMirrorX},${benchCenterY + 8}`}
                    fill={stateStroke}
                    fillOpacity={0.04 + brightnessFactor * 0.14}
                    stroke={stateStroke}
                    strokeOpacity={0.18 + brightnessFactor * 0.32}
                    strokeWidth="0.9"
                  />

                  {/* Primary Optical Beam Vector */}
                  <path
                    d={`M ${txMirrorX} ${benchCenterY} Q ${midPlaneX} ${benchCenterY + midDeflectY} ${rxLensX} ${benchCenterY + rxDeflectY}`}
                    fill="none"
                    stroke={stateStroke}
                    strokeOpacity={frame.observationAvailable ? 0.25 + brightnessFactor * 0.75 : 0.35}
                    strokeDasharray={frame.observationAvailable ? undefined : '5 4'}
                    strokeWidth={1.2 + brightnessFactor * 1.4}
                  />
                </>
              )}

              {/* Movable Synthetic Reference Marker M-01 at Receiver Plane */}
              <g transform={`translate(${rxLensX - 36}, ${benchCenterY + markerOffsetY})`}>
                <line x1="-7" y1="0" x2="7" y2="0" stroke="#61C8D5" strokeWidth="1.2" />
                <line x1="0" y1="-7" x2="0" y2="7" stroke="#61C8D5" strokeWidth="1.2" />
                <circle cx="0" cy="0" r="4" fill="none" stroke="#61C8D5" strokeWidth="1.1" />
                {showAnnotations && (
                  <text
                    x="0"
                    y={markerOffsetY >= 0 ? 44 : -34}
                    textAnchor="end"
                    fill="#61C8D5"
                    fontSize="8.5"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    M-01 ({frame.expectedMarkerUrad >= 0 ? '+' : ''}
                    {frame.expectedMarkerUrad.toFixed(0)} µrad)
                  </text>
                )}
              </g>

              {/* Proposed FSM Counter-Steering Vector Overlay */}
              {showVectorOverlay && Math.abs(frame.pitchErrUrad) > 12 && (
                <line
                  x1={txMirrorX + 26}
                  y1={benchCenterY + rxDeflectY * 0.14}
                  x2={txMirrorX + 26}
                  y2={benchCenterY}
                  stroke="#61C8D5"
                  strokeWidth="1.25"
                  markerEnd="url(#tick-arrow)"
                />
              )}

              {/* Angular Offset Reference Marker at Rx Plane */}
              {!frame.obstructionActive && frame.observationAvailable && Math.abs(rxDeflectY) > 4 && (
                <g>
                  <line
                    x1={rxLensX - 18}
                    y1={benchCenterY}
                    x2={rxLensX - 18}
                    y2={benchCenterY + rxDeflectY}
                    stroke="#E3AF64"
                    strokeWidth="1.2"
                  />
                  <line
                    x1={rxLensX - 22}
                    y1={benchCenterY + rxDeflectY}
                    x2={rxLensX - 14}
                    y2={benchCenterY + rxDeflectY}
                    stroke="#E3AF64"
                    strokeWidth="1.2"
                  />
                  {showAnnotations && (
                    <text
                      x={rxLensX - 18}
                      y={rxDeflectY >= 0 ? benchCenterY - 20 : benchCenterY + rxDeflectY - 20}
                      textAnchor="end"
                      fill="#E3AF64"
                      fontSize="9.5"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      Δθ {frame.totalAngularErrUrad.toFixed(1)} µrad
                    </text>
                  )}
                </g>
              )}
            </g>

            {/* ================= RECEIVER ASSEMBLY (RX) ================= */}
            <g>
              <rect
                x="634"
                y="168"
                width="120"
                height="128"
                rx="4"
                fill="#14191E"
                stroke="#303941"
                strokeWidth="1.25"
              />
              <text
                x="644"
                y="185"
                fill="#E6EBEF"
                fontSize="10"
                fontWeight="600"
                fontFamily="IBM Plex Mono, monospace"
              >
                RX-01 · SIM APERTURE
              </text>

              {/* Collection Objective Lens */}
              <path
                d={`M ${rxLensX} ${benchCenterY - 38} Q ${rxLensX + 9} ${benchCenterY} ${rxLensX} ${benchCenterY + 38} Q ${rxLensX - 9} ${benchCenterY} ${rxLensX} ${benchCenterY - 38}`}
                fill="#1F2933"
                stroke="#61C8D5"
                strokeWidth="1.25"
              />

              {/* Focusing Ray inside Rx housing */}
              {!frame.obstructionActive && (
                <>
                  <line
                    x1={rxLensX}
                    y1={benchCenterY + rxDeflectY - 18}
                    x2={rxQpdX}
                    y2={benchCenterY + rxDeflectY * 0.45}
                    stroke={stateStroke}
                    strokeWidth="1.1"
                    strokeOpacity={0.2 + brightnessFactor * 0.65}
                  />
                  <line
                    x1={rxLensX}
                    y1={benchCenterY + rxDeflectY + 18}
                    x2={rxQpdX}
                    y2={benchCenterY + rxDeflectY * 0.45}
                    stroke={stateStroke}
                    strokeWidth="1.1"
                    strokeOpacity={0.2 + brightnessFactor * 0.65}
                  />
                </>
              )}

              {/* QPD Sensor Plane */}
              <line
                x1={rxQpdX}
                y1={benchCenterY - 26}
                x2={rxQpdX}
                y2={benchCenterY + 26}
                stroke="#E6EBEF"
                strokeWidth="2.5"
              />
              {frame.observationAvailable && !frame.obstructionActive && (
                <circle
                  cx={rxQpdX}
                  cy={benchCenterY + Math.max(-24, Math.min(24, rxDeflectY * 0.45))}
                  r="3.2"
                  fill={stateStroke}
                />
              )}

              {showAnnotations && (
                <text
                  x="694"
                  y="284"
                  textAnchor="middle"
                  fill="#A1ADB7"
                  fontSize="9"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  Ø {project.apertureMm} mm · SIM QPD
                </text>
              )}
            </g>

            {/* ================= 2D QPD FOCAL RETICLE INSET ================= */}
            {!compactMode && (
              <g>
                <rect
                  x="776"
                  y="38"
                  width="154"
                  height="170"
                  rx="4"
                  fill="#14191E"
                  stroke="#303941"
                  strokeWidth="1"
                />
                <text
                  x="786"
                  y="54"
                  fill="#E6EBEF"
                  fontSize="9.5"
                  fontWeight="600"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  SIM QPD RETICLE
                </text>
                <text
                  x="920"
                  y="54"
                  textAnchor="end"
                  fill="#76838F"
                  fontSize="8.5"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  ±{project.qpdRadiusUm} µm
                </text>

                {/* Reticle Boundary & Concentric Bands */}
                <circle
                  cx={reticleCx}
                  cy={reticleCy}
                  r={reticleRadius}
                  fill="#0D1115"
                  stroke="#303941"
                  strokeWidth="1"
                />
                <circle
                  cx={reticleCx}
                  cy={reticleCy}
                  r={reticleRadius * 0.55}
                  fill="none"
                  stroke="#242C35"
                  strokeWidth="1"
                  strokeDasharray="2 2"
                />
                <circle
                  cx={reticleCx}
                  cy={reticleCy}
                  r={reticleRadius * 0.22}
                  fill="none"
                  stroke="#72C6A1"
                  strokeOpacity="0.5"
                  strokeWidth="1"
                />

                {/* Quadrant Crosshairs */}
                <line
                  x1={reticleCx - reticleRadius}
                  y1={reticleCy}
                  x2={reticleCx + reticleRadius}
                  y2={reticleCy}
                  stroke="#303941"
                  strokeWidth="1"
                />
                <line
                  x1={reticleCx}
                  y1={reticleCy - reticleRadius}
                  x2={reticleCx}
                  y2={reticleCy + reticleRadius}
                  stroke="#303941"
                  strokeWidth="1"
                />

                {/* Spot Displacement Vector & Focal Spot (hidden if unavailable/obstructed) */}
                {frame.observationAvailable && !frame.obstructionActive ? (
                  <>
                    <line
                      x1={reticleCx}
                      y1={reticleCy}
                      x2={reticleCx + spotX}
                      y2={reticleCy + spotY}
                      stroke={stateStroke}
                      strokeWidth="1.2"
                      strokeDasharray="2 2"
                    />
                    <circle
                      cx={reticleCx + spotX}
                      cy={reticleCy + spotY}
                      r="6"
                      fill={stateStroke}
                      fillOpacity={0.12 + brightnessFactor * 0.25}
                      stroke={stateStroke}
                      strokeWidth="1.4"
                    />
                    <circle cx={reticleCx + spotX} cy={reticleCy + spotY} r="2" fill={stateStroke} />
                  </>
                ) : (
                  <text
                    x={reticleCx}
                    y={reticleCy + 3}
                    textAnchor="middle"
                    fill="#E07878"
                    fontSize="8.5"
                    fontWeight="600"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {frame.obstructionActive ? 'OCCLUDED' : 'NO DATA'}
                  </text>
                )}

                {/* Reticle Numeric Readout */}
                <text
                  x="786"
                  y="198"
                  fill={frame.observationAvailable && !frame.obstructionActive ? '#A1ADB7' : '#E07878'}
                  fontSize="9.5"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {frame.observationAvailable && !frame.obstructionActive
                    ? `ΔX ${frame.qpdOffsetXUm >= 0 ? '+' : ''}${frame.qpdOffsetXUm.toFixed(1)} · ΔY ${frame.qpdOffsetYUm >= 0 ? '+' : ''}${frame.qpdOffsetYUm.toFixed(1)} µm`
                    : 'CENTROID: UNAVAILABLE'}
                </text>
              </g>
            )}

            {/* ================= SYNTHETIC OBSERVATION ANNOTATION STRIP ================= */}
            {showAnnotations && (
              <g>
                <rect
                  x="34"
                  y="42"
                  width="268"
                  height="74"
                  rx="4"
                  fill="#14191E"
                  stroke="#303941"
                  strokeWidth="1"
                />
                <text
                  x="44"
                  y="58"
                  fill="#61C8D5"
                  fontSize="9.5"
                  fontWeight="600"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  SYNTHETIC OBSERVATION · T = {frame.tSec.toFixed(1)} s
                </text>
                <text
                  x="44"
                  y="75"
                  fill="#E6EBEF"
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {frame.markerObservationUrad !== null
                    ? `MARKER OBS ${frame.markerObservationUrad >= 0 ? '+' : ''}${frame.markerObservationUrad.toFixed(1)} µrad · BRIGHT ${frame.relativeBrightnessPct?.toFixed(0)}%`
                    : 'MARKER & BRIGHTNESS: UNAVAILABLE'}
                </text>
                <text
                  x="44"
                  y="92"
                  fill="#A1ADB7"
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {frame.obstructionActive
                    ? 'CHANNEL STATUS: SIMULATED OBSTRUCTION'
                    : `EST RX POWER: ${frame.rxPowerDbm.toFixed(2)} dBm (SYNTHETIC)`}
                </text>
                <text
                  x="44"
                  y="107"
                  fill="#76838F"
                  fontSize="9"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  SIMULATION ONLY · NO HARDWARE CONNECTED
                </text>
              </g>
            )}
          </g>
        </svg>
      </div>
    </div>
  );
};
