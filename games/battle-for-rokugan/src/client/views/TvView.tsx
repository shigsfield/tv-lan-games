import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { CLAN_MAP, SEAT_LABELS, TOTAL_ROUNDS } from '../../shared/constants';
import type { ClanId, HostView, SeatId } from '../../shared/types';
import { audioManager } from '../audio/audioManager';
import { AppearanceModal } from '../components/AppearanceModal';
import { FinaleView } from '../components/FinaleView';
import { ClanCrestSvg, SeatEmblemSvg } from '../components/MotifIcons';
import { OnboardingOverlay } from '../components/OnboardingOverlay';
import { QuickGuideModal } from '../components/QuickGuideModal';
import { RokuganMapSvg } from '../components/RokuganMapSvg';
import type { ColorMode, ColorPackId } from '../styles/colorPacks';

interface Props {
  packId: ColorPackId;
  mode: ColorMode;
  displayMode: 'mac' | 'tv';
  onChangePack: (id: ColorPackId) => void;
  onChangeMode: (m: ColorMode) => void;
  onResetTheme: () => void;
  onToggleDisplayMode: () => void;
}

const mkId = () => `tv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

export function TvView({
  packId,
  mode,
  displayMode,
  onChangePack,
  onChangeMode,
  onResetTheme,
  onToggleDisplayMode,
}: Props) {
  const socketRef = useRef<Socket | null>(null);
  const [view, setView] = useState<HostView | null>(null);
  const [connected, setConnected] = useState(false);
  const [selectedLanUrl, setSelectedLanUrl] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [muted, setMuted] = useState(() => audioManager.isMuted());
  const [showAppearance, setShowAppearance] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [confirmLobby, setConfirmLobby] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [rouletteIdx, setRouletteIdx] = useState(0);
  const lastPresIdRef = useRef<string | null>(null);

  // Audio setup (TV plays BGM + shared SFX)
  useEffect(() => {
    audioManager.setPhoneMode(false);
    const unlockOnce = () => {
      audioManager.unlock();
      if (view?.phase === 'LOBBY') void audioManager.playBgm('lobby');
      else if (view?.phase === 'FINALE') void audioManager.playBgm('finale');
      else if (view) void audioManager.playBgm('battle');
    };
    window.addEventListener('pointerdown', unlockOnce, { once: true });
    return () => window.removeEventListener('pointerdown', unlockOnce);
  }, []);

  // Switch BGM softly by phase
  useEffect(() => {
    if (!view) return;
    if (view.phase === 'LOBBY') void audioManager.playBgm('lobby');
    else if (view.phase === 'FINALE') void audioManager.playBgm('finale');
    else void audioManager.playBgm('battle');
  }, [view?.phase]);

  // Trigger SFX on TV-first presentation events
  useEffect(() => {
    const pres = view?.activePresentation;
    if (!pres || pres.id === lastPresIdRef.current) return;
    lastPresIdRef.current = pres.id;
    if (pres.kind === 'TURN_ORDER_ROLL') audioManager.playSfx('reveal');
    else if (pres.kind === 'INITIATIVE_REVEAL') audioManager.playSfx('card');
    else if (pres.kind === 'CARD_EFFECT') audioManager.playSfx('card');
    else if (pres.kind === 'ROUND_RESOLUTION') {
      if ((pres.resolution?.raidsResolved.length ?? 0) > 0) audioManager.playSfx('raid');
      else if ((pres.resolution?.diplomacyResolved.length ?? 0) > 0) audioManager.playSfx('peace');
      else audioManager.playSfx('battle');
    }
  }, [view?.activePresentation?.id]);

  // Turn-order roulette visual tick
  useEffect(() => {
    if (view?.activePresentation?.kind !== 'TURN_ORDER_ROLL') return;
    const timer = setInterval(() => {
      setRouletteIdx((i) => i + 1);
    }, 110);
    return () => clearInterval(timer);
  }, [view?.activePresentation?.kind]);

  // Progressive Screen Wake Lock API on TV display
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const acquire = async () => {
      try {
        if ('wakeLock' in navigator && document.visibilityState === 'visible') {
          lock = await navigator.wakeLock.request('screen');
        }
      } catch {
        // non-fatal
      }
    };
    void acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      document.removeEventListener('visibilitychange', acquire);
      lock?.release().catch(() => undefined);
    };
  }, []);

  // Socket.io connection (role: host)
  useEffect(() => {
    const sock = io({ auth: { role: 'host' } });
    socketRef.current = sock;
    sock.on('connect', () => {
      setConnected(true);
      sock.emit('sync:request');
    });
    sock.on('disconnect', () => setConnected(false));
    sock.on('state:host', (v: HostView) => {
      setView(v);
      if (v.lanUrls.length > 0) {
        setSelectedLanUrl((prev) => (prev && v.lanUrls.includes(prev) ? prev : v.lanUrls[0]!));
      }
    });
    return () => {
      sock.disconnect();
      socketRef.current = null;
    };
  }, []);

  // Fetch QR Code whenever selected LAN URL changes
  useEffect(() => {
    if (!selectedLanUrl) return;
    let active = true;
    fetch(`/api/qr?url=${encodeURIComponent(selectedLanUrl)}`)
      .then((r) => r.json())
      .then((d: { ok?: boolean; dataUrl?: string }) => {
        if (active && d.ok && d.dataUrl) setQrDataUrl(d.dataUrl);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [selectedLanUrl]);

  const sendAction = (payload: Record<string, unknown>) => {
    socketRef.current?.emit('action:submit', { ...payload, actionId: mkId() }, (res: { ok?: boolean; error?: string }) => {
      if (res && !res.ok && res.error) {
        setToast(res.error);
        audioManager.playSfx('error');
        setTimeout(() => setToast(null), 2600);
      }
    });
  };

  const seatClans: Record<number, ClanId> = {};
  if (view) {
    for (const p of view.players) seatClans[p.seatId] = p.clanId;
  }

  const joinedCount = view ? view.players.filter((p) => p.joined).length : 0;

  return (
    <div className={`tv-root ${displayMode === 'tv' ? 'mode-tv' : 'mode-mac'}`}>
      {/* Top Bar */}
      <header className="tv-topbar">
        <div className="tv-brand">
          <h1 style={{ fontSize: displayMode === 'tv' ? '1.45rem' : '1.2rem' }}>
            バトル・フォー・ロクガン
          </h1>
          {view && view.phase !== 'LOBBY' && (
            <span className="chip" style={{ backgroundColor: 'var(--yellow)', color: 'var(--yellow-fg)' }}>
              {view.phase === 'FINALE' ? '決着' : `第${view.round}/${TOTAL_ROUNDS}ラウンド`}
            </span>
          )}
          <span className="chip" style={{ backgroundColor: connected ? 'var(--green)' : 'var(--coral)', color: connected ? 'var(--green-fg)' : 'var(--coral-fg)' }}>
            {connected ? '接続中' : '再接続中'}
          </span>
        </div>

        <div className="tv-actions">
          <button type="button" className="btn btn-sm btn-neutral" onClick={onToggleDisplayMode}>
            {displayMode === 'tv' ? 'Mac表示へ' : 'TV表示へ'}
          </button>
          <button type="button" className="btn btn-sm btn-neutral" onClick={() => setShowOnboarding(true)}>
            ルール・デモ
          </button>
          <button type="button" className="btn btn-sm btn-neutral" onClick={() => setShowGuide(true)}>
            早見表
          </button>
          <button type="button" className="btn btn-sm btn-neutral" onClick={() => setShowAppearance(true)}>
            外観
          </button>
          <button
            type="button"
            className="btn btn-sm btn-neutral"
            onClick={() => {
              const m = audioManager.toggleMute();
              setMuted(m);
            }}
          >
            {muted ? '音オフ' : '音オン'}
          </button>
          {view && view.phase !== 'LOBBY' && (
            <button type="button" className="btn btn-sm btn-coral" onClick={() => setConfirmLobby(true)}>
              ホームへ
            </button>
          )}
        </div>
      </header>

      {toast && <div className="reason-toast">{toast}</div>}

      {/* Constant "Waiting on Who/What" Bar */}
      {view && (
        <div className="tv-waiting-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <span className="chip" style={{ backgroundColor: 'var(--blue)', color: 'var(--blue-fg)' }}>
              {phaseLabel(view.phase)}
            </span>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {view.waitingMessage}
            </span>
          </div>
          {view.lastMove && (
            <span className="muted" style={{ fontSize: '0.82rem', whiteSpace: 'nowrap' }}>
              直前：{view.lastMove.label}
            </span>
          )}
        </div>
      )}

      {/* Main Content */}
      {!view ? (
        <div className="surface" style={{ padding: 32, textAlign: 'center' }}>
          <p>サーバーへ接続中…</p>
        </div>
      ) : view.phase === 'LOBBY' ? (
        <div className="tv-lobby-grid">
          {/* Left: Seats & Start */}
          <div className="surface" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div>
                <h2>参加大名（2〜5人・早い者勝ち）</h2>
                <p className="muted" style={{ fontSize: '0.84rem' }}>
                  席順ではなく、開戦時の抽選でプレイ順をランダム決定します
                </p>
              </div>
              <button
                type="button"
                className="btn btn-blue btn-sm"
                disabled={joinedCount >= 5}
                onClick={() => sendAction({ type: 'ADD_BOT' })}
              >
                + AI Bot追加
              </button>
            </div>

            <div className="tv-seat-list">
              {view.players.map((p) => {
                const clan = CLAN_MAP[p.clanId];
                return (
                  <div
                    key={p.seatId}
                    className="seat-card"
                    style={{
                      backgroundColor: p.joined
                        ? `color-mix(in srgb, var(--player-${p.seatId}) 22%, var(--neutral-0))`
                        : 'var(--neutral-0)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <SeatEmblemSvg emblem={p.emblem} color={p.joined ? `var(--player-${p.seatId})` : 'var(--neutral-2)'} size={16} />
                        <span>席 {SEAT_LABELS[p.seatId]}</span>
                      </span>
                      <span className="muted" style={{ fontSize: '0.76rem' }}>
                        {p.joined ? (p.isBot ? 'AI' : p.connected ? '参加中' : '離席中') : '空き席'}
                      </span>
                    </div>
                    {p.joined ? (
                      <>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <ClanCrestSvg clanId={p.clanId} size={22} />
                          <div>
                            <div>{p.name}</div>
                            <div className="muted" style={{ fontSize: '0.76rem' }}>
                              {clan.name}・{clan.abilityName}
                            </div>
                          </div>
                        </div>
                        {p.isBot && (
                          <button
                            type="button"
                            className="btn btn-sm btn-neutral"
                            style={{ alignSelf: 'flex-end' }}
                            onClick={() => sendAction({ type: 'REMOVE_BOT', seatId: p.seatId })}
                          >
                            外す
                          </button>
                        )}
                      </>
                    ) : (
                      <div className="muted" style={{ fontSize: '0.82rem', padding: '10px 0' }}>
                        スマホから選択可能
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'flex-end', alignItems: 'center' }}>
              <button type="button" className="btn btn-neutral" onClick={() => setShowOnboarding(true)}>
                ルール＆AIデモを見る
              </button>
              <button
                type="button"
                className="btn btn-green"
                disabled={joinedCount < 2}
                onClick={() => sendAction({ type: 'START_MATCH' })}
              >
                {joinedCount < 2 ? 'あと' + (2 - joinedCount) + '人必要です' : `開戦する（${joinedCount}人）`}
              </button>
            </div>
          </div>

          {/* Right: QR Discovery */}
          <div className="surface" style={{ padding: 18, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
            <h3>スマホで参加</h3>
            <p className="muted" style={{ fontSize: '0.82rem', textAlign: 'center' }}>
              同じWi-FiにつないだスマホでQRコードを読み取るか、URLを開いてください
            </p>
            {qrDataUrl && (
              <div style={{ background: '#fff', padding: 10, borderRadius: 16 }}>
                <img src={qrDataUrl} alt="スマホ参加QRコード" width={196} height={196} style={{ display: 'block' }} />
              </div>
            )}
            <div className="num" style={{ fontSize: '0.88rem', wordBreak: 'break-all', textAlign: 'center' }}>
              {selectedLanUrl || 'URL取得中…'}
            </div>
            {view.lanUrls.length > 1 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
                {view.lanUrls.map((url) => (
                  <button
                    key={url}
                    type="button"
                    className={`btn btn-sm ${selectedLanUrl === url ? 'btn-blue' : 'btn-neutral'}`}
                    onClick={() => setSelectedLanUrl(url)}
                  >
                    {url.replace(/^http:\/\//, '')}
                  </button>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              <a className="btn btn-sm btn-blue" href="/play" target="_blank" rel="noreferrer">
                このPCでスマホ画面を試す
              </a>
            </div>
          </div>
        </div>
      ) : view.phase === 'FINALE' ? (
        <FinaleView
          scores={view.finaleScores}
          stage={view.finaleStage}
          isHost
          onAdvanceStage={() => sendAction({ type: 'ADVANCE_FINALE' })}
          onRematch={() => sendAction({ type: 'REMATCH' })}
          onReturnLobby={() => sendAction({ type: 'RETURN_TO_LOBBY' })}
        />
      ) : (
        <div className="tv-main-grid">
          {/* Shared Map */}
          <div className="map-frame" style={{ aspectRatio: '1000 / 660' }}>
            <RokuganMapSvg
              provinces={view.provinces}
              placedTokens={view.placedTokens}
              seatClans={seatClans}
              territoryCardOwners={view.territoryCardOwners}
              territoryCardAvailability={view.territoryCardAvailability}
              highlightProvinceIds={view.activePresentation?.highlightProvinceIds ?? view.lastMove?.provinceIds ?? []}
              highlightBorderIds={view.lastMove?.borderIds ?? []}
            />
          </div>

          {/* Right HUD: Players + PINs + Action Log */}
          <aside style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="surface" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ fontSize: '0.96rem' }}>大名一覧・再参加PIN</h3>
                <span className="muted num" style={{ fontSize: '0.74rem' }}>
                  先手：{SEAT_LABELS[view.firstPlayerSeat]}
                </span>
              </div>
              {view.turnOrder.map((seatId) => {
                const p = view.players[seatId]!;
                const isTurn = view.currentTurnSeat === seatId;
                const pin = view.reclaimPins[seatId];
                const turnsTaken = view.placementTurnsTakenBySeat[seatId] ?? 0;
                return (
                  <div
                    key={seatId}
                    className={isTurn ? 'pulse-turn' : undefined}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 12,
                      backgroundColor: isTurn
                        ? `color-mix(in srgb, var(--player-${seatId}) 28%, var(--neutral-0))`
                        : 'var(--neutral-0)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                        <SeatEmblemSvg emblem={p.emblem} color={`var(--player-${seatId})`} size={14} />
                        <ClanCrestSvg clanId={p.clanId} size={18} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                        {p.isRonin && <span className="chip" style={{ padding: '1px 6px', fontSize: '0.7rem', background: 'var(--coral)', color: 'var(--coral-fg)' }}>浪人</span>}
                      </span>
                      <span className="num" style={{ fontSize: '0.82rem' }}>
                        {view.phase === 'PLACEMENT' ? `${turnsTaken}/5手` : `${p.provinceCount}州`}
                      </span>
                    </div>
                    <div className="muted num" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.73rem' }}>
                      <span>州{p.provinceCount} 表{p.faceupTokenCount} 斥{p.scoutCards} 修{p.shugenjaCards} 札{p.territoryCardIds.length}</span>
                      {!p.isBot && pin && <span>PIN {pin}</span>}
                    </div>
                  </div>
                );
              })}
            </div>

            {view.currentInitiativeCard && (
              <div className="surface" style={{ padding: 12 }}>
                <div className="muted" style={{ fontSize: '0.74rem' }}>今ラウンドの先手札</div>
                <div style={{ fontSize: '0.88rem' }}>{view.currentInitiativeCard.name}</div>
                <div className="muted" style={{ fontSize: '0.76rem' }}>{view.currentInitiativeCard.desc}</div>
              </div>
            )}

            <div className="surface" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <h3 style={{ fontSize: '0.92rem' }}>直近の行動履歴</h3>
              <div className="log-list">
                {[...view.logs].reverse().slice(0, 10).map((log) => (
                  <div key={log.id} className="log-row">
                    <span className="muted num" style={{ fontSize: '0.72rem', flexShrink: 0 }}>R{log.round}</span>
                    <span>{log.text}</span>
                  </div>
                ))}
                {view.logs.length === 0 && <div className="muted" style={{ fontSize: '0.8rem' }}>まだ履歴はありません</div>}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* TV-First Staged Presentation Overlays */}
      {view?.activePresentation && (
        <div className="modal-backdrop" style={{ zIndex: 50 }}>
          <div className="modal-panel" style={{ maxWidth: 680, textAlign: 'center' }}>
            <h2 style={{ marginBottom: 6 }}>{view.activePresentation.title}</h2>
            <p className="muted" style={{ marginBottom: 14 }}>{view.activePresentation.subtitle}</p>

            {view.activePresentation.kind === 'TURN_ORDER_ROLL' && view.turnOrder.length > 0 && (
              <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
                {view.turnOrder.map((seatId, idx) => {
                  const p = view.players[seatId]!;
                  const isSpot = rouletteIdx % view.turnOrder.length === idx;
                  return (
                    <div
                      key={seatId}
                      className="surface"
                      style={{
                        padding: '14px 18px',
                        backgroundColor: isSpot ? `var(--player-${seatId})` : 'var(--neutral-1)',
                        color: isSpot ? `var(--player-${seatId}-fg)` : 'var(--neutral-4)',
                        minWidth: 110,
                      }}
                    >
                      <div className="num" style={{ fontSize: '0.8rem' }}>第{idx + 1}手番</div>
                      <div style={{ fontSize: '1.05rem' }}>{p.name}</div>
                      <div style={{ fontSize: '0.78rem' }}>{CLAN_MAP[p.clanId].shortName}</div>
                    </div>
                  );
                })}
              </div>
            )}

            {view.activePresentation.kind === 'ROUND_RESOLUTION' && view.activePresentation.resolution && (
              <div style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 8, maxHeight: '50dvh', overflowY: 'auto' }}>
                {view.activePresentation.resolution.raidsResolved.map((r, i) => (
                  <div key={`r_${i}`} className="surface" style={{ padding: 10, backgroundColor: 'color-mix(in srgb, var(--coral) 25%, var(--neutral-0))' }}>
                    襲撃焦土化：「{r.provinceName}」（{view.players[r.seatId]?.name}）
                  </div>
                ))}
                {view.activePresentation.resolution.diplomacyResolved.map((d, i) => (
                  <div key={`d_${i}`} className="surface" style={{ padding: 10, backgroundColor: 'color-mix(in srgb, var(--green) 25%, var(--neutral-0))' }}>
                    外交平和化：「{d.provinceName}」（{view.players[d.seatId]?.name}）
                  </div>
                ))}
                {view.activePresentation.resolution.battles.map((b, i) => (
                  <div key={`b_${i}`} className="surface" style={{ padding: 10, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <span>{b.provinceName}</span>
                    <span style={{ fontSize: '0.86rem' }}>{b.note}</span>
                  </div>
                ))}
                {view.activePresentation.resolution.territoriesClaimed.map((c, i) => (
                  <div key={`c_${i}`} className="surface" style={{ padding: 10, backgroundColor: 'color-mix(in srgb, var(--yellow) 25%, var(--neutral-0))' }}>
                    地方制圧：{view.players[c.seatId]?.name} が「{c.territoryName}」の札を獲得！
                  </div>
                ))}
                {view.activePresentation.resolution.battles.length === 0 &&
                  view.activePresentation.resolution.raidsResolved.length === 0 &&
                  view.activePresentation.resolution.diplomacyResolved.length === 0 && (
                    <div className="muted" style={{ textAlign: 'center', padding: 16 }}>静かなラウンドでした（合戦なし）</div>
                  )}
              </div>
            )}

            <button
              type="button"
              className="btn btn-sm btn-neutral"
              style={{ marginTop: 14 }}
              onClick={() => socketRef.current?.emit('presentation:skip')}
            >
              スキップ
            </button>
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
      {showOnboarding && <OnboardingOverlay onClose={() => setShowOnboarding(false)} />}

      {confirmLobby && (
        <div className="modal-backdrop" onClick={() => setConfirmLobby(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 420 }}>
            <h3 style={{ marginBottom: 8 }}>ホーム（ロビー）へ戻りますか？</h3>
            <p className="muted" style={{ fontSize: '0.88rem', marginBottom: 16 }}>
              現在の試合を中断し、全端末をロビー画面へ戻します。
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-neutral" onClick={() => setConfirmLobby(false)}>続ける</button>
              <button
                type="button"
                className="btn btn-coral"
                onClick={() => {
                  setConfirmLobby(false);
                  sendAction({ type: 'RETURN_TO_LOBBY' });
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

function phaseLabel(phase: HostView['phase']): string {
  switch (phase) {
    case 'LOBBY': return '参加受付';
    case 'TURN_ORDER_ROLL': return '順番抽選';
    case 'SETUP_CHOICE': return '初期配置';
    case 'UPKEEP_DRAGON': return '龍の慧眼';
    case 'UPKEEP_TERRITORY': return '地方札';
    case 'PLACEMENT': return '配置中';
    case 'RESOLUTION': return '解決中';
    case 'FINALE': return '結果発表';
  }
}
