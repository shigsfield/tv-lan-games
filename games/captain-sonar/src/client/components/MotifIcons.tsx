import type { IslandMotif, SubEmblem } from '../../shared/types';

/**
 * Isometric (2.5D) non-interactive world emblems for the 4 submarines.
 * Differentiated by clear geometric silhouettes as well as player color.
 */
export function SubEmblemSvg({
  emblem,
  color,
  size = 24,
}: {
  emblem: SubEmblem;
  color: string;
  size?: number;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" style={{ flexShrink: 0, display: 'block' }}>
      {/* Soft isometric shadow */}
      <ellipse cx="16" cy="25" rx="11" ry="4" fill="rgba(0,0,0,0.18)" />
      {emblem === 'orca' && (
        <g>
          {/* Diamond / Orca silhouette */}
          <path d="M16 5 L27 16 L16 23 L5 16 Z" fill={color} stroke="var(--neutral-4)" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M16 5 L27 16 L16 14 Z" fill="rgba(255,255,255,0.22)" />
          <path d="M14 11 L16 4 L19 11 Z" fill="var(--neutral-4)" />
          <circle cx="19" cy="15" r="1.5" fill="var(--neutral-0)" />
        </g>
      )}
      {emblem === 'marlin' && (
        <g>
          {/* Sleek torpedo / Marlin hull */}
          <ellipse cx="15" cy="17" rx="10" ry="6" fill={color} stroke="var(--neutral-4)" strokeWidth="1.2" />
          <path d="M23 16 L30 14 L23 18 Z" fill="var(--neutral-4)" />
          <path d="M12 11 L16 6 L18 11 Z" fill={color} stroke="var(--neutral-4)" strokeWidth="1" />
          <ellipse cx="13" cy="15" rx="5" ry="2" fill="rgba(255,255,255,0.25)" />
        </g>
      )}
      {emblem === 'turtle' && (
        <g>
          {/* Rounded hex / armored shell */}
          <polygon
            points="10,9 22,9 27,16 22,23 10,23 5,16"
            fill={color}
            stroke="var(--neutral-4)"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <polygon points="12,12 20,12 22,16 20,20 12,20 10,16" fill="rgba(255,255,255,0.22)" />
          <rect x="13" y="13" width="6" height="5" rx="2" fill="var(--neutral-4)" opacity="0.7" />
        </g>
      )}
      {emblem === 'manta' && (
        <g>
          {/* Wide triangle / Manta wing */}
          <path
            d="M16 6 L28 21 L16 18 L4 21 Z"
            fill={color}
            stroke="var(--neutral-4)"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path d="M16 6 L22 15 L16 14 L10 15 Z" fill="rgba(255,255,255,0.26)" />
          <path d="M16 18 L16 24" stroke="var(--neutral-4)" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
}

/**
 * Isometric (2.5D) submarine token placed ONLY on the owning player's phone map
 * (never on TV).
 */
export function SubMapTokenSvg({
  cx,
  cy,
  color,
  emblem,
  label,
}: {
  cx: number;
  cy: number;
  color: string;
  emblem: SubEmblem;
  label?: string;
}) {
  return (
    <g transform={`translate(${cx}, ${cy})`} pointerEvents="none">
      <ellipse cx="0" cy="11" rx="16" ry="6" fill="rgba(0,0,0,0.24)" />
      {/* Hull side depth */}
      <rect x="-15" y="-2" width="30" height="12" rx="6" fill="rgba(0,0,0,0.22)" />
      {/* Hull top */}
      <rect x="-15" y="-6" width="30" height="12" rx="6" fill={color} stroke="var(--neutral-4)" strokeWidth="1.4" />
      {/* Conning tower */}
      <rect x="-5" y="-13" width="10" height="8" rx="3" fill={color} stroke="var(--neutral-4)" strokeWidth="1.2" />
      {/* Periscope */}
      <path d="M1 -13 L1 -17 L5 -17" fill="none" stroke="var(--neutral-4)" strokeWidth="1.8" strokeLinecap="round" />
      {/* Windows */}
      <circle cx="-8" cy="0" r="1.8" fill="var(--neutral-0)" />
      <circle cx="0" cy="0" r="1.8" fill="var(--neutral-0)" />
      <circle cx="8" cy="0" r="1.8" fill="var(--neutral-0)" />
      {emblem === 'orca' && <path d="M-2 -12 L0 -15 L2 -12" fill="var(--neutral-4)" />}
      {label && (
        <g transform="translate(0, -24)">
          <rect x="-20" y="-9" width="40" height="15" rx="7" fill="var(--neutral-4)" />
          <text x="0" y="2" textAnchor="middle" fontSize="9.5" fill="var(--neutral-0)">
            {label}
          </text>
        </g>
      )}
    </g>
  );
}

/**
 * Isometric (2.5D) island silhouettes honoring the concrete motif + strict color budget
 * (neutral shading + minimal semantic accents).
 */
export function IslandMotifSvg({
  motif,
  cx,
  cy,
}: {
  motif: IslandMotif;
  cx: number;
  cy: number;
}) {
  return (
    <g transform={`translate(${cx}, ${cy})`} pointerEvents="none">
      {/* Isometric rocky base */}
      <ellipse cx="0" cy="12" rx="22" ry="9" fill="rgba(0,0,0,0.16)" />
      <path d="M-21 5 L-13 15 L13 15 L21 5 L12 -3 L-12 -3 Z" fill="var(--neutral-2)" stroke="var(--neutral-3)" strokeWidth="1" strokeLinejoin="round" />
      <path d="M-19 2 L-11 -9 L11 -9 L19 2 L10 9 L-10 9 Z" fill="var(--neutral-0)" stroke="var(--neutral-3)" strokeWidth="0.9" strokeLinejoin="round" />

      {motif === 'lighthouse' && (
        <g>
          <path d="M-5 2 L-3 -17 L3 -17 L5 2 Z" fill="var(--neutral-0)" stroke="var(--neutral-4)" strokeWidth="1.2" />
          <rect x="-3.8" y="-11" width="7.6" height="4" fill="var(--neutral-3)" />
          <circle cx="0" cy="-19" r="3.2" fill="var(--yellow)" stroke="var(--neutral-4)" strokeWidth="0.9" />
          <path d="M-3 -21 L0 -25 L3 -21 Z" fill="var(--neutral-4)" />
        </g>
      )}

      {motif === 'iceberg' && (
        <g>
          <polygon points="-11,4 -4,-15 2,-6 10,-12 13,4" fill="var(--neutral-0)" stroke="var(--neutral-3)" strokeWidth="1.1" strokeLinejoin="round" />
          <polygon points="-4,-15 2,-6 -1,4 -11,4" fill="var(--neutral-1)" />
        </g>
      )}

      {motif === 'wreck' && (
        <g>
          <path d="M-12 3 L-9 -4 L10 -2 L13 3 Z" fill="var(--neutral-3)" stroke="var(--neutral-4)" strokeWidth="1" />
          <path d="M-1 -3 L-1 -16 M-1 -12 L8 -8" stroke="var(--neutral-4)" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      )}

      {motif === 'volcano' && (
        <g>
          <polygon points="-13,5 -5,-13 5,-13 13,5" fill="var(--neutral-3)" stroke="var(--neutral-4)" strokeWidth="1" strokeLinejoin="round" />
          <ellipse cx="0" cy="-13" rx="4.5" ry="1.8" fill="var(--coral)" />
          <path d="M-2 -17 Q-5 -22 -1 -24" fill="none" stroke="var(--neutral-3)" strokeWidth="1.4" strokeLinecap="round" />
        </g>
      )}

      {motif === 'rock' && (
        <g>
          <polygon points="-10,4 -4,-8 5,-6 11,4" fill="var(--neutral-3)" opacity="0.8" stroke="var(--neutral-4)" strokeWidth="0.9" strokeLinejoin="round" />
          <polygon points="-4,-8 5,-6 2,4 -10,4" fill="var(--neutral-2)" />
        </g>
      )}
    </g>
  );
}

/**
 * Isometric (2.5D) Water Column + Blast Splash shown on TV during torpedo strike.
 */
export function WaterColumnSvg({
  cx,
  cy,
  hasHit,
}: {
  cx: number;
  cy: number;
  hasHit: boolean;
}) {
  return (
    <g transform={`translate(${cx}, ${cy})`} pointerEvents="none">
      {/* Expanding shock ring */}
      <ellipse
        className="blast-ring-pulse"
        cx="0"
        cy="4"
        rx="26"
        ry="15"
        fill="none"
        stroke={hasHit ? 'var(--coral)' : 'var(--blue)'}
        strokeWidth="3.2"
      />
      {/* Rising water plume */}
      <g className="water-column-rise">
        <path
          d="M-12 6 Q-18 -18 -7 -34 Q0 -44 7 -34 Q18 -18 12 6 Z"
          fill={hasHit ? 'var(--coral)' : 'var(--blue)'}
          opacity="0.86"
          stroke="var(--neutral-0)"
          strokeWidth="1.4"
        />
        <path
          d="M-5 4 Q-8 -16 0 -29 Q8 -16 5 4 Z"
          fill="var(--neutral-0)"
          opacity="0.72"
        />
        <circle cx="-11" cy="-24" r="3" fill="var(--neutral-0)" opacity="0.85" />
        <circle cx="13" cy="-20" r="2.6" fill="var(--neutral-0)" opacity="0.85" />
        <circle cx="0" cy="-42" r="3.4" fill="var(--neutral-0)" opacity="0.9" />
      </g>
    </g>
  );
}

export function ResourceCrystalSvg({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}>
      <polygon points="12,2 20,9 12,22 4,9" fill="var(--yellow)" stroke="var(--neutral-4)" strokeWidth="1.2" strokeLinejoin="round" />
      <polygon points="12,2 20,9 12,11" fill="rgba(255,255,255,0.35)" />
    </svg>
  );
}

export function MineBuoySvg({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}>
      <circle cx="12" cy="12" r="6.5" fill="var(--neutral-4)" />
      <path d="M12 2 V6 M12 18 V22 M2 12 H6 M18 12 H22 M5 5 L8 8 M16 16 L19 19 M19 5 L16 8 M8 16 L5 19" stroke="var(--coral)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="10" cy="10" r="1.8" fill="var(--coral)" />
    </svg>
  );
}

export function SectorGlyphSvg({ motif, size = 14 }: { motif: 'lighthouse' | 'iceberg' | 'wreck' | 'volcano'; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
      {motif === 'lighthouse' && (
        <g>
          <path d="M7 17 L8 6 H12 L13 17 Z" fill="var(--neutral-4)" />
          <circle cx="10" cy="4" r="2.2" fill="var(--yellow)" />
        </g>
      )}
      {motif === 'iceberg' && (
        <polygon points="2,16 7,4 11,10 15,6 18,16" fill="var(--neutral-3)" stroke="var(--neutral-4)" strokeWidth="1" strokeLinejoin="round" />
      )}
      {motif === 'wreck' && (
        <g>
          <path d="M2 14 L5 9 H15 L18 14 Z" fill="var(--neutral-3)" />
          <path d="M10 9 V3 M10 5 L15 7" stroke="var(--neutral-4)" strokeWidth="1.4" strokeLinecap="round" />
        </g>
      )}
      {motif === 'volcano' && (
        <g>
          <polygon points="2,17 7,6 13,6 18,17" fill="var(--neutral-3)" />
          <ellipse cx="10" cy="6" rx="3" ry="1.2" fill="var(--coral)" />
        </g>
      )}
    </svg>
  );
}
