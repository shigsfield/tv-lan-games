import React, { useEffect, useMemo, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  BOT_PERSONALITY_LABELS,
  CHAIN_IDS,
  CHAINS,
  SEAT_DEFS,
  TURN_TIMER_OPTIONS,
  formatMoney,
  formatTileLabel,
  type BotPersonality,
} from '../../shared/constants';
import type { HostGameView, StagedPresentationEvent } from '../../shared/types';
import { audioManager } from '../audio/audioManager';
import { AppearanceModal } from '../components/AppearanceModal';
import { BoardSvg } from '../components/BoardSvg';
import { FinaleView } from '../components/FinaleView';
import { ChainIsoIcon, SeatEmblem } from '../components/MotifIcons';
import { OnboardingOverlay } from '../components/OnboardingOverlay';
import { QuickGuideModal } from '../components/QuickGuideModal';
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

function useCountdown(deadlineMs: number | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!deadlineMs) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [deadlineMs]);
  if (!deadlineMs) return null;
  return Math.max(0, Math.ceil((deadlineMs - now) / 1000));
}

const PresentationOverlay: React.FC<{
  event: StagedPresentationEvent;
  view: HostGameView;
}> = ({ event, view }) => {
  const seatName = (idx: number) => view.players.find((p) => p.seatIndex === idx)?.displayName ?? `席${idx + 1}`;
  return (
    <div className="spotlight-overlay" role="status" aria-live="polite">
      <div className="spotlight-panel">
        {event.type === 'TURN_ORDER_REVEAL' && (
          <>
            <div style={{ fontSize: 22 }}>プレイ順をランダム抽選！</div>
            <div className="muted" style={{ fontSize: 13 }}>後手ほど初期資金を少し多めに受け取ります</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
              {event.turnOrder.map((seatIdx, orderIdx) => (
                <div
                  key={seatIdx}
                  className="surface"
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px' }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <span className="num">{orderIdx + 1}番手</span>
                    <SeatEmblem seatIndex={seatIdx} size={18} />
                    <span>{seatName(seatIdx)}</span>
                  </span>
                  <span className="num">{formatMoney(event.startingCash[seatIdx] ?? 6000)}</span>
                </div>
              ))}
            </div>
          </>
        )}
        {event.type === 'TILE_PLACED' && (
          <>
            <div style={{ fontSize: 20 }}>
              <SeatEmblem seatIndex={event.seatIndex} size={22} /> {seatName(event.seatIndex)} が区画{' '}
              <span className="num">{formatTileLabel(event.tileId)}</span> に建設
            </div>
            {event.effect === 'EXPAND' && event.chainId && (
              <div style={{ fontSize: 16 }}>
                {CHAINS[event.chainId].name} が <span className="num">{event.newSize}</span> 区画（株価{' '}
                <span className="num">{formatMoney(event.newPrice ?? 0)}</span>）へ拡大！
              </div>
            )}
          </>
        )}
        {event.type === 'CHAIN_FOUNDED' && (
          <>
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <ChainIsoIcon chainId={event.chainId} size={56} />
            </div>
            <div style={{ fontSize: 24 }}>{CHAINS[event.chainId].name} 設立！</div>
            <div style={{ fontSize: 15 }}>
              <SeatEmblem seatIndex={event.seatIndex} size={18} /> {seatName(event.seatIndex)} が創業（株価{' '}
              <span className="num">{formatMoney(event.price)}</span>
              {event.founderShareGranted ? '・創業株 +1 進呈' : ''}）
            </div>
          </>
        )}
        {event.type === 'MERGER_STARTED' && (
          <>
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 14 }}>
              <ChainIsoIcon chainId={event.survivingChain} size={46} />
              <span style={{ fontSize: 22 }}>← 吸収</span>
              <ChainIsoIcon chainId={event.absorbedChain} size={40} />
            </div>
            <div style={{ fontSize: 22 }}>
              合併発生！{CHAINS[event.survivingChain].shortName} が {CHAINS[event.absorbedChain].shortName} を吸収
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {event.payouts.length === 0 ? (
                <div className="muted">株主ボーナス対象なし</div>
              ) : (
                event.payouts.map((p) => (
                  <div
                    key={p.seatIndex}
                    className="surface"
                    style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 14px' }}
                  >
                    <span>
                      <SeatEmblem seatIndex={p.seatIndex} size={16} /> {seatName(p.seatIndex)}（{p.rank === 1 ? '1位' : p.rank === 2 ? '2位' : p.rank}）
                    </span>
                    <span className="num" style={{ color: 'var(--text-green)' }}>+{formatMoney(p.amount)}</span>
                  </div>
                ))
              )}
            </div>
          </>
        )}
        {event.type === 'STOCKS_BOUGHT' && (
          <>
            <div style={{ fontSize: 20 }}>
              <SeatEmblem seatIndex={event.seatIndex} size={20} /> {seatName(event.seatIndex)} が株式購入
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 8 }}>
              {event.purchases.map((x) => (
                <span key={x.chainId} className="mono-badge">
                  {CHAINS[x.chainId].shortName} ×<span className="num">{x.count}</span>
                </span>
              ))}
            </div>
            <div className="num" style={{ fontSize: 16 }}>合計 {formatMoney(event.totalCost)}</div>
          </>
        )}
        {event.type === 'FINALE_READY' && (
          <>
            <div style={{ fontSize: 26 }}>最終決算スタート！</div>
            <div className="muted">{event.endReason}</div>
          </>
        )}
      </div>
    </div>
  );
};

export const TvView: React.FC<TvViewProps> = ({
  packId,
  colorMode,
  displayMode,
  onChangePack,
  onChangeColorMode,
  onResetTheme,
  onChangeDisplayMode,
}) => {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [view, setView] = useState<HostGameView | null>(null);
  const [connected, setConnected] = useState(false);
  const [muted, setMuted] = useState(() => audioManager.isMuted());
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [pinsOpen, setPinsOpen] = useState(false);
  const [confirmHomeOpen, setConfirmHomeOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [selectedBotPersona, setSelectedBotPersona] = useState<BotPersonality>('balanced');

  const remainSec = useCountdown(view?.turnDeadlineMs ?? null);

  // Connect Socket.io as /tv host display
  useEffect(() => {
    audioManager.setPhoneMode(false);
    const s = io({
      auth: { role: 'tv' },
      reconnection: true,
    });
    setSocket(s);

    s.on('connect', () => setConnected(true));
    s.on('disconnect', () => setConnected(false));
    s.on('tv:state', (next: HostGameView) => {
      setView(next);
    });
    return () => {
      s.disconnect();
      audioManager.stopBgm(250);
    };
  }, []);

  // Wake Lock on TV mode (http://localhost is Secure Context)
  useEffect(() => {
    if (displayMode !== 'tv') return;
    let wakeLock: WakeLockSentinel | null = null;
    const acquire = async () => {
      try {
        if ('wakeLock' in navigator) {
          wakeLock = await navigator.wakeLock.request('screen');
        }
      } catch {
        // unsupported or denied
      }
    };
    void acquire();
    const onVis = () => {
      if (document.visibilityState === 'visible') void acquire();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      void wakeLock?.release().catch(() => {});
    };
  }, [displayMode]);

  // First-gesture audio unlock & phase-linked BGM transitions
  useEffect(() => {
    const unlock = () => audioManager.unlock();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  useEffect(() => {
    if (!view) return;
    if (view.phase === 'LOBBY' || view.phase === 'BRIEFING') {
      void audioManager.playBgm('lobby');
    } else if (view.phase === 'FINALE') {
      void audioManager.playBgm('finale');
    } else if (view.phase === 'MERGER_CHOOSE_SURVIVOR' || view.phase === 'MERGER_DISPOSE_SHARES') {
      void audioManager.playBgm('merger');
    } else {
      void audioManager.playBgm('game');
    }
  }, [view?.phase]);

  // TV-first presentation timer acknowledgment
  useEffect(() => {
    const ev = view?.activePresentation;
    if (!ev || !socket) return;

    if (ev.type === 'CHAIN_FOUNDED') audioManager.playSfx('chainFound');
    else if (ev.type === 'MERGER_STARTED') audioManager.playSfx('merger');
    else if (ev.type === 'TILE_PLACED') audioManager.playSfx('tilePlace');
    else if (ev.type === 'STOCKS_BOUGHT') audioManager.playSfx('buy');
    else if (ev.type === 'FINALE_READY') audioManager.playSfx('finale');

    const t = setTimeout(() => {
      socket.emit('tv:presentationDone', { eventId: ev.id });
    }, ev.durationMs);
    return () => clearTimeout(t);
  }, [view?.activePresentation?.id, socket]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  };

  const emitAck = (event: string, payload?: unknown) => {
    if (!socket) return;
    audioManager.unlock();
    audioManager.playSfx('tap');
    socket.emit(event, payload ?? {}, (res: { ok?: boolean; error?: string }) => {
      if (res && res.ok === false && res.error) {
        audioManager.playSfx('invalid');
        showToast(res.error);
      }
    });
  };

  const selectedLan = useMemo(() => {
    if (!view) return null;
    return view.network.lanCandidates.find((c) => c.ip === view.network.selectedIp) ?? view.network.lanCandidates[0] ?? null;
  }, [view]);

  const seatCount = view?.seats.filter((s) => s.occupied).length ?? 0;

  return (
    <div className={`tv-shell mode-${displayMode}`}>
      {/* Top Bar */}
      <header className="tv-topbar">
        <div className="tv-topbar-group">
          <strong style={{ fontSize: 'var(--heading-lg)', letterSpacing: '0.02em' }}>アクワイア</strong>
          <div className="seg-track" role="group" aria-label="Mac / TV 表示切替">
            <button
              type="button"
              className="seg-btn"
              aria-pressed={displayMode === 'mac'}
              onClick={() => onChangeDisplayMode('mac')}
            >
              Mac
            </button>
            <button
              type="button"
              className="seg-btn"
              aria-pressed={displayMode === 'tv'}
              onClick={() => onChangeDisplayMode('tv')}
            >
              TV
            </button>
          </div>
          {view && (
            <div className="status-banner" role="status">
              <span className="pulse-dot" />
              <span>{view.waitingMessage}</span>
              {remainSec !== null && (
                <span className="num" style={{ color: remainSec <= 10 ? 'var(--text-coral)' : 'var(--neutral-3)' }}>
                  残り{remainSec}秒
                </span>
              )}
            </div>
          )}
        </div>

        <div className="tv-topbar-group">
          <button
            type="button"
            className="btn btn-neutral btn-sm"
            onClick={() => {
              audioManager.unlock();
              setMuted(audioManager.toggleMute());
            }}
          >
            {muted ? '消音中' : '音声ON'}
          </button>
          <button type="button" className="btn btn-neutral btn-sm" onClick={() => setAppearanceOpen(true)}>
            外観
          </button>
          <button type="button" className="btn btn-neutral btn-sm" onClick={() => setGuideOpen(true)}>
            早見表
          </button>
          {view && view.phase !== 'LOBBY' && (
            <>
              <button type="button" className="btn btn-neutral btn-sm" onClick={() => setPinsOpen((v) => !v)}>
                再参加PIN
              </button>
              <button type="button" className="btn btn-coral btn-sm" onClick={() => setConfirmHomeOpen(true)}>
                ホームへ
              </button>
            </>
          )}
        </div>
      </header>

      {toast && (
        <div className="reason-toast" role="alert">
          {toast}
        </div>
      )}

      {!connected && (
        <div className="surface" style={{ padding: 18 }}>サーバーへ再接続しています…</div>
      )}

      {/* Reclaim PIN Drawer */}
      {pinsOpen && view && (
        <div className="surface" style={{ padding: 12, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <span style={{ fontSize: 13 }}>別スマホから引き継ぐ時の4桁PIN:</span>
          {view.seats
            .filter((s) => s.occupied && !s.isBot)
            .map((s) => (
              <span key={s.seatIndex} className="mono-badge" style={{ backgroundColor: 'var(--neutral-0)' }}>
                <SeatEmblem seatIndex={s.seatIndex} size={14} /> {s.displayName}:{' '}
                <span className="num">{s.reclaimPin ?? '----'}</span>
              </span>
            ))}
          {selectedLan && (
            <span className="muted num" style={{ fontSize: 12, marginLeft: 'auto' }}>
              参加URL: {selectedLan.playUrl}
            </span>
          )}
        </div>
      )}

      {/* LOBBY & BRIEFING */}
      {view && (view.phase === 'LOBBY' || view.phase === 'BRIEFING') && (
        <main className="tv-main-grid">
          <section className="surface" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <h2 style={{ margin: 0, fontSize: 20 }}>参加座席（<span className="num">{seatCount}</span> / 6人）</h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className="muted" style={{ fontSize: 13 }}>AIの性格:</span>
                <select
                  className="text-input"
                  style={{ width: 'auto', minHeight: 36, padding: '4px 10px', fontSize: 13 }}
                  value={selectedBotPersona}
                  onChange={(e) => setSelectedBotPersona(e.target.value as BotPersonality)}
                  aria-label="追加するAIの性格"
                >
                  {(['balanced', 'aggressive', 'piggyback'] as const).map((p) => (
                    <option key={p} value={p}>
                      {BOT_PERSONALITY_LABELS[p]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="seat-grid">
              {view.seats.map((seat) => {
                const def = SEAT_DEFS[seat.seatIndex]!;
                return (
                  <div
                    key={seat.seatIndex}
                    style={{
                      padding: 12,
                      borderRadius: 14,
                      backgroundColor: 'var(--neutral-0)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <SeatEmblem seatIndex={seat.seatIndex} size={20} />
                      <span style={{ fontSize: 14 }}>{def.name}</span>
                    </div>
                    {seat.occupied ? (
                      <>
                        <div style={{ fontSize: 15 }}>{seat.displayName}</div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                          <span className="muted">
                            {seat.isBot ? 'AI' : seat.connected ? '接続中' : '切断中'}
                          </span>
                          {seat.isBot ? (
                            <button
                              type="button"
                              className="btn btn-neutral btn-sm"
                              onClick={() => emitAck('lobby:removeBot', { seatIndex: seat.seatIndex })}
                            >
                              外す
                            </button>
                          ) : (
                            <span className="num muted">PIN: {seat.reclaimPin}</span>
                          )}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="muted" style={{ fontSize: 13 }}>空き席（早い者勝ち）</div>
                        <button
                          type="button"
                          className="btn btn-neutral btn-sm"
                          onClick={() =>
                            emitAck('lobby:addBot', {
                              seatIndex: seat.seatIndex,
                              personality: selectedBotPersona,
                            })
                          }
                        >
                          AIを追加
                        </button>
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className="muted" style={{ fontSize: 13 }}>制限時間:</span>
                <div className="seg-track">
                  {TURN_TIMER_OPTIONS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      className="seg-btn"
                      aria-pressed={view.config.turnTimerSeconds === sec}
                      onClick={() => emitAck('lobby:configure', { turnTimerSeconds: sec })}
                    >
                      {sec === 0 ? '無制限' : `${sec}秒`}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-blue"
                  onClick={() => emitAck('lobby:openBriefing')}
                >
                  ルール・実践デモ
                </button>
                <button
                  type="button"
                  className="btn btn-green"
                  disabled={seatCount < 2}
                  onClick={() => emitAck('lobby:startMatch', { skipBriefing: true })}
                >
                  {seatCount < 2 ? `あと${2 - seatCount}人必要` : 'ゲーム開始'}
                </button>
              </div>
            </div>
          </section>

          <aside className="surface" style={{ padding: 20, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: 18 }}>スマホから参加</h2>
            {selectedLan && (
              <>
                <img
                  src={selectedLan.qrDataUrl}
                  alt="スマホ参加用QRコード"
                  width={208}
                  height={208}
                  style={{ borderRadius: 12, background: '#fff', padding: 6 }}
                />
                <div className="num" style={{ fontSize: 15, wordBreak: 'break-all', textAlign: 'center' }}>
                  {selectedLan.playUrl}
                </div>
                {view.network.lanCandidates.length > 1 && (
                  <select
                    className="text-input"
                    style={{ fontSize: 13 }}
                    value={view.network.selectedIp}
                    onChange={(e) => emitAck('network:selectIp', { ip: e.target.value })}
                    aria-label="接続先LAN IP切替"
                  >
                    {view.network.lanCandidates.map((c) => (
                      <option key={c.ip} value={c.ip}>
                        {c.ip}（{c.playUrl}）
                      </option>
                    ))}
                  </select>
                )}
                <a className="btn btn-neutral btn-sm" href="/play" target="_blank" rel="noreferrer">
                  このPCでスマホ画面を開く
                </a>
              </>
            )}
            <div className="muted" style={{ fontSize: 12, textAlign: 'center' }}>
              同じWi-FiにつないでQRを読み取ると、インストール不要ですぐ参加できます。プレイ順は開始時にランダム抽選されます。
            </div>
          </aside>
        </main>
      )}

      {/* ACTIVE MATCH */}
      {view &&
        view.phase !== 'LOBBY' &&
        view.phase !== 'BRIEFING' &&
        view.phase !== 'FINALE' && (
          <main className="tv-main-grid">
            <section style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
              <div className="surface" style={{ padding: 10 }}>
                <BoardSvg
                  board={view.board}
                  chains={view.chains}
                  lastMovedTileId={view.lastMovedTileId}
                />
              </div>

              {/* 7 Hotel Chains Live Status Strip */}
              <div className="chain-strip">
                {CHAIN_IDS.map((id) => {
                  const ch = view.chains[id];
                  const def = CHAINS[id];
                  const leader = ch.leaders[0];
                  return (
                    <div
                      key={id}
                      className="surface"
                      style={{
                        padding: '8px 6px',
                        opacity: ch.active ? 1 : 0.65,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        textAlign: 'center',
                        gap: 3,
                      }}
                    >
                      <ChainIsoIcon chainId={id} size={26} safe={ch.isSafe} />
                      <div style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 3, flexWrap: 'wrap', justifyContent: 'center' }}>
                        <span>{def.shortName}</span>
                        <span className="muted" style={{ fontSize: 10 }}>{def.tierLabel}</span>
                      </div>
                      {ch.active ? (
                        <div className="num" style={{ fontSize: 11, lineHeight: 1.25 }}>
                          {ch.size}区・{ch.price}G
                          <div className="muted" style={{ fontSize: 10 }}>残{ch.bankShares}</div>
                        </div>
                      ) : (
                        <div className="muted num" style={{ fontSize: 10, lineHeight: 1.25 }}>
                          未設立
                          <div>{ch.foundingPrice}G</div>
                        </div>
                      )}
                      {ch.active && leader !== undefined && (
                        <div style={{ fontSize: 10, display: 'flex', alignItems: 'center', gap: 3 }}>
                          <SeatEmblem seatIndex={leader} size={10} />
                          <span className="muted">1位</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <aside style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
              {/* Players Asset & Shareholdings Comparison */}
              <section className="surface" style={{ padding: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <span style={{ fontSize: 14 }}>プレイヤー状況（第<span className="num">{view.turnNumber}</span>手番）</span>
                  <span className="num muted" style={{ fontSize: 12 }}>山札残 {view.remainingTiles}</span>
                </div>
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>プレイヤー</th>
                        <th>現金</th>
                        {CHAIN_IDS.filter((id) => view.chains[id].active).map((id) => (
                          <th key={id}>{CHAINS[id].shortName}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {view.players.map((p) => {
                        const isTurn = view.decisionSeatIndex === p.seatIndex;
                        return (
                          <tr
                            key={p.seatIndex}
                            style={{
                              backgroundColor: isTurn
                                ? 'color-mix(in srgb, var(--blue) 18%, transparent)'
                                : undefined,
                            }}
                          >
                            <td>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                <SeatEmblem seatIndex={p.seatIndex} size={15} />
                                <span>{p.displayName}</span>
                                {!p.isBot && !p.connected && (
                                  <span style={{ fontSize: 11, color: 'var(--text-coral)' }}>切断</span>
                                )}
                              </span>
                            </td>
                            <td className="num">{formatMoney(p.cash)}</td>
                            {CHAIN_IDS.filter((id) => view.chains[id].active).map((id) => (
                              <td key={id} className="num">
                                {p.shares[id] > 0 ? p.shares[id] : '·'}
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Recent Action Log */}
              <section className="surface" style={{ padding: 14 }}>
                <div style={{ fontSize: 14, marginBottom: 8 }}>直近のできごと</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {view.history
                    .slice(-6)
                    .reverse()
                    .map((h) => (
                      <div key={h.id} style={{ fontSize: 13, display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                        <span className="num muted" style={{ fontSize: 11, minWidth: 26 }}>T{h.turn}</span>
                        <span style={{ flex: 1, minWidth: 0 }}>{h.message}</span>
                      </div>
                    ))}
                </div>
              </section>
            </aside>
          </main>
        )}

      {/* FINALE */}
      {view && view.phase === 'FINALE' && view.finale && (
        <main style={{ maxWidth: 1020, width: '100%', margin: '0 auto' }}>
          <FinaleView
            finale={view.finale}
            players={view.players}
            netWorthHistory={view.netWorthHistory}
            onRematch={() => emitAck('game:rematch')}
            onReturnHome={() => emitAck('game:returnHome')}
          />
        </main>
      )}

      {/* TV-First Staged Presentation Spotlight */}
      {view?.activePresentation && (
        <PresentationOverlay event={view.activePresentation} view={view} />
      )}

      {/* Mandatory Onboarding Rules Briefing & Live AI Demo */}
      <OnboardingOverlay
        open={view?.phase === 'BRIEFING'}
        demoStepIndex={view?.demoStepIndex ?? 0}
        onChangeDemoStep={(idx) => emitAck('demo:setStep', { stepIndex: idx })}
        onStartMatch={() => emitAck('lobby:startMatch', { skipBriefing: true })}
        onClose={() => emitAck('lobby:closeBriefing')}
        canStart={seatCount >= 2}
      />

      <AppearanceModal
        open={appearanceOpen}
        packId={packId}
        mode={colorMode}
        onChangePack={onChangePack}
        onChangeMode={onChangeColorMode}
        onReset={onResetTheme}
        onClose={() => setAppearanceOpen(false)}
      />

      <QuickGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />

      {/* Confirm Return Home Modal */}
      {confirmHomeOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="ホーム帰還の確認">
          <div className="modal-sheet" style={{ maxWidth: 420 }}>
            <h2 style={{ margin: 0, fontSize: 19 }}>試合を中断してホームへ戻りますか？</h2>
            <div className="muted" style={{ fontSize: 13 }}>
              参加メンバーの座席はそのままで、全端末がロビー画面へ戻ります。
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn btn-neutral" onClick={() => setConfirmHomeOpen(false)}>
                続ける
              </button>
              <button
                type="button"
                className="btn btn-coral"
                onClick={() => {
                  setConfirmHomeOpen(false);
                  emitAck('game:returnHome');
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
};
