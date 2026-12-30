import React, { useEffect, useState } from 'react';
import { DEMO_STEPS } from '../../engine/demoScenario';
import { BoardSvg } from './BoardSvg';
import { SeatEmblem } from './MotifIcons';
import { formatMoney } from '../../shared/constants';

interface OnboardingOverlayProps {
  open: boolean;
  demoStepIndex: number;
  onChangeDemoStep: (index: number) => void;
  onStartMatch: () => void;
  onClose: () => void;
  canStart: boolean;
}

const SLIDES = [
  {
    title: '① 勝利条件',
    body: '街にホテルを設立・拡大・合併させて、終了時の「総資産（現金＋株主ボーナス＋保有株＋秘密の投資方針）」が最も多い人の勝ちです。',
  },
  {
    title: '② 駆け引きの核',
    body: '自分で大きくしたホテルでも、他社が株に相乗りして筆頭を奪えます。合併直前の株買いや、あえて吸収される側の1〜2位を狙うのがコツです。',
  },
  {
    title: '③ 手番の流れ',
    body: '1. 手札のタイルを1枚置く → 2. 設立や合併のボーナス精算 → 3. 存続ホテルの株を最大3株購入 → タイルを1枚補充。途中脱落はありません。',
  },
  {
    title: '④ 終了条件・同点判定',
    body: '1社が41区画以上、または存続中の全ホテルが11区画以上（安全圏）になると決算宣言できます。同点時は①安全圏の筆頭ボーナス合計②保有株数③後の手番順。',
  },
];

export const OnboardingOverlay: React.FC<OnboardingOverlayProps> = ({
  open,
  demoStepIndex,
  onChangeDemoStep,
  onStartMatch,
  onClose,
  canStart,
}) => {
  const [tab, setTab] = useState<'slides' | 'demo'>('slides');
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!open || tab !== 'demo' || !playing) return;
    const t = setInterval(() => {
      onChangeDemoStep((demoStepIndex + 1) % DEMO_STEPS.length);
    }, 4000);
    return () => clearInterval(t);
  }, [open, tab, playing, demoStepIndex, onChangeDemoStep]);

  if (!open) return null;

  const step = DEMO_STEPS[demoStepIndex] ?? DEMO_STEPS[0]!;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="ルール説明と実践デモ">
      <div className="modal-sheet" style={{ maxWidth: 880 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 22 }}>ルール説明・解説付きAI実践デモ</h2>
          <div className="seg-track" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'slides'}
              aria-pressed={tab === 'slides'}
              className="seg-btn"
              onClick={() => setTab('slides')}
            >
              基本ルール
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'demo'}
              aria-pressed={tab === 'demo'}
              className="seg-btn"
              onClick={() => {
                setTab('demo');
                setPlaying(true);
              }}
            >
              AI実践デモ（{DEMO_STEPS.length}場面）
            </button>
          </div>
        </div>

        {tab === 'slides' ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            {SLIDES.map((s) => (
              <div key={s.title} className="surface" style={{ padding: 14 }}>
                <div style={{ fontSize: 16, marginBottom: 6 }}>{s.title}</div>
                <div className="muted" style={{ fontSize: 13 }}>{s.body}</div>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.5fr) minmax(220px, 1fr)', gap: 12, alignItems: 'center' }}>
              <div className="board-viewport" style={{ height: 290 }}>
                <BoardSvg
                  board={step.board}
                  lastMovedTileId={step.highlightTile}
                  showDistrictLabels={false}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <span className="mono-badge">{step.roundLabel}（{step.index + 1}/{DEMO_STEPS.length}）</span>
                <div style={{ fontSize: 17 }}>{step.title}</div>
                <div className="muted" style={{ fontSize: 13 }}>{step.subtitle}</div>
                <div className="surface" style={{ padding: 10, fontSize: 13, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span><SeatEmblem seatIndex={0} size={14} /> 紅（AI）</span>
                    <span className="num">{formatMoney(step.redCash)}</span>
                  </div>
                  <div className="muted" style={{ fontSize: 12 }}>株: {step.redShares}</div>
                  <div className="divider" />
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span><SeatEmblem seatIndex={1} size={14} /> 蒼（AI）</span>
                    <span className="num">{formatMoney(step.blueCash)}</span>
                  </div>
                  <div className="muted" style={{ fontSize: 12 }}>株: {step.blueShares}</div>
                  <div className="divider" />
                  <div className="num" style={{ fontSize: 12 }}>
                    灯台株価: {step.todaiPrice}G ／ 王冠株価: {step.okanPrice}G
                  </div>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                className="btn btn-neutral btn-sm"
                onClick={() => onChangeDemoStep((demoStepIndex - 1 + DEMO_STEPS.length) % DEMO_STEPS.length)}
              >
                前へ
              </button>
              <button
                type="button"
                className="btn btn-blue btn-sm"
                onClick={() => setPlaying((p) => !p)}
              >
                {playing ? '一時停止' : '自動再生'}
              </button>
              <button
                type="button"
                className="btn btn-neutral btn-sm"
                onClick={() => onChangeDemoStep((demoStepIndex + 1) % DEMO_STEPS.length)}
              >
                次へ
              </button>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <button type="button" className="btn btn-neutral" onClick={onClose}>
            ロビーへ戻る
          </button>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {tab === 'slides' && (
              <button type="button" className="btn btn-blue" onClick={() => setTab('demo')}>
                実践デモを見る
              </button>
            )}
            <button
              type="button"
              className="btn btn-green"
              disabled={!canStart}
              onClick={onStartMatch}
            >
              {canStart ? 'スキップして開始' : '2人以上で開始できます'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
