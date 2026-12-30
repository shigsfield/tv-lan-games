import { useEffect, useRef, useState } from 'react';
import {
  BORDER_MAP,
  BORDERS,
  CLAN_MAP,
  PROVINCE_MAP,
  PROVINCES,
  TERRITORIES,
  TERRITORY_MAP,
  getTokenShortLabel,
} from '../../shared/constants';
import type {
  ClanId,
  ProvinceState,
  PublicPlacedToken,
  SeatId,
} from '../../shared/types';
import {
  Castle25DSvg,
  ClanCrestSvg,
  HonorBlossomSvg,
  SeatEmblemSvg,
  SpecialTokenSvg,
  TerritoryMotifSvg,
} from './MotifIcons';

interface Props {
  provinces: Record<string, ProvinceState>;
  placedTokens: PublicPlacedToken[];
  seatClans?: Record<number, ClanId>;
  territoryCardOwners?: Record<string, SeatId | null>;
  territoryCardAvailability?: Record<string, boolean>;
  highlightProvinceIds?: string[];
  highlightBorderIds?: string[];
  selectedProvinceId?: string | null;
  selectedBorderId?: string | null;
  selectedPlacedTokenId?: string | null;
  viewBox?: string;
  interactive?: boolean;
  showTerritoryLabels?: boolean;
  showProvinceNames?: boolean;
  onProvinceClick?: (provinceId: string) => void;
  onBorderClick?: (borderId: string, provinceA: string, provinceB?: string) => void;
  onTokenClick?: (placedTokenId: string) => void;
}

export function RokuganMapSvg({
  provinces,
  placedTokens,
  seatClans,
  territoryCardOwners,
  highlightProvinceIds = [],
  highlightBorderIds = [],
  selectedProvinceId,
  selectedBorderId,
  selectedPlacedTokenId,
  viewBox = '0 0 1000 660',
  interactive = false,
  showTerritoryLabels = true,
  showProvinceNames = true,
  onProvinceClick,
  onBorderClick,
  onTokenClick,
}: Props) {
  const [hoverInfo, setHoverInfo] = useState<{ provinceId: string; x: number; y: number } | null>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    };
  }, []);

  const scheduleHover = (provinceId: string, x: number, y: number) => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = setTimeout(() => {
      setHoverInfo({ provinceId, x, y });
    }, 200); // DESIGN.md v0.7 ~200ms hover dwell progressive disclosure
  };

  const clearHover = () => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    setHoverInfo(null);
  };

  const hlProvSet = new Set(highlightProvinceIds);
  const hlBorderSet = new Set(highlightBorderIds);

  // Group province-center tokens by provinceId
  const tokensByProvince = new Map<string, PublicPlacedToken[]>();
  const tokenByBorder = new Map<string, PublicPlacedToken>();
  for (const pt of placedTokens) {
    if (pt.placement === 'province') {
      const list = tokensByProvince.get(pt.targetId) ?? [];
      list.push(pt);
      tokensByProvince.set(pt.targetId, list);
    } else {
      tokenByBorder.set(pt.targetId, pt);
    }
  }

  const hoverDef = hoverInfo ? PROVINCE_MAP[hoverInfo.provinceId] : null;
  const hoverState = hoverInfo ? provinces[hoverInfo.provinceId] : null;

  return (
    <svg
      viewBox={viewBox}
      style={{ width: '100%', height: '100%', display: 'block', userSelect: 'none' }}
      role="img"
      aria-label="ロクガン勢力図"
    >
      <defs>
        <pattern id="seaWaves" width="44" height="22" patternUnits="userSpaceOnUse">
          <path
            d="M0,12 Q11,6 22,12 T44,12"
            fill="none"
            stroke="var(--neutral-2)"
            strokeWidth="1"
            strokeOpacity="0.48"
          />
        </pattern>
        <pattern id="shadowHatch" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="12" stroke="var(--neutral-4)" strokeWidth="1.4" strokeOpacity="0.14" />
        </pattern>
        <filter id="tokShadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="2" stdDeviation="1.6" floodColor="#000" floodOpacity="0.28" />
        </filter>
      </defs>

      {/* Calm sea canvas (strict color budget: neutral tint + gentle wave lines) */}
      <rect x="0" y="0" width="1000" height="660" fill="var(--neutral-1)" />
      <rect x="0" y="0" width="1000" height="660" fill="url(#seaWaves)" />

      {/* Subtle sea compass lines */}
      <g opacity="0.26" stroke="var(--neutral-3)" strokeWidth="1">
        <line x1="812" y1="120" x2="812" y2="540" strokeDasharray="4 6" />
        <text x="888" y="476" textAnchor="middle" fontSize="13" fill="var(--neutral-3)" stroke="none">
          翡翠の海
        </text>
      </g>

      {/* Provinces */}
      {PROVINCES.map((p) => {
        const ps = provinces[p.id];
        const terr = TERRITORY_MAP[p.territoryId]!;
        const owner = ps?.ownerSeat ?? null;
        const isSelected = selectedProvinceId === p.id;
        const isHl = hlProvSet.has(p.id);
        const isScorched = ps?.specialToken === 'scorched';
        const isPeace = ps?.specialToken === 'peace';

        const fillBase = isScorched
          ? 'color-mix(in srgb, var(--neutral-3) 36%, var(--neutral-0))'
          : owner !== null
            ? `color-mix(in srgb, var(--player-${owner}) 32%, var(--neutral-0))`
            : terr.isShadowlands
              ? 'color-mix(in srgb, var(--neutral-3) 22%, var(--neutral-0))'
              : 'var(--neutral-0)';

        const strokeColor = isSelected
          ? 'var(--blue)'
          : isHl
            ? 'var(--yellow)'
            : isPeace
              ? 'var(--green)'
              : 'var(--neutral-2)';

        const strokeW = isSelected ? 4 : isHl ? 3.5 : 1.9;
        const hasHarbor = ps?.specialToken === 'harbor';
        const ownerClan = owner !== null && seatClans ? seatClans[owner] : undefined;

        return (
          <g
            key={p.id}
            style={{ cursor: interactive ? 'pointer' : 'default' }}
            onClick={() => onProvinceClick?.(p.id)}
            onMouseEnter={() => scheduleHover(p.id, p.cx, p.cy)}
            onMouseLeave={clearHover}
          >
            <path
              d={p.path}
              fill={fillBase}
              stroke={strokeColor}
              strokeWidth={strokeW}
              strokeLinejoin="round"
              className={isHl ? 'last-move-pulse' : undefined}
            />
            {terr.isShadowlands && !isScorched && (
              <path d={p.path} fill="url(#shadowHatch)" pointerEvents="none" />
            )}

            {/* Printed capital castle (2.5D isometric) */}
            {(p.capitalClan || p.printedDefense > 0) && (
              <g transform={`translate(${p.cx - 38}, ${p.cy - 28})`} pointerEvents="none">
                <Castle25DSvg size={16} />
                <text x="17" y="13" fontSize="9.5" fill="var(--neutral-4)" className="num">
                  +{p.printedDefense}
                </text>
              </g>
            )}

            {/* Province name */}
            {showProvinceNames && (
              <text
                x={p.cx}
                y={p.cy + 14}
                textAnchor="middle"
                fontSize="10.5"
                fill="var(--neutral-4)"
                pointerEvents="none"
                style={{ paintOrder: 'stroke', stroke: 'var(--neutral-0)', strokeWidth: 3 }}
              >
                {p.name}
              </text>
            )}

            {/* Owner crest + faceup defense count */}
            {owner !== null && (
              <g transform={`translate(${p.cx - 9}, ${p.cy - 20})`} pointerEvents="none">
                <SeatEmblemSvg
                  emblem={(['circle', 'diamond', 'triangle', 'hexagon', 'star'] as const)[owner]!}
                  color={`var(--player-${owner})`}
                  size={18}
                />
                {ps && ps.faceupTokens > 0 && (
                  <g transform="translate(18, -2)">
                    <rect x="0" y="0" width="22" height="14" rx="7" fill={`var(--player-${owner})`} stroke="var(--neutral-0)" strokeWidth="1" />
                    <text x="11" y="10.5" textAnchor="middle" fontSize="9.5" fill={`var(--player-${owner}-fg)`} className="num">
                      +{ownerClan === 'crab' ? ps.faceupTokens * 2 : ps.faceupTokens}
                    </text>
                  </g>
                )}
              </g>
            )}

            {/* Flowers (honor) */}
            {p.flowers > 0 && (
              <g transform={`translate(${p.cx - (p.flowers * 12) / 2}, ${p.cy + 19})`} pointerEvents="none">
                {Array.from({ length: p.flowers }).map((_, idx) => (
                  <g key={idx} transform={`translate(${idx * 12}, 0)`}>
                    <HonorBlossomSvg size={12} />
                  </g>
                ))}
              </g>
            )}

            {/* Special token badge (scorched/peace/shrine/harbor/battlefield/honor/def) */}
            {ps?.specialToken && (
              <g transform={`translate(${p.cx + 16}, ${p.cy - 27})`} pointerEvents="none">
                <SpecialTokenSvg kind={ps.specialToken} size={20} />
              </g>
            )}

            {/* Coastal wave dot marker if harbor added */}
            {hasHarbor && (
              <circle cx={p.cx - 26} cy={p.cy + 24} r="4" fill="var(--blue)" pointerEvents="none" />
            )}

            {/* Clan capital crest tiny label */}
            {p.capitalClan && (
              <g transform={`translate(${p.cx - 32}, ${p.cy + 18})`} opacity="0.55" pointerEvents="none">
                <ClanCrestSvg clanId={p.capitalClan} size={13} />
              </g>
            )}
          </g>
        );
      })}

      {/* Territory motif labels */}
      {showTerritoryLabels &&
        TERRITORIES.map((t) => {
          const owner = territoryCardOwners?.[t.id];
          return (
            <g key={t.id} transform={`translate(${t.labelX}, ${t.labelY})`} pointerEvents="none" opacity="0.9">
              <rect
                x="-46"
                y="-11"
                width="92"
                height="20"
                rx="10"
                fill={owner !== null && owner !== undefined ? `color-mix(in srgb, var(--player-${owner}) 45%, var(--neutral-0))` : 'var(--neutral-0)'}
                fillOpacity="0.82"
                stroke="var(--neutral-2)"
                strokeWidth="0.9"
              />
              <g transform="translate(-40, -8)">
                <TerritoryMotifSvg motif={t.motif} size={14} />
              </g>
              <text x="5" y="2.5" textAnchor="middle" fontSize="9.2" fill="var(--neutral-4)">
                {t.name}
              </text>
            </g>
          );
        })}

      {/* Land & Coastal Border interactive nodes */}
      {BORDERS.map((b) => {
        const placed = tokenByBorder.get(b.id);
        const isSelected = selectedBorderId === b.id;
        const isHl = hlBorderSet.has(b.id);
        const isBlocked =
          provinces[b.provinceA]?.specialToken === 'scorched' ||
          provinces[b.provinceA]?.specialToken === 'peace' ||
          (b.provinceB &&
            (provinces[b.provinceB]?.specialToken === 'scorched' ||
              provinces[b.provinceB]?.specialToken === 'peace'));

        if (!interactive && !placed && !isHl && !isSelected) return null;

        return (
          <g
            key={b.id}
            transform={`translate(${b.x}, ${b.y})`}
            style={{ cursor: interactive ? 'pointer' : 'default' }}
            onClick={(e) => {
              e.stopPropagation();
              if (placed && onTokenClick) {
                onTokenClick(placed.id);
              } else {
                onBorderClick?.(b.id, b.provinceA, b.provinceB);
              }
            }}
          >
            {placed ? (
              <TokenChip25D
                token={placed}
                selected={selectedPlacedTokenId === placed.id}
                attackArrowTarget={
                  placed.attackTargetProvinceId ? PROVINCE_MAP[placed.attackTargetProvinceId] : undefined
                }
                origin={{ x: b.x, y: b.y }}
              />
            ) : (
              <>
                <circle
                  r={isSelected ? 10 : interactive ? 7.5 : 6}
                  fill={
                    isSelected
                      ? 'var(--blue)'
                      : isHl
                        ? 'var(--yellow)'
                        : b.kind === 'coastal'
                          ? 'color-mix(in srgb, var(--blue) 28%, var(--neutral-0))'
                          : 'var(--neutral-0)'
                  }
                  stroke={
                    isSelected
                      ? 'var(--blue-fg)'
                      : isBlocked
                        ? 'var(--neutral-3)'
                        : b.kind === 'coastal'
                          ? 'var(--blue)'
                          : 'var(--neutral-3)'
                  }
                  strokeWidth={isSelected ? 2.2 : 1.2}
                  strokeDasharray={b.kind === 'coastal' ? '2 2' : undefined}
                  opacity={isBlocked ? 0.25 : 0.88}
                />
                {b.kind === 'coastal' && !isBlocked && (
                  <text y="3" textAnchor="middle" fontSize="8" fill="var(--neutral-4)" pointerEvents="none">
                    海
                  </text>
                )}
              </>
            )}
          </g>
        );
      })}

      {/* Province center placed tokens */}
      {PROVINCES.map((p) => {
        const list = tokensByProvince.get(p.id);
        if (!list || list.length === 0) return null;
        return (
          <g key={`pt_${p.id}`}>
            {list.map((pt, idx) => {
              const offsetX = (idx - (list.length - 1) / 2) * 28;
              const offsetY = 4;
              return (
                <g
                  key={pt.id}
                  transform={`translate(${p.cx + offsetX}, ${p.cy + offsetY})`}
                  style={{ cursor: onTokenClick ? 'pointer' : 'default' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onTokenClick?.(pt.id);
                  }}
                >
                  <TokenChip25D token={pt} selected={selectedPlacedTokenId === pt.id} origin={{ x: p.cx + offsetX, y: p.cy + offsetY }} />
                </g>
              );
            })}
          </g>
        );
      })}

      {/* Progressive disclosure tooltip after ~200ms hover */}
      {hoverDef && hoverState && (
        <g transform={`translate(${Math.min(780, Math.max(20, hoverInfo!.x - 95))}, ${Math.max(16, hoverInfo!.y - 84)})`} pointerEvents="none">
          <rect x="0" y="0" width="190" height="52" rx="12" fill="var(--neutral-4)" opacity="0.94" />
          <text x="12" y="20" fontSize="12" fill="var(--neutral-0)">
            {hoverDef.name}（{TERRITORY_MAP[hoverDef.territoryId]?.name}）
          </text>
          <text x="12" y="38" fontSize="10.5" fill="var(--neutral-2)">
            花 {hoverDef.flowers} / 固有防 +{hoverDef.printedDefense} / 表向き {hoverState.faceupTokens}
            {hoverDef.isCoastal || hoverState.specialToken === 'harbor' ? ' / 沿岸' : ' / 内陸'}
          </text>
        </g>
      )}
    </svg>
  );
}

function TokenChip25D({
  token,
  selected,
  attackArrowTarget,
  origin,
}: {
  token: PublicPlacedToken;
  selected: boolean;
  attackArrowTarget?: { cx: number; cy: number };
  origin: { x: number; y: number };
}) {
  const color = `var(--player-${token.ownerSeat})`;
  const fg = `var(--player-${token.ownerSeat}-fg)`;
  const showFace = Boolean(token.token);
  const label = token.token ? getTokenShortLabel(token.token) : '伏';

  let arrowAngle = 0;
  if (attackArrowTarget) {
    arrowAngle = (Math.atan2(attackArrowTarget.cy - origin.y, attackArrowTarget.cx - origin.x) * 180) / Math.PI;
  }

  return (
    <g filter="url(#tokShadow)">
      {attackArrowTarget && (
        <g transform={`rotate(${arrowAngle})`}>
          <polygon points="15,-4.5 23,0 15,4.5" fill={color} stroke="var(--neutral-0)" strokeWidth="0.8" />
        </g>
      )}
      {/* 2.5D thickness base */}
      <rect x="-14" y="-9" width="28" height="22" rx="8" fill="rgba(0,0,0,0.3)" />
      {/* Token body */}
      <rect
        x="-14"
        y="-12"
        width="28"
        height="22"
        rx="8"
        fill={showFace ? color : `color-mix(in srgb, ${color} 68%, var(--neutral-4))`}
        stroke={selected ? 'var(--yellow)' : token.scouted ? 'var(--purple)' : 'var(--neutral-0)'}
        strokeWidth={selected ? 2.6 : 1.6}
      />
      <text
        x="0"
        y="3"
        textAnchor="middle"
        fontSize={showFace ? '8.5' : '10'}
        fill={showFace ? fg : 'var(--neutral-0)'}
        className={showFace ? 'num' : undefined}
      >
        {label}
      </text>
      {/* Faceup Blessing badge */}
      {token.blessing && (
        <g transform="translate(11, -12)">
          <circle r="8.5" fill="var(--yellow)" stroke="var(--neutral-0)" strokeWidth="1.2" />
          <text y="3" textAnchor="middle" fontSize="8" fill="var(--yellow-fg)" className="num">
            +{token.blessing.strength}
          </text>
        </g>
      )}
      {/* Border reference tooltip for accessibility */}
      <title>
        {showFace ? label : '裏向き駒'}
        {token.blessing ? `＋加護+${token.blessing.strength}` : ''}
        {BORDER_MAP[token.targetId]?.kind === 'coastal' ? '（海境）' : ''}
      </title>
    </g>
  );
}
