import { useEffect, useState } from 'react';
import { DEMO_STEPS, RULES_SLIDES } from '../../engine/demoScenario';
import { SEAT_DEFS } from '../../shared/constants';
import { SubEmblemSvg } from './MotifIcons';
import { OceanMapSvg } from './OceanMapSvg';

interface Props {
  initialTab?: 'slides' | 'demo';
  onClose: () => void;
}

export function OnboardingOverlay({ initialTab = 'slides', onClose }: Props) {
  const [tab, setTab] = useState<'slides' | 'demo'>(initialTab);
  const [slideIdx, setSlideIdx] = useState(0);
  const [demoIdx, setDemoIdx] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (tab !== 'demo' || !playing) return;
    const t = setInterval(() => {
      setDemoIdx((prev) => (prev + 1) % DEMO_STEPS.length);
    }, 4200);
    return () => clearInterval(t);
  }, [tab, playing]);

  const slide = RULES_SLIDES[slideIdx]!;
  const step = DEMO_STEPS[demoIdx]!;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="ルール説明とAI実践デモ">
      <div className="modal-panel" style={{ maxWidth: 880, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className={`btn btn-sm ${tab === 'slides' ? 'btn-blue' : 'btn-neutral'}`}
              onClick={() => setTab('slides')}
            >
              ルール説明（4枚）
            </button>
            <button
              type="button"
              className={`btn btn-sm ${tab === 'demo' ? 'btn-purple' : 'btn-neutral'}`}
              onClick={() => {
                setTab('demo');
                setPlaying(true);
              }}
            >
              解説付きAI実践デモ
            </button>
          </div>
          <button type="button" className="btn btn-sm btn-green" onClick={onClose}>
            スキップして戻る
          </button>
        </div>

        {tab === 'slides' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="surface" style={{ padding: 20, minHeight: 220, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span className="chip" style={{ backgroundColor: 'var(--blue)', color: 'var(--blue-fg)' }}>{slide.tag}</span>
                <span className="num muted">{slideIdx + 1} / {RULES_SLIDES.length}</span>
              </div>
              <h2 style={{ fontSize: '1.4rem' }}>{slide.title}</h2>
              <ul style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.96rem' }}>
                {slide.points.map((pt, i) => (
                  <li key={i}>{pt}</li>
                ))}
              </ul>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="btn btn-neutral"
                disabled={slideIdx === 0}
                onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
              >
                前へ
              </button>
              {slideIdx < RULES_SLIDES.length - 1 ? (
                <button type="button" className="btn btn-blue" onClick={() => setSlideIdx((i) => i + 1)}>
                  次へ
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-purple"
                  onClick={() => {
                    setTab('demo');
                    setDemoIdx(0);
                    setPlaying(true);
                  }}
                >
                  AI実践デモを見る →
                </button>
              )}
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.15fr) minmax(240px, 0.85fr)', gap: 14, alignItems: 'start' }}>
            <div className="map-frame">
              <OceanMapSvg
                mode="demo"
                mineRing={step.mineRing}
                highlightSector={step.highlightSector ?? null}
                highlightCore={Boolean(step.resourceHighlight)}
                sonarCenter={step.sonarCenter ?? null}
                activeBlastTarget={step.blastTarget ?? null}
                activeBlastHasHit={Boolean(step.blastTarget)}
                candidateOverlays={
                  step.candidateCells.length > 0
                    ? [{ seatId: 0, cells: step.candidateCells }]
                    : []
                }
                demoSubs={step.demoSubs.map((sub) => ({
                  ...sub,
                  emblem: SEAT_DEFS[sub.seatId]!.emblem,
                }))}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="surface" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <span className="chip" style={{ backgroundColor: 'var(--purple)', color: 'var(--purple-fg)' }}>
                    {step.roundLabel}
                  </span>
                  <span className="num muted">{demoIdx + 1} / {DEMO_STEPS.length}</span>
                </div>
                <h3 style={{ fontSize: '1.08rem' }}>{step.title}</h3>
                <p style={{ fontSize: '0.9rem', lineHeight: 1.5 }}>{step.narration}</p>
              </div>

              <div className="surface" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span className="muted" style={{ fontSize: '0.78rem' }}>各艦の公開状況</span>
                {step.vectorBadges.map((vb) => {
                  const def = SEAT_DEFS[vb.seatId]!;
                  return (
                    <div key={vb.seatId} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, fontSize: '0.84rem' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <SubEmblemSvg emblem={def.emblem} color={def.tokenVar} size={18} />
                        {def.shortName}
                      </span>
                      <span className={`vector-badge ${vb.ping === 'CORE' ? 'core' : vb.ping === 'RING' ? 'ring' : ''}`}>
                        {vb.text}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm btn-neutral"
                  onClick={() => setDemoIdx((i) => (i - 1 + DEMO_STEPS.length) % DEMO_STEPS.length)}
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
                  className="btn btn-sm btn-neutral"
                  onClick={() => setDemoIdx((i) => (i + 1) % DEMO_STEPS.length)}
                >
                  次 →
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
