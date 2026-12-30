import React, { useEffect, useState } from 'react';
import {
  CHAINS,
  SECRET_GOALS,
  SEAT_DEFS,
  formatMoney,
} from '../../shared/constants';
import type {
  FinaleSummary,
  NetWorthSnapshot,
  PublicPlayerView,
} from '../../shared/types';
import { SeatEmblem } from './MotifIcons';

interface FinaleViewProps {
  finale: FinaleSummary;
  players: PublicPlayerView[];
  netWorthHistory: NetWorthSnapshot[];
  onRematch: () => void;
  onReturnHome: () => void;
  isController?: boolean;
}

const CHART_W = 680;
const CHART_H = 220;
const PAD = { l: 58, r: 22, t: 18, b: 34 };

const ProgressionChart: React.FC<{
  history: NetWorthSnapshot[];
  players: PublicPlayerView[];
}> = ({ history, players }) => {
  if (history.length === 0) return null;
  const maxVal = Math.max(
    8000,
    ...history.flatMap((snap) => Object.values(snap.values))
  );
  const minVal = 0;
  const plotW = CHART_W - PAD.l - PAD.r;
  const plotH = CHART_H - PAD.t - PAD.b;

  const xAt = (idx: number) =>
    history.length <= 1 ? PAD.l + plotW / 2 : PAD.l + (idx / (history.length - 1)) * plotW;
  const yAt = (v: number) =>
    PAD.t + plotH - ((v - minVal) / (maxVal - minVal || 1)) * plotH;

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((r) => Math.round((maxVal * r) / 1000) * 1000);

  return (
    <svg viewBox={`0 0 ${CHART_W} ${CHART_H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="手番ごとの総資産推移グラフ">
      {ticks.map((tick) => (
        <g key={tick}>
          <line
            x1={PAD.l}
            x2={CHART_W - PAD.r}
            y1={yAt(tick)}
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
            style={{ fontFamily: 'var(--font-num)', fontWeight: 500 }}
          >
            {tick.toLocaleString('ja-JP')}
          </text>
        </g>
      ))}
      <text x={PAD.l} y={CHART_H - 8} fontSize="11" fill="var(--neutral-3)" style={{ fontFamily: 'var(--font-ui)' }}>
        開始
      </text>
      <text x={CHART_W - PAD.r} y={CHART_H - 8} textAnchor="end" fontSize="11" fill="var(--neutral-3)" style={{ fontFamily: 'var(--font-ui)' }}>
        最終決算
      </text>

      {players.map((p) => {
        const color = SEAT_DEFS[p.seatIndex]?.colorToken ?? 'var(--blue)';
        const pts = history
          .map((snap, idx) => {
            const val = snap.values[p.seatIndex] ?? 0;
            return `${xAt(idx)},${yAt(val)}`;
          })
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
  // Progressive reveal: 1=cash, 2=+bonus, 3=+liquidation, 4=+secret goal, 5=final ranking
  const [stage, setStage] = useState(1);

  useEffect(() => {
    if (stage >= 5) return;
    const t = setTimeout(() => setStage((s) => s + 1), 1100);
    return () => clearTimeout(t);
  }, [stage]);

  const playerMap = new Map(players.map((p) => [p.seatIndex, p]));
  const rows = [...finale.rankings];
  const displayRows = stage < 5 ? [...rows].sort((a, b) => a.turnOrderIndex - b.turnOrderIndex) : rows;
  const winner = finale.rankings[0];
  const winnerName = winner ? playerMap.get(winner.seatIndex)?.displayName ?? '' : '';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, width: '100%' }}>
      <div className="surface" style={{ padding: isController ? 14 : 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <h2 style={{ margin: 0, fontSize: isController ? 19 : 24 }}>
            {stage >= 5 && winner ? (
              <>
                優勝: <SeatEmblem seatIndex={winner.seatIndex} size={22} /> {winnerName}（<span className="num">{formatMoney(winner.totalAssets)}</span>）
              </>
            ) : (
              '最終決算を開示しています…'
            )}
          </h2>
          {stage < 5 && (
            <button type="button" className="btn btn-neutral btn-sm" onClick={() => setStage(5)}>
              すぐ全結果を見る
            </button>
          )}
        </div>
        <div className="muted" style={{ fontSize: 13 }}>
          終了理由: {finale.endReason} ／ {finale.tieBreakerNote}
        </div>
      </div>

      <div className="surface" style={{ padding: isController ? 12 : 16 }}>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>{stage >= 5 ? '順位' : '席'} / プレイヤー</th>
                <th>手元現金</th>
                <th>{stage >= 2 ? '株主ボーナス' : '—'}</th>
                <th>{stage >= 3 ? '株精算額' : '—'}</th>
                <th>{stage >= 4 ? '秘密の投資方針' : '—'}</th>
                <th>{stage >= 5 ? '最終総資産' : '途中計'}</th>
              </tr>
            </thead>
            <tbody>
              {displayRows.map((row) => {
                const p = playerMap.get(row.seatIndex);
                const subtotal =
                  row.cashBeforeFinale +
                  (stage >= 2 ? row.survivorBonusTotal : 0) +
                  (stage >= 3 ? row.stockLiquidationTotal : 0) +
                  (stage >= 4 ? row.goalBonus : 0);
                const goalDef = row.goalId ? SECRET_GOALS[row.goalId] : null;
                return (
                  <tr key={row.seatIndex} style={{ backgroundColor: stage >= 5 && row.rank === 1 ? 'color-mix(in srgb, var(--yellow) 18%, transparent)' : undefined }}>
                    <td>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        {stage >= 5 && <span className="num">{row.rank}位</span>}
                        <SeatEmblem seatIndex={row.seatIndex} size={16} />
                        <span>{p?.displayName ?? `席${row.seatIndex + 1}`}</span>
                      </span>
                    </td>
                    <td className="num">{formatMoney(row.cashBeforeFinale)}</td>
                    <td className="num">
                      {stage >= 2 ? (
                        <span title={row.survivorBonuses.map((b) => `${CHAINS[b.chainId].shortName}${b.rankLabel}:${b.amount}G`).join(' / ')}>
                          +{formatMoney(row.survivorBonusTotal)}
                        </span>
                      ) : (
                        '…'
                      )}
                    </td>
                    <td className="num">
                      {stage >= 3 ? (
                        <span title={row.stockLiquidation.map((s) => `${CHAINS[s.chainId].shortName}×${s.shares}`).join(' / ')}>
                          +{formatMoney(row.stockLiquidationTotal)}
                        </span>
                      ) : (
                        '…'
                      )}
                    </td>
                    <td>
                      {stage >= 4 && goalDef ? (
                        <span style={{ color: row.goalAchieved ? 'var(--text-green)' : 'var(--neutral-3)', fontSize: 12 }}>
                          {goalDef.name} {row.goalAchieved ? `+${formatMoney(row.goalBonus)}` : '未達成'}
                        </span>
                      ) : (
                        '…'
                      )}
                    </td>
                    <td className="num" style={{ fontSize: stage >= 5 ? 16 : 14 }}>
                      {formatMoney(subtotal)}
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
              {players.map((p) => (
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
