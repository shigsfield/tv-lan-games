import { useEffect, useState } from 'react';
import { DEMO_STEPS, RULE_SLIDES } from '../../engine/demoScenario';
import { CLAN_MAP } from '../../shared/constants';
import { ClanCrestSvg, SeatEmblemSvg } from './MotifIcons';
import { RokuganMapSvg } from './RokuganMapSvg';

interface Props {
  onClose: () => void;
  initialMode?: 'slides' | 'demo';
}

export function OnboardingOverlay({ onClose, initialMode = 'slides' }: Props) {
  const [mode, setMode] = useState<'slides' | 'demo'>(initialMode);
  const [slideIdx, setSlideIdx] = useState(0);
  const [demoIdx, setDemoIdx] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (mode !== 'demo' || !playing) return;
    const timer = setInterval(() => {
      setDemoIdx((prev) => (prev + 1 < DEMO_STEPS.length ? prev + 1 : prev));
    }, 3600);
    return () => clearInterval(timer);
  }, [mode, playing]);

  const slide = RULE_SLIDES[slideIdx]!;
  const step = DEMO_STEPS[demoIdx]!;

  return (
    <div className="modal-backdrop">
      <div className="modal-panel" style={{ maxWidth: 960 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button
              type="button"
              className={`btn btn-sm ${mode === 'slides' ? 'btn-blue' : 'btn-neutral'}`}
              onClick={() => setMode('slides')}
            >
              ルール説明（{slideIdx + 1}/{RULE_SLIDES.length}）
            </button>
            <button
              type="button"
              className={`btn btn-sm ${mode === 'demo' ? 'btn-green' : 'btn-neutral'}`}
              onClick={() => setMode('demo')}
            >
              解説付きAI実践デモ（{demoIdx + 1}/{DEMO_STEPS.length}）
            </button>
          </div>
          <button type="button" className="btn btn-sm btn-neutral" onClick={onClose}>
            スキップしてロビーへ
          </button>
        </div>

        {mode === 'slides' ? (
          <div className="surface" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span
                className="chip"
                style={{
                  backgroundColor: `var(--${slide.accent})`,
                  color: `var(--${slide.accent}-fg)`,
                }}
              >
                {slide.tag}
              </span>
              <h2>{slide.title}</h2>
            </div>

            <ul style={{ margin: 0, paddingLeft: 20, fontSize: '1.02rem', lineHeight: 1.85 }}>
              {slide.points.map((pt, i) => (
                <li key={i}>{pt}</li>
              ))}
            </ul>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, gap: 10 }}>
              <button
                type="button"
                className="btn btn-neutral"
                disabled={slideIdx === 0}
                onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
              >
                前へ
              </button>
              <div style={{ display: 'flex', gap: 6 }}>
                {RULE_SLIDES.map((s, i) => (
                  <span
                    key={s.id}
                    style={{
                      width: i === slideIdx ? 22 : 8,
                      height: 8,
                      borderRadius: 99,
                      backgroundColor: i === slideIdx ? 'var(--blue)' : 'var(--neutral-2)',
                      transition: 'width 240ms',
                    }}
                  />
                ))}
              </div>
              {slideIdx < RULE_SLIDES.length - 1 ? (
                <button type="button" className="btn btn-blue" onClick={() => setSlideIdx((i) => i + 1)}>
                  次へ
                </button>
              ) : (
                <button type="button" className="btn btn-green" onClick={() => { setDemoIdx(0); setPlaying(true); setMode('demo'); }}>
                  AI実践デモを見る
                </button>
              )}
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.6fr) minmax(240px, 1fr)', gap: 12, alignItems: 'stretch' }}>
              <div className="map-frame" style={{ aspectRatio: '1000 / 660' }}>
                <RokuganMapSvg
                  provinces={step.provinces}
                  placedTokens={step.tokens}
                  seatClans={step.clans}
                  highlightProvinceIds={step.highlightProvinces}
                  highlightBorderIds={step.highlightBorders}
                  showTerritoryLabels={false}
                />
              </div>
              <div className="surface" style={{ padding: 16, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <span className="chip" style={{ alignSelf: 'flex-start', backgroundColor: 'var(--yellow)', color: 'var(--yellow-fg)' }}>
                    {step.roundLabel}
                  </span>
                  <h3>{step.title}</h3>
                  <p style={{ fontSize: '0.92rem', lineHeight: 1.65 }}>{step.caption}</p>
                  <p className="muted" style={{ fontSize: '0.82rem', padding: 10, borderRadius: 12, background: 'var(--neutral-0)' }}>
                    コツ：{step.tip}
                  </p>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div className="muted" style={{ fontSize: '0.76rem' }}>デモ中の名誉点（参考）</div>
                  {step.scores.map((sc) => (
                    <div key={sc.seat} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.84rem' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <SeatEmblemSvg emblem={(['circle', 'diamond', 'triangle', 'hexagon', 'star'] as const)[sc.seat]} color={`var(--player-${sc.seat})`} size={14} />
                        <ClanCrestSvg clanId={sc.clanId} size={16} />
                        {sc.name}（{CLAN_MAP[sc.clanId].shortName}）
                      </span>
                      <span className="num">{sc.honor}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-sm btn-neutral"
                  disabled={demoIdx === 0}
                  onClick={() => { setPlaying(false); setDemoIdx((i) => Math.max(0, i - 1)); }}
                >
                  戻る
                </button>
                <button type="button" className="btn btn-sm btn-blue" onClick={() => setPlaying((p) => !p)}>
                  {playing ? '一時停止' : '再生'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-neutral"
                  disabled={demoIdx >= DEMO_STEPS.length - 1}
                  onClick={() => { setPlaying(false); setDemoIdx((i) => Math.min(DEMO_STEPS.length - 1, i + 1)); }}
                >
                  次へ
                </button>
              </div>
              <button type="button" className="btn btn-green" onClick={onClose}>
                デモを終えて開始準備へ
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
