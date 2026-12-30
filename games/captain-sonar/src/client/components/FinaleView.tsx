import { SEAT_DEFS } from '../../shared/constants';
import type { FinaleScoreRow } from '../../shared/types';
import { SubEmblemSvg } from './MotifIcons';

interface Props {
  scores: FinaleScoreRow[];
  stage: number;
  isHost: boolean;
  onAdvanceStage?: () => void;
  onRematch?: () => void;
  onReturnLobby?: () => void;
}

const STAGE_LABELS = [
  '最終集計を開始',
  '① 海底資源ボーナス',
  '② 魚雷命中・撃破ボーナス',
  '③ 緊急再浮上ペナルティ',
  '④ 秘密目標の開示',
  '⑤ 最終順位・得点推移グラフ',
];

function ScoreProgressionChart({ scores }: { scores: FinaleScoreRow[] }) {
  const w = 640;
  const h = 220;
  const padL = 38;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const maxRounds = Math.max(8, ...scores.map((s) => Math.max(1, s.scoreHistory.length - 1)));
  const maxScore = Math.max(12, ...scores.flatMap((s) => s.scoreHistory), ...scores.map((s) => s.totalScore));

  const xOf = (r: number) => padL + (r / maxRounds) * (w - padL - padR);
  const yOf = (v: number) => padT + (1 - v / maxScore) * (h - padT - padB);
  const ticks = [0, Math.round(maxScore / 3), Math.round((maxScore * 2) / 3), maxScore];

  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="ラウンド別得点推移グラフ">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={padL} x2={w - padR} y1={yOf(t)} y2={yOf(t)} stroke="var(--neutral-2)" strokeWidth="1" strokeDasharray="3 4" />
          <text x={padL - 8} y={yOf(t) + 4} textAnchor="end" fontSize="11.5" fill="var(--neutral-3)" className="num">
            {t}
          </text>
        </g>
      ))}
      {Array.from({ length: maxRounds + 1 }).map((_, r) => (
        <text key={r} x={xOf(r)} y={h - 10} textAnchor="middle" fontSize="11.5" fill="var(--neutral-3)" className="num">
          {r === 0 ? '開始' : `R${r}`}
        </text>
      ))}
      {scores.map((row) => {
        const pts = row.scoreHistory.map((v, idx) => `${xOf(idx)},${yOf(v)}`).join(' ');
        const color = `var(--player-${row.seatId})`;
        return (
          <g key={row.seatId}>
            <polyline points={pts} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            {row.scoreHistory.map((v, idx) => (
              <circle
                key={idx}
                cx={xOf(idx)}
                cy={yOf(v)}
                r={idx === row.scoreHistory.length - 1 ? 5 : 3.2}
                fill={color}
                stroke="var(--neutral-0)"
                strokeWidth="1.2"
              />
            ))}
          </g>
        );
      })}
    </svg>
  );
}

export function FinaleView({ scores, stage, isHost, onAdvanceStage, onRematch, onReturnLobby }: Props) {
  const displayRows = scores.map((row) => {
    const partial =
      (stage >= 1 ? row.resourceScore : 0) +
      (stage >= 2 ? row.combatScore + row.sinkBonusScore : 0) -
      (stage >= 3 ? row.repairPenalty : 0) +
      (stage >= 4 ? row.objectiveScore : 0);
    return { ...row, shownTotal: stage >= 5 ? row.totalScore : Math.max(0, partial) };
  });

  if (stage >= 5) {
    displayRows.sort((a, b) => a.rank - b.rank);
  } else {
    displayRows.sort((a, b) => b.shownTotal - a.shownTotal || a.seatId - b.seatId);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="surface" style={{ padding: 18 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <div>
            <h2 style={{ fontSize: '1.3rem' }}>{stage >= 5 ? '最終結果・深海制海ランキング' : '結果開示'}</h2>
            <p className="muted" style={{ fontSize: '0.86rem' }}>{STAGE_LABELS[Math.min(5, stage)]}</p>
          </div>
          {isHost && stage < 5 && (
            <button type="button" className="btn btn-yellow" onClick={onAdvanceStage}>
              次の項目を開示（{stage + 1}/5）
            </button>
          )}
          {isHost && stage >= 5 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button type="button" className="btn btn-green" onClick={onRematch}>同じメンバーで再戦</button>
              <button type="button" className="btn btn-neutral" onClick={onReturnLobby}>ロビーへ戻る</button>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {displayRows.map((row) => {
            const isWin = stage >= 5 && row.rank === 1;
            const color = `var(--player-${row.seatId})`;
            return (
              <div
                key={row.seatId}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '12px 14px',
                  borderRadius: 16,
                  backgroundColor: isWin ? 'color-mix(in srgb, var(--yellow) 24%, var(--neutral-0))' : 'var(--neutral-0)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 160 }}>
                  <span className="num" style={{ fontSize: '1.25rem', width: 26, textAlign: 'center' }}>
                    {stage >= 5 ? `${row.rank}` : '・'}
                  </span>
                  <SubEmblemSvg emblem={row.emblem} color={color} size={24} />
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span>{row.name}</span>
                      {isWin && <span className="chip" style={{ backgroundColor: 'var(--yellow)', color: 'var(--yellow-fg)' }}>優勝</span>}
                    </div>
                    {stage >= 4 && (
                      <div className="muted" style={{ fontSize: '0.76rem' }}>
                        目標「{row.objectiveName}」：{row.objectiveMet ? `達成 +${row.objectiveScore}` : '未達 0'}
                      </div>
                    )}
                    {stage >= 5 && row.tieBreakReason && (
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-purple)' }}>{row.tieBreakReason}</div>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, fontSize: '0.84rem' }}>
                  <span className="num">資源 {stage >= 1 ? row.resourceScore : '—'}</span>
                  <span className="num">戦果 {stage >= 2 ? row.combatScore + row.sinkBonusScore : '—'}</span>
                  <span className="num">修理 {stage >= 3 ? `-${row.repairPenalty}` : '—'}</span>
                  <span className="num">目標 {stage >= 4 ? row.objectiveScore : '—'}</span>
                  <span className="num" style={{ fontSize: '1.35rem', minWidth: 50, textAlign: 'right' }}>
                    {row.shownTotal}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {stage >= 5 && (
        <div className="surface" style={{ padding: 16 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <h3>ラウンド別 得点推移</h3>
            <span className="muted" style={{ fontSize: '0.78rem' }}>同点判定：①命中数 ②資源点 ③再浮上少</span>
          </div>
          <ScoreProgressionChart scores={scores} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 8, fontSize: '0.8rem' }}>
            {scores.map((row) => (
              <span key={row.seatId} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <SubEmblemSvg emblem={SEAT_DEFS[row.seatId]!.emblem} color={`var(--player-${row.seatId})`} size={14} />
                {row.name}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
