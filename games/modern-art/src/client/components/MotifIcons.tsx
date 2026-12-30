import React from 'react';
import { AUCTION_TYPES, SEAT_DEFS } from '../../shared/constants';
import type { ArtistId, AuctionType } from '../../shared/types';

export const SeatEmblem: React.FC<{ seatIndex: number; size?: number }> = ({ seatIndex, size = 18 }) => {
  const def = SEAT_DEFS[seatIndex] ?? SEAT_DEFS[0]!;
  const color = def.colorToken;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-label={`${def.shapeName}の席`}
      style={{ flexShrink: 0, verticalAlign: 'middle' }}
    >
      {def.shape === 'circle' && (
        <circle cx="12" cy="12" r="9" fill={color} stroke="var(--neutral-4)" strokeWidth="1.5" />
      )}
      {def.shape === 'diamond' && (
        <polygon points="12,2.5 21.5,12 12,21.5 2.5,12" fill={color} stroke="var(--neutral-4)" strokeWidth="1.5" strokeLinejoin="round" />
      )}
      {def.shape === 'triangle' && (
        <polygon points="12,3 21.5,20 2.5,20" fill={color} stroke="var(--neutral-4)" strokeWidth="1.5" strokeLinejoin="round" />
      )}
      {def.shape === 'hex' && (
        <polygon points="12,2.5 20.5,7.2 20.5,16.8 12,21.5 3.5,16.8 3.5,7.2" fill={color} stroke="var(--neutral-4)" strokeWidth="1.5" strokeLinejoin="round" />
      )}
      {def.shape === 'star' && (
        <polygon
          points="12,2.2 14.9,8.3 21.6,9.2 16.7,13.9 17.9,20.5 12,17.3 6.1,20.5 7.3,13.9 2.4,9.2 9.1,8.3"
          fill={color}
          stroke="var(--neutral-4)"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
};

/**
 * Isometric (2.5D) sculptural artist motifs rendered strictly in neutral gallery tones
 * so color remains reserved for player identity and semantic interactive controls.
 */
export const ArtistMotifSvg: React.FC<{ artistId: ArtistId; size?: number }> = ({ artistId, size = 34 }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      aria-hidden="true"
      style={{ flexShrink: 0, verticalAlign: 'middle' }}
    >
      {/* Subtle isometric plinth */}
      <polygon points="24,42 8,34 24,26 40,34" fill="var(--neutral-2)" />
      <polygon points="8,34 24,42 24,46 8,38" fill="var(--neutral-3)" opacity="0.45" />
      <polygon points="40,34 24,42 24,46 40,38" fill="var(--neutral-4)" opacity="0.28" />

      {artistId === 'tsukikage' && (
        <g>
          {/* Moon Spire */}
          <polygon points="24,10 17,33 24,36" fill="var(--neutral-3)" />
          <polygon points="24,10 31,33 24,36" fill="var(--neutral-4)" />
          <circle cx="31" cy="14" r="6" fill="var(--neutral-4)" />
          <circle cx="33.5" cy="12.5" r="5" fill="var(--neutral-1)" />
        </g>
      )}
      {artistId === 'sunahara' && (
        <g>
          {/* Hourglass */}
          <polygon points="15,11 33,11 24,24" fill="var(--neutral-4)" />
          <polygon points="24,11 33,11 24,24" fill="var(--neutral-3)" />
          <polygon points="24,24 15,35 33,35" fill="var(--neutral-3)" />
          <polygon points="24,24 24,35 33,35" fill="var(--neutral-4)" />
          <line x1="13" y1="11" x2="35" y2="11" stroke="var(--neutral-4)" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="13" y1="35" x2="35" y2="35" stroke="var(--neutral-4)" strokeWidth="2.5" strokeLinecap="round" />
        </g>
      )}
      {artistId === 'kazami' && (
        <g>
          {/* Geometric Sailboat */}
          <polygon points="12,29 36,29 31,35 17,35" fill="var(--neutral-4)" />
          <polygon points="23,9 23,27 12,27" fill="var(--neutral-3)" />
          <polygon points="25,13 25,27 34,27" fill="var(--neutral-4)" />
          <line x1="24" y1="8" x2="24" y2="30" stroke="var(--neutral-4)" strokeWidth="2" strokeLinecap="round" />
        </g>
      )}
      {artistId === 'morino' && (
        <g>
          {/* Sculptural Tree */}
          <rect x="21.5" y="25" width="5" height="11" rx="1" fill="var(--neutral-4)" />
          <polygon points="24,7 13,20 24,24" fill="var(--neutral-3)" />
          <polygon points="24,7 35,20 24,24" fill="var(--neutral-4)" />
          <polygon points="24,14 14,27 24,30" fill="var(--neutral-3)" opacity="0.88" />
          <polygon points="24,14 34,27 24,30" fill="var(--neutral-4)" opacity="0.9" />
        </g>
      )}
      {artistId === 'hoshino' && (
        <g>
          {/* Armillary Sphere */}
          <circle cx="24" cy="21" r="8" fill="var(--neutral-3)" />
          <path d="M24,13 A8,8 0 0,1 32,21 A8,8 0 0,1 24,29 Z" fill="var(--neutral-4)" />
          <ellipse
            cx="24"
            cy="21"
            rx="15"
            ry="5.5"
            transform="rotate(-24 24 21)"
            fill="none"
            stroke="var(--neutral-4)"
            strokeWidth="2.4"
          />
          <rect x="22.5" y="29" width="3" height="6" fill="var(--neutral-4)" />
        </g>
      )}
    </svg>
  );
};

export const AuctionTypeBadge: React.FC<{ type: AuctionType; compact?: boolean }> = ({ type, compact = false }) => {
  const def = AUCTION_TYPES[type];
  return (
    <span className="auction-tag" title={def.summary}>
      <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true" style={{ flexShrink: 0 }}>
        {type === 'OPEN' && (
          <path d="M2 12 L10 4 M8 2 L14 8 M5 14 L11 14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" fill="none" />
        )}
        {type === 'ONCE_AROUND' && (
          <path d="M13 8 A5 5 0 1 1 8 3 M8 1 L10.5 3.3 L8 5.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        )}
        {type === 'SEALED' && (
          <>
            <rect x="2" y="4" width="12" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.5" fill="none" />
            <path d="M2.5 5 L8 9 L13.5 5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </>
        )}
        {type === 'FIXED_PRICE' && (
          <>
            <path d="M3 3 H9 L13 8 L9 13 H3 Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" fill="none" />
            <circle cx="6.2" cy="8" r="1.2" fill="currentColor" />
          </>
        )}
        {type === 'DOUBLE' && (
          <>
            <rect x="2" y="3" width="7" height="8.5" rx="1" stroke="currentColor" strokeWidth="1.5" fill="none" />
            <rect x="7" y="4.5" width="7" height="8.5" rx="1" stroke="currentColor" strokeWidth="1.5" fill="var(--neutral-1)" />
          </>
        )}
      </svg>
      <span>{compact ? def.shortLabel : def.label}</span>
    </span>
  );
};
