import React, { useEffect, useState } from 'react';
import { TIE_BREAK_RULES_JP } from '../../shared/constants';
import type { ScoreBreakdown } from '../../shared/types';
import { RobotMotifIcon, playerColorVar } from './MotifIcons';

const REVEAL_STAGES = [
  '旗到達スコア',
  '秘密指令ボーナス',
  '残存エネルギー点',
  'レーザー＆戦術点',
  'リブート損耗',
  '最終合計・順位',
];

export const FinaleView: React.FC<{
  rankings: ScoreBreakdown[];
  winnerByFullClear: number | null;
  onRematch: () => void;
  onReturnHome: () => void;
  isPhone?: boolean;
}> = ({ rankings, winnerByFullClear, onRematch, onReturnHome, isPhone = false }) => {
  const [revealStep, setRevealStep] = useState(0);

  useEffect(() => {
    setRevealStep(0);
    const id = setInterval(() => {
      setRevealStep((s) => {
        if (s >= REVEAL_STAGES.length - 1) {
          clearInterval(id);
          return s;
        }
        return s + 1;
      });
    }, 900);
    return () => clearInterval(id);
  }, [rankings]);

  const champion = rankings[0];
  const maxRoundCount = Math.max(1, ...rankings.map((r) => r.scoreHistory.length));
  const allVals = rankings.flatMap((r) => [0, ...r.scoreHistory]);
  const minY = Math.min(0, ...allVals);
  const maxY = Math.max(20, ...allVals);
  const spanY = Math.max(10, maxY - minY);

  const chartW = 560;
  const chartH = 210;
  const padL = 42;
  const padR = 18;
  const padT = 18;
  const padB = 30;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const toX = (roundIdx: number) => padL + (roundIdx / maxRoundCount) * plotW;
  const toY = (val: number) => padT + plotH - ((val - minY) / spanY) * plotH;

  return (
    <div className="surface" style={{ padding: isPhone ? 12 : 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div>
          <div className="pill pill-green" style={{ marginBottom: 6 }}>
            {winnerByFullClear !== null ? '全3旗完走ゴール' : '最終ラウンド終了'}
          </div>
          <h2 style={{ fontSize: isPhone ? 20 : 28 }}>
            {revealStep >= REVEAL_STAGES.length - 1 && champion
              ? `優勝: ${champion.displayName}（${champion.totalScore}点）`
              : `結果開示中: ${REVEAL_STAGES[revealStep]}`}
          </h2>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {revealStep < REVEAL_STAGES.length - 1 && (
            <button type="button" className="btn btn-sm" onClick={() => setRevealStep(REVEAL_STAGES.length - 1)}>
              すべて表示
            </button>
          )}
          <button type="button" className="btn btn-green" onClick={onRematch}>
            同じメンバーで再戦
          </button>
          <button type="button" className="btn" onClick={onReturnHome}>
            ホームへ戻る
          </button>
        </div>
      </div>

      {/* Category breakdown table */}
      <div className="surface-inset finale-table-wrap" style={{ padding: 10 }}>
        <table className="finale-table">
          <thead>
            <tr>
              <th>プレイヤー</th>
              <th>旗到達</th>
              <th>{revealStep >= 1 ? '秘密指令' : '…'}</th>
              <th>{revealStep >= 2 ? 'エネルギー' : '…'}</th>
              <th>{revealStep >= 3 ? '戦術点' : '…'}</th>
              <th>{revealStep >= 4 ? 'リブート' : '…'}</th>
              <th>{revealStep >= 5 ? '合計' : '…'}</th>
            </tr>
          </thead>
          <tbody>
            {rankings.map((r) => (
              <tr key={r.seatIndex}>
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span className="num" style={{ minWidth: 20 }}>
                      {revealStep >= 5 ? `${r.rank}位` : '-'}
                    </span>
                    <RobotMotifIcon seatIndex={r.seatIndex} size={24} />
                    <span>{r.displayName}</span>
                    {r.fullClear && <span className="pill pill-green">完走</span>}
                  </div>
                  {revealStep >= 5 && r.tieBreakReason && (
                    <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                      同点判定: {r.tieBreakReason}
                    </div>
                  )}
                </td>
                <td className="num">+{r.flagPoints}</td>
                <td className="num">
                  {revealStep >= 1 ? (
                    <span title={r.directiveName}>
                      {r.directiveAchieved ? `+${r.directivePoints}` : '0'} ({r.directiveName})
                    </span>
                  ) : '—'}
                </td>
                <td className="num">{revealStep >= 2 ? `+${r.energyPoints}` : '—'}</td>
                <td className="num">{revealStep >= 3 ? `+${r.tacticalPoints}` : '—'}</td>
                <td className="num" style={{ color: r.rebootPenalty < 0 ? 'var(--text-coral)' : undefined }}>
                  {revealStep >= 4 ? r.rebootPenalty : '—'}
                </td>
                <td className="num" style={{ fontSize: 17 }}>
                  {revealStep >= 5 ? r.totalScore : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Round-by-round score progression SVG line chart */}
      {revealStep >= 5 && (
        <div className="surface-inset" style={{ padding: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
            <h3>ラウンドごとのスコア推移</h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {rankings.map((r) => (
                <span key={r.seatIndex} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                  <span className="player-dot" style={{ background: playerColorVar(r.seatIndex) }} />
                  {r.displayName}
                </span>
              ))}
            </div>
          </div>
          <svg viewBox={`0 0 ${chartW} ${chartH}`} width="100%" style={{ maxHeight: 240, display: 'block' }}>
            {/* Grid ticks */}
            {[0, 0.5, 1].map((f) => {
              const v = Math.round(minY + spanY * f);
              const y = toY(v);
              return (
                <g key={f}>
                  <line x1={padL} y1={y} x2={chartW - padR} y2={y} stroke="var(--neutral-2)" strokeWidth="1" />
                  <text x={padL - 6} y={y + 4} textAnchor="end" className="num" fontSize="11" fill="var(--neutral-3)">
                    {v}
                  </text>
                </g>
              );
            })}
            {Array.from({ length: maxRoundCount + 1 }, (_, i) => (
              <text key={i} x={toX(i)} y={chartH - 8} textAnchor="middle" className="num" fontSize="11" fill="var(--neutral-3)">
                {i === 0 ? '開始' : `R${i}`}
              </text>
            ))}
            {rankings.map((r) => {
              const pts = [0, ...r.scoreHistory]
                .map((v, idx) => `${toX(idx)},${toY(v)}`)
                .join(' ');
              const color = playerColorVar(r.seatIndex);
              return (
                <g key={r.seatIndex}>
                  <polyline
                    points={pts}
                    fill="none"
                    stroke={color}
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {[0, ...r.scoreHistory].map((v, idx) => (
                    <circle
                      key={idx}
                      cx={toX(idx)}
                      cy={toY(v)}
                      r="3.8"
                      fill={color}
                      stroke="var(--neutral-0)"
                      strokeWidth="1.2"
                    />
                  ))}
                </g>
              );
            })}
          </svg>
        </div>
      )}

      <div className="muted" style={{ fontSize: 12 }}>
        同点判定: {TIE_BREAK_RULES_JP.join(' → ')}
      </div>
    </div>
  );
};
