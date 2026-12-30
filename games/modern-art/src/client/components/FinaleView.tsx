import React, { useEffect, useState } from 'react';
import { PATRON_POLICIES, SEAT_DEFS, formatG, formatSignedG } from '../../shared/constants';
import type { FinaleResult, NetWorthSnapshot, PublicPlayerSummary } from '../../shared/types';
import { SeatEmblem } from './MotifIcons';

interface FinaleViewProps {
  finale: FinaleResult;
  players: PublicPlayerSummary[];
  netWorthHistory: NetWorthSnapshot[];
  onRematch: () => void;
  onReturnHome: () => void;
  isController?: boolean;
}

const CHART_W = 680;
const CHART_H = 220;
const PAD = { t: 18, r: 22, b: 30, l: 56 };

const ProgressionChart: React.FC<{ history: NetWorthSnapshot[]; players: PublicPlayerSummary[] }> = ({
  history,
  players,
}) => {
  if (history.length === 0) return null;
  const activePlayers = players.filter((p) => p.occupied);

  let maxVal = 120;
  let minVal = 0;
  for (const snap of history) {
    for (const p of activePlayers) {
      const v = snap.values[p.seatIndex] ?? 0;
      if (v > maxVal) maxVal = v;
      if (v < minVal) minVal = v;
    }
  }
  maxVal = Math.ceil(maxVal / 50) * 50;
  const range = Math.max(50, maxVal - minVal);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((r) => Math.round(minVal + range * r));

  const xAt = (idx: number) =>
    history.length <= 1
      ? CHART_W / 2
      : PAD.l + (idx / (history.length - 1)) * (CHART_W - PAD.l - PAD.r);
  const yAt = (val: number) =>
    PAD.t + (1 - (val - minVal) / range) * (CHART_H - PAD.t - PAD.b);

  return (
    <svg
      viewBox={`0 0 ${CHART_W} ${CHART_H}`}
      role="img"
      aria-label="シーズンごとの総資産推移グラフ"
      style={{ width: '100%', height: 'auto', display: 'block' }}
    >
      {ticks.map((tick) => (
        <g key={tick}>
          <line
            x1={PAD.l}
            y1={yAt(tick)}
            x2={CHART_W - PAD.r}
            y2={yAt(tick)}
            stroke="var(--neutral-2)"
            strokeWidth="1"
            strokeDasharray="3 4"
          />
          <text
            x={PAD.l - 8}
            y={yAt(tick) + 4}
            textAnchor="end"
            fontSize="11"
            fill="var(--neutral-3)"
            style={{ fontFamily: 'var(--font-num)' }}
          >
            {tick}G
          </text>
        </g>
      ))}
      {history.map((snap, idx) => (
        <text
          key={idx}
          x={xAt(idx)}
          y={CHART_H - 8}
          textAnchor={idx === 0 ? 'start' : idx === history.length - 1 ? 'end' : 'middle'}
          fontSize="11"
          fill="var(--neutral-3)"
          style={{ fontFamily: 'var(--font-ui)' }}
        >
          {snap.label}
        </text>
      ))}
      {activePlayers.map((p) => {
        const color = SEAT_DEFS[p.seatIndex]?.colorToken ?? 'var(--blue)';
        const pts = history
          .map((snap, idx) => `${xAt(idx)},${yAt(snap.values[p.seatIndex] ?? 0)}`)
          .join(' ');
        const lastSnap = history[history.length - 1]!;
        const lastVal = lastSnap.values[p.seatIndex] ?? 0;
        return (
          <g key={p.seatIndex}>
            <polyline
              points={pts}
              fill="none"
              stroke={color}
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle
              cx={xAt(history.length - 1)}
              cy={yAt(lastVal)}
              r="4.5"
              fill={color}
              stroke="var(--neutral-4)"
              strokeWidth="1"
            />
          </g>
        );
      })}
    </svg>
  );
};

export const FinaleView: React.FC<FinaleViewProps> = ({
  finale,
  players,
  netWorthHistory,
  onRematch,
  onReturnHome,
  isController = false,
}) => {
  // Progressive reveal: 1=initial+subsidy, 2=+auction net, 3=+painting payouts, 4=+secret patron, 5=final ranking + chart
  const [stage, setStage] = useState(1);

  useEffect(() => {
    if (stage >= 5) return;
    const t = setTimeout(() => setStage((s) => s + 1), 1100);
    return () => clearTimeout(t);
  }, [stage]);

  const playerMap = new Map(players.map((p) => [p.seatIndex, p]));
  const displayRows =
    stage < 5
      ? [...finale.rankings].sort((a, b) => a.turnOrderIndex - b.turnOrderIndex)
      : finale.rankings;
  const winner = finale.rankings[0];
  const winnerName = winner ? playerMap.get(winner.seatIndex)?.displayName ?? '' : '';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, width: '100%' }}>
      <div className="surface" style={{ padding: isController ? 14 : 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <h2 style={{ margin: 0, fontSize: isController ? 19 : 24 }}>
            {stage >= 5 && winner ? (
              <>
                優勝：<SeatEmblem seatIndex={winner.seatIndex} size={22} /> {winnerName}（<span className="num">{formatG(winner.totalAssets)}</span>）
              </>
            ) : (
              '最終決算を段階開示しています…'
            )}
          </h2>
          {stage < 5 && (
            <button type="button" className="btn btn-neutral btn-sm" onClick={() => setStage(5)}>
              すぐ全結果を見る
            </button>
          )}
        </div>
        <div className="muted" style={{ fontSize: 13 }}>
          {finale.endReason} ／ {finale.tieBreakerNote}
        </div>
      </div>

      <div className="surface" style={{ padding: isController ? 12 : 16 }}>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>{stage >= 5 ? '順位' : '順番'} / プレイヤー</th>
                <th>初期+助成</th>
                <th>{stage >= 2 ? '競売収支' : '—'}</th>
                <th>{stage >= 3 ? '絵画換金' : '—'}</th>
                <th>{stage >= 4 ? '秘密のパトロン方針' : '—'}</th>
                <th>{stage >= 5 ? '最終総資産' : '途中計'}</th>
              </tr>
            </thead>
            <tbody>
              {displayRows.map((row) => {
                const p = playerMap.get(row.seatIndex);
                const auctionNet = row.salesIncomeTotal - row.purchaseSpendTotal;
                const subtotal =
                  row.initialCash +
                  row.subsidyTotal +
                  (stage >= 2 ? auctionNet : 0) +
                  (stage >= 3 ? row.paintingPayoutTotal : 0) +
                  (stage >= 4 ? row.patronBonus : 0);
                const patronDef = row.patronId ? PATRON_POLICIES[row.patronId] : null;
                return (
                  <tr
                    key={row.seatIndex}
                    style={{
                      backgroundColor:
                        stage >= 5 && row.rank === 1
                          ? 'color-mix(in srgb, var(--yellow) 18%, transparent)'
                          : undefined,
                    }}
                  >
                    <td>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        {stage >= 5 && <span className="num">{row.rank}位</span>}
                        <SeatEmblem seatIndex={row.seatIndex} size={16} />
                        <span>{p?.displayName ?? `席${row.seatIndex + 1}`}</span>
                      </span>
                    </td>
                    <td className="num">
                      {formatG(row.initialCash + row.subsidyTotal)}
                      {row.subsidyTotal > 0 && (
                        <span className="muted" style={{ fontSize: 11 }}> (助+{row.subsidyTotal})</span>
                      )}
                    </td>
                    <td className="num">
                      {stage >= 2 ? formatSignedG(auctionNet) : '…'}
                    </td>
                    <td className="num">
                      {stage >= 3 ? `+${formatG(row.paintingPayoutTotal)}` : '…'}
                    </td>
                    <td>
                      {stage >= 4 && patronDef ? (
                        <span style={{ color: row.patronAchieved ? 'var(--text-green)' : 'var(--neutral-3)', fontSize: 12 }}>
                          {patronDef.name} {row.patronAchieved ? `+${formatG(row.patronBonus)}` : '未達成'}
                        </span>
                      ) : (
                        '…'
                      )}
                    </td>
                    <td className="num" style={{ fontSize: stage >= 5 ? 16 : 14 }}>
                      {formatG(subtotal)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {stage >= 5 && netWorthHistory.length > 0 && (
        <div className="surface" style={{ padding: isController ? 12 : 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
            <span style={{ fontSize: 14 }}>総資産推移グラフ</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: 12 }}>
              {players.filter((p) => p.occupied).map((p) => (
                <span key={p.seatIndex} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <SeatEmblem seatIndex={p.seatIndex} size={13} />
                  {p.displayName}
                </span>
              ))}
            </div>
          </div>
          <ProgressionChart history={netWorthHistory} players={players} />
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
        <button type="button" className="btn btn-green" onClick={onRematch}>
          同じメンバーで再戦
        </button>
        <button type="button" className="btn btn-neutral" onClick={onReturnHome}>
          ロビーへ戻る
        </button>
      </div>
    </div>
  );
};
