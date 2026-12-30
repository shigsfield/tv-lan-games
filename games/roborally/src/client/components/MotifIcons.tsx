import React from 'react';
import { ROBOT_METAS } from '../../shared/constants';
import type { ActionLogEntry, Direction } from '../../shared/types';

export function playerColorVar(seatIndex: number): string {
  return `var(--player-${seatIndex % 6})`;
}

export function dirToRotationDeg(dir: Direction): number {
  switch (dir) {
    case 'N':
      return 0;
    case 'E':
      return 90;
    case 'S':
      return 180;
    case 'W':
      return 270;
  }
}

/**
 * Isometric 2.5D robot silhouette icon for seats, HUD, and board legend.
 * Distinct shapes let players tell every robot apart without relying on color alone.
 */
export const RobotMotifIcon: React.FC<{
  seatIndex: number;
  size?: number;
}> = ({ seatIndex, size = 32 }) => {
  const color = playerColorVar(seatIndex);
  const frameId = ROBOT_METAS[seatIndex]?.frameId ?? 'volt';

  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      {/* Ground drop shadow */}
      <ellipse cx="20" cy="34" rx="12" ry="4" fill="var(--neutral-2)" opacity="0.7" />
      {/* 2.5D lower plinth */}
      <path d="M10 24 L20 19 L30 24 L30 30 L20 35 L10 30 Z" fill="var(--neutral-3)" opacity="0.28" />
      {frameId === 'volt' && (
        <g>
          <path d="M10 15 L20 10 L30 15 L30 26 L20 31 L10 26 Z" fill={color} />
          <path d="M10 15 L20 10 L30 15 L20 20 Z" fill="#fff" opacity="0.28" />
          <path d="M20 20 L30 15 L30 26 L20 31 Z" fill="#000" opacity="0.16" />
          <rect x="14" y="17" width="12" height="4" rx="2" fill="var(--neutral-4)" />
          <line x1="20" y1="6" x2="20" y2="11" stroke="var(--neutral-4)" strokeWidth="2.5" strokeLinecap="round" />
        </g>
      )}
      {frameId === 'spanner' && (
        <g>
          <circle cx="9" cy="21" r="4" fill="var(--neutral-4)" opacity="0.7" />
          <circle cx="31" cy="21" r="4" fill="var(--neutral-4)" opacity="0.7" />
          <rect x="12" y="11" width="16" height="18" rx="6" fill={color} />
          <rect x="14" y="14" width="12" height="4" rx="2" fill="var(--neutral-4)" />
          <rect x="16" y="21" width="8" height="3" rx="1.5" fill="#fff" opacity="0.6" />
        </g>
      )}
      {frameId === 'gear' && (
        <g>
          <ellipse cx="20" cy="25" rx="11" ry="6" fill="#000" opacity="0.18" />
          <ellipse cx="20" cy="20" rx="11" ry="7" fill={color} />
          <ellipse cx="20" cy="14" rx="8" ry="5" fill={color} />
          <ellipse cx="20" cy="14" rx="8" ry="5" fill="#fff" opacity="0.28" />
          <circle cx="20" cy="14" r="3" fill="var(--neutral-4)" />
        </g>
      )}
      {frameId === 'magne' && (
        <g>
          <path
            d="M11 10 L17 10 L17 20 C17 23 23 23 23 20 L23 10 L29 10 L29 22 C29 29 11 29 11 22 Z"
            fill={color}
          />
          <rect x="11" y="9" width="6" height="4" rx="1" fill="var(--neutral-4)" />
          <rect x="23" y="9" width="6" height="4" rx="1" fill="var(--neutral-4)" />
        </g>
      )}
      {frameId === 'turbo' && (
        <g>
          <path d="M5 24 L13 17 L13 28 Z" fill="var(--neutral-4)" opacity="0.65" />
          <path d="M35 24 L27 17 L27 28 Z" fill="var(--neutral-4)" opacity="0.65" />
          <polygon points="20,6 30,27 20,23 10,27" fill={color} />
          <polygon points="20,6 25,20 20,18 15,20" fill="#fff" opacity="0.35" />
        </g>
      )}
      {frameId === 'prism' && (
        <g>
          <polygon points="20,7 32,16 28,29 12,29 8,16" fill={color} />
          <polygon points="20,7 32,16 20,21 8,16" fill="#fff" opacity="0.3" />
          <polygon points="20,21 32,16 28,29 20,29" fill="#000" opacity="0.16" />
          <circle cx="20" cy="18" r="3.5" fill="var(--neutral-4)" />
        </g>
      )}
    </svg>
  );
};

export const LogIconBadge: React.FC<{ icon: ActionLogEntry['icon'] }> = ({ icon }) => {
  const map: Record<ActionLogEntry['icon'], { label: string; color: string }> = {
    move: { label: '↑', color: 'var(--neutral-3)' },
    push: { label: '押', color: 'var(--text-blue)' },
    laser: { label: '⚡', color: 'var(--text-coral)' },
    reboot: { label: '↺', color: 'var(--text-coral)' },
    flag: { label: '旗', color: 'var(--text-green)' },
    repair: { label: '修', color: 'var(--text-green)' },
    conveyor: { label: '»', color: 'var(--neutral-3)' },
    gear: { label: '⟳', color: 'var(--neutral-3)' },
    system: { label: '●', color: 'var(--neutral-3)' },
  };
  const info = map[icon] ?? map.system;
  return (
    <span
      className="num"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 20,
        height: 20,
        borderRadius: 6,
        background: 'var(--neutral-1)',
        color: info.color,
        fontSize: 12,
        marginRight: 6,
        flexShrink: 0,
      }}
    >
      {info.label}
    </span>
  );
};

export const CardSymbol: React.FC<{ kind: string; size?: number }> = ({ kind, size = 24 }) => {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
      {kind === 'MOVE_1' && (
        <path d="M14 5 L21 13 H16 V23 H12 V13 H7 Z" fill="currentColor" />
      )}
      {kind === 'MOVE_2' && (
        <g fill="currentColor">
          <path d="M14 3 L21 10 H16 V13 H12 V10 H7 Z" />
          <path d="M14 13 L21 20 H16 V25 H12 V20 H7 Z" />
        </g>
      )}
      {kind === 'MOVE_3' && (
        <g fill="currentColor">
          <path d="M14 2 L20 7.5 H16 V9 H12 V7.5 H8 Z" />
          <path d="M14 9.5 L20 15 H16 V16.5 H12 V15 H8 Z" />
          <path d="M14 17 L20 22.5 H16 V26 H12 V22.5 H8 Z" />
        </g>
      )}
      {kind === 'BACK_1' && (
        <path d="M14 23 L7 15 H12 V5 H16 V15 H21 Z" fill="currentColor" />
      )}
      {kind === 'TURN_RIGHT' && (
        <path
          d="M11 21 V12 C11 9.5 13 8 15.5 8 H19 V5 L25 10 L19 15 V12 H15.5 V21 Z"
          fill="currentColor"
        />
      )}
      {kind === 'TURN_LEFT' && (
        <path
          d="M17 21 V12 C17 9.5 15 8 12.5 8 H9 V5 L3 10 L9 15 V12 H12.5 V21 Z"
          fill="currentColor"
        />
      )}
      {kind === 'U_TURN' && (
        <path
          d="M9 22 V11 C9 7 12 4.5 15.5 4.5 C19 4.5 22 7 22 11 V15 H25 L20 22 L15 15 H18 V11 C18 9.2 17 8 15.5 8 C14 8 13 9.2 13 11 V22 Z"
          fill="currentColor"
        />
      )}
      {kind === 'CHARGE_REPAIR' && (
        <path
          d="M15.5 3 L7 15 H13.5 L12.5 25 L21 13 H14.5 Z"
          fill="currentColor"
        />
      )}
    </svg>
  );
};
