import type { ClanId, CombatTokenKind, SeatEmblem, SpecialTokenKind, TerritoryMotif } from '../../shared/types';

export function SeatEmblemSvg({ emblem, color, size = 16 }: { emblem: SeatEmblem; color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}>
      {emblem === 'circle' && <circle cx="12" cy="12" r="9" fill={color} stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.35" />}
      {emblem === 'diamond' && <polygon points="12,2 22,12 12,22 2,12" fill={color} stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.35" />}
      {emblem === 'triangle' && <polygon points="12,3 22,20 2,20" fill={color} stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.35" />}
      {emblem === 'hexagon' && <polygon points="12,2 21,7 21,17 12,22 3,17 3,7" fill={color} stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.35" />}
      {emblem === 'star' && <polygon points="12,2 15,9 22,9.5 16.5,14 18.2,21 12,17.2 5.8,21 7.5,14 2,9.5 9,9" fill={color} stroke="currentColor" strokeWidth="1.2" strokeOpacity="0.35" />}
    </svg>
  );
}

/** Isometric 2.5D clan crest symbols (non-interactive world/status badges) */
export function ClanCrestSvg({ clanId, size = 22 }: { clanId: ClanId; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" style={{ flexShrink: 0 }}>
      {/* Soft isometric base shadow */}
      <ellipse cx="14" cy="23.5" rx="9" ry="2.6" fill="currentColor" opacity="0.14" />
      <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {clanId === 'crab' && (
          <>
            <path d="M6 17 Q6 10 14 10 Q22 10 22 17 Z" fill="var(--neutral-2)" fillOpacity="0.35" />
            <path d="M5 12 C3 8 6 5 9 8" />
            <path d="M23 12 C25 8 22 5 19 8" />
            <path d="M9 17 L9 21 M14 17 L14 21 M19 17 L19 21" />
          </>
        )}
        {clanId === 'crane' && (
          <>
            <path d="M14 5 L20 14 L14 20 L8 14 Z" fill="var(--neutral-2)" fillOpacity="0.3" />
            <path d="M5 11 L14 14 L23 11" />
            <path d="M14 5 L14 3 L17 4" />
          </>
        )}
        {clanId === 'dragon' && (
          <>
            <path d="M6 19 C6 13 10 13 12 9 C14 5 20 5 21 9 C22 13 17 15 17 19" fill="var(--neutral-2)" fillOpacity="0.25" />
            <circle cx="17" cy="8.5" r="1" fill="currentColor" />
            <path d="M10 19 L21 19" />
          </>
        )}
        {clanId === 'lion' && (
          <>
            <path d="M14 4 L21 9 L19 18 L14 21 L9 18 L7 9 Z" fill="var(--neutral-2)" fillOpacity="0.32" />
            <path d="M11 11 L12.5 11 M15.5 11 L17 11 M12 15 L14 16.5 L16 15" />
          </>
        )}
        {clanId === 'phoenix' && (
          <>
            <path d="M14 21 C9 18 5 13 6 7 C10 10 12 11 14 5 C16 11 18 10 22 7 C23 13 19 18 14 21 Z" fill="var(--neutral-2)" fillOpacity="0.3" />
            <path d="M14 11 L14 19" />
          </>
        )}
        {clanId === 'scorpion' && (
          <>
            <path d="M8 10 L14 6 L20 10 L19 17 L14 20 L9 17 Z" fill="var(--neutral-2)" fillOpacity="0.3" />
            <path d="M11 12 L13 13 M17 12 L15 13" />
            <path d="M14 17 L14 22" />
          </>
        )}
        {clanId === 'unicorn' && (
          <>
            <path d="M14 4 L12 10 L8 13 L10 19 L18 19 L20 13 L16 10 Z" fill="var(--neutral-2)" fillOpacity="0.3" />
            <path d="M14 4 L14 1" />
          </>
        )}
      </g>
    </svg>
  );
}

/** Concrete silhouette motifs for the 11 territories (no rainbow color overload) */
export function TerritoryMotifSvg({ motif, size = 16 }: { motif: TerritoryMotif; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}>
      <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {motif === 'wall' && <path d="M4 20 V9 H8 V12 H11 V9 H13 V12 H16 V9 H20 V20 Z" />}
        {motif === 'fan' && <path d="M12 19 L4 11 A11 11 0 0 1 20 11 Z M12 19 L9 8 M12 19 L15 8" />}
        {motif === 'mountain' && <path d="M3 19 L9 8 L13 14 L16 10 L21 19 Z" />}
        {motif === 'banner' && <path d="M7 21 V4 H18 L15 8 L18 12 H7" />}
        {motif === 'lantern' && <path d="M12 3 V6 M8 6 H16 L17 14 L15 19 H9 L7 14 Z M9 10 H15" />}
        {motif === 'mask' && <path d="M6 8 Q12 4 18 8 L17 16 Q12 20 7 16 Z M9 11 H11 M13 11 H15" />}
        {motif === 'steed' && <path d="M6 19 L9 12 L13 9 L16 5 L19 8 L17 12 L19 19" />}
        {motif === 'pagoda' && <path d="M4 19 H20 M7 19 V14 H17 V19 M5 14 H19 L16 10 H8 Z M7 10 H17 L12 4 Z" />}
        {motif === 'anchor' && <path d="M12 4 V19 M8 8 H16 M6 14 A6 6 0 0 0 18 14" />}
        {motif === 'oni' && <path d="M7 9 L5 4 L9 7 M17 9 L19 4 L15 7 M7 10 Q12 7 17 10 V17 Q12 21 7 17 Z" />}
        {motif === 'darkflame' && <path d="M12 3 C15 8 19 10 18 16 C17 19 14.5 21 12 21 C9.5 21 7 19 6 16 C5 12 9 10 12 3 Z" />}
      </g>
    </svg>
  );
}

/** Flat control icon for combat token buttons & HUD legends */
export function TokenIconSvg({ kind, size = 18 }: { kind: CombatTokenKind; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}>
      <g fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        {kind === 'army' && <path d="M5 19 L19 5 M14 5 H19 V10 M7 14 L10 17" />}
        {kind === 'navy' && <path d="M4 15 Q12 18 20 15 L18 19 H6 Z M12 15 V5 L18 10 H12" />}
        {kind === 'shinobi' && <path d="M12 3 L14.5 9.5 L21 12 L14.5 14.5 L12 21 L9.5 14.5 L3 12 L9.5 9.5 Z" />}
        {kind === 'blessing' && <path d="M12 3 L14 9 H20 L15 13 L17 19 L12 15.5 L7 19 L9 13 L4 9 H10 Z" />}
        {kind === 'diplomacy' && <path d="M12 4 V19 M5 8 H19 M7 11 H17" />}
        {kind === 'raid' && <path d="M12 3 C14 7 18 9 17 15 C16 18 14 20 12 20 C10 20 8 18 7 15 C6 11 10 9 12 3 Z" />}
        {kind === 'bluff' && <path d="M9.5 9 A2.5 2.5 0 1 1 13.5 11.2 C12.5 12 12 12.6 12 14 M12 17.5 V17.6" />}
      </g>
    </svg>
  );
}

/** Isometric 2.5D special province token badge */
export function SpecialTokenSvg({ kind, size = 18 }: { kind: SpecialTokenKind; size?: number }) {
  const fillBg =
    kind === 'scorched'
      ? 'var(--coral)'
      : kind === 'peace'
        ? 'var(--green)'
        : kind === 'shrine'
          ? 'var(--blue)'
          : kind === 'battlefield'
            ? 'var(--neutral-4)'
            : kind === 'harbor'
              ? 'var(--blue)'
              : 'var(--yellow)';
  const fg =
    kind === 'scorched'
      ? 'var(--coral-fg)'
      : kind === 'peace'
        ? 'var(--green-fg)'
        : kind === 'shrine' || kind === 'harbor'
          ? 'var(--blue-fg)'
          : kind === 'battlefield'
            ? 'var(--neutral-0)'
            : 'var(--yellow-fg)';
  const label =
    kind === 'scorched'
      ? '焦'
      : kind === 'peace'
        ? '和'
        : kind === 'shrine'
          ? '聖'
          : kind === 'battlefield'
            ? '戦'
            : kind === 'harbor'
              ? '港'
              : kind === 'honor2'
                ? '+2'
                : kind === 'honor3'
                  ? '+3'
                  : kind === 'def1_hon1'
                    ? '防1'
                    : '防2';

  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="13.5" r="9.5" fill="rgba(0,0,0,0.22)" />
      <circle cx="12" cy="11" r="9.5" fill={fillBg} stroke="rgba(255,255,255,0.5)" strokeWidth="1" />
      <text x="12" y="14.5" textAnchor="middle" fontSize="9.5" fontWeight="500" fill={fg}>
        {label}
      </text>
    </svg>
  );
}

/** 2.5D Isometric blossom used on map provinces to indicate Honor flowers */
export function HonorBlossomSvg({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="11" r="7" fill="rgba(0,0,0,0.16)" />
      <g transform="translate(10,9.5)">
        {[0, 72, 144, 216, 288].map((deg) => (
          <ellipse key={deg} cx="0" cy="-4.2" rx="2.4" ry="3.4" fill="var(--yellow)" transform={`rotate(${deg})`} />
        ))}
        <circle cx="0" cy="0" r="2.2" fill="var(--yellow-fg)" />
      </g>
    </svg>
  );
}

/** 2.5D Isometric castle icon for Clan Capitals / printed defense */
export function Castle25DSvg({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <polygon points="12,19 21,15 21,17 12,21 3,17 3,15" fill="var(--neutral-4)" opacity="0.28" />
      <polygon points="6,14 12,17 18,14 18,9 12,12 6,9" fill="var(--neutral-1)" stroke="var(--neutral-4)" strokeWidth="1.2" />
      <polygon points="4,10 12,4 20,10 12,13" fill="var(--neutral-4)" />
    </svg>
  );
}
