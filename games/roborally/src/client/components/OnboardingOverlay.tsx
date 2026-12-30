import React, { useEffect, useState } from 'react';
import { getCourse, TIE_BREAK_RULES_JP } from '../../shared/constants';
import { DEMO_STEPS } from '../../engine/demoScenario';
import { FactoryBoardSvg } from './FactoryBoardSvg';
import type { CourseId } from '../../shared/types';

const RULE_SLIDES = [
  {
    title: '① 勝利条件：旗1 → 旗2 → 旗3',
    body: '工場の床をプログラムで動き、順番どおりにチェックポイント旗を踏みます。先に旗3に到達するか、最終ラウンド終了時の最高スコアで優勝です。',
    point: '途中脱落なし！穴に落ちても再起動して最後まで遊べます。',
  },
  {
    title: '② 全員同時に5枚プログラミング',
    body: '手元のスマホで手札（5〜9枚）からカードを5枚並べて同時に提出します。全員が同時に考えるので待ち時間が少なくテンポ良く進みます。',
    point: '右上の優先数値が大きい順にカードが公開・実行されます。',
  },
  {
    title: '③ 工場ギミックと押し出し＆レーザー',
    body: 'カード実行のたびに「コンベア → 回転ギア → レーザー → 旗判定」が稼働します。他機を押し出したり、トップ機へのレーザー命中で追いつきエネルギー（+1E）が得られます。',
    point: 'エネルギー2個を使うと、手元から「緊急修理（損傷-2）」が使えます。',
  },
  {
    title: '④ 逆転要素・秘密指令・同点判定',
    body: '試合開始時に抽選で手番順と開始エネルギー（後手ほど有利な2〜4E）が決まり、各自が「秘密指令（+8点）」を1つ選びます。',
    point: `同点判定: ${TIE_BREAK_RULES_JP.slice(0, 4).join(' → ')}`,
  },
];

export const OnboardingOverlay: React.FC<{
  courseId: CourseId;
  demoStep: number;
  canStartMatch: boolean;
  onChangeDemoStep: (step: number) => void;
  onFinishToMatch: () => void;
  onCloseToLobby: () => void;
}> = ({
  courseId,
  demoStep,
  canStartMatch,
  onChangeDemoStep,
  onFinishToMatch,
  onCloseToLobby,
}) => {
  const [tab, setTab] = useState<'slides' | 'demo'>('slides');
  const [slideIdx, setSlideIdx] = useState(0);
  const [playing, setPlaying] = useState(true);

  const course = getCourse(courseId);
  const activeDemo = DEMO_STEPS[Math.max(0, Math.min(DEMO_STEPS.length - 1, demoStep))]!;

  useEffect(() => {
    if (tab !== 'demo' || !playing) return;
    const timer = setInterval(() => {
      onChangeDemoStep((demoStep + 1) % DEMO_STEPS.length);
    }, 3600);
    return () => clearInterval(timer);
  }, [tab, playing, demoStep, onChangeDemoStep]);

  const slide = RULE_SLIDES[slideIdx]!;

  return (
    <div className="modal-backdrop">
      <div className="surface modal-panel modal-panel-wide" role="dialog" aria-label="ルール説明とAI実践デモ">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h2>ルール説明＆AI実践デモ</h2>
            <button
              type="button"
              className={`btn btn-sm ${tab === 'slides' ? 'btn-active' : ''}`}
              onClick={() => setTab('slides')}
            >
              基本ルール（4枚）
            </button>
            <button
              type="button"
              className={`btn btn-sm ${tab === 'demo' ? 'btn-active' : ''}`}
              onClick={() => setTab('demo')}
            >
              AI実践デモ（3ラウンド抜粋）
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={onCloseToLobby}>
              ロビーへ戻る
            </button>
            {canStartMatch && (
              <button type="button" className="btn btn-sm btn-green" onClick={onFinishToMatch}>
                スキップして試合開始
              </button>
            )}
          </div>
        </div>

        {tab === 'slides' ? (
          <div className="surface-inset" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="pill pill-blue" style={{ alignSelf: 'flex-start' }}>
              スライド <span className="num">{slideIdx + 1} / {RULE_SLIDES.length}</span>
            </div>
            <h3 style={{ fontSize: 22 }}>{slide.title}</h3>
            <p style={{ fontSize: 16, lineHeight: 1.65 }}>{slide.body}</p>
            <div
              style={{
                padding: '10px 14px',
                borderRadius: 12,
                background: 'var(--neutral-1)',
                fontSize: 14,
              }}
            >
              {slide.point}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setSlideIdx((s) => Math.max(0, s - 1))}
                disabled={slideIdx === 0}
              >
                ← 前へ
              </button>
              <div style={{ display: 'flex', gap: 6 }}>
                {RULE_SLIDES.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-label={`スライド ${i + 1}`}
                    className={`btn btn-sm ${i === slideIdx ? 'btn-active' : ''}`}
                    style={{ minWidth: 44, padding: '4px 10px' }}
                    onClick={() => setSlideIdx(i)}
                  >
                    <span className="num">{i + 1}</span>
                  </button>
                ))}
              </div>
              {slideIdx < RULE_SLIDES.length - 1 ? (
                <button
                  type="button"
                  className="btn btn-sm btn-blue"
                  onClick={() => setSlideIdx((s) => s + 1)}
                >
                  次へ →
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm btn-green"
                  onClick={() => {
                    setTab('demo');
                    onChangeDemoStep(0);
                    setPlaying(true);
                  }}
                >
                  AI実践デモを見る →
                </button>
              )}
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.35fr) minmax(260px, 0.85fr)', gap: 14, alignItems: 'center' }}>
            <div className="surface-inset board-frame" style={{ aspectRatio: '12 / 9.2', maxHeight: '56dvh' }}>
              <FactoryBoardSvg
                course={course}
                robots={activeDemo.robots}
                laserBeams={activeDemo.laserBeams}
                highlights={activeDemo.highlights}
              />
            </div>
            <div className="surface-inset" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="pill pill-yellow" style={{ alignSelf: 'flex-start' }}>
                {activeDemo.roundLabel}
              </div>
              <h3 style={{ fontSize: 19 }}>{activeDemo.title}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.6 }}>{activeDemo.narration}</p>
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: 'var(--neutral-1)',
                  fontSize: 13,
                }}
              >
                {activeDemo.callout}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onChangeDemoStep(Math.max(0, demoStep - 1))}
                >
                  ← 前
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${playing ? 'btn-yellow' : 'btn-blue'}`}
                  onClick={() => setPlaying((p) => !p)}
                >
                  {playing ? '一時停止' : '再生'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onChangeDemoStep(Math.min(DEMO_STEPS.length - 1, demoStep + 1))}
                >
                  次 →
                </button>
              </div>
              <div className="muted num" style={{ fontSize: 12 }}>
                ステップ {demoStep + 1} / {DEMO_STEPS.length}
              </div>
              {canStartMatch && (
                <button type="button" className="btn btn-green" onClick={onFinishToMatch}>
                  本編をはじめる
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
