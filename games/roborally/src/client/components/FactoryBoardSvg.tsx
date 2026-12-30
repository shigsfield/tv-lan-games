import React from 'react';
import { dirToRotationDeg, playerColorVar } from './MotifIcons';
import type {
  Coord,
  CourseDef,
  Direction,
  GhostStep,
  LaserBeamSegment,
  PublicPlayerView,
  TileDef,
} from '../../shared/types';

export const CELL_SIZE = 60;
export const BOARD_PAD = 16;

export interface ViewBoxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function fullBoardViewBox(course: CourseDef): ViewBoxRect {
  return {
    x: 0,
    y: 0,
    w: course.width * CELL_SIZE + BOARD_PAD * 2,
    h: course.height * CELL_SIZE + BOARD_PAD * 2,
  };
}

function cellCenter(x: number, y: number): { cx: number; cy: number } {
  return {
    cx: BOARD_PAD + x * CELL_SIZE + CELL_SIZE / 2,
    cy: BOARD_PAD + y * CELL_SIZE + CELL_SIZE / 2,
  };
}

function renderConveyorArrows(tile: TileDef, cx: number, cy: number): React.ReactNode {
  const rot = dirToRotationDeg(tile.dir ?? 'N');
  const isExpress = tile.kind === 'CONVEYOR_2';
  return (
    <g transform={`translate(${cx}, ${cy}) rotate(${rot})`}>
      {/* 2.5D belt track */}
      <rect x="-18" y="-26" width="36" height="52" rx="4" fill="var(--neutral-2)" />
      <rect x="-14" y="-26" width="28" height="52" fill="var(--neutral-0)" opacity="0.5" />
      <line x1="-15" y1="-26" x2="-15" y2="26" stroke="var(--neutral-3)" strokeWidth="2" opacity="0.55" />
      <line x1="15" y1="-26" x2="15" y2="26" stroke="var(--neutral-3)" strokeWidth="2" opacity="0.55" />
      {isExpress ? (
        <>
          <path d="M-9 -4 L0 -15 L9 -4" fill="none" stroke="var(--neutral-4)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M-9 10 L0 -1 L9 10" fill="none" stroke="var(--neutral-4)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M-9 22 L0 11 L9 22" fill="none" stroke="var(--neutral-3)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <>
          <path d="M-9 -2 L0 -13 L9 -2" fill="none" stroke="var(--neutral-3)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M-9 13 L0 2 L9 13" fill="none" stroke="var(--neutral-3)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </g>
  );
}

function renderWallSegment(x: number, y: number, dir: Direction, key: string): React.ReactNode {
  const bx = BOARD_PAD + x * CELL_SIZE;
  const by = BOARD_PAD + y * CELL_SIZE;
  const t = 6;
  let rx = bx;
  let ry = by;
  let rw = CELL_SIZE;
  let rh = t;
  if (dir === 'N') {
    rx = bx - 2;
    ry = by - t / 2;
    rw = CELL_SIZE + 4;
    rh = t;
  } else if (dir === 'S') {
    rx = bx - 2;
    ry = by + CELL_SIZE - t / 2;
    rw = CELL_SIZE + 4;
    rh = t;
  } else if (dir === 'W') {
    rx = bx - t / 2;
    ry = by - 2;
    rw = t;
    rh = CELL_SIZE + 4;
  } else if (dir === 'E') {
    rx = bx + CELL_SIZE - t / 2;
    ry = by - 2;
    rw = t;
    rh = CELL_SIZE + 4;
  }
  return (
    <g key={key}>
      <rect x={rx + 1.5} y={ry + 2.5} width={rw} height={rh} rx="2" fill="var(--neutral-4)" opacity="0.22" />
      <rect x={rx} y={ry} width={rw} height={rh} rx="2" fill="var(--neutral-4)" />
    </g>
  );
}

function renderIsometricRobotToken(
  r: PublicPlayerView,
  isHighlighted: boolean,
  isSelf: boolean
): React.ReactNode {
  const { cx, cy } = cellCenter(r.x, r.y);
  const color = playerColorVar(r.seatIndex);
  const rot = dirToRotationDeg(r.facing);
  const dmgDots = Math.min(5, r.damage);

  return (
    <g
      key={`robot-${r.seatIndex}`}
      style={{
        transform: `translate(${cx}px, ${cy}px)`,
        transition: 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      {/* Active or self halo */}
      {(isSelf || isHighlighted) && (
        <circle
          r={isSelf ? 26 : 24}
          fill="none"
          stroke={isSelf ? 'var(--blue)' : color}
          strokeWidth={isSelf ? 3 : 2}
          strokeDasharray={isSelf ? 'none' : '4 3'}
          opacity={0.9}
        />
      )}
      {/* Ground 2.5D shadow */}
      <ellipse cx="0" cy="8" rx="18" ry="11" fill="var(--neutral-4)" opacity="0.25" />

      {/* Rotating directional robot body */}
      <g
        style={{
          transform: `rotate(${rot}deg)`,
          transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {/* Front directional nose pointer / visor beacon (always points N at 0deg) */}
        <polygon points="0,-24 8,-11 -8,-11" fill="var(--neutral-4)" />
        <polygon points="0,-21 5,-12 -5,-12" fill={color} />

        {/* Lower extruded chassis */}
        <rect x="-15" y="-9" width="30" height="24" rx="8" fill="var(--neutral-4)" opacity="0.45" />
        {/* Main colored hull */}
        <rect x="-15" y="-12" width="30" height="24" rx="8" fill={color} stroke="var(--neutral-4)" strokeWidth="1.8" />
        {/* Top sheen */}
        <rect x="-11" y="-10" width="22" height="9" rx="4" fill="#fff" opacity="0.3" />
        {/* Visor bar */}
        <rect x="-8" y="-6" width="16" height="5" rx="2.5" fill="var(--neutral-4)" />
      </g>

      {/* Seat number badge */}
      <text
        x="0"
        y="7"
        textAnchor="middle"
        className="num"
        fontSize="12"
        fill="var(--neutral-4)"
        stroke="var(--neutral-0)"
        strokeWidth="3"
        paintOrder="stroke fill"
      >
        {r.seatIndex + 1}
      </text>

      {/* Damage indicator pips along bottom rim */}
      {dmgDots > 0 && (
        <g transform="translate(0, 21)">
          {Array.from({ length: dmgDots }, (_, i) => {
            const totalW = (dmgDots - 1) * 7;
            return (
              <circle
                key={i}
                cx={i * 7 - totalW / 2}
                cy={0}
                r={2.7}
                fill="var(--coral)"
                stroke="var(--neutral-4)"
                strokeWidth="0.9"
              />
            );
          })}
        </g>
      )}

      {/* Reboot Zz marker */}
      {r.rebootedThisRound && (
        <g transform="translate(15, -16)">
          <circle r="8" fill="var(--coral)" stroke="var(--neutral-4)" strokeWidth="1.2" />
          <text x="0" y="3.5" textAnchor="middle" fontSize="9" fill="var(--coral-fg)">
            再
          </text>
        </g>
      )}
    </g>
  );
}

export const FactoryBoardSvg: React.FC<{
  course: CourseDef;
  robots: PublicPlayerView[];
  laserBeams?: LaserBeamSegment[];
  highlights?: Coord[];
  ghostSteps?: GhostStep[];
  selfSeatIndex?: number | null;
  viewBox?: ViewBoxRect;
  onPointerDown?: React.PointerEventHandler<SVGSVGElement>;
  onPointerMove?: React.PointerEventHandler<SVGSVGElement>;
  onPointerUp?: React.PointerEventHandler<SVGSVGElement>;
  style?: React.CSSProperties;
}> = ({
  course,
  robots,
  laserBeams = [],
  highlights = [],
  ghostSteps = [],
  selfSeatIndex = null,
  viewBox,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  style,
}) => {
  const vb = viewBox ?? fullBoardViewBox(course);
  const fullW = course.width * CELL_SIZE + BOARD_PAD * 2;
  const fullH = course.height * CELL_SIZE + BOARD_PAD * 2;

  const highlightSet = new Set(highlights.map((h) => `${h.x},${h.y}`));
  const selfRobot =
    selfSeatIndex !== null ? robots.find((r) => r.occupied && r.seatIndex === selfSeatIndex) : null;

  return (
    <svg
      viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
      width="100%"
      height="100%"
      role="img"
      aria-label={`${course.name}の工場マップ`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      style={{
        display: 'block',
        userSelect: 'none',
        ...style,
      }}
    >
      {/* Base outer factory plinth */}
      <rect
        x="4"
        y="8"
        width={fullW - 8}
        height={fullH - 8}
        rx="16"
        fill="var(--neutral-2)"
        opacity="0.7"
      />
      <rect
        x="4"
        y="4"
        width={fullW - 8}
        height={fullH - 10}
        rx="16"
        fill="var(--neutral-1)"
      />

      {/* Floor tiles */}
      {course.tiles.map((row, y) =>
        row.map((tile, x) => {
          const bx = BOARD_PAD + x * CELL_SIZE;
          const by = BOARD_PAD + y * CELL_SIZE;
          const { cx, cy } = cellCenter(x, y);
          const isAlt = (x + y) % 2 === 1;
          const isHl = highlightSet.has(`${x},${y}`);

          return (
            <g key={`tile-${x}-${y}`}>
              <rect
                x={bx + 1}
                y={by + 1}
                width={CELL_SIZE - 2}
                height={CELL_SIZE - 2}
                rx="6"
                fill={
                  isAlt
                    ? 'color-mix(in srgb, var(--neutral-0) 78%, var(--neutral-2))'
                    : 'var(--neutral-0)'
                }
                stroke={isHl ? 'var(--yellow)' : 'var(--neutral-2)'}
                strokeWidth={isHl ? 2.6 : 1}
              />

              {/* Highlighted afterglow fill */}
              {isHl && (
                <rect
                  x={bx + 3}
                  y={by + 3}
                  width={CELL_SIZE - 6}
                  height={CELL_SIZE - 6}
                  rx="4"
                  fill="var(--yellow)"
                  opacity="0.22"
                />
              )}

              {/* Conveyors */}
              {(tile.kind === 'CONVEYOR_1' || tile.kind === 'CONVEYOR_2') &&
                renderConveyorArrows(tile, cx, cy)}

              {/* Pits (recessed 2.5D dark shaft) */}
              {tile.kind === 'PIT' && (
                <g transform={`translate(${cx}, ${cy})`}>
                  <rect x="-25" y="-25" width="50" height="50" rx="6" fill="var(--neutral-4)" />
                  <rect x="-19" y="-16" width="38" height="35" rx="4" fill="#000" opacity="0.45" />
                  <path
                    d="M-23 -23 L23 -23 M-23 23 L23 23"
                    stroke="var(--coral)"
                    strokeWidth="2.5"
                    strokeDasharray="6 5"
                  />
                  <text
                    x="0"
                    y="6"
                    textAnchor="middle"
                    fontSize="13"
                    fill="var(--neutral-0)"
                    opacity="0.88"
                  >
                    穴
                  </text>
                </g>
              )}

              {/* Rotation Gears (2.5D disc + rotation arc) */}
              {(tile.kind === 'GEAR_CW' || tile.kind === 'GEAR_CCW') && (
                <g transform={`translate(${cx}, ${cy})`}>
                  <circle cy="3" r="20" fill="var(--neutral-3)" opacity="0.32" />
                  <circle r="20" fill="var(--neutral-2)" stroke="var(--neutral-3)" strokeWidth="2" strokeDasharray="6 4" />
                  <circle r="11" fill="var(--neutral-0)" />
                  <text x="0" y="5" textAnchor="middle" fontSize="15" fill="var(--neutral-4)">
                    {tile.kind === 'GEAR_CW' ? '↻' : '↺'}
                  </text>
                </g>
              )}

              {/* Repair / Battery pad */}
              {tile.kind === 'REPAIR' && (
                <g transform={`translate(${cx}, ${cy})`}>
                  <rect x="-20" y="-20" width="40" height="40" rx="10" fill="var(--neutral-2)" />
                  <rect x="-16" y="-16" width="32" height="32" rx="8" fill="var(--neutral-0)" stroke="var(--mark-green)" strokeWidth="2" />
                  <path d="M-2 -10 H2 V-2 H10 V2 H2 V10 H-2 V2 H-10 V-2 H-2 Z" fill="var(--mark-green)" />
                </g>
              )}
            </g>
          );
        })
      )}

      {/* Start dock markers */}
      {course.startDocks.map((dock, idx) => {
        const { cx, cy } = cellCenter(dock.x, dock.y);
        return (
          <g key={`dock-${idx}`} transform={`translate(${cx}, ${cy})`}>
            <circle r="17" fill="none" stroke="var(--neutral-3)" strokeWidth="1.5" strokeDasharray="4 4" opacity="0.65" />
            <text x="0" y="24" textAnchor="middle" className="num" fontSize="10" fill="var(--neutral-3)">
              D{idx + 1}
            </text>
          </g>
        );
      })}

      {/* Priority Antenna tower (2.5D) */}
      {(() => {
        const { cx, cy } = cellCenter(course.antenna.x, course.antenna.y);
        return (
          <g transform={`translate(${cx}, ${cy})`}>
            <ellipse cx="0" cy="14" rx="18" ry="8" fill="var(--neutral-4)" opacity="0.25" />
            <rect x="-14" y="-8" width="28" height="22" rx="6" fill="var(--neutral-4)" />
            <line x1="0" y1="-8" x2="0" y2="-23" stroke="var(--neutral-4)" strokeWidth="3.5" />
            <circle cx="0" cy="-23" r="6" fill="var(--blue)" stroke="var(--neutral-4)" strokeWidth="1.8" />
            <text x="0" y="7" textAnchor="middle" fontSize="10" fill="var(--neutral-0)">
              優先
            </text>
          </g>
        );
      })()}

      {/* Checkpoint Flags (2.5D raised flagpole + numbered pennant) */}
      {course.flags.map((flag) => {
        const { cx, cy } = cellCenter(flag.x, flag.y);
        return (
          <g key={`flag-${flag.number}`} transform={`translate(${cx}, ${cy})`}>
            <ellipse cx="0" cy="12" rx="17" ry="8" fill="var(--neutral-4)" opacity="0.18" />
            <circle r="21" fill="var(--green)" opacity="0.22" />
            <line x1="-10" y1="16" x2="-10" y2="-20" stroke="var(--neutral-4)" strokeWidth="3.5" strokeLinecap="round" />
            <path
              d="M-10 -20 L18 -10 L-10 0 Z"
              fill="var(--green)"
              stroke="var(--neutral-4)"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <text x="0" y="-6" textAnchor="middle" className="num" fontSize="13" fill="var(--green-fg)">
              {flag.number}
            </text>
            <text x="0" y="21" textAnchor="middle" fontSize="10" fill="var(--neutral-4)">
              旗{flag.number}
            </text>
          </g>
        );
      })}

      {/* Walls & Wall laser emitter triangles */}
      {course.tiles.map((row, y) =>
        row.map((tile, x) => {
          const nodes: React.ReactNode[] = [];
          if (tile.walls) {
            tile.walls.forEach((wDir, wi) => {
              nodes.push(renderWallSegment(x, y, wDir, `wall-${x}-${y}-${wi}`));
            });
          }
          if (tile.wallLaser) {
            const { cx, cy } = cellCenter(x, y);
            const rot = dirToRotationDeg(tile.wallLaser);
            nodes.push(
              <g key={`emitter-${x}-${y}`} transform={`translate(${cx}, ${cy}) rotate(${rot})`}>
                <polygon points="0,8 -8,26 8,26" fill="var(--coral)" stroke="var(--neutral-4)" strokeWidth="1.5" />
              </g>
            );
          }
          return nodes;
        })
      )}

      {/* Ghost route preview (for smartphone programming preview) */}
      {ghostSteps.length > 0 && selfRobot && (
        <g aria-label="予測ルート">
          <polyline
            points={[
              cellCenter(selfRobot.x, selfRobot.y),
              ...ghostSteps.map((g) => cellCenter(g.x, g.y)),
            ]
              .map((p) => `${p.cx},${p.cy}`)
              .join(' ')}
            fill="none"
            stroke="var(--blue)"
            strokeWidth="4"
            strokeDasharray="7 5"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.88"
          />
          {ghostSteps.map((g) => {
            const { cx, cy } = cellCenter(g.x, g.y);
            const offsetX = g.registerNumber % 2 === 0 ? 12 : -12;
            const offsetY = g.registerNumber <= 2 ? -12 : 12;
            return (
              <g key={`ghost-${g.registerNumber}`} transform={`translate(${cx + offsetX}, ${cy + offsetY})`}>
                <circle
                  r="10"
                  fill={g.rebooted ? 'var(--coral)' : 'var(--blue)'}
                  stroke="var(--neutral-4)"
                  strokeWidth="1.4"
                />
                <text
                  x="0"
                  y="3.5"
                  textAnchor="middle"
                  className="num"
                  fontSize="11"
                  fill={g.rebooted ? 'var(--coral-fg)' : 'var(--blue-fg)'}
                >
                  {g.rebooted ? '!' : g.registerNumber}
                </text>
              </g>
            );
          })}
        </g>
      )}

      {/* Laser beam overlays during register execution */}
      {laserBeams.map((beam, idx) => {
        const a = cellCenter(beam.fromX, beam.fromY);
        const b = cellCenter(beam.toX, beam.toY);
        return (
          <g key={`beam-${idx}`}>
            <line
              x1={a.cx}
              y1={a.cy}
              x2={b.cx}
              y2={b.cy}
              stroke="var(--coral)"
              strokeWidth="9"
              strokeLinecap="round"
              opacity="0.35"
            />
            <line
              x1={a.cx}
              y1={a.cy}
              x2={b.cx}
              y2={b.cy}
              stroke="var(--coral)"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            {beam.hitSeat !== null && (
              <circle cx={b.cx} cy={b.cy} r="14" fill="var(--yellow)" opacity="0.55" />
            )}
          </g>
        );
      })}

      {/* Robots (rendered on top layer with smooth CSS transitions) */}
      {robots
        .filter((r) => r.occupied)
        .map((r) =>
          renderIsometricRobotToken(
            r,
            highlightSet.has(`${r.x},${r.y}`),
            selfSeatIndex === r.seatIndex
          )
        )}
    </svg>
  );
};
