import React, { useMemo } from 'react';
import {
  CHAINS,
  COLS,
  DISTRICTS,
  ROWS,
  SEAT_DEFS,
  coordsToTile,
  formatTileLabel,
  tileToCoords,
  type ChainId,
  type TileId,
} from '../../shared/constants';
import type { CellValue, PublicChainView } from '../../shared/types';

interface BoardSvgProps {
  board: readonly CellValue[];
  chains?: Record<ChainId, PublicChainView>;
  handTiles?: readonly TileId[];
  selectedTileId?: TileId | null;
  previewTiles?: readonly TileId[];
  lastMovedTileId?: TileId | null;
  onSelectTile?: (tileId: TileId) => void;
  zoom?: number;
  panX?: number;
  panY?: number;
  compact?: boolean;
  showDistrictLabels?: boolean;
}

const CELL_W = 64;
const CELL_H = 54;
const PAD_L = 28;
const PAD_T = 24;
const BOARD_W = PAD_L + COLS * CELL_W + 10;
const BOARD_H = PAD_T + ROWS * CELL_H + 10;

function cellFillForChain(val: CellValue): string {
  if (val === 'EMPTY') return 'var(--neutral-0)';
  if (val === 'UNINCORPORATED') return 'color-mix(in srgb, var(--neutral-3) 26%, var(--neutral-1))';
  const tier = CHAINS[val].tier;
  if (tier === 1) return 'color-mix(in srgb, var(--neutral-2) 60%, var(--neutral-0))';
  if (tier === 2) return 'color-mix(in srgb, var(--neutral-3) 36%, var(--neutral-0))';
  return 'color-mix(in srgb, var(--neutral-4) 24%, var(--neutral-1))';
}

function topRoofColor(val: CellValue): string {
  if (val === 'UNINCORPORATED') return 'var(--neutral-2)';
  if (val === 'EMPTY') return 'transparent';
  const tier = CHAINS[val].tier;
  if (tier === 1) return 'var(--neutral-1)';
  if (tier === 2) return 'var(--neutral-2)';
  return 'var(--yellow)';
}

export const BoardSvg: React.FC<BoardSvgProps> = ({
  board,
  chains,
  handTiles = [],
  selectedTileId = null,
  previewTiles = [],
  lastMovedTileId = null,
  onSelectTile,
  zoom = 1,
  panX = 0,
  panY = 0,
  compact = false,
  showDistrictLabels = true,
}) => {
  const handSet = useMemo(() => new Set(handTiles), [handTiles]);
  const previewSet = useMemo(() => new Set(previewTiles), [previewTiles]);

  // Compute cropped/zoomed viewBox cleanly
  const vbW = BOARD_W / zoom;
  const vbH = BOARD_H / zoom;
  const maxPanX = Math.max(0, BOARD_W - vbW);
  const maxPanY = Math.max(0, BOARD_H - vbH);
  const vbX = Math.max(0, Math.min(maxPanX, panX));
  const vbY = Math.max(0, Math.min(maxPanY, panY));

  return (
    <svg
      viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
      style={{
        width: '100%',
        height: '100%',
        display: 'block',
        userSelect: 'none',
      }}
      role="img"
      aria-label="アクワイアの街ボード（12列×9行）"
    >
      {/* Subtle district shading bands (neutral only — zero rainbow clutter) */}
      {DISTRICTS.map((d, idx) => {
        const x = PAD_L + d.colStart * CELL_W;
        const y = PAD_T + d.rowStart * CELL_H;
        const w = (d.colEnd - d.colStart + 1) * CELL_W;
        const h = (d.rowEnd - d.rowStart + 1) * CELL_H;
        return (
          <g key={d.id}>
            <rect
              x={x}
              y={y}
              width={w}
              height={h}
              rx="6"
              fill={idx % 2 === 0 ? 'var(--neutral-1)' : 'color-mix(in srgb, var(--neutral-1) 55%, var(--neutral-0))'}
              stroke="var(--neutral-2)"
              strokeWidth="1"
              strokeDasharray="4 4"
            />
            {showDistrictLabels && (
              <text
                x={x + 8}
                y={y + 14}
                fontSize={compact ? 11 : 10}
                fill="var(--neutral-3)"
                style={{ fontFamily: 'var(--font-ui)', fontWeight: 500, pointerEvents: 'none', opacity: 0.72 }}
              >
                {d.shortName}
              </text>
            )}
          </g>
        );
      })}

      {/* Column axis labels (1..12) */}
      {Array.from({ length: COLS }, (_, c) => (
        <text
          key={`col-${c}`}
          x={PAD_L + c * CELL_W + CELL_W / 2}
          y={16}
          textAnchor="middle"
          fontSize="12"
          fill="var(--neutral-3)"
          style={{ fontFamily: 'var(--font-num)', fontWeight: 500 }}
        >
          {c + 1}
        </text>
      ))}

      {/* Row axis labels (1..9) */}
      {Array.from({ length: ROWS }, (_, r) => (
        <text
          key={`row-${r}`}
          x={14}
          y={PAD_T + r * CELL_H + CELL_H / 2 + 4}
          textAnchor="middle"
          fontSize="12"
          fill="var(--neutral-3)"
          style={{ fontFamily: 'var(--font-num)', fontWeight: 500 }}
        >
          {r + 1}
        </text>
      ))}

      {/* Grid cells + 2.5D isometric blocks */}
      {Array.from({ length: ROWS * COLS }, (_, tileId) => {
        const { col, row } = tileToCoords(tileId);
        const val = board[tileId] ?? 'EMPTY';
        const x = PAD_L + col * CELL_W;
        const y = PAD_T + row * CELL_H;
        const isHand = handSet.has(tileId);
        const isSelected = selectedTileId === tileId;
        const isPreview = previewSet.has(tileId);
        const isLast = lastMovedTileId === tileId;
        const ch = val !== 'EMPTY' && val !== 'UNINCORPORATED' ? chains?.[val] : undefined;
        const leaderSeat = ch?.leaders[0];
        const leaderColor = leaderSeat !== undefined ? SEAT_DEFS[leaderSeat]?.colorToken : undefined;
        const isHq = ch?.hqTileId === tileId;

        return (
          <g
            key={tileId}
            transform={`translate(${x}, ${y})`}
            onClick={onSelectTile ? () => onSelectTile(tileId) : undefined}
            style={{ cursor: onSelectTile && (isHand || isSelected) ? 'pointer' : 'default' }}
          >
            {/* Base tile plate */}
            <rect
              x="2"
              y="2"
              width={CELL_W - 4}
              height={CELL_H - 4}
              rx="8"
              fill={
                isSelected
                  ? 'color-mix(in srgb, var(--blue) 35%, var(--neutral-0))'
                  : isPreview
                    ? 'color-mix(in srgb, var(--yellow) 28%, var(--neutral-0))'
                    : isHand
                      ? 'color-mix(in srgb, var(--blue) 16%, var(--neutral-0))'
                      : cellFillForChain(val)
              }
              stroke={
                isSelected
                  ? 'var(--blue)'
                  : isLast
                    ? 'var(--yellow)'
                    : isHand
                      ? 'var(--blue)'
                      : val === 'EMPTY'
                        ? 'color-mix(in srgb, var(--neutral-2) 65%, transparent)'
                        : 'var(--neutral-4)'
              }
              strokeWidth={isSelected ? 3 : isLast ? 2.5 : isHand ? 2 : 0.9}
              strokeDasharray={isHand && !isSelected ? '5 3' : undefined}
              className={isLast ? 'last-move-glow' : undefined}
            />

            {/* Coordinate label on empty or hand tiles */}
            {(val === 'EMPTY' || isHand) && (
              <text
                x={CELL_W / 2}
                y={CELL_H / 2 + 4}
                textAnchor="middle"
                fontSize={compact ? 11.5 : 10.5}
                fill={isSelected ? 'var(--blue-fg)' : isHand ? 'var(--text-blue)' : 'var(--neutral-3)'}
                style={{ fontFamily: 'var(--font-num)', fontWeight: 500, opacity: isHand || isSelected ? 1 : 0.58 }}
              >
                {formatTileLabel(tileId)}
              </text>
            )}

            {/* Isometric 2.5D building for unincorporated tile */}
            {val === 'UNINCORPORATED' && (
              <g transform="translate(32, 27)" style={{ pointerEvents: 'none' }}>
                <polygon points="0,12 -14,5 0,-2 14,5" fill="var(--neutral-2)" stroke="var(--neutral-4)" strokeWidth="1" strokeLinejoin="round" />
                <polygon points="-14,5 0,12 0,1 14,-6" fill="none" />
                <polygon points="-14,5 -14,-4 0,3 0,12" fill="color-mix(in srgb, var(--neutral-4) 24%, var(--neutral-1))" stroke="var(--neutral-4)" strokeWidth="0.9" strokeLinejoin="round" />
                <polygon points="14,5 14,-4 0,3 0,12" fill="var(--neutral-0)" stroke="var(--neutral-4)" strokeWidth="0.9" strokeLinejoin="round" />
                <polygon points="0,-11 -14,-4 0,3 14,-4" fill="var(--neutral-1)" stroke="var(--neutral-4)" strokeWidth="0.9" strokeLinejoin="round" />
              </g>
            )}

            {/* Isometric 2.5D hotel block for active chain tile */}
            {val !== 'EMPTY' && val !== 'UNINCORPORATED' && (
              <g transform="translate(32, 30)" style={{ pointerEvents: 'none' }}>
                {/* Building height scales with hotel tier (1/2/3) */}
                {(() => {
                  const h = CHAINS[val].tier === 1 ? 10 : CHAINS[val].tier === 2 ? 15 : 20;
                  return (
                    <>
                      <polygon
                        points={`-18,4 -18,${4 - h} 0,${12 - h} 0,12`}
                        fill="color-mix(in srgb, var(--neutral-4) 26%, var(--neutral-1))"
                        stroke="var(--neutral-4)"
                        strokeWidth="1"
                        strokeLinejoin="round"
                      />
                      <polygon
                        points={`18,4 18,${4 - h} 0,${12 - h} 0,12`}
                        fill="var(--neutral-0)"
                        stroke="var(--neutral-4)"
                        strokeWidth="1"
                        strokeLinejoin="round"
                      />
                      <polygon
                        points={`0,${-4 - h} -18,${4 - h} 0,${12 - h} 18,${4 - h}`}
                        fill={isHq ? topRoofColor(val) : 'var(--neutral-1)'}
                        stroke="var(--neutral-4)"
                        strokeWidth="1"
                        strokeLinejoin="round"
                      />
                      {/* Concise hotel short name on top face */}
                      <text
                        x="0"
                        y={6 - h}
                        textAnchor="middle"
                        fontSize={compact ? 9.5 : 9}
                        fill="var(--neutral-4)"
                        style={{ fontFamily: 'var(--font-ui)', fontWeight: 500 }}
                      >
                        {CHAINS[val].shortName}
                      </text>
                      {/* Safe badge lock indicator */}
                      {ch?.isSafe && isHq && (
                        <circle cx="17" cy={-6 - h} r="5.5" fill="var(--green)" stroke="var(--neutral-4)" strokeWidth="1" />
                      )}
                      {/* Subtle leading shareholder marker dot (color budget: player ID only) */}
                      {leaderColor && (
                        <circle cx="-16" cy={-3} r="4.2" fill={leaderColor} stroke="var(--neutral-4)" strokeWidth="0.9" />
                      )}
                    </>
                  );
                })()}
              </g>
            )}

            {/* Preview overlay pin */}
            {isSelected && (
              <circle cx={CELL_W - 11} cy={11} r="6" fill="var(--blue)" stroke="var(--blue-fg)" strokeWidth="1.5" />
            )}
          </g>
        );
      })}

      {/* Keep reference unused coordsToTile clean if districts jump */}
      <g className="sr-only" aria-hidden="true" data-anchor={coordsToTile(0, 0)} />
    </svg>
  );
};
