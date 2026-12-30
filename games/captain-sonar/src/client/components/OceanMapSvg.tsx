import React, { useMemo, useRef, useState } from 'react';
import {
  chebyshevDist,
  COL_LABELS,
  coordKey,
  DIRECTION_DEFS,
  getIslandAt,
  getResourceTier,
  GRID_SIZE,
  isMined,
  isValidTorpedoTarget,
  mineRingForRound,
  moveCoord,
  SECTOR_DEFS,
} from '../../shared/constants';
import type {
  Coord,
  Direction,
  SeatId,
  SectorId,
  SubEmblem,
  TorpedoBlastMeta,
} from '../../shared/types';
import { IslandMotifSvg, SubMapTokenSvg, WaterColumnSvg } from './MotifIcons';

const CELL = 56;
const PAD_L = 34;
const PAD_T = 30;
const PAD_R = 16;
const PAD_B = 16;
const BOARD_W = PAD_L + GRID_SIZE * CELL + PAD_R;
const BOARD_H = PAD_T + GRID_SIZE * CELL + PAD_B;

export interface CandidateOverlay {
  seatId: SeatId;
  cells: Coord[];
}

export interface OceanMapProps {
  mode: 'tv' | 'phone' | 'demo';
  mineRing: number;
  round?: number;
  myPos?: Coord | null;
  myEmblem?: SubEmblem;
  mySeatId?: SeatId;
  myTrail?: Coord[];
  previewMoveDir?: Direction | null;
  previewCoord?: Coord | null;
  previewKind?: 'DEPLOY' | 'TORPEDO' | 'SONAR' | null;
  lastBlast?: TorpedoBlastMeta | null;
  activeBlastTarget?: Coord | null;
  activeBlastHasHit?: boolean;
  highlightSector?: SectorId | null;
  highlightCore?: boolean;
  sonarCenter?: Coord | null;
  candidateOverlays?: CandidateOverlay[];
  demoSubs?: Array<{ seatId: SeatId; coord: Coord; emblem: SubEmblem; label?: string }>;
  memoMarks?: string[];
  onCellTap?: (coord: Coord) => void;
  focusArea?: 'ALL' | 'SELF' | 'CORE' | SectorId;
  zoom?: 1 | 1.6 | 2.2;
}

export function OceanMapSvg({
  mode,
  mineRing,
  round = 1,
  myPos = null,
  myEmblem = 'orca',
  mySeatId = 0,
  myTrail = [],
  previewMoveDir = null,
  previewCoord = null,
  previewKind = null,
  lastBlast = null,
  activeBlastTarget = null,
  activeBlastHasHit = false,
  highlightSector = null,
  highlightCore = false,
  sonarCenter = null,
  candidateOverlays = [],
  demoSubs = [],
  memoMarks = [],
  onCellTap,
  focusArea = 'ALL',
  zoom = 1,
}: OceanMapProps) {
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null);

  // Upcoming mine warning ring (shown on Round 3 before Round 4, Round 6 before Round 7)
  const nextRing = mineRingForRound(round + 1);
  const showUpcomingMineWarning = nextRing > mineRing;

  // Build candidate intensity lookup
  const candidateMap = useMemo(() => {
    const map = new Map<string, SeatId[]>();
    for (const ov of candidateOverlays) {
      for (const c of ov.cells) {
        const k = coordKey(c);
        const list = map.get(k) ?? [];
        list.push(ov.seatId);
        map.set(k, list);
      }
    }
    return map;
  }, [candidateOverlays]);

  const memoSet = useMemo(() => new Set(memoMarks), [memoMarks]);

  // Compute cropped/zoomed viewBox for phone ergonomics
  const viewBox = useMemo(() => {
    if (mode === 'tv' || mode === 'demo' || (zoom === 1 && focusArea === 'ALL')) {
      return `0 0 ${BOARD_W} ${BOARD_H}`;
    }

    let centerX = BOARD_W / 2;
    let centerY = BOARD_H / 2;
    if (focusArea === 'SELF' && myPos) {
      centerX = PAD_L + (myPos.x + 0.5) * CELL;
      centerY = PAD_T + (myPos.y + 0.5) * CELL;
    } else if (focusArea === 'CORE') {
      centerX = PAD_L + 5 * CELL;
      centerY = PAD_T + 5 * CELL;
    } else if (focusArea === 'NW') {
      centerX = PAD_L + 2.5 * CELL;
      centerY = PAD_T + 2.5 * CELL;
    } else if (focusArea === 'NE') {
      centerX = PAD_L + 7.5 * CELL;
      centerY = PAD_T + 2.5 * CELL;
    } else if (focusArea === 'SW') {
      centerX = PAD_L + 2.5 * CELL;
      centerY = PAD_T + 7.5 * CELL;
    } else if (focusArea === 'SE') {
      centerX = PAD_L + 7.5 * CELL;
      centerY = PAD_T + 7.5 * CELL;
    }

    const effZoom = focusArea !== 'ALL' && zoom === 1 ? 1.6 : zoom;
    const vw = BOARD_W / effZoom;
    const vh = BOARD_H / effZoom;
    const x = Math.max(0, Math.min(BOARD_W - vw, centerX - vw / 2 + pan.x));
    const y = Math.max(0, Math.min(BOARD_H - vh, centerY - vh / 2 + pan.y));
    return `${x.toFixed(1)} ${y.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}`;
  }, [mode, zoom, focusArea, myPos, pan]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (mode !== 'phone' || (zoom === 1 && focusArea === 'ALL')) return;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 5) dragRef.current.moved = true;
    setPan({
      x: Math.max(-240, Math.min(240, dragRef.current.origX - dx * 1.15)),
      y: Math.max(-240, Math.min(240, dragRef.current.origY - dy * 1.15)),
    });
  };

  const handlePointerUp = () => {
    setTimeout(() => {
      dragRef.current = null;
    }, 0);
  };

  const cxOf = (x: number) => PAD_L + (x + 0.5) * CELL;
  const cyOf = (y: number) => PAD_T + (y + 0.5) * CELL;

  const previewMoveDest = myPos && previewMoveDir ? moveCoord(myPos, previewMoveDir) : null;
  const blastDisplay = activeBlastTarget ?? lastBlast?.target ?? null;

  return (
    <svg
      viewBox={viewBox}
      style={{
        width: '100%',
        height: mode === 'phone' ? '100%' : 'auto',
        display: 'block',
        userSelect: 'none',
        touchAction: mode === 'phone' && (zoom > 1 || focusArea !== 'ALL') ? 'none' : 'manipulation',
      }}
      role="img"
      aria-label="10x10 深海作戦マップ（A1〜J10）"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <defs>
        <pattern id="mineStripe" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="10" height="10" fill="var(--neutral-2)" fillOpacity="0.45" />
          <line x1="0" y1="0" x2="0" y2="10" stroke="var(--coral)" strokeWidth="2.5" strokeOpacity="0.45" />
        </pattern>
      </defs>

      {/* Ocean backdrop */}
      <rect x="0" y="0" width={BOARD_W} height={BOARD_H} rx="14" fill="var(--neutral-1)" />

      {/* Highlighted Sector Watermark (Leader ping / Sonar scan) */}
      {SECTOR_DEFS.map((sec) => {
        const sx = PAD_L + sec.minX * CELL;
        const sy = PAD_T + sec.minY * CELL;
        const sw = (sec.maxX - sec.minX + 1) * CELL;
        const sh = (sec.maxY - sec.minY + 1) * CELL;
        const isLit = highlightSector === sec.id;
        return (
          <g key={sec.id}>
            {isLit && (
              <rect
                x={sx}
                y={sy}
                width={sw}
                height={sh}
                fill="var(--purple)"
                fillOpacity="0.16"
                stroke="var(--purple)"
                strokeWidth="2.2"
                strokeDasharray="6 4"
              />
            )}
            <text
              x={sx + 10}
              y={sy + (sec.id.startsWith('N') ? 18 : sh - 8)}
              fontSize="12"
              fill="var(--neutral-3)"
              opacity="0.82"
              pointerEvents="none"
            >
              {sec.name}
            </text>
          </g>
        );
      })}

      {/* Column headers A..J */}
      {COL_LABELS.map((label, x) => (
        <text
          key={label}
          x={cxOf(x)}
          y={19}
          textAnchor="middle"
          fontSize="12.5"
          fill="var(--neutral-3)"
          className="num"
        >
          {label}
        </text>
      ))}

      {/* Row headers 1..10 */}
      {Array.from({ length: GRID_SIZE }).map((_, y) => (
        <text
          key={y}
          x={17}
          y={cyOf(y) + 4}
          textAnchor="middle"
          fontSize="12.5"
          fill="var(--neutral-3)"
          className="num"
        >
          {y + 1}
        </text>
      ))}

      {/* Grid Cells */}
      {Array.from({ length: GRID_SIZE }).map((_, y) =>
        Array.from({ length: GRID_SIZE }).map((__, x) => {
          const c: Coord = { x, y };
          const key = coordKey(c);
          const mined = isMined(c, mineRing);
          const upcomingMine = !mined && showUpcomingMineWarning && isMined(c, nextRing);
          const isle = getIslandAt(c);
          const tier = getResourceTier(c);
          const inTorpedoRange =
            mode === 'phone' &&
            previewKind === 'TORPEDO' &&
            myPos !== null &&
            isValidTorpedoTarget(myPos, c, mineRing).ok;
          const inPreviewBlast =
            previewCoord !== null &&
            (previewKind === 'TORPEDO' || previewKind === 'SONAR') &&
            chebyshevDist(c, previewCoord) <= 1;
          const inLastBlast =
            blastDisplay !== null && chebyshevDist(c, blastDisplay) <= 1;
          const isPreviewExact =
            previewCoord !== null && previewCoord.x === x && previewCoord.y === y;
          const candSeats = candidateMap.get(key) ?? [];
          const hasMemo = memoSet.has(key);

          let fill = 'var(--neutral-0)';
          let fillOpacity = 0.72;
          if (mined) {
            fill = 'url(#mineStripe)';
            fillOpacity = 1;
          } else if (tier === 'CORE') {
            fill = 'var(--yellow)';
            fillOpacity = highlightCore ? 0.44 : 0.24;
          } else if (tier === 'RING') {
            fill = 'var(--green)';
            fillOpacity = 0.14;
          }

          return (
            <g
              key={key}
              onClick={() => {
                if (dragRef.current?.moved) return;
                onCellTap?.(c);
              }}
              style={{ cursor: onCellTap ? 'pointer' : 'default' }}
            >
              <rect
                x={PAD_L + x * CELL + 1}
                y={PAD_T + y * CELL + 1}
                width={CELL - 2}
                height={CELL - 2}
                rx="6"
                fill={fill}
                fillOpacity={fillOpacity}
                stroke={
                  isPreviewExact
                    ? 'var(--blue)'
                    : upcomingMine
                      ? 'var(--coral)'
                      : 'var(--neutral-2)'
                }
                strokeWidth={isPreviewExact ? 2.6 : upcomingMine ? 1.5 : 0.85}
                strokeDasharray={upcomingMine ? '4 3' : undefined}
              />

              {/* Torpedo legal range subtle outline */}
              {inTorpedoRange && (
                <rect
                  x={PAD_L + x * CELL + 4}
                  y={PAD_T + y * CELL + 4}
                  width={CELL - 8}
                  height={CELL - 8}
                  rx="4"
                  fill="var(--coral)"
                  fillOpacity="0.1"
                  pointerEvents="none"
                />
              )}

              {/* Preview 3x3 blast / sonar footprint */}
              {inPreviewBlast && (
                <rect
                  x={PAD_L + x * CELL + 2}
                  y={PAD_T + y * CELL + 2}
                  width={CELL - 4}
                  height={CELL - 4}
                  rx="5"
                  fill={previewKind === 'TORPEDO' ? 'var(--coral)' : 'var(--purple)'}
                  fillOpacity={isPreviewExact ? 0.42 : 0.22}
                  stroke={previewKind === 'TORPEDO' ? 'var(--coral)' : 'var(--purple)'}
                  strokeWidth={isPreviewExact ? 2 : 1.1}
                  pointerEvents="none"
                />
              )}

              {/* Last blast afterglow 3x3 */}
              {inLastBlast && !activeBlastTarget && (
                <rect
                  x={PAD_L + x * CELL + 3}
                  y={PAD_T + y * CELL + 3}
                  width={CELL - 6}
                  height={CELL - 6}
                  rx="5"
                  fill="var(--coral)"
                  fillOpacity={blastDisplay.x === x && blastDisplay.y === y ? 0.24 : 0.11}
                  pointerEvents="none"
                />
              )}

              {/* Resource tier subtle diamond motif (shape distinguishes from color alone) */}
              {!isle && !mined && tier === 'CORE' && (
                <polygon
                  points={`${cxOf(x)},${cyOf(y) - 10} ${cxOf(x) + 10},${cyOf(y)} ${cxOf(x)},${cyOf(y) + 10} ${cxOf(x) - 10},${cyOf(y)}`}
                  fill="none"
                  stroke="var(--text-yellow)"
                  strokeWidth="1.2"
                  opacity="0.55"
                  pointerEvents="none"
                />
              )}

              {/* Candidate deduction dots (phone / demo ONLY) */}
              {candSeats.length > 0 && !isle && !mined && (
                <g pointerEvents="none">
                  <rect
                    x={PAD_L + x * CELL + 3}
                    y={PAD_T + y * CELL + 3}
                    width={CELL - 6}
                    height={CELL - 6}
                    rx="5"
                    fill={`var(--player-${candSeats[0]})`}
                    fillOpacity="0.22"
                    stroke={`var(--player-${candSeats[0]})`}
                    strokeWidth="1.4"
                  />
                  {candSeats.map((sid, idx) => (
                    <circle
                      key={sid}
                      cx={PAD_L + x * CELL + 13 + idx * 10}
                      cy={PAD_T + y * CELL + 13}
                      r="4"
                      fill={`var(--player-${sid})`}
                      stroke="var(--neutral-4)"
                      strokeWidth="0.9"
                    />
                  ))}
                </g>
              )}

              {/* Personal memo pin on phone */}
              {hasMemo && !isle && (
                <text
                  x={PAD_L + x * CELL + CELL - 10}
                  y={PAD_T + y * CELL + CELL - 8}
                  textAnchor="middle"
                  fontSize="12"
                  fill="var(--text-purple)"
                  pointerEvents="none"
                >
                  ★
                </text>
              )}

              {/* Mine buoy marker */}
              {mined && (
                <g transform={`translate(${cxOf(x)}, ${cyOf(y)})`} pointerEvents="none" opacity="0.72">
                  <circle cx="0" cy="0" r="6" fill="var(--neutral-4)" />
                  <circle cx="0" cy="0" r="2.2" fill="var(--coral)" />
                </g>
              )}

              {/* Isometric 2.5D island */}
              {isle && <IslandMotifSvg motif={isle.motif} cx={cxOf(x)} cy={cyOf(y)} />}
            </g>
          );
        })
      )}

      {/* Sector divider lines (subtle crosshair) */}
      <line
        x1={PAD_L + 5 * CELL}
        y1={PAD_T}
        x2={PAD_L + 5 * CELL}
        y2={PAD_T + GRID_SIZE * CELL}
        stroke="var(--neutral-3)"
        strokeWidth="1.2"
        strokeDasharray="6 6"
        opacity="0.45"
        pointerEvents="none"
      />
      <line
        x1={PAD_L}
        y1={PAD_T + 5 * CELL}
        x2={PAD_L + GRID_SIZE * CELL}
        y2={PAD_T + 5 * CELL}
        stroke="var(--neutral-3)"
        strokeWidth="1.2"
        strokeDasharray="6 6"
        opacity="0.45"
        pointerEvents="none"
      />

      {/* Central resource label */}
      <g pointerEvents="none">
        <rect
          x={PAD_L + 5 * CELL - 68}
          y={PAD_T + 3.04 * CELL}
          width="136"
          height="18"
          rx="9"
          fill="var(--neutral-0)"
          fillOpacity="0.88"
        />
        <text
          x={PAD_L + 5 * CELL}
          y={PAD_T + 3.04 * CELL + 13}
          textAnchor="middle"
          fontSize="10.8"
          fill="var(--neutral-4)"
        >
          資源コア（+2点・+1EN）
        </text>
      </g>

      {/* Own trail (phone ONLY — TV never receives trail) */}
      {mode === 'phone' && myTrail.length > 1 && (
        <polyline
          points={myTrail.map((c) => `${cxOf(c.x)},${cyOf(c.y)}`).join(' ')}
          fill="none"
          stroke={`var(--player-${mySeatId})`}
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="5 4"
          opacity="0.75"
          pointerEvents="none"
        />
      )}

      {/* Preview move arrow on phone */}
      {mode === 'phone' && myPos && previewMoveDest && previewMoveDir && (
        <g pointerEvents="none">
          <line
            x1={cxOf(myPos.x)}
            y1={cyOf(myPos.y)}
            x2={cxOf(previewMoveDest.x)}
            y2={cyOf(previewMoveDest.y)}
            stroke="var(--blue)"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          <circle
            cx={cxOf(previewMoveDest.x)}
            cy={cyOf(previewMoveDest.y)}
            r="10"
            fill="var(--blue)"
            fillOpacity="0.32"
            stroke="var(--blue)"
            strokeWidth="2.2"
          />
          <text
            x={cxOf(previewMoveDest.x)}
            y={cyOf(previewMoveDest.y) + 4}
            textAnchor="middle"
            fontSize="13"
            fill="var(--neutral-4)"
          >
            {DIRECTION_DEFS[previewMoveDir].arrow}
          </text>
        </g>
      )}

      {/* Demo Sonar scan pulse */}
      {sonarCenter && (
        <g transform={`translate(${cxOf(sonarCenter.x)}, ${cyOf(sonarCenter.y)})`} pointerEvents="none">
          <rect
            x={-1.5 * CELL + 3}
            y={-1.5 * CELL + 3}
            width={3 * CELL - 6}
            height={3 * CELL - 6}
            rx="12"
            fill="var(--purple)"
            fillOpacity="0.18"
            stroke="var(--purple)"
            strokeWidth="2.4"
          />
          <circle
            className="sonar-wave-pulse"
            cx="0"
            cy="0"
            r="48"
            fill="none"
            stroke="var(--purple)"
            strokeWidth="2.8"
          />
        </g>
      )}

      {/* Own submarine token (phone ONLY) */}
      {mode === 'phone' && myPos && (
        <SubMapTokenSvg
          cx={cxOf(myPos.x)}
          cy={cyOf(myPos.y)}
          color={`var(--player-${mySeatId})`}
          emblem={myEmblem}
          label="自艦"
        />
      )}

      {/* Demo subs (narrated live demo ONLY) */}
      {mode === 'demo' &&
        demoSubs.map((sub) => (
          <SubMapTokenSvg
            key={sub.seatId}
            cx={cxOf(sub.coord.x)}
            cy={cyOf(sub.coord.y)}
            color={`var(--player-${sub.seatId})`}
            emblem={sub.emblem}
            {...(sub.label ? { label: sub.label } : {})}
          />
        ))}

      {/* Active Water Column Blast Animation (TV / Demo) */}
      {activeBlastTarget && (
        <WaterColumnSvg
          cx={cxOf(activeBlastTarget.x)}
          cy={cyOf(activeBlastTarget.y)}
          hasHit={activeBlastHasHit}
        />
      )}
    </svg>
  );
}
