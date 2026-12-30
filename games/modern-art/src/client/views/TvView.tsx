import React, { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  ARTIST_ORDER,
  ARTISTS,
  AUCTION_TYPES,
  MAX_SEATS,
  MIN_PLAYERS,
  SEAT_DEFS,
  formatG,
} from '../../shared/constants';
import type { HostGameView, PresentationEvent } from '../../shared/types';
import { audioManager } from '../audio/audioManager';
import { AppearanceModal } from '../components/AppearanceModal';
import { FinaleView } from '../components/FinaleView';
import { GalleryBoardSvg } from '../components/GalleryBoardSvg';
import { ArtistMotifSvg, AuctionTypeBadge, SeatEmblem } from '../components/MotifIcons';
import { OnboardingOverlay } from '../components/OnboardingOverlay';
import type { ColorMode, ColorPackId } from '../styles/colorPacks';

interface TvViewProps {
  packId: ColorPackId;
  colorMode: ColorMode;
  displayMode: 'mac' | 'tv';
  onChangePack: (p: ColorPackId) => void;
  onChangeColorMode: (m: ColorMode) => void;
  onResetTheme: () => void;
  onChangeDisplayMode: (d: 'mac' | 'tv') => void;
}

export const TvView: React.FC<TvViewProps> = ({
  packId,
  colorMode,
  displayMode,
  onChangePack,
  onChangeColorMode,
  onResetTheme,
  onChangeDisplayMode,
}) => {
  const [view, setView] = useState<HostGameView | null>(null);
  const [connected, setConnected] = useState(false);
  const [muted, setMuted] = useState(() => audioManager.isMuted());
  const [showAppearance, setShowAppearance] = useState(false);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [confirmHome, setConfirmHome] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [gavelLeft, setGavelLeft] = useState<number | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const doneEventIdRef = useRef<string | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    audioManager.playSfx('invalid');
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  };

  // Screen Wake Lock (progressive enhancement on secure localhost context)
  useEffect(() => {
    let active = true;
    const requestLock = async () => {
      try {
        if ('wakeLock' in navigator && document.visibilityState === 'visible') {
          const lock = await (navigator as unknown as {
            wakeLock: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
          }).wakeLock.request('screen');
          if (active) wakeLockRef.current = lock;
        }
      } catch {
        // Ignore unsupported or denied wakeLock gracefully
      }
    };
    void requestLock();
    const onVis = () => {
      if (document.visibilityState === 'visible') void requestLock();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVis);
      void wakeLockRef.current?.release().catch(() => {});
    };
  }, []);

  // Connect Socket.io as /tv host
  useEffect(() => {
    audioManager.setPhoneMode(false);
    const socket = io({
      auth: { role: 'tv' },
      reconnection: true,
    });
    socketRef.current = socket;

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('tv:state', (next: HostGameView) => {
      setView(next);
    });

    const unlockOnce = () => {
      audioManager.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce);
    window.addEventListener('keydown', unlockOnce);

    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
      socket.disconnect();
      audioManager.stopBgm(200);
    };
  }, []);

  // BGM selection synced with phase
  useEffect(() => {
    if (!view) return;
    if (view.phase === 'LOBBY' || view.phase === 'BRIEFING') {
      void audioManager.playBgm('lobby');
    } else if (view.phase === 'FINALE') {
      void audioManager.playBgm('finale');
    } else if (view.phase.startsWith('AUCTION_')) {
      void audioManager.playBgm('auction');
    } else {
      void audioManager.playBgm('gallery');
    }
  }, [view?.phase]);

  // TV-first presentation acknowledgment & SFX
  useEffect(() => {
    const evt: PresentationEvent | null = view?.activePresentation ?? null;
    if (!evt) return;
    if (doneEventIdRef.current === evt.id) return;

    if (evt.kind === 'AUCTION_SOLD' || evt.kind === 'SEALED_REVEAL') {
      audioManager.playSfx('gavel');
    } else if (evt.kind === 'SEASON_SETTLEMENT') {
      audioManager.playSfx('seasonEnd');
    } else if (evt.kind === 'FINALE_START') {
      audioManager.playSfx('finale');
    } else if (evt.kind === 'TURN_ORDER_ROULETTE') {
      audioManager.playSfx('cardPlay');
    }

    const timer = setTimeout(() => {
      doneEventIdRef.current = evt.id;
      socketRef.current?.emit('tv:presentationDone', { eventId: evt.id });
    }, evt.durationMs);
    return () => clearTimeout(timer);
  }, [view?.activePresentation?.id]);

  // Live gavel countdown display during OPEN auction
  useEffect(() => {
    const deadline = view?.auction?.openGavelDeadlineMs ?? null;
    if (!deadline || view?.phase !== 'AUCTION_OPEN') {
      setGavelLeft(null);
      return;
    }
    const tick = () => {
      setGavelLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [view?.auction?.openGavelDeadlineMs, view?.phase]);

  const emitAck = (event: string, payload?: unknown) => {
    audioManager.unlock();
    audioManager.playSfx('tap');
    socketRef.current?.emit(event, payload ?? {}, (res?: { ok?: boolean; error?: string }) => {
      if (res && res.ok === false && res.error) {
        showToast(res.error);
      }
    });
  };

  const handleToggleMute = () => {
    audioManager.unlock();
    setMuted(audioManager.toggleMute());
  };

  const occupiedCount = view ? view.players.filter((p) => p.occupied).length : 0;
  const playerMap = new Map((view?.players ?? []).map((p) => [p.seatIndex, p]));
  const canStart = occupiedCount >= MIN_PLAYERS;

  const isOnboardingOpen = Boolean(view && view.phase === 'BRIEFING') || showRulesModal;

  return (
    <div className={`tv-shell mode-${displayMode}`}>
      {/* Top Bar */}
      <header className="tv-topbar">
        <div className="tv-topbar-group">
          <span style={{ fontSize: 'var(--heading-lg)', letterSpacing: '0.02em' }}>
            モダンアート
          </span>
          <span className="mono-badge num">
            {view ? (view.phase === 'LOBBY' ? 'ロビー' : view.phase === 'FINALE' ? '最終決算' : `シーズン ${view.seasonIndex + 1}/4`) : '接続中…'}
          </span>
          {!connected && <span className="reason-toast">サーバー再接続中…</span>}
        </div>

        <div className="tv-topbar-group">
          <div className="seg-track" role="group" aria-label="表示モード切替">
            <button
              type="button"
              className="seg-btn"
              aria-pressed={displayMode === 'mac'}
              onClick={() => onChangeDisplayMode('mac')}
            >
              Mac表示
            </button>
            <button
              type="button"
              className="seg-btn"
              aria-pressed={displayMode === 'tv'}
              onClick={() => onChangeDisplayMode('tv')}
            >
              TV表示
            </button>
          </div>

          <button
            type="button"
            className="btn btn-neutral btn-sm"
            onClick={() => {
              audioManager.unlock();
              audioManager.playSfx('tap');
              setShowRulesModal(true);
            }}
          >
            ルール・デモ
          </button>

          <button
            type="button"
            className="btn btn-neutral btn-sm"
            onClick={() => {
              audioManager.unlock();
              audioManager.playSfx('tap');
              setShowAppearance(true);
            }}
          >
            外観
          </button>

          <button
            type="button"
            className="btn btn-neutral btn-sm"
            onClick={handleToggleMute}
          >
            {muted ? '音 OFF' : '音 ON'}
          </button>

          {view && view.phase !== 'LOBBY' && (
            <button
              type="button"
              className="btn btn-coral btn-sm"
              onClick={() => setConfirmHome(true)}
            >
              ホームへ
            </button>
          )}
        </div>
      </header>

      {/* Always-visible waiting status banner */}
      {view && (
        <div className="status-banner">
          <span className="pulse-dot" />
          <span style={{ flex: 1, minWidth: 0 }}>{view.statusText}</span>
          {gavelLeft !== null && view.phase === 'AUCTION_OPEN' && (
            <span className="mono-badge num" style={{ backgroundColor: 'var(--yellow)', color: 'var(--yellow-fg)' }}>
              ハンマー残り {gavelLeft}秒
            </span>
          )}
        </div>
      )}

      {toast && <div className="reason-toast" role="alert">{toast}</div>}

      {/* Main Content */}
      {!view ? (
        <div className="surface" style={{ padding: 32, textAlign: 'center' }}>
          サーバーへ接続しています…
        </div>
      ) : view.phase === 'LOBBY' ? (
        <main className="tv-main-grid">
          {/* Left: 5-seat gallery lobby */}
          <section className="surface" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 20 }}>参加席（{occupiedCount} / {MAX_SEATS}人）</h2>
                <div className="muted" style={{ fontSize: 13 }}>
                  座席は早い者勝ち・プレイ順は試合開始時にランダム抽選します
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-neutral btn-sm"
                  disabled={occupiedCount >= MAX_SEATS}
                  onClick={() => emitAck('lobby:fillBots', { targetCount: Math.max(4, occupiedCount + 1) })}
                >
                  AIで空席を埋める
                </button>
                <button
                  type="button"
                  className="btn btn-neutral btn-sm"
                  disabled={occupiedCount >= MAX_SEATS}
                  onClick={() => emitAck('lobby:addBot', {})}
                >
                  + AI追加
                </button>
              </div>
            </div>

            <div className="seat-grid">
              {view.players.map((p) => (
                <div
                  key={p.seatIndex}
                  style={{
                    padding: 14,
                    borderRadius: 14,
                    backgroundColor: 'var(--neutral-0)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    minHeight: 112,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <SeatEmblem seatIndex={p.seatIndex} size={20} />
                      <span className="muted num" style={{ fontSize: 12 }}>{SEAT_DEFS[p.seatIndex]?.label}</span>
                    </span>
                    {p.occupied && !p.isBot && p.pin && (
                      <span className="mono-badge num" style={{ fontSize: 11 }}>
                        PIN {p.pin}
                      </span>
                    )}
                  </div>

                  {p.occupied ? (
                    <>
                      <div style={{ fontSize: 16 }}>
                        {p.displayName}
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto' }}>
                        <span className="muted" style={{ fontSize: 12 }}>
                          {p.isBot ? 'AIプレイヤー' : p.connected ? '接続中' : '切断中'}
                        </span>
                        {p.isBot && (
                          <button
                            type="button"
                            className="btn btn-neutral btn-sm"
                            style={{ minHeight: 30, padding: '2px 10px', fontSize: 12 }}
                            onClick={() => emitAck('lobby:removeBot', { seatIndex: p.seatIndex })}
                          >
                            外す
                          </button>
                        )}
                      </div>
                    </>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 'auto' }}>
                      <span className="muted" style={{ fontSize: 13 }}>空き席</span>
                      <button
                        type="button"
                        className="btn btn-neutral btn-sm"
                        style={{ minHeight: 32, fontSize: 12 }}
                        onClick={() => emitAck('lobby:addBot', { seatIndex: p.seatIndex })}
                      >
                        AIを入れる
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="divider" />

            {/* Start Match Controls */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', fontSize: 13 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span className="muted">制限時間</span>
                  <select
                    value={view.config.turnTimerSeconds}
                    onChange={(e) => emitAck('lobby:configure', { turnTimerSeconds: Number(e.target.value) })}
                    className="text-input"
                    style={{ width: 'auto', minHeight: 36, padding: '4px 10px', fontSize: 13 }}
                  >
                    <option value={0}>なし</option>
                    <option value={45}>45秒</option>
                    <option value={60}>60秒</option>
                    <option value={90}>90秒</option>
                  </select>
                </label>
              </div>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-blue"
                  onClick={() => {
                    if (!canStart) {
                      showToast(`あと${MIN_PLAYERS - occupiedCount}人の参加（AI追加可）が必要です`);
                      return;
                    }
                    emitAck('lobby:startMatch', { skipBriefing: false });
                  }}
                >
                  ルール＆デモを見て開始
                </button>
                <button
                  type="button"
                  className="btn btn-green"
                  onClick={() => {
                    if (!canStart) {
                      showToast(`あと${MIN_PLAYERS - occupiedCount}人の参加（AI追加可）が必要です`);
                      return;
                    }
                    emitAck('lobby:startMatch', { skipBriefing: true });
                  }}
                >
                  すぐ開始（順番抽選へ）
                </button>
              </div>
            </div>
          </section>

          {/* Right: QR Join Card */}
          <aside className="surface" style={{ padding: 20, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, textAlign: 'center' }}>
            <h3 style={{ margin: 0, fontSize: 18 }}>スマホで参加（同じWi-Fi）</h3>
            {view.network.selectedQrDataUrl && (
              <div style={{ background: '#ffffff', padding: 10, borderRadius: 14 }}>
                <img
                  src={view.network.selectedQrDataUrl}
                  alt="スマホ参加用QRコード"
                  width={196}
                  height={196}
                  style={{ display: 'block' }}
                />
              </div>
            )}
            <div className="num" style={{ fontSize: 14, wordBreak: 'break-all' }}>
              {view.network.selectedPlayUrl}
            </div>
            {view.network.candidates.length > 1 && (
              <label style={{ width: '100%', fontSize: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="muted">接続先ネットワーク切替</span>
                <select
                  className="text-input"
                  style={{ minHeight: 36, fontSize: 13 }}
                  value={view.network.selectedIp}
                  onChange={(e) => emitAck('host:selectLanIp', { ip: e.target.value })}
                >
                  {view.network.candidates.map((c) => (
                    <option key={c.ip} value={c.ip}>
                      {c.ip}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="muted" style={{ fontSize: 12 }}>
              試合中の電池切れ・端末変更時は、別スマホで同じURLを開き各席の4桁PINで再参加できます。
            </div>
          </aside>
        </main>
      ) : view.phase === 'FINALE' && view.finale ? (
        <FinaleView
          finale={view.finale}
          players={view.players}
          netWorthHistory={view.netWorthHistory}
          onRematch={() => emitAck('game:rematch')}
          onReturnHome={() => emitAck('game:returnHome')}
        />
      ) : (
        /* Active Match View */
        <main className="tv-main-grid">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
            <div style={{ width: '100%', aspectRatio: '980 / 430' }}>
              <GalleryBoardSvg
                seasonIndex={view.seasonIndex}
                counts={view.seasonArtistCounts}
                artistSeasonValues={view.artistSeasonValues}
                highlightArtist={view.highlight.artistId}
                activeAuction={view.auction}
              />
            </div>

            {/* Public player strip (NO secret cash or hand!) */}
            <div className="seat-grid" style={{ gridTemplateColumns: `repeat(${Math.max(1, view.turnOrder.length)}, minmax(0, 1fr))` }}>
              {view.turnOrder.map((seatIdx, orderPos) => {
                const p = playerMap.get(seatIdx);
                if (!p) return null;
                const isWaiting = view.waitingSeatIndices.includes(seatIdx);
                const isAuctioneer = view.auction?.auctioneerSeat === seatIdx;
                const isSealedDone = Boolean(
                  view.phase === 'AUCTION_SEALED' && view.auction?.sealedSubmittedSeats.includes(seatIdx)
                );
                const isPassed = Boolean(
                  view.phase === 'AUCTION_OPEN' && view.auction?.passedSeats.includes(seatIdx)
                );

                return (
                  <div
                    key={seatIdx}
                    className="surface"
                    style={{
                      padding: 12,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      outline: isWaiting ? '3px solid var(--blue)' : 'none',
                      outlineOffset: 1,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                        <span className="muted num" style={{ fontSize: 11 }}>{orderPos + 1}</span>
                        <SeatEmblem seatIndex={seatIdx} size={17} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 14 }}>
                          {p.displayName}
                        </span>
                      </span>
                      {!p.isBot && p.pin && (
                        <span className="muted num" style={{ fontSize: 10 }}>#{p.pin}</span>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', fontSize: 12 }}>
                      <span className="mono-badge num" style={{ padding: '2px 7px', fontSize: 11 }}>
                        手札 {p.handCount}
                      </span>
                      <span className="mono-badge num" style={{ padding: '2px 7px', fontSize: 11 }}>
                        今季 {p.seasonPurchaseCount}枚
                      </span>
                      {isAuctioneer && (
                        <span className="mono-badge" style={{ padding: '2px 7px', fontSize: 11, backgroundColor: 'var(--yellow)', color: 'var(--yellow-fg)' }}>
                          主催
                        </span>
                      )}
                      {isSealedDone && (
                        <span className="mono-badge" style={{ padding: '2px 7px', fontSize: 11, backgroundColor: 'var(--green)', color: 'var(--green-fg)' }}>
                          提出済
                        </span>
                      )}
                      {isPassed && (
                        <span className="muted" style={{ fontSize: 11 }}>パス</span>
                      )}
                    </div>

                    {/* Owned season paintings icons */}
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center', minHeight: 22 }}>
                      {ARTIST_ORDER.map((aid) => {
                        const c = p.seasonPurchasesByArtist[aid];
                        if (c <= 0) return null;
                        return (
                          <span key={aid} className="mono-badge num" style={{ padding: '1px 6px', fontSize: 11 }} title={ARTISTS[aid].name}>
                            <ArtistMotifSvg artistId={aid} size={15} />×{c}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right sidebar: Active Auction Stage + Recent Moves */}
          <aside style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
            <section className="surface" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>
                {view.auction ? '進行中の競売' : 'ギャラリー状況'}
              </h3>
              {view.auction ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <ArtistMotifSvg artistId={view.auction.primaryCard.artistId} size={44} />
                    <div>
                      <div style={{ fontSize: 17 }}>
                        {ARTISTS[view.auction.primaryCard.artistId].name}
                        {view.auction.secondCard ? '（2枚セット）' : ''}
                      </div>
                      <div style={{ marginTop: 4 }}>
                        <AuctionTypeBadge type={view.auction.auctionType} />
                      </div>
                    </div>
                  </div>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {AUCTION_TYPES[view.auction.auctionType].ruleTip}
                  </div>
                  <div className="divider" />
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
                    <span className="muted">主催者</span>
                    <span>
                      <SeatEmblem seatIndex={view.auction.auctioneerSeat} size={15} />{' '}
                      {playerMap.get(view.auction.auctioneerSeat)?.displayName}
                    </span>
                  </div>
                  {(view.phase === 'AUCTION_OPEN' || view.phase === 'AUCTION_ONCE_AROUND') && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 16 }}>
                      <span className="muted">現在の最高額</span>
                      <span className="num">
                        {formatG(view.auction.currentBid)}
                        {view.auction.leaderSeat !== null
                          ? `（${playerMap.get(view.auction.leaderSeat)?.displayName}）`
                          : ''}
                      </span>
                    </div>
                  )}
                  {view.phase === 'AUCTION_FIXED_OFFER' && view.auction.fixedPrice !== null && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 16 }}>
                      <span className="muted">提示定価</span>
                      <span className="num">{formatG(view.auction.fixedPrice)}</span>
                    </div>
                  )}
                  {view.phase === 'AUCTION_SEALED' && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
                      <span className="muted">提出状況</span>
                      <span className="num">
                        {view.auction.sealedSubmittedSeats.length} / {view.turnOrder.length} 人
                      </span>
                    </div>
                  )}
                </>
              ) : (
                <div className="muted" style={{ fontSize: 13 }}>
                  {view.phase === 'PATRON_SELECT'
                    ? '各プレイヤーが手元スマホで秘密のパトロン方針（達成で+25G）を選んでいます。'
                    : '出品者が手元スマホから次に競売へかける絵画を選んでいます。'}
                </div>
              )}
            </section>

            {/* Recent Moves History */}
            <section className="surface" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>直近の動き</h3>
              {view.history.length === 0 ? (
                <div className="muted" style={{ fontSize: 13 }}>まだ履歴はありません</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {view.history.slice(0, 6).map((h) => (
                    <div
                      key={h.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 13,
                        padding: '5px 8px',
                        borderRadius: 10,
                        backgroundColor: 'var(--neutral-0)',
                      }}
                    >
                      {h.actorSeat !== null ? (
                        <SeatEmblem seatIndex={h.actorSeat} size={14} />
                      ) : (
                        <span className="muted num" style={{ fontSize: 11 }}>S{h.season}</span>
                      )}
                      <span style={{ minWidth: 0 }}>{h.text}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Compact Join PIN reminder */}
            <section className="surface" style={{ padding: 12, fontSize: 12 }}>
              <div className="muted">途中再参加URL：<span className="num">{view.network.selectedPlayUrl}</span></div>
            </section>
          </aside>
        </main>
      )}

      {/* TV-First Staged Spotlight Presentations */}
      {view?.activePresentation && (
        <div className="spotlight-overlay" role="status" aria-live="polite">
          <div className="spotlight-panel">
            <div className="muted num" style={{ fontSize: 12 }}>
              {view.activePresentation.kind === 'TURN_ORDER_ROULETTE'
                ? 'プレイ順抽選'
                : view.activePresentation.kind === 'SEALED_REVEAL'
                ? '一斉開票'
                : view.activePresentation.kind === 'SEASON_SETTLEMENT'
                ? 'シーズン決算'
                : view.activePresentation.kind === 'FINALE_START'
                ? '最終決算'
                : '落札'}
            </div>
            <h2 style={{ margin: 0, fontSize: 26 }}>{view.activePresentation.title}</h2>
            <div style={{ fontSize: 15 }}>{view.activePresentation.subtitle}</div>

            {view.activePresentation.kind === 'TURN_ORDER_ROULETTE' && (
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 8 }}>
                {view.activePresentation.turnOrder.map((seatIdx, i) => (
                  <div key={seatIdx} className="surface" style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="num">{i + 1}番</span>
                    <SeatEmblem seatIndex={seatIdx} size={18} />
                    <span>{view.activePresentation?.kind === 'TURN_ORDER_ROULETTE' ? view.activePresentation.playerNames[seatIdx] : ''}</span>
                  </div>
                ))}
              </div>
            )}

            {view.activePresentation.kind === 'SEALED_REVEAL' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                {view.activePresentation.bids.map((b) => (
                  <div
                    key={b.seatIndex}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px 14px',
                      borderRadius: 12,
                      backgroundColor: b.isWinner
                        ? 'color-mix(in srgb, var(--yellow) 24%, var(--neutral-1))'
                        : 'var(--neutral-1)',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <SeatEmblem seatIndex={b.seatIndex} size={16} />
                      {playerMap.get(b.seatIndex)?.displayName}
                      {b.isWinner && <span className="mono-badge" style={{ fontSize: 11 }}>落札</span>}
                    </span>
                    <span className="num" style={{ fontSize: 16 }}>{formatG(b.amount)}</span>
                  </div>
                ))}
              </div>
            )}

            {view.activePresentation.kind === 'SEASON_SETTLEMENT' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
                  {view.activePresentation.record.rankings.map((r) => (
                    <div key={r.artistId} className="surface" style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="num">{r.rank}位</span>
                      <ArtistMotifSvg artistId={r.artistId} size={28} />
                      <div style={{ textAlign: 'left', fontSize: 13 }}>
                        <div>{ARTISTS[r.artistId].shortName}（{r.count}枚）</div>
                        <div className="num muted">+{r.addedValue}G（計{r.cumulativeValue}G）</div>
                      </div>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8, fontSize: 13 }}>
                  {view.activePresentation.record.payouts.map((po) => (
                    <span key={po.seatIndex} className="mono-badge num">
                      <SeatEmblem seatIndex={po.seatIndex} size={13} />
                      {playerMap.get(po.seatIndex)?.displayName}: +{formatG(po.paintingPayout)}
                      {po.subsidy > 0 ? ` (助成+${po.subsidy}G)` : ''}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Confirm Return to Home Dialog */}
      {confirmHome && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="ホーム帰還の確認">
          <div className="modal-sheet" style={{ maxWidth: 420 }}>
            <h3 style={{ margin: 0, fontSize: 18 }}>試合を中断してホームへ戻りますか？</h3>
            <div className="muted" style={{ fontSize: 13 }}>
              すべての参加端末もロビー画面に戻ります（座席と名前は残ります）。
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn btn-neutral btn-sm" onClick={() => setConfirmHome(false)}>
                続ける
              </button>
              <button
                type="button"
                className="btn btn-coral btn-sm"
                onClick={() => {
                  setConfirmHome(false);
                  emitAck('game:returnHome');
                }}
              >
                ロビーへ戻る
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Onboarding & Live AI Demo Overlay */}
      <OnboardingOverlay
        open={isOnboardingOpen}
        demoStep={view?.demoStep ?? 0}
        canStartNow={Boolean(view && view.phase === 'BRIEFING' && canStart)}
        onChangeDemoStep={(step) => emitAck('lobby:setDemoStep', { step })}
        onFinishAndStart={() => {
          setShowRulesModal(false);
          emitAck('lobby:finishBriefing');
        }}
        onClose={() => {
          setShowRulesModal(false);
          if (view?.phase === 'BRIEFING') emitAck('game:returnHome');
        }}
      />

      {/* Appearance / 8 Color Packs Modal */}
      <AppearanceModal
        open={showAppearance}
        packId={packId}
        mode={colorMode}
        onChangePack={onChangePack}
        onChangeMode={onChangeColorMode}
        onReset={onResetTheme}
        onClose={() => setShowAppearance(false)}
      />
    </div>
  );
};
