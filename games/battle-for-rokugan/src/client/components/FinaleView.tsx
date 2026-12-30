import { CLAN_MAP } from '../../shared/constants';
import type { FinaleScoreRow } from '../../shared/types';
import { ClanCrestSvg, SeatEmblemSvg } from './MotifIcons';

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
  '① 花の名誉',
  '② 表向き支配の名誉',
  '③ 地方制圧（+5）',
  '④ 秘密目標の開示',
  '⑤ 最終結果・推移グラフ',
];

function ScoreProgressionChart({ scores }: { scores: FinaleScoreRow[] }) {
  const w = 640;
  const h = 220;
  const padL = 38;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const maxRounds = Math.max(5, ...scores.map((s) => Math.max(1, s.honorHistory.length - 1)));
  const maxHonor = Math.max(15, ...scores.flatMap((s) => s.honorHistory), ...scores.map((s) => s.totalHonor));

  const xOf = (r: number) => padL + (r / maxRounds) * (w - padL - padR);
  const yOf = (v: number) => padT + (1 - v / maxHonor) * (h - padT - padB);

  const ticks = [0, Math.round(maxHonor / 3), Math.round((maxHonor * 2) / 3), maxHonor];

  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="ラウンド別名誉推移グラフ">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={padL} x2={w - padR} y1={yOf(t)} y2={yOf(t)} stroke="var(--neutral-2)" strokeWidth="1" strokeDasharray="3 4" />
          <text x={padL - 8} y={yOf(t) + 4} textAnchor="end" fontSize="11" fill="var(--neutral-3)" className="num">
            {t}
          </text>
        </g>
      ))}
      {Array.from({ length: maxRounds + 1 }).map((_, r) => (
        <text key={r} x={xOf(r)} y={h - 10} textAnchor="middle" fontSize="11" fill="var(--neutral-3)" className="num">
          {r === 0 ? '開始' : `R${r}`}
        </text>
      ))}
      {scores.map((row) => {
        const pts = row.honorHistory.map((v, idx) => `${xOf(idx)},${yOf(v)}`).join(' ');
        const color = `var(--player-${row.seatId})`;
        return (
          <g key={row.seatId}>
            <polyline points={pts} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            {row.honorHistory.map((v, idx) => (
              <circle key={idx} cx={xOf(idx)} cy={yOf(v)} r={idx === row.honorHistory.length - 1 ? 5 : 3.2} fill={color} stroke="var(--neutral-0)" strokeWidth="1.2" />
            ))}
          </g>
        );
      })}
    </svg>
  );
}

export function FinaleView({ scores, stage, isHost, onAdvanceStage, onRematch, onReturnLobby }: Props) {
  const displayRows = [...scores].map((row) => {
    const partial =
      (stage >= 1 ? row.flowerHonor : 0) +
      (stage >= 2 ? row.faceupHonor : 0) +
      (stage >= 3 ? row.territoryHonor : 0) +
      (stage >= 4 ? row.objectiveHonor : 0);
    return { ...row, shownTotal: stage >= 5 ? row.totalHonor : partial };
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
            <h2>{stage >= 5 ? '最終結果・名誉ランキング' : '結果開示'}</h2>
            <p className="muted" style={{ fontSize: '0.86rem' }}>{STAGE_LABELS[Math.min(5, stage)]}</p>
          </div>
          {isHost && stage < 5 && (
            <button type="button" className="btn btn-yellow" onClick={onAdvanceStage}>
              次の項目を開示（{stage + 1}/5）
            </button>
          )}
          {isHost && stage >= 5 && (
            <div style={{ display: 'flex', gap: 8 }}>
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
                  <SeatEmblemSvg emblem={row.emblem} color={color} size={18} />
                  <ClanCrestSvg clanId={row.clanId} size={22} />
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span>{row.name}</span>
                      <span className="muted" style={{ fontSize: '0.78rem' }}>（{CLAN_MAP[row.clanId].shortName}）</span>
                      {isWin && <span className="chip" style={{ backgroundColor: 'var(--yellow)', color: 'var(--yellow-fg)' }}>優勝</span>}
                    </div>
                    {stage >= 4 && (
                      <div className="muted" style={{ fontSize: '0.76rem' }}>
                        目標「{row.objectiveName}」：{row.objectiveMet ? `達成 +${row.objectiveHonor}` : '未達 0'}
                      </div>
                    )}
                    {stage >= 5 && row.tieBreakReason && (
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-purple)' }}>{row.tieBreakReason}</div>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, fontSize: '0.84rem' }}>
                  <span className="num">花 {stage >= 1 ? row.flowerHonor : '—'}</span>
                  <span className="num">表 {stage >= 2 ? row.faceupHonor : '—'}</span>
                  <span className="num">地方 {stage >= 3 ? row.territoryHonor : '—'}</span>
                  <span className="num">目標 {stage >= 4 ? row.objectiveHonor : '—'}</span>
                  <span className="num" style={{ fontSize: '1.35rem', minWidth: 52, textAlign: 'right' }}>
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
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <h3>ラウンド別 名誉推移</h3>
            <span className="muted" style={{ fontSize: '0.78rem' }}>同点判定：①地方数 ②州数 ③表向き支配 ④勝利数</span>
          </div>
          <ScoreProgressionChart scores={scores} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 8, fontSize: '0.8rem' }}>
            {scores.map((row) => (
              <span key={row.seatId} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <SeatEmblemSvg emblem={row.emblem} color={`var(--player-${row.seatId})`} size={12} />
                {row.name}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
