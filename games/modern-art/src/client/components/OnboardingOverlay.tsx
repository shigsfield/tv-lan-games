import React, { useEffect, useState } from 'react';
import { DEMO_STEPS, RULE_SLIDES } from '../../engine/demoScenario';
import { GalleryBoardSvg } from './GalleryBoardSvg';

interface OnboardingOverlayProps {
  open: boolean;
  demoStep: number;
  canStartNow: boolean;
  onChangeDemoStep: (step: number) => void;
  onFinishAndStart: () => void;
  onClose: () => void;
}

export const OnboardingOverlay: React.FC<OnboardingOverlayProps> = ({
  open,
  demoStep,
  canStartNow,
  onChangeDemoStep,
  onFinishAndStart,
  onClose,
}) => {
  const [tab, setTab] = useState<'slides' | 'demo'>('slides');
  const [slideIdx, setSlideIdx] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);

  useEffect(() => {
    if (!open || tab !== 'demo' || !autoPlay) return;
    if (demoStep >= DEMO_STEPS.length - 1) return;
    const t = setTimeout(() => {
      onChangeDemoStep(demoStep + 1);
    }, 4200);
    return () => clearTimeout(t);
  }, [open, tab, autoPlay, demoStep, onChangeDemoStep]);

  if (!open) return null;

  const slide = RULE_SLIDES[slideIdx] ?? RULE_SLIDES[0]!;
  const stepData = DEMO_STEPS[demoStep] ?? DEMO_STEPS[0]!;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="ルール説明とAI実践デモ">
      <div className="modal-sheet" style={{ maxWidth: 880 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div className="seg-track" role="tablist" aria-label="オンボーディング切替">
            <button
              type="button"
              className="seg-btn"
              aria-pressed={tab === 'slides'}
              onClick={() => setTab('slides')}
            >
              ルール要点（{slideIdx + 1}/{RULE_SLIDES.length}）
            </button>
            <button
              type="button"
              className="seg-btn"
              aria-pressed={tab === 'demo'}
              onClick={() => setTab('demo')}
            >
              解説付きAI実践デモ（{demoStep + 1}/{DEMO_STEPS.length}）
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {canStartNow ? (
              <button type="button" className="btn btn-green btn-sm" onClick={onFinishAndStart}>
                スキップして開始
              </button>
            ) : (
              <button type="button" className="btn btn-neutral btn-sm" onClick={onClose}>
                閉じる
              </button>
            )}
          </div>
        </div>

        {tab === 'slides' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="surface" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="muted num" style={{ fontSize: 13 }}>
                スライド {slideIdx + 1} / {RULE_SLIDES.length}
              </div>
              <h2 style={{ margin: 0, fontSize: 22 }}>{slide.title}</h2>
              <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6 }}>{slide.body}</p>
              <ul style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14 }}>
                {slide.highlights.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ul>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <button
                type="button"
                className="btn btn-neutral btn-sm"
                disabled={slideIdx === 0}
                onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
              >
                前へ
              </button>
              <div style={{ display: 'flex', gap: 6 }}>
                {RULE_SLIDES.map((_, i) => (
                  <span
                    key={i}
                    style={{
                      width: i === slideIdx ? 20 : 8,
                      height: 8,
                      borderRadius: 999,
                      backgroundColor: i === slideIdx ? 'var(--blue)' : 'var(--neutral-2)',
                      transition: 'width 240ms cubic-bezier(0.22,1,0.36,1)',
                    }}
                  />
                ))}
              </div>
              {slideIdx < RULE_SLIDES.length - 1 ? (
                <button
                  type="button"
                  className="btn btn-blue btn-sm"
                  onClick={() => setSlideIdx((i) => Math.min(RULE_SLIDES.length - 1, i + 1))}
                >
                  次へ
                </button>
              ) : (
                <button type="button" className="btn btn-blue btn-sm" onClick={() => setTab('demo')}>
                  AI実践デモを見る →
                </button>
              )}
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ width: '100%', aspectRatio: '980 / 430', maxHeight: 350 }}>
              <GalleryBoardSvg
                seasonIndex={stepData.season - 1}
                counts={stepData.counts}
                artistSeasonValues={stepData.values}
                highlightArtist={stepData.highlightArtist}
                demoStageLabel={stepData.stageCardLabel}
                demoStageAuctionType={stepData.stageAuctionType}
                demoStageBidLabel={stepData.stageBidLabel}
              />
            </div>

            <div className="surface" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontSize: 16 }}>{stepData.title}</div>
              <div style={{ fontSize: 14, lineHeight: 1.55 }}>{stepData.narration}</div>
              <div className="muted" style={{ fontSize: 12 }}>ポイント：{stepData.tip}</div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-neutral btn-sm"
                  disabled={demoStep <= 0}
                  onClick={() => onChangeDemoStep(Math.max(0, demoStep - 1))}
                >
                  前へ
                </button>
                <button
                  type="button"
                  className="btn btn-neutral btn-sm"
                  onClick={() => setAutoPlay((p) => !p)}
                >
                  {autoPlay ? '一時停止' : '自動再生'}
                </button>
                <button
                  type="button"
                  className="btn btn-blue btn-sm"
                  disabled={demoStep >= DEMO_STEPS.length - 1}
                  onClick={() => onChangeDemoStep(Math.min(DEMO_STEPS.length - 1, demoStep + 1))}
                >
                  次へ
                </button>
              </div>
              {canStartNow ? (
                <button type="button" className="btn btn-green btn-sm" onClick={onFinishAndStart}>
                  順番抽選へ進む →
                </button>
              ) : (
                <button type="button" className="btn btn-neutral btn-sm" onClick={onClose}>
                  ロビーへ戻る
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
