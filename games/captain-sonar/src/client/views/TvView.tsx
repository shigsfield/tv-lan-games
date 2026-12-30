import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  ALL_SEATS,
  BOT_PERSONA_CYCLE,
  BOT_PERSONA_LABELS,
  coordLabel,
  DIRECTION_DEFS,
  MAX_ENERGY,
  MAX_HP,
  SEAT_DEFS,
} from '../../shared/constants';
import type { ActionPayload, BotPersona, HostView, PublicMoveRecord, SeatId } from '../../shared/types';
import { audioManager } from '../audio/audioManager';
import { AppearanceModal } from '../components/AppearanceModal';
import { FinaleView } from '../components/FinaleView';
import { MineBuoySvg, ResourceCrystalSvg, SubEmblemSvg } from '../components/MotifIcons';
import { OceanMapSvg } from '../components/OceanMapSvg';
import { OnboardingOverlay } from '../components/OnboardingOverlay';
import { QuickGuideModal } from '../components/QuickGuideModal';
import type { ColorMode, ColorPackId } from '../styles/colorPacks';

interface Props {
  packId: ColorPackId;
  mode: ColorMode;
  displayMode: 'mac' | 'tv';
  onChangePack: (id: ColorPackId) => void;
  onChangeMode: (mode: ColorMode) => void;
  onResetTheme: () => void;
  onToggleDisplayMode: () => void;
}

function makeActionId(prefix: string): string {
  return `tv_${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function formatMoveBadge(m: PublicMoveRecord): { text: string; cls: string } {
  if (m.direction === 'REBOOT') return { text: '再浮上', cls: 'reboot' };
  if (m.direction === 'SILENT') {
    return {
      text: m.resourcePing === 'CORE' ? '？コア' : m.resourcePing === 'RING' ? '？資源' : '？無音',
      cls: 'silent',
    };
  }
  const d = DIRECTION_DEFS[m.direction];
  const ping = m.resourcePing === 'CORE' ? '★' : m.resourcePing === 'RING' ? '◆' : '';
  return {
    text: `${d.arrow}${d.short}${ping}`,
    cls: m.resourcePing === 'CORE' ? 'core' : m.resourcePing === 'RING' ? 'ring' : '',
  };
}

export function TvView({
  packId,
  mode,
  displayMode,
  onChangePack,
  onChangeMode,
  onResetTheme,
  onToggleDisplayMode,
}: Props) {
  const [view, setView] = useState<HostView | null>(null);
  const [qrUrl, setQrUrl] = useState<string>('');
  const [selectedLanUrl, setSelectedLanUrl] = useState<string>('');
  const [muted, setMuted] = useState(() => audioManager.isMuted());
  const [showAppearance, setShowAppearance] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [onboardingTab, setOnboardingTab] = useState<'slides' | 'demo' | null>(null);
  const [confirmLobby, setConfirmLobby] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [revealedPin, setRevealedPin] = useState<{ seatId: SeatId; pin: string } | null>(null);
  const pinHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const lastPresIdRef = useRef<string | null>(null);

  const hideRevealedPin = () => {
    if (pinHideTimerRef.current) {
      clearTimeout(pinHideTimerRef.current);
      pinHideTimerRef.current = null;
    }
    setRevealedPin(null);
  };

  const requestRevealPin = (seatId: SeatId) => {
    audioManager.unlock();
    if (revealedPin?.seatId === seatId) {
      hideRevealedPin();
      return;
    }
    socketRef.current?.emit(
      'host:revealPin',
      { seatId },
      (res?: { ok?: boolean; seatId?: SeatId; pin?: string; expiresInMs?: number; error?: string }) => {
        if (!res?.ok || !res.pin) {
          setErrorBanner(res?.error ?? 'PINを表示できませんでした');
          return;
        }
        hideRevealedPin();
        setRevealedPin({ seatId, pin: res.pin });
        pinHideTimerRef.current = setTimeout(() => {
          setRevealedPin(null);
          pinHideTimerRef.current = null;
        }, res.expiresInMs ?? 12_000);
      }
    );
  };

  useEffect(() => {
    audioManager.setPhoneMode(false);
    const socket = io({
      auth: { role: 'host' },
      reconnection: true,
    });
    socketRef.current = socket;

    socket.on('state:host', (next: HostView) => {
      setView(next);
      if (next.lanUrls.length > 0) {
        setSelectedLanUrl((prev) => (prev && next.lanUrls.includes(prev) ? prev : next.lanUrls[0]!));
      }
    });

    socket.on('connect', () => {
      socket.emit('sync:request');
    });

    const onVis = () => {
      if (document.visibilityState === 'visible') {
        socket.emit('sync:request');
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      if (pinHideTimerRef.current) {
        clearTimeout(pinHideTimerRef.current);
        pinHideTimerRef.current = null;
      }
      document.removeEventListener('visibilitychange', onVis);
      socket.disconnect();
    };
  }, []);

  // Screen Wake Lock for host Mac/TV display
  useEffect(() => {
    let sentinel: { release: () => Promise<void> } | null = null;
    const acquire = async () => {
      try {
        if ('wakeLock' in navigator && (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock) {
          sentinel = await (navigator as unknown as { wakeLock: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock.request('screen');
          setWakeLockActive(true);
        }
      } catch {
        setWakeLockActive(false);
      }
    };
    void acquire();
    const onVis = () => {
      if (document.visibilityState === 'visible') void acquire();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      sentinel?.release().catch(() => undefined);
    };
  }, []);

  // Fetch QR Data URL
  useEffect(() => {
    if (!selectedLanUrl) return;
    let alive = true;
    fetch(`/api/qr?url=${encodeURIComponent(selectedLanUrl)}`)
      .then((r) => r.json())
      .then((data: { ok?: boolean; dataUrl?: string }) => {
        if (alive && data.ok && data.dataUrl) setQrUrl(data.dataUrl);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [selectedLanUrl]);

  // BGM & staged presentation SFX
  useEffect(() => {
    if (!view) return;
    if (view.phase === 'LOBBY') {
      void audioManager.playBgm('lobby');
    } else if (view.phase === 'FINALE') {
      void audioManager.playBgm('finale');
    } else {
      void audioManager.playBgm('stealth');
    }

    const pres = view.presentation;
    if (pres && pres.id !== lastPresIdRef.current) {
      lastPresIdRef.current = pres.id;
      if (pres.kind === 'TORPEDO_STRIKE') {
        const hasHit = (pres.blastHits?.length ?? 0) > 0;
        audioManager.playSfx(hasHit ? 'hit' : 'torpedo');
      } else if (pres.kind === 'SONAR_SCAN') {
        audioManager.playSfx('ping');
      } else if (pres.kind === 'MINEFIELD_SHRINK') {
        audioManager.playSfx('alarm');
      } else if (pres.kind === 'TURN_ORDER_ROLL') {
        audioManager.playSfx('turn');
      } else {
        audioManager.playSfx('confirm');
      }
    }
  }, [view]);

  const sendAction = (action: ActionPayload) => {
    audioManager.unlock();
    setErrorBanner(null);
    socketRef.current?.emit('action:submit', action, (res?: { ok?: boolean; error?: string }) => {
      if (res && !res.ok && res.error) {
        setErrorBanner(res.error);
        audioManager.playSfx('error');
      }
    });
  };

  const skipPresentation = () => {
    audioManager.unlock();
    socketRef.current?.emit('presentation:skip');
  };

  const handleToggleMute = () => {
    const next = audioManager.toggleMute();
    setMuted(next);
  };

  if (!view) {
    return (
      <div className={`tv-root mode-${displayMode}`} style={{ justifyContent: 'center', alignItems: 'center' }}>
        <p className="muted">サーバーに接続中...</p>
      </div>
    );
  }

  const joinedCount = view.players.filter((p) => p.joined).length;
  const pres = view.presentation;

  return (
    <div className={`tv-root mode-${displayMode}`} onClick={() => audioManager.unlock()}>
      {/* Top Bar */}
      <header className="tv-topbar">
        <div className="tv-brand">
          <SubEmblemSvg emblem="orca" color="var(--blue)" size={28} />
          <div>
            <h1 style={{ fontSize: displayMode === 'tv' ? '1.35rem' : '1.15rem', lineHeight: 1.2 }}>
              キャプテン・ソナー：深海四つ巴戦
            </h1>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 2, fontSize: '0.78rem' }}>
              <span className="muted">
                {view.phase === 'LOBBY'
                  ? 'ロビー待機'
                  : view.phase === 'FINALE'
                    ? '決着・結果開示'
                    : `第 ${view.round} / ${view.maxRounds} ラウンド`}
              </span>
              {view.mineRing > 0 && (
                <span style={{ color: 'var(--text-coral)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  <MineBuoySvg size={13} /> 機雷封鎖 第{view.mineRing}段階
                </span>
              )}
              {wakeLockActive && <span className="muted">画面点灯維持</span>}
            </div>
          </div>
        </div>

        <div className="tv-actions">
          <button type="button" className="btn btn-sm btn-neutral" onClick={onToggleDisplayMode}>
            {displayMode === 'tv' ? 'TV表示' : 'Mac表示'}
          </button>
          <button type="button" className="btn btn-sm btn-purple" onClick={() => setOnboardingTab('slides')}>
            ルール・デモ
          </button>
          <button type="button" className="btn btn-sm btn-neutral" onClick={() => setShowGuide(true)}>
            早見表
          </button>
          <button type="button" className="btn btn-sm btn-neutral" onClick={() => setShowAppearance(true)}>
            外観
          </button>
          <button type="button" className="btn btn-sm btn-neutral" onClick={handleToggleMute}>
            {muted ? '消音中' : '音声ON'}
          </button>
          {view.phase !== 'LOBBY' && (
            <button type="button" className="btn btn-sm btn-coral" onClick={() => setConfirmLobby(true)}>
              ホームへ
            </button>
          )}
        </div>
      </header>

      {/* Waiting-on Banner */}
      <div className="tv-waiting-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: 999,
              backgroundColor: pres ? 'var(--yellow)' : 'var(--green)',
              flexShrink: 0,
            }}
          />
          <span style={{ fontSize: '0.94rem' }}>{view.waitingText}</span>
        </div>
        {errorBanner && (
          <span className="chip" style={{ backgroundColor: 'var(--coral)', color: 'var(--coral-fg)' }}>
            {errorBanner}
          </span>
        )}
        {pres && (
          <button type="button" className="btn btn-sm btn-neutral" onClick={skipPresentation}>
            演出を進める
          </button>
        )}
      </div>

      {/* Main Content */}
      {view.phase === 'LOBBY' ? (
        <div className="tv-lobby-grid">
          <div className="surface" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <h2 style={{ fontSize: '1.15rem' }}>潜水艦エントリー（早い者勝ち・最大4隻）</h2>
              <span className="num muted">{joinedCount} / 4</span>
            </div>

            <div className="tv-seat-list">
              {ALL_SEATS.map((seatId) => {
                const p = view.players.find((pl) => pl.seatId === seatId)!;
                const def = SEAT_DEFS[seatId]!;
                const nextPersona: BotPersona =
                  BOT_PERSONA_CYCLE[(BOT_PERSONA_CYCLE.indexOf(p.botPersona) + 1) % BOT_PERSONA_CYCLE.length]!;
                return (
                  <div key={seatId} className="seat-card">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <SubEmblemSvg emblem={def.emblem} color={def.tokenVar} size={28} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '0.98rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {p.joined ? p.name : def.defaultName}
                        </div>
                        <div className="muted" style={{ fontSize: '0.76rem' }}>
                          {p.joined
                            ? p.isBot
                              ? `AI (${BOT_PERSONA_LABELS[p.botPersona].short})`
                              : p.connected
                                ? '接続中'
                                : '再接続待ち'
                            : '空き枠'}
                        </div>
                      </div>
                    </div>

                    {p.joined && !p.isBot && (
                      <div style={{ fontSize: '0.8rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                        <span className="muted">再参加PIN</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span className="num chip" style={{ padding: '2px 8px' }}>
                            {revealedPin?.seatId === seatId ? revealedPin.pin : '••••'}
                          </span>
                          <button
                            type="button"
                            className="btn btn-sm btn-neutral"
                            style={{ minHeight: 28, padding: '2px 8px', fontSize: '0.72rem' }}
                            onClick={() => requestRevealPin(seatId as SeatId)}
                          >
                            {revealedPin?.seatId === seatId ? '隠す' : '表示'}
                          </button>
                        </div>
                      </div>
                    )}

                    {!p.joined ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-blue"
                        onClick={() =>
                          sendAction({
                            actionId: makeActionId('bot'),
                            type: 'ADD_BOT',
                            seatId: seatId as SeatId,
                            persona: BOT_PERSONA_CYCLE[seatId % BOT_PERSONA_CYCLE.length],
                          })
                        }
                      >
                        + AIを追加
                      </button>
                    ) : p.isBot ? (
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-neutral"
                          style={{ flex: 1 }}
                          onClick={() =>
                            sendAction({
                              actionId: makeActionId('bot_cycle'),
                              type: 'ADD_BOT',
                              seatId: seatId as SeatId,
                              persona: nextPersona,
                            })
                          }
                        >
                          {BOT_PERSONA_LABELS[p.botPersona].short}AI 切替
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-coral"
                          onClick={() =>
                            sendAction({
                              actionId: makeActionId('bot_rm'),
                              type: 'REMOVE_BOT',
                              seatId: seatId as SeatId,
                            })
                          }
                        >
                          外す
                        </button>
                      </div>
                    ) : (
                      <span className="chip" style={{ backgroundColor: 'var(--green)', color: 'var(--green-fg)', alignSelf: 'flex-start' }}>
                        参加済み
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 4 }}>
              <button
                type="button"
                className="btn btn-green"
                style={{ minWidth: 210 }}
                disabled={joinedCount < 2}
                onClick={() => sendAction({ actionId: makeActionId('start'), type: 'START_MATCH' })}
              >
                作戦開始（{joinedCount}隻で出撃）
              </button>
              <button
                type="button"
                className="btn btn-purple"
                onClick={() => setOnboardingTab('demo')}
              >
                先にAI実践デモを見る
              </button>
            </div>
            {joinedCount < 2 && (
              <p className="muted" style={{ fontSize: '0.84rem' }}>
                ※ 2隻以上参加すると開始できます（空き枠にAIを追加して1人でも遊べます）
              </p>
            )}
          </div>

          <div className="surface" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
            <h2 style={{ fontSize: '1.1rem', alignSelf: 'flex-start' }}>スマホで参加（同じWi-Fi）</h2>
            {qrUrl ? (
              <img
                src={qrUrl}
                alt="スマホ参加用QRコード"
                style={{ width: 200, height: 200, borderRadius: 14, backgroundColor: '#fff', padding: 6 }}
              />
            ) : (
              <div style={{ width: 200, height: 200, borderRadius: 14, backgroundColor: 'var(--neutral-0)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <span className="muted">QR準備中</span>
              </div>
            )}
            <div className="num" style={{ fontSize: '0.92rem', wordBreak: 'break-all', textAlign: 'center' }}>
              {selectedLanUrl || 'http://localhost:3000/play'}
            </div>
            {view.lanUrls.length > 1 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
                {view.lanUrls.map((u) => (
                  <button
                    key={u}
                    type="button"
                    className={`btn btn-sm ${u === selectedLanUrl ? 'btn-blue' : 'btn-neutral'}`}
                    onClick={() => setSelectedLanUrl(u)}
                  >
                    {u.replace('http://', '').replace('/play', '')}
                  </button>
                ))}
              </div>
            )}
            <p className="muted" style={{ fontSize: '0.82rem', textAlign: 'center' }}>
              TVに潜水艦は1隻も映りません。<br />自分の位置と秘密目標は各スマホだけに届きます。
            </p>
          </div>
        </div>
      ) : view.phase === 'FINALE' ? (
        <FinaleView
          scores={view.finaleScores}
          stage={view.finaleStage}
          isHost={true}
          onAdvanceStage={() => sendAction({ actionId: makeActionId('fin'), type: 'ADVANCE_FINALE' })}
          onRematch={() => sendAction({ actionId: makeActionId('rematch'), type: 'REMATCH' })}
          onReturnLobby={() => sendAction({ actionId: makeActionId('lobby'), type: 'RETURN_TO_LOBBY' })}
        />
      ) : (
        <div className="tv-main-grid">
          {/* Center: Strictly Hidden-Position 10x10 Ocean Map */}
          <div className="map-frame">
            {pres && (
              <div className="presentation-banner">
                <div>
                  <div style={{ fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                    {pres.kind === 'TORPEDO_STRIKE' && <span className="chip" style={{ backgroundColor: 'var(--coral)', color: 'var(--coral-fg)' }}>魚雷</span>}
                    {pres.kind === 'SONAR_SCAN' && <span className="chip" style={{ backgroundColor: 'var(--purple)', color: 'var(--purple-fg)' }}>ソナー</span>}
                    {pres.kind === 'MINEFIELD_SHRINK' && <span className="chip" style={{ backgroundColor: 'var(--coral)', color: 'var(--coral-fg)' }}>機雷</span>}
                    {pres.kind === 'TURN_ORDER_ROLL' && <span className="chip" style={{ backgroundColor: 'var(--yellow)', color: 'var(--yellow-fg)' }}>抽選</span>}
                    <span>{pres.title}</span>
                  </div>
                  <p className="muted" style={{ fontSize: '0.88rem', marginTop: 2 }}>{pres.subtitle}</p>
                </div>
                <button type="button" className="btn btn-sm btn-neutral" onClick={skipPresentation}>
                  次へ
                </button>
              </div>
            )}

            <OceanMapSvg
              mode="tv"
              mineRing={view.mineRing}
              round={view.round}
              lastBlast={view.lastBlast}
              activeBlastTarget={pres?.kind === 'TORPEDO_STRIKE' ? pres.blastTarget ?? null : null}
              activeBlastHasHit={Boolean(pres?.blastHits && pres.blastHits.length > 0)}
              highlightSector={pres?.highlightSector ?? view.lastHighlightSector}
              highlightCore={Boolean(pres?.highlightCore)}
            />

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, padding: '8px 14px', fontSize: '0.8rem', alignItems: 'center' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <ResourceCrystalSvg size={14} /> 中央コア（+2点/+1EN）
              </span>
              <span className="muted">◆ 外周資源（+1点）</span>
              <span className="muted">★ 位置秘匿中（潜水艦はスマホのみ表示）</span>
              {view.lastBlast && (
                <span className="num" style={{ marginLeft: 'auto' }}>
                  直前魚雷：{coordLabel(view.lastBlast.target)}
                </span>
              )}
            </div>
          </div>

          {/* Right: 4 Sub Vector History Cards + Public Log */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {view.activeSeats.map((seatId) => {
              const p = view.players.find((pl) => pl.seatId === seatId)!;
              const def = SEAT_DEFS[seatId]!;
              const isActing = view.phase === 'TACTICAL' && view.currentTurnSeat === seatId;
              const confirmed =
                view.phase === 'DEPLOY'
                  ? p.deployConfirmed
                  : view.phase === 'NAVIGATION'
                    ? p.moveConfirmed
                    : false;

              return (
                <div
                  key={seatId}
                  className={`surface ${isActing ? 'pulse-turn' : ''}`}
                  style={{
                    padding: 12,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    outline: isActing ? `2.5px solid var(--player-${seatId})` : 'none',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      <SubEmblemSvg emblem={def.emblem} color={def.tokenVar} size={22} />
                      <span style={{ fontSize: '0.96rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {p.name}
                      </span>
                      {p.isBot && <span className="muted" style={{ fontSize: '0.72rem' }}>AI</span>}
                    </div>
                    <span className="num" style={{ fontSize: '1.15rem' }}>{p.publicScore}点</span>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', fontSize: '0.8rem' }}>
                    <span className="num">HP {p.hp}/{MAX_HP}</span>
                    <span className="num">EN {p.energy}/{MAX_ENERGY}</span>
                    {!p.isBot && (
                      <div style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <span className="num muted">
                          PIN {revealedPin?.seatId === seatId ? revealedPin.pin : '••••'}
                        </span>
                        <button
                          type="button"
                          className="btn btn-sm btn-neutral"
                          style={{ minHeight: 24, padding: '1px 7px', fontSize: '0.7rem' }}
                          onClick={() => requestRevealPin(seatId as SeatId)}
                        >
                          {revealedPin?.seatId === seatId ? '隠す' : '表示'}
                        </button>
                      </div>
                    )}
                    {confirmed && (
                      <span className="chip" style={{ backgroundColor: 'var(--green)', color: 'var(--green-fg)', padding: '1px 7px', fontSize: '0.72rem' }}>
                        入力済
                      </span>
                    )}
                    {isActing && (
                      <span className="chip" style={{ backgroundColor: 'var(--blue)', color: 'var(--blue-fg)', padding: '1px 7px', fontSize: '0.72rem' }}>
                        手番
                      </span>
                    )}
                  </div>

                  <div className="vector-strip">
                    {p.publicMoves.length === 0 ? (
                      <span className="muted" style={{ fontSize: '0.76rem' }}>移動履歴なし</span>
                    ) : (
                      p.publicMoves.map((m, idx) => {
                        const b = formatMoveBadge(m);
                        return (
                          <span key={idx} className={`vector-badge num ${b.cls}`}>
                            <span style={{ opacity: 0.65 }}>{m.round}:</span>
                            {b.text}
                          </span>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}

            <div className="surface" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span className="muted" style={{ fontSize: '0.8rem' }}>直近の無線・作戦ログ</span>
              <div className="log-list">
                {view.publicLog.slice(0, 10).map((entry) => (
                  <div key={entry.id} className="log-row">
                    <span className="num muted" style={{ flexShrink: 0 }}>R{entry.round}</span>
                    <span>{entry.text}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      {showAppearance && (
        <AppearanceModal
          packId={packId}
          mode={mode}
          onChangePack={onChangePack}
          onChangeMode={onChangeMode}
          onReset={onResetTheme}
          onClose={() => setShowAppearance(false)}
        />
      )}
      {showGuide && <QuickGuideModal onClose={() => setShowGuide(false)} />}
      {onboardingTab && (
        <OnboardingOverlay initialTab={onboardingTab} onClose={() => setOnboardingTab(null)} />
      )}
      {confirmLobby && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setConfirmLobby(false)}>
          <div className="modal-panel" style={{ maxWidth: 420, display: 'flex', flexDirection: 'column', gap: 12 }} onClick={(e) => e.stopPropagation()}>
            <h2>ロビーへ戻りますか？</h2>
            <p className="muted" style={{ fontSize: '0.9rem' }}>
              現在の試合を中断して、参加者全員をロビー画面へ戻します。
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-neutral" onClick={() => setConfirmLobby(false)}>キャンセル</button>
              <button
                type="button"
                className="btn btn-coral"
                onClick={() => {
                  sendAction({ actionId: makeActionId('home'), type: 'RETURN_TO_LOBBY' });
                  setConfirmLobby(false);
                }}
              >
                ロビーへ戻る
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
