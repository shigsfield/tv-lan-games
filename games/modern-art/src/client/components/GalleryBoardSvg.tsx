import React from 'react';
import {
  ARTIST_ORDER,
  ARTISTS,
  AUCTION_TYPES,
  SEASON_END_CARD_COUNT,
  formatG,
  getCumulativeArtistValue,
} from '../../shared/constants';
import type { ArtistId, AuctionType, PublicAuctionView } from '../../shared/types';
import { ArtistMotifSvg } from './MotifIcons';

interface GalleryBoardSvgProps {
  seasonIndex: number; // 0..3
  counts: Record<ArtistId, number>;
  artistSeasonValues: ReadonlyArray<Record<ArtistId, number>>;
  highlightArtist?: ArtistId | null;
  activeAuction?: PublicAuctionView | null;
  demoStageLabel?: string | null;
  demoStageAuctionType?: AuctionType | null;
  demoStageBidLabel?: string | null;
  viewBox?: string;
  height?: number | string;
}

/**
 * Shared isometric (2.5D) gallery display rendered with pure inline SVG.
 * Uses neutral gallery tones for artists (strict color budget) and reserves
 * semantic accents solely for live threshold/active spotlight indicators.
 */
export const GalleryBoardSvg: React.FC<GalleryBoardSvgProps> = ({
  seasonIndex,
  counts,
  artistSeasonValues,
  highlightArtist = null,
  activeAuction = null,
  demoStageLabel = null,
  demoStageAuctionType = null,
  demoStageBidLabel = null,
  viewBox = '0 0 980 430',
  height = '100%',
}) => {
  const colX = [100, 295, 490, 685, 880];

  // Live tentative rank preview for this season
  const rankedThisSeason = ARTIST_ORDER.filter((a) => counts[a] > 0).sort((a, b) => {
    const diff = counts[b] - counts[a];
    if (diff !== 0) return diff;
    return ARTISTS[a].tiePriority - ARTISTS[b].tiePriority;
  });
  const rankMap = new Map<ArtistId, number>();
  rankedThisSeason.slice(0, 3).forEach((id, i) => rankMap.set(id, i + 1));
  const projectedBonus = [30, 20, 10];

  const stageArtist = activeAuction?.primaryCard.artistId ?? (demoStageLabel ? highlightArtist : null);
  const stageType = activeAuction?.auctionType ?? demoStageAuctionType ?? null;
  const stageCardTitle = activeAuction
    ? `${ARTISTS[activeAuction.primaryCard.artistId].shortName}${activeAuction.secondCard ? ' × 2枚セット' : ''}`
    : demoStageLabel;
  const stageSub = activeAuction
    ? activeAuction.auctionType === 'OPEN'
      ? activeAuction.leaderSeat !== null
        ? `最高額 ${formatG(activeAuction.currentBid)}`
        : '公開競り 受付中'
      : activeAuction.auctionType === 'FIXED_PRICE'
      ? activeAuction.fixedPrice !== null
        ? `定価 ${formatG(activeAuction.fixedPrice)}`
        : '定価を設定中'
      : activeAuction.auctionType === 'SEALED'
      ? `秘密入札 ${activeAuction.sealedSubmittedSeats.length}人提出済`
      : activeAuction.auctionType === 'DOUBLE'
      ? '相乗りカード確認中'
      : `一巡競り 現在 ${formatG(activeAuction.currentBid)}`
    : demoStageBidLabel;

  return (
    <svg
      viewBox={viewBox}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="モダンアート ギャラリー盤面"
      style={{ width: '100%', height, display: 'block' }}
    >
      {/* Subtle gallery floor perspective plane */}
      <rect x="0" y="0" width="980" height="430" rx="18" fill="var(--neutral-1)" />
      <polygon points="36,306 944,306 970,418 10,418" fill="var(--neutral-0)" opacity="0.55" />
      <line x1="36" y1="306" x2="944" y2="306" stroke="var(--neutral-2)" strokeWidth="2" />

      {/* Header scarcity bar */}
      <text x="490" y="28" textAnchor="middle" fontSize="13" fill="var(--neutral-3)" style={{ fontFamily: 'var(--font-ui)' }}>
        ← 希少（枚数が少ないほど同率上位）　　シーズン {seasonIndex + 1} / 4　　多作 →
      </text>

      {/* 5 Artist columns */}
      {ARTIST_ORDER.map((artistId, idx) => {
        const cx = colX[idx]!;
        const def = ARTISTS[artistId];
        const count = counts[artistId];
        const isHighlighted = highlightArtist === artistId || activeAuction?.primaryCard.artistId === artistId;
        const pastCumulative = getCumulativeArtistValue(artistSeasonValues, artistId, seasonIndex - 1);
        const liveRank = rankMap.get(artistId);
        const liveAdd = liveRank ? (projectedBonus[liveRank - 1] ?? 0) : 0;
        const liveTotal = liveRank ? pastCumulative + liveAdd : 0;

        return (
          <g key={artistId} transform={`translate(${cx - 82}, 42)`}>
            {/* Pedestal shadow panel */}
            <rect
              x="0"
              y="0"
              width="164"
              height="252"
              rx="14"
              fill="var(--neutral-0)"
              stroke={isHighlighted ? 'var(--blue)' : 'var(--neutral-2)'}
              strokeWidth={isHighlighted ? 3 : 1.5}
            />
            {isHighlighted && (
              <rect
                x="-3"
                y="-3"
                width="170"
                height="258"
                rx="16"
                fill="none"
                stroke="var(--blue)"
                strokeWidth="2.5"
                className="last-move-glow"
              />
            )}

            {/* Isometric Artist Plinth Motif */}
            <g transform="translate(58, 10)">
              <ArtistMotifSvg artistId={artistId} size={48} />
            </g>

            {/* Name & total cards */}
            <text
              x="82"
              y="74"
              textAnchor="middle"
              fontSize="16"
              fill="var(--neutral-4)"
              style={{ fontFamily: 'var(--font-ui)', fontWeight: 500 }}
            >
              {def.name}
            </text>
            <text
              x="82"
              y="92"
              textAnchor="middle"
              fontSize="10.5"
              fill="var(--neutral-3)"
              style={{ fontFamily: 'var(--font-num)', letterSpacing: '-0.02em' }}
            >
              {def.motifName} · {def.cardCount}枚 · 優先{def.tiePriority}
            </text>

            {/* 5-card season play slots (5th = immediate season end) */}
            <g transform="translate(14, 106)">
              {Array.from({ length: SEASON_END_CARD_COUNT }, (_, slotIdx) => {
                const filled = slotIdx < count;
                const isFifth = slotIdx === SEASON_END_CARD_COUNT - 1;
                const sx = slotIdx * 28;
                return (
                  <g key={slotIdx} transform={`translate(${sx}, 0)`}>
                    {/* Isometric mini canvas frame */}
                    <rect
                      x="0"
                      y={isFifth ? 0 : 3}
                      width="24"
                      height={isFifth ? 34 : 31}
                      rx="4"
                      fill={
                        filled
                          ? isFifth
                            ? 'var(--coral)'
                            : 'var(--neutral-4)'
                          : 'var(--neutral-1)'
                      }
                      stroke={isFifth ? 'var(--coral)' : 'var(--neutral-2)'}
                      strokeWidth={isFifth ? 2 : 1.2}
                    />
                    <text
                      x="12"
                      y={isFifth ? 21 : 22}
                      textAnchor="middle"
                      fontSize="11"
                      fill={
                        filled
                          ? isFifth
                            ? 'var(--coral-fg)'
                            : 'var(--neutral-0)'
                          : isFifth
                          ? 'var(--text-coral)'
                          : 'var(--neutral-3)'
                      }
                      style={{ fontFamily: 'var(--font-num)' }}
                    >
                      {isFifth ? '終' : slotIdx + 1}
                    </text>
                  </g>
                );
              })}
            </g>

            {/* Count & provisional rank */}
            <text
              x="82"
              y="159"
              textAnchor="middle"
              fontSize="12"
              fill={liveRank ? 'var(--text-blue)' : 'var(--neutral-3)'}
              style={{ fontFamily: 'var(--font-ui)' }}
            >
              {count}枚{liveRank ? ` ／ 現在${liveRank}位 (+${liveAdd}G)` : ' ／ 圏外 (0G)'}
            </text>

            {/* Cumulative S1-S4 plaque row */}
            <g transform="translate(10, 172)">
              {[0, 1, 2, 3].map((sIdx) => {
                const val = artistSeasonValues[sIdx]?.[artistId] ?? 0;
                const done = sIdx < artistSeasonValues.length && (sIdx < seasonIndex || (seasonIndex === 3 && val > 0));
                const px = sIdx * 37;
                return (
                  <g key={sIdx} transform={`translate(${px}, 0)`}>
                    <rect
                      x="0"
                      y="0"
                      width="33"
                      height="32"
                      rx="6"
                      fill={val > 0 ? 'var(--neutral-2)' : 'var(--neutral-1)'}
                      stroke={sIdx === seasonIndex ? 'var(--blue)' : 'transparent'}
                      strokeWidth="1.5"
                    />
                    <text
                      x="16.5"
                      y="11"
                      textAnchor="middle"
                      fontSize="9"
                      fill="var(--neutral-3)"
                      style={{ fontFamily: 'var(--font-num)' }}
                    >
                      S{sIdx + 1}
                    </text>
                    <text
                      x="16.5"
                      y="25"
                      textAnchor="middle"
                      fontSize="11"
                      fill={val > 0 ? 'var(--neutral-4)' : 'var(--neutral-3)'}
                      style={{ fontFamily: 'var(--font-num)' }}
                    >
                      {val > 0 ? `${val}` : done ? '0' : '·'}
                    </text>
                  </g>
                );
              })}
            </g>

            {/* Live total value readout */}
            <rect x="14" y="214" width="136" height="28" rx="8" fill="var(--neutral-1)" />
            <text
              x="82"
              y="233"
              textAnchor="middle"
              fontSize="13"
              fill={liveRank ? 'var(--neutral-4)' : 'var(--neutral-3)'}
              style={{ fontFamily: 'var(--font-num)' }}
            >
              {liveRank ? `見込 ${liveTotal}G/枚` : `過去累計 ${pastCumulative}G`}
            </text>
          </g>
        );
      })}

      {/* Center isometric auction easel stage */}
      <g transform="translate(230, 318)">
        <rect
          x="0"
          y="0"
          width="520"
          height="88"
          rx="16"
          fill="var(--neutral-0)"
          stroke={stageCardTitle ? 'var(--blue)' : 'var(--neutral-2)'}
          strokeWidth={stageCardTitle ? 2.5 : 1.5}
        />
        {stageCardTitle ? (
          <>
            {stageArtist && (
              <g transform="translate(18, 20)">
                <ArtistMotifSvg artistId={stageArtist} size={48} />
              </g>
            )}
            <text
              x={stageArtist ? 80 : 28}
              y="34"
              fontSize="17"
              fill="var(--neutral-4)"
              style={{ fontFamily: 'var(--font-ui)' }}
            >
              {stageCardTitle}
              {stageType ? `　[${AUCTION_TYPES[stageType].label}]` : ''}
            </text>
            <text
              x={stageArtist ? 80 : 28}
              y="62"
              fontSize="14"
              fill="var(--text-blue)"
              style={{ fontFamily: 'var(--font-num)' }}
            >
              {stageSub ?? ''}
            </text>
          </>
        ) : (
          <text
            x="260"
            y="50"
            textAnchor="middle"
            fontSize="15"
            fill="var(--neutral-3)"
            style={{ fontFamily: 'var(--font-ui)' }}
          >
            出品ステージ（カードが出品されるとここに表示されます）
          </text>
        )}
      </g>
    </svg>
  );
};
