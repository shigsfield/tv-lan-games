import React from 'react';
import { CHAINS, SEAT_DEFS, type ChainId, type DistrictId } from '../../shared/constants';

export const SeatEmblem: React.FC<{ seatIndex: number; size?: number; title?: string }> = ({
  seatIndex,
  size = 18,
  title,
}) => {
  const def = SEAT_DEFS[seatIndex] ?? SEAT_DEFS[0]!;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role="img"
      aria-label={title ?? def.name}
      style={{ flexShrink: 0, display: 'inline-block', verticalAlign: 'middle' }}
    >
      {seatIndex === 0 && <circle cx="12" cy="12" r="9" fill={def.colorToken} stroke="var(--neutral-4)" strokeWidth="1.5" />}
      {seatIndex === 1 && <polygon points="12,3 22,20 2,20" fill={def.colorToken} stroke="var(--neutral-4)" strokeWidth="1.5" strokeLinejoin="round" />}
      {seatIndex === 2 && <rect x="4" y="4" width="16" height="16" rx="3" fill={def.colorToken} stroke="var(--neutral-4)" strokeWidth="1.5" />}
      {seatIndex === 3 && <polygon points="12,2 22,12 12,22 2,12" fill={def.colorToken} stroke="var(--neutral-4)" strokeWidth="1.5" strokeLinejoin="round" />}
      {seatIndex === 4 && (
        <polygon
          points="12,2 15,8.8 22,9.5 16.8,14.2 18.4,21 12,17.3 5.6,21 7.2,14.2 2,9.5 9,8.8"
          fill={def.colorToken}
          stroke="var(--neutral-4)"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      )}
      {seatIndex === 5 && (
        <polygon
          points="12,2 21.5,9 18,20 6,20 2.5,9"
          fill={def.colorToken}
          stroke="var(--neutral-4)"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
};

export const DistrictIcon: React.FC<{ id: DistrictId; size?: number }> = ({ id, size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
    {id === 'minato' && (
      <>
        <circle cx="12" cy="5" r="2" />
        <line x1="12" y1="7" x2="12" y2="20" />
        <path d="M5 13c0 4 3 7 7 7s7-3 7-7" />
        <line x1="8" y1="10" x2="16" y2="10" />
      </>
    )}
    {id === 'machi' && (
      <>
        <rect x="7" y="9" width="10" height="12" rx="1.5" />
        <path d="M9 9V5l3-2 3 2v4" />
        <circle cx="12" cy="14" r="2" />
      </>
    )}
    {id === 'yama' && (
      <>
        <polygon points="3,19 10,6 15,14 18,10 21,19" />
      </>
    )}
    {id === 'umi' && (
      <>
        <path d="M3 10c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
        <path d="M3 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
      </>
    )}
    {id === 'odori' && (
      <>
        <path d="M3 17h18" />
        <path d="M5 17v-3a7 7 0 0 1 14 0v3" />
        <line x1="12" y1="7" x2="12" y2="17" />
      </>
    )}
    {id === 'mori' && (
      <>
        <polygon points="12,3 6,13 18,13" />
        <polygon points="12,8 5,18 19,18" />
        <line x1="12" y1="18" x2="12" y2="21" />
      </>
    )}
  </svg>
);

/**
 * Isometric (2.5D) hotel motif crests for non-interactive board/world identity.
 * Uses neutral architectural contrast + distinct silhouette + tier stories (strict color budget).
 */
export const ChainIsoIcon: React.FC<{ chainId: ChainId; size?: number; safe?: boolean }> = ({
  chainId,
  size = 28,
  safe = false,
}) => {
  const def = CHAINS[chainId];
  const baseShade =
    def.tier === 1
      ? 'var(--neutral-2)'
      : def.tier === 2
        ? 'color-mix(in srgb, var(--neutral-3) 45%, var(--neutral-1))'
        : 'color-mix(in srgb, var(--neutral-4) 32%, var(--neutral-1))';

  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-label={def.name} style={{ flexShrink: 0, display: 'inline-block' }}>
      {/* Isometric pedestal base */}
      <polygon points="16,29 4,22.5 16,16 28,22.5" fill={baseShade} stroke="var(--neutral-4)" strokeWidth="1.2" strokeLinejoin="round" />
      <polygon points="4,22.5 16,29 16,26 4,19.5" fill="color-mix(in srgb, var(--neutral-4) 22%, var(--neutral-2))" />
      <polygon points="28,22.5 16,29 16,26 28,19.5" fill="color-mix(in srgb, var(--neutral-4) 10%, var(--neutral-1))" />

      {/* Tier 1: 灯台 (Lighthouse) */}
      {chainId === 'todai' && (
        <g stroke="var(--neutral-4)" strokeWidth="1.2" strokeLinejoin="round">
          <polygon points="12.5,21 14,9 18,9 19.5,21 16,23" fill="var(--neutral-0)" />
          <polygon points="16,9 18,9 19.5,21 16,23" fill="var(--neutral-2)" />
          <rect x="13.5" y="6.5" width="5" height="3" fill="var(--yellow)" />
          <polygon points="16,3.5 12.5,7 19.5,7" fill="var(--neutral-4)" />
        </g>
      )}
      {/* Tier 1: 風車 (Windmill) */}
      {chainId === 'fusha' && (
        <g stroke="var(--neutral-4)" strokeWidth="1.2" strokeLinejoin="round">
          <polygon points="12,21.5 14,11 18,11 20,21.5 16,23.5" fill="var(--neutral-0)" />
          <line x1="9" y1="6.5" x2="23" y2="16.5" strokeWidth="2.2" />
          <line x1="23" y1="6.5" x2="9" y2="16.5" strokeWidth="2.2" />
          <circle cx="16" cy="11.5" r="2" fill="var(--neutral-0)" />
        </g>
      )}
      {/* Tier 2: 帆船 (Sailing Ship) */}
      {chainId === 'hansen' && (
        <g stroke="var(--neutral-4)" strokeWidth="1.2" strokeLinejoin="round">
          <polygon points="8,19 24,19 21,23.5 11,23.5" fill="var(--neutral-4)" />
          <line x1="16" y1="19" x2="16" y2="5.5" strokeWidth="1.5" />
          <polygon points="16,6 24,16 16,16" fill="var(--neutral-0)" />
          <polygon points="15,8 9.5,16 15,16" fill="var(--neutral-2)" />
        </g>
      )}
      {/* Tier 2: 温泉 (Onsen Pavilion) */}
      {chainId === 'onsen' && (
        <g stroke="var(--neutral-4)" strokeWidth="1.2" strokeLinejoin="round">
          <polygon points="10,16 16,19.5 22,16 22,22 16,25 10,22" fill="var(--neutral-0)" />
          <polygon points="16,10 8,16 16,19.5 24,16" fill="var(--neutral-3)" />
          <path d="M13 8c0-2 1.5-2 1.5-4M17 8c0-2 1.5-2 1.5-4" fill="none" stroke="var(--neutral-4)" strokeWidth="1.4" strokeLinecap="round" />
        </g>
      )}
      {/* Tier 2: 森林 (Forest Lodge) */}
      {chainId === 'shinrin' && (
        <g stroke="var(--neutral-4)" strokeWidth="1.2" strokeLinejoin="round">
          <polygon points="16,6 8,15 24,15" fill="var(--neutral-3)" />
          <polygon points="16,11 9,20 23,20" fill="var(--neutral-0)" />
          <rect x="14" y="20" width="4" height="3.5" fill="var(--neutral-4)" />
        </g>
      )}
      {/* Tier 3: 王冠 (Crown Tower) */}
      {chainId === 'okan' && (
        <g stroke="var(--neutral-4)" strokeWidth="1.2" strokeLinejoin="round">
          <polygon points="9,11 16,15 23,11 23,22 16,25.5 9,22" fill="var(--neutral-0)" />
          <polygon points="16,15 23,11 23,22 16,25.5" fill="var(--neutral-2)" />
          <polygon points="9.5,11 11,5 14,9 16,4 18,9 21,5 22.5,11" fill="var(--yellow)" />
        </g>
      )}
      {/* Tier 3: 天文 (Observatory Dome) */}
      {chainId === 'tenmon' && (
        <g stroke="var(--neutral-4)" strokeWidth="1.2" strokeLinejoin="round">
          <polygon points="9.5,15 16,18.5 22.5,15 22.5,22 16,25.5 9.5,22" fill="var(--neutral-0)" />
          <path d="M9.5,15 A6.5,7.5 0 0 1 22.5,15 Z" fill="var(--neutral-2)" />
          <line x1="16" y1="8.5" x2="21.5" y2="5" strokeWidth="2" strokeLinecap="round" />
        </g>
      )}

      {safe && (
        <g transform="translate(21, 1)">
          <path d="M5,0 L10,2 V5.5 C10,8.2 7.8,10.2 5,11 C2.2,10.2 0,8.2 0,5.5 V2 Z" fill="var(--green)" stroke="var(--neutral-4)" strokeWidth="1" />
        </g>
      )}
    </svg>
  );
};
