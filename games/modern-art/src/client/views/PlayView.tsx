import React, { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  ARTIST_ORDER,
  ARTISTS,
  AUCTION_TYPES,
  PATRON_POLICIES,
  SEAT_DEFS,
  formatG,
} from '../../shared/constants';
import type { ClientGameView, PaintingCard, PatronPolicyId } from '../../shared/types';
import { audioManager } from '../audio/audioManager';
import { AppearanceModal } from '../components/AppearanceModal';
import { FinaleView } from '../components/FinaleView';
import { GalleryBoardSvg } from '../components/GalleryBoardSvg';
import { ArtistMotifSvg, AuctionTypeBadge, SeatEmblem } from '../components/MotifIcons';
import { QuickGuideModal } from '../components/QuickGuideModal';
import type { ColorMode, ColorPackId } from '../styles/colorPacks';

const TOKEN_KEY = 'modernArt.seatToken';

function makeActionId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

interface PlayViewProps {
  packId: ColorPackId;
  colorMode: ColorMode;
  onChangePack: (p: ColorPackId) => void;
  onChangeColorMode: (m: ColorMode) => void;
  onResetTheme: () => void;
}

const ZOOM_AREAS = [
  { id: 'all', label: '全体', vb: '0 0 980 430' },
  { id: 'scarce', label: '希少側', vb: '0 32 420 278' },
  { id: 'center', label: '中央', vb: '280 32 420 278' },
  { id: 'common', label: '多作側', vb: '560 32 420 278' },
  { id: 'stage', label: 'ステージ', vb: '190 302 600 128' },
] as const;

export const PlayView: React.FC<PlayViewProps> = ({
  packId,
  colorMode,
  onChangePack,
  onChangeColorMode,
  onResetTheme,
}) => {
  const [view, setView] = useState<ClientGameView | null>(null);
  const [connected, setConnected] = useState(false);
  const [muted, setMuted] = useState(() => audioManager.isMuted());
  const [showAppearance, setShowAppearance] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showFullscreenMap, setShowFullscreenMap] = useState(false);
  const [confirmHome, setConfirmHome] = useState(false);

  // Lobby & PIN reclaim inputs
  const [nameInput, setNameInput] = useState(() => localStorage.getItem('modernArt.lastName') ?? '');
  const [reclaimSeat, setReclaimSeat] = useState<number | null>(null);
  const [pinInput, setPinInput] = useState('');

  // Two-step preview/confirm states
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [selectedPatronId, setSelectedPatronId] = useState<PatronPolicyId | null>(null);
  const [bidDraft, setBidDraft] = useState<number>(10);
  const [pendingBidConfirm, setPendingBidConfirm] = useState<number | null>(null);
  const [pendingFixedConfirm, setPendingFixedConfirm] = useState<number | null>(null);
  const [pendingPassConfirm, setPendingPassConfirm] = useState(false);

  // Mobile cropped board zoom/pan
  const [zoom, setZoom] = useState<1 | 1.6 | 2.2>(1);
  const [areaId, setAreaId] = useState<string>('all');
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number; sx: number; sy: number } | null>(null);

  const [toast, setToast] = useState<string | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const lastCueIdRef = useRef<string | null>(null);

  const showToast = (msg: string, isError = true) => {
    setToast(msg);
    if (isError) audioManager.playSfx('invalid');
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  };

  useEffect(() => {
    audioManager.setPhoneMode(true);
    const savedToken = localStorage.getItem(TOKEN_KEY) ?? '';
    const socket = io({
      auth: { role: 'play', seatToken: savedToken },
      reconnection: true,
    });
    socketRef.current = socket;

    const handleConnect = () => {
      setConnected(true);
    };
    socket.on('connect', handleConnect);
    socket.on('disconnect', () => setConnected(false));
    socket.on('play:state', (next: ClientGameView) => {
      setView(next);
      if (next.cue && next.cue.id !== lastCueIdRef.current) {
        lastCueIdRef.current = next.cue.id;
        audioManager.playSfx(
          next.cue.kind === 'soldIncome'
            ? 'soldIncome'
            : next.cue.kind === 'turnArrive'
            ? 'turnArrive'
            : 'actionRequired'
        );
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(next.cue.kind === 'turnArrive' ? [45, 30, 45] : 30);
        }
        showToast(next.cue.message, false);
      }
    });
    socket.on('seat:evicted', (payload: { reason?: string }) => {
      localStorage.removeItem(TOKEN_KEY);
      showToast(payload?.reason ?? '別の端末がこの席を引き継ぎました');
    });

    const onVis = () => {
      if (document.visibilityState === 'visible' && socket.disconnected) {
        socket.connect();
      }
    };
    document.addEventListener('visibilitychange', onVis);

    const unlockOnce = () => {
      audioManager.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce);

    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointerdown', unlockOnce);
      socket.disconnect();
    };
  }, []);

  // Reset transient 2-step selections when phase/auction changes
  useEffect(() => {
    setSelectedCardId(null);
    setPendingBidConfirm(null);
    setPendingFixedConfirm(null);
    setPendingPassConfirm(false);
    if (view?.auction && (view.phase === 'AUCTION_OPEN' || view.phase === 'AUCTION_ONCE_AROUND')) {
      setBidDraft(Math.min(view.myCash, view.auction.currentBid + (view.auction.currentBid === 0 ? 5 : 2)));
    } else if (view?.phase === 'AUCTION_SEALED' || view?.phase === 'AUCTION_FIXED_SET') {
      setBidDraft(Math.min(view.myCash, 12));
    }
  }, [view?.phase, view?.auction?.primaryCard.id, view?.auction?.currentBid, view?.myCash]);

  const sendAction = (action: Record<string, unknown>, onOk?: () => void) => {
    audioManager.unlock();
    audioManager.playSfx('tap');
    socketRef.current?.emit(
      'game:action',
      { actionId: makeActionId(), action },
      (res?: { ok?: boolean; error?: string }) => {
        if (res && res.ok === false && res.error) {
          showToast(res.error);
        } else {
          onOk?.();
        }
      }
    );
  };

  const handleClaimSeat = (seatIndex: number) => {
    audioManager.unlock();
    const trimmed = nameInput.trim();
    if (!trimmed) {
      showToast('先にニックネーム（1〜12文字）を入力してください');
      return;
    }
    localStorage.setItem('modernArt.lastName', trimmed);
    socketRef.current?.emit(
      'seat:claim',
      { seatIndex, displayName: trimmed },
      (res?: { ok?: boolean; error?: string; seatToken?: string }) => {
        if (!res?.ok) {
          showToast(res?.error ?? '席を選べませんでした');
          return;
        }
        if (res.seatToken) {
          localStorage.setItem(TOKEN_KEY, res.seatToken);
          if (socketRef.current) {
            socketRef.current.auth = { role: 'play', seatToken: res.seatToken };
          }
        }
        audioManager.playSfx('turnArrive');
      }
    );
  };

  const handleReclaimPin = () => {
    if (reclaimSeat === null) return;
    if (!/^\d{4}$/.test(pinInput)) {
      showToast('テレビ画面に表示されている4桁の数字を入力してください');
      return;
    }
    audioManager.unlock();
    socketRef.current?.emit(
      'seat:reclaimPin',
      { seatIndex: reclaimSeat, pin: pinInput },
      (res?: { ok?: boolean; error?: string; seatToken?: string }) => {
        if (!res?.ok) {
          showToast(res?.error ?? 'PINが一致しません');
          return;
        }
        if (res.seatToken) {
          localStorage.setItem(TOKEN_KEY, res.seatToken);
          if (socketRef.current) {
            socketRef.current.auth = { role: 'play', seatToken: res.seatToken };
          }
        }
        setReclaimSeat(null);
        setPinInput('');
        audioManager.playSfx('soldIncome');
        showToast('席を引き継ぎました！', false);
      }
    );
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1) return;
    dragRef.current = { x: e.clientX, y: e.clientY, sx: pan.x, sy: pan.y };
  };
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    setPan({
      x: Math.max(-180, Math.min(180, dragRef.current.sx + dx)),
      y: Math.max(-110, Math.min(110, dragRef.current.sy + dy)),
    });
  };
  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const areaDef = ZOOM_AREAS.find((a) => a.id === areaId) ?? ZOOM_AREAS[0]!;
  const mySeat = view?.mySeatIndex ?? null;
  const me = view && mySeat !== null ? view.players[mySeat] : null;
  const playerMap = new Map((view?.players ?? []).map((p) => [p.seatIndex, p]));

  const renderCardButton = (card: PaintingCard, opts: { selected: boolean; disabledReason?: string; onTap: () => void }) => {
    const artist = ARTISTS[card.artistId];
    return (
      <button
        key={card.id}
        type="button"
        className="btn hand-card-btn"
        aria-pressed={opts.selected}
        onClick={() => {
          if (opts.disabledReason) {
            showToast(opts.disabledReason);
            return;
          }
          audioManager.unlock();
          audioManager.playSfx('tap');
          opts.onTap();
        }}
        style={{
          backgroundColor: opts.selected ? 'var(--blue)' : 'var(--neutral-1)',
          color: opts.selected ? 'var(--blue-fg)' : 'var(--neutral-4)',
          opacity: opts.disabledReason ? 0.56 : 1,
          outline: opts.selected ? '2px solid var(--neutral-4)' : 'none',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: 4 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 13 }}>
            <ArtistMotifSvg artistId={card.artistId} size={22} />
            <span>{artist.shortName}</span>
          </span>
          <AuctionTypeBadge type={card.auctionType} compact />
        </div>
        <span style={{ fontSize: 11, opacity: 0.85, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', width: '100%' }}>
          {card.title.replace(/^.+《/, '《')}
        </span>
      </button>
    );
  };

  return (
    <div className="play-shell">
      {/* Compact mobile top bar */}
      <header className="play-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          {me ? (
            <>
              <SeatEmblem seatIndex={me.seatIndex} size={18} />
              <span style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 92 }}>
                {me.displayName}
              </span>
              {view && view.phase !== 'LOBBY' && (
                <span className="mono-badge num" style={{ fontSize: 12, padding: '2px 8px' }}>
                  {formatG(view.myCash)}
                </span>
              )}
            </>
          ) : (
            <span style={{ fontSize: 15 }}>モダンアート</span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <button type="button" className="btn btn-neutral btn-sm" style={{ padding: '4px 9px', fontSize: 12, minHeight: 34 }} onClick={() => setShowGuide(true)}>
            早見
          </button>
          <button type="button" className="btn btn-neutral btn-sm" style={{ padding: '4px 9px', fontSize: 12, minHeight: 34 }} onClick={() => setShowAppearance(true)}>
            外観
          </button>
          <button
            type="button"
            className="btn btn-neutral btn-sm"
            style={{ padding: '4px 9px', fontSize: 12, minHeight: 34 }}
            onClick={() => {
              audioManager.unlock();
              setMuted(audioManager.toggleMute());
            }}
          >
            {muted ? 'OFF' : '音'}
          </button>
          {view && view.phase !== 'LOBBY' && mySeat !== null && (
            <button
              type="button"
              className="btn btn-coral btn-sm"
              style={{ padding: '4px 9px', fontSize: 12, minHeight: 34 }}
              onClick={() => setConfirmHome(true)}
            >
              ホーム
            </button>
          )}
        </div>
      </header>

      {!connected && <div className="reason-toast">Wi-Fiサーバーへ再接続しています…</div>}
      {toast && <div className="reason-toast" role="alert">{toast}</div>}

      {/* Main Content */}
      {!view ? (
        <div className="surface" style={{ padding: 24, textAlign: 'center' }}>接続中…</div>
      ) : mySeat === null ? (
        /* Join or Mid-Game Cross-Device PIN Reclaim Screen */
        <main style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="surface" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: 18 }}>
              {view.phase === 'LOBBY' ? '席を選んで参加' : '途中再参加（4桁PIN）'}
            </h2>
            {view.phase === 'LOBBY' ? (
              <>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
                  <span className="muted">あなたの名前（1〜12文字）</span>
                  <input
                    type="text"
                    className="text-input"
                    maxLength={12}
                    placeholder="例：たろう"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                  />
                </label>
                <div className="hand-grid">
                  {view.players.map((p) => {
                    const taken = p.occupied;
                    return (
                      <button
                        key={p.seatIndex}
                        type="button"
                        className={`btn btn-rect ${taken ? 'btn-neutral' : 'btn-blue'}`}
                        style={{ minHeight: 54, flexDirection: 'column', gap: 2, opacity: taken ? 0.65 : 1 }}
                        onClick={() => {
                          if (taken) {
                            if (!p.isBot) {
                              setReclaimSeat(p.seatIndex);
                              setPinInput('');
                            } else {
                              showToast('この席はAIが使用中です');
                            }
                            return;
                          }
                          handleClaimSeat(p.seatIndex);
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 14 }}>
                          <SeatEmblem seatIndex={p.seatIndex} size={17} />
                          {SEAT_DEFS[p.seatIndex]?.label}
                        </span>
                        <span style={{ fontSize: 11 }}>
                          {taken ? (p.isBot ? `${p.displayName} (AI)` : `${p.displayName} (PIN再参加)`) : '空席・ここに参加'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <div className="muted" style={{ fontSize: 13 }}>
                  電池切れや端末変更時は、自分の席を選びテレビ画面に表示されている4桁PINを入力してください。
                </div>
                <div className="hand-grid">
                  {view.players
                    .filter((p) => p.occupied && !p.isBot)
                    .map((p) => (
                      <button
                        key={p.seatIndex}
                        type="button"
                        className="btn btn-rect btn-neutral"
                        style={{ minHeight: 52, flexDirection: 'column', gap: 2 }}
                        onClick={() => {
                          setReclaimSeat(p.seatIndex);
                          setPinInput('');
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <SeatEmblem seatIndex={p.seatIndex} size={17} />
                          {p.displayName}
                        </span>
                        <span className="muted" style={{ fontSize: 11 }}>PINで引き継ぐ</span>
                      </button>
                    ))}
                </div>
              </>
            )}
          </div>

          {reclaimSeat !== null && (
            <div className="surface" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 15 }}>
                <SeatEmblem seatIndex={reclaimSeat} size={17} />{' '}
                {view.players[reclaimSeat]?.displayName} の席へ再参加
              </div>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={4}
                className="text-input num"
                placeholder="テレビの4桁PIN"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-green" style={{ flex: 1 }} onClick={handleReclaimPin}>
                  引き継いで入る
                </button>
                <button type="button" className="btn btn-neutral" onClick={() => setReclaimSeat(null)}>
                  やめる
                </button>
              </div>
            </div>
          )}
        </main>
      ) : view.phase === 'LOBBY' || view.phase === 'BRIEFING' ? (
        /* Waiting in Lobby */
        <main className="surface" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12, textAlign: 'center' }}>
          <div style={{ fontSize: 17 }}>
            <SeatEmblem seatIndex={mySeat} size={22} /> {me?.displayName} さん、参加完了！
          </div>
          <div className="muted" style={{ fontSize: 13 }}>{view.statusText}</div>
          <div className="muted" style={{ fontSize: 12 }}>
            テレビ画面で「試合開始」を押すと順番抽選が始まります。手元の「早見」ボタンでいつでもルールを確認できます。
          </div>
          {view.phase === 'LOBBY' && (
            <button
              type="button"
              className="btn btn-neutral btn-sm"
              onClick={() => {
                socketRef.current?.emit('seat:release', {}, () => {
                  localStorage.removeItem(TOKEN_KEY);
                });
              }}
            >
              席を譲る
            </button>
          )}
        </main>
      ) : view.phase === 'FINALE' && view.finale ? (
        <FinaleView
          finale={view.finale}
          players={view.players}
          netWorthHistory={view.netWorthHistory}
          isController
          onRematch={() => socketRef.current?.emit('game:rematch', {})}
          onReturnHome={() => socketRef.current?.emit('game:returnHome', {})}
        />
      ) : (
        /* Active Match Controller */
        <main style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
          {/* Waiting-on indicator */}
          <div className="status-banner" style={{ fontSize: 13, padding: '6px 12px' }}>
            <span className="pulse-dot" />
            <span style={{ flex: 1, minWidth: 0 }}>{view.waitingForTv ? 'テレビ画面の演出を見ています…' : view.statusText}</span>
          </div>

          {/* Cropped mobile GalleryBoardSvg with zoom/pan/area jump/fullscreen */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div className="chip-row" aria-label="盤面ズームと移動">
              {([1, 1.6, 2.2] as const).map((z) => (
                <button
                  key={z}
                  type="button"
                  className="btn btn-neutral btn-sm"
                  style={{
                    minHeight: 34,
                    padding: '3px 10px',
                    fontSize: 12,
                    backgroundColor: zoom === z ? 'var(--blue)' : undefined,
                    color: zoom === z ? 'var(--blue-fg)' : undefined,
                  }}
                  onClick={() => {
                    setZoom(z);
                    if (z === 1) setPan({ x: 0, y: 0 });
                  }}
                >
                  {z === 1 ? '全体' : `${z}×`}
                </button>
              ))}
              {ZOOM_AREAS.filter((a) => a.id !== 'all').map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className="btn btn-neutral btn-sm"
                  style={{
                    minHeight: 34,
                    padding: '3px 10px',
                    fontSize: 12,
                    backgroundColor: areaId === a.id ? 'var(--purple)' : undefined,
                    color: areaId === a.id ? 'var(--purple-fg)' : undefined,
                  }}
                  onClick={() => {
                    setAreaId(areaId === a.id ? 'all' : a.id);
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                >
                  {a.label}
                </button>
              ))}
              <button
                type="button"
                className="btn btn-neutral btn-sm"
                style={{ minHeight: 34, padding: '3px 10px', fontSize: 12 }}
                onClick={() => setShowFullscreenMap(true)}
              >
                全画面
              </button>
            </div>

            <div
              className="board-viewport play-board-wrap"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            >
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transformOrigin: 'center center',
                  transition: dragRef.current ? 'none' : 'transform 200ms cubic-bezier(0.22,1,0.36,1)',
                }}
              >
                <GalleryBoardSvg
                  seasonIndex={view.seasonIndex}
                  counts={view.seasonArtistCounts}
                  artistSeasonValues={view.artistSeasonValues}
                  highlightArtist={view.highlight.artistId}
                  activeAuction={view.auction}
                  viewBox={areaDef.vb}
                />
              </div>
            </div>
          </div>

          {/* Phase-specific controls with 2-step preview & confirm */}
          {view.waitingForTv ? (
            <div className="surface" style={{ padding: 14, textAlign: 'center', fontSize: 14 }}>
              テレビ画面の演出終了をお待ちください…
            </div>
          ) : view.phase === 'PATRON_SELECT' ? (
            <div className="surface" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 15 }}>秘密のパトロン方針を1つ選んでください（達成で+25G）</div>
              {view.myPatron ? (
                <div className="muted" style={{ fontSize: 13 }}>
                  選択済み：{PATRON_POLICIES[view.myPatron].name} — 他の参加者を待っています
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {view.myPatronCandidates.map((pid) => {
                      const def = PATRON_POLICIES[pid];
                      const selected = selectedPatronId === pid;
                      return (
                        <button
                          key={pid}
                          type="button"
                          className="btn btn-rect"
                          aria-pressed={selected}
                          style={{
                            flexDirection: 'column',
                            alignItems: 'flex-start',
                            whiteSpace: 'normal',
                            textAlign: 'left',
                            padding: '10px 12px',
                            backgroundColor: selected ? 'var(--blue)' : 'var(--neutral-0)',
                            color: selected ? 'var(--blue-fg)' : 'var(--neutral-4)',
                          }}
                          onClick={() => setSelectedPatronId(pid)}
                        >
                          <span style={{ fontSize: 14 }}>{def.name}（+25G）</span>
                          <span style={{ fontSize: 12, opacity: 0.85 }}>{def.conditionText}</span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    className="btn btn-green"
                    disabled={!selectedPatronId}
                    onClick={() => {
                      if (!selectedPatronId) {
                        showToast('どちらか1つの方針をタップしてください');
                        return;
                      }
                      sendAction({ type: 'CHOOSE_PATRON', patronId: selectedPatronId });
                    }}
                  >
                    この方針に決定する
                  </button>
                </>
              )}
            </div>
          ) : view.phase === 'TURN_PLAY_CARD' ? (
            <div className="surface" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 15 }}>
                  {view.activeTurnSeat === mySeat ? 'あなたの出品番：1枚選択' : `${playerMap.get(view.activeTurnSeat ?? -1)?.displayName ?? ''} の出品待ち`}
                </span>
                <span className="muted num" style={{ fontSize: 12 }}>手札 {view.myHand.length}枚</span>
              </div>

              <div className="hand-grid">
                {view.myHand.map((card) =>
                  renderCardButton(card, {
                    selected: selectedCardId === card.id,
                    disabledReason: view.activeTurnSeat !== mySeat ? 'いまはあなたの出品番ではありません' : undefined,
                    onTap: () => setSelectedCardId(selectedCardId === card.id ? null : card.id),
                  })
                )}
              </div>

              {view.activeTurnSeat === mySeat && selectedCardId && (() => {
                const chosen = view.myHand.find((c) => c.id === selectedCardId);
                if (!chosen) return null;
                const willEndSeason = view.seasonArtistCounts[chosen.artistId] === 4;
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 10, borderRadius: 12, backgroundColor: 'var(--neutral-0)' }}>
                    <div style={{ fontSize: 13 }}>
                      プレビュー：<strong>{chosen.title}</strong>（{AUCTION_TYPES[chosen.auctionType].label}）
                      {willEndSeason && (
                        <div style={{ color: 'var(--text-coral)', marginTop: 2 }}>
                          ※5枚目になるため、競売せずにシーズン即終了します！
                        </div>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-green"
                        style={{ flex: 1 }}
                        onClick={() => sendAction({ type: 'PLAY_CARD', cardId: chosen.id })}
                      >
                        {willEndSeason ? '出してシーズン終了' : 'この作品を出品する'}
                      </button>
                      <button type="button" className="btn btn-neutral" onClick={() => setSelectedCardId(null)}>
                        取消
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          ) : view.phase === 'DOUBLE_OFFER' && view.auction ? (
            <div className="surface" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 15 }}>
                ダブル出品（{ARTISTS[view.auction.primaryCard.artistId].shortName}）
              </div>
              {view.auction.currentResponderSeat === mySeat ? (() => {
                const artistId = view.auction.primaryCard.artistId;
                const matchCards = view.myHand.filter((c) => c.artistId === artistId && c.auctionType !== 'DOUBLE');
                return (
                  <>
                    <div className="muted" style={{ fontSize: 12 }}>
                      同じ{ARTISTS[artistId].shortName}の通常カードを重ねると、あなたが主催者となって2枚組で競売します。
                    </div>
                    <div className="hand-grid">
                      {matchCards.map((card) =>
                        renderCardButton(card, {
                          selected: selectedCardId === card.id,
                          onTap: () => setSelectedCardId(selectedCardId === card.id ? null : card.id),
                        })
                      )}
                    </div>
                    {matchCards.length === 0 && (
                      <div className="muted" style={{ fontSize: 12 }}>重ねられる同作家の通常カードが手札にありません。</div>
                    )}
                    <div style={{ display: 'flex', gap: 8 }}>
                      {selectedCardId && (
                        <button
                          type="button"
                          className="btn btn-green"
                          style={{ flex: 1 }}
                          onClick={() => sendAction({ type: 'OFFER_DOUBLE_SECOND', cardId: selectedCardId })}
                        >
                          2枚目を重ねて出品
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-neutral"
                        style={{ flex: selectedCardId ? undefined : 1 }}
                        onClick={() => sendAction({ type: 'DECLINE_DOUBLE_SECOND' })}
                      >
                        重ねない（見送る）
                      </button>
                    </div>
                  </>
                );
              })() : (
                <div className="muted" style={{ fontSize: 13 }}>
                  {playerMap.get(view.auction.currentResponderSeat ?? -1)?.displayName ?? ''} が重ねるか判断しています…
                </div>
              )}
            </div>
          ) : view.phase === 'AUCTION_OPEN' && view.auction ? (
            <div className="surface" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 15 }}>公開競り：{ARTISTS[view.auction.primaryCard.artistId].shortName}{view.auction.secondCard ? '×2' : ''}</span>
                <span className="mono-badge num">最高 {formatG(view.auction.currentBid)}</span>
              </div>
              {view.auction.leaderSeat === mySeat ? (
                <div className="mono-badge" style={{ backgroundColor: 'var(--green)', color: 'var(--green-fg)', justifyContent: 'center' }}>
                  現在あなたが最高額の入札者です
                </div>
              ) : view.auction.passedSeats.includes(mySeat) ? (
                <div className="muted" style={{ fontSize: 13, textAlign: 'center' }}>パス済み（他プレイヤーの上乗せ待ち）</div>
              ) : (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-neutral btn-sm"
                      onClick={() => setBidDraft((b) => Math.max(view.auction!.currentBid + 1, b - 5))}
                    >
                      -5G
                    </button>
                    <input
                      type="number"
                      className="text-input num"
                      style={{ textAlign: 'center' }}
                      value={bidDraft}
                      min={view.auction.currentBid + 1}
                      max={view.myCash}
                      onChange={(e) => {
                        setPendingBidConfirm(null);
                        setBidDraft(Math.max(0, Math.floor(Number(e.target.value) || 0)));
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-neutral btn-sm"
                      onClick={() => setBidDraft((b) => Math.min(view.myCash, Math.max(view.auction!.currentBid + 1, b) + 5))}
                    >
                      +5G
                    </button>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {[1, 5, 10].map((inc) => {
                      const target = view.auction!.currentBid + inc;
                      const lack = target - view.myCash;
                      return (
                        <button
                          key={inc}
                          type="button"
                          className="btn btn-neutral btn-sm"
                          style={{ opacity: lack > 0 ? 0.5 : 1 }}
                          onClick={() => {
                            if (lack > 0) {
                              showToast(`あと${formatG(lack)}不足しています`);
                              return;
                            }
                            setBidDraft(target);
                            setPendingBidConfirm(target);
                          }}
                        >
                          +{inc}G（<span className="num">{target}G</span>）
                        </button>
                      );
                    })}
                  </div>
                  {pendingBidConfirm !== null ? (
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-green"
                        style={{ flex: 1 }}
                        onClick={() => sendAction({ type: 'BID_OPEN', amount: pendingBidConfirm }, () => setPendingBidConfirm(null))}
                      >
                        {formatG(pendingBidConfirm)} で入札を確定
                      </button>
                      <button type="button" className="btn btn-neutral" onClick={() => setPendingBidConfirm(null)}>
                        戻す
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-blue"
                        style={{ flex: 1 }}
                        onClick={() => {
                          if (bidDraft <= view.auction!.currentBid) {
                            showToast(`現在の最高額（${formatG(view.auction!.currentBid)}）より高い金額にしてください`);
                            return;
                          }
                          if (bidDraft > view.myCash) {
                            showToast(`あと${formatG(bidDraft - view.myCash)}不足しています`);
                            return;
                          }
                          setPendingBidConfirm(bidDraft);
                        }}
                      >
                        {formatG(bidDraft)} をプレビュー
                      </button>
                      <button
                        type="button"
                        className="btn btn-neutral"
                        onClick={() => setPendingPassConfirm(true)}
                      >
                        パス
                      </button>
                    </div>
                  )}
                  {pendingPassConfirm && (
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="button" className="btn btn-coral" style={{ flex: 1 }} onClick={() => sendAction({ type: 'PASS_OPEN' })}>
                        パスを確定する
                      </button>
                      <button type="button" className="btn btn-neutral" onClick={() => setPendingPassConfirm(false)}>
                        取消
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : view.phase === 'AUCTION_ONCE_AROUND' && view.auction ? (
            <div className="surface" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>一巡競り：{ARTISTS[view.auction.primaryCard.artistId].shortName}{view.auction.secondCard ? '×2' : ''}</span>
                <span className="mono-badge num">最高 {formatG(view.auction.currentBid)}</span>
              </div>
              {view.auction.currentResponderSeat === mySeat ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button type="button" className="btn btn-neutral btn-sm" onClick={() => setBidDraft((b) => Math.max(view.auction!.currentBid + 1, b - 2))}>
                      -2G
                    </button>
                    <input
                      type="number"
                      className="text-input num"
                      style={{ textAlign: 'center' }}
                      value={bidDraft}
                      onChange={(e) => setBidDraft(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                    />
                    <button type="button" className="btn btn-neutral btn-sm" onClick={() => setBidDraft((b) => Math.min(view.myCash, b + 2))}>
                      +2G
                    </button>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-green"
                      style={{ flex: 1 }}
                      onClick={() => {
                        if (bidDraft <= view.auction!.currentBid) {
                          showToast(`現在（${formatG(view.auction!.currentBid)}）より高くしてください`);
                          return;
                        }
                        if (bidDraft > view.myCash) {
                          showToast(`あと${formatG(bidDraft - view.myCash)}不足しています`);
                          return;
                        }
                        sendAction({ type: 'BID_ONCE', amount: bidDraft });
                      }}
                    >
                      {formatG(bidDraft)} で入札
                    </button>
                    <button type="button" className="btn btn-neutral" onClick={() => sendAction({ type: 'PASS_ONCE' })}>
                      パス
                    </button>
                  </div>
                </>
              ) : (
                <div className="muted" style={{ fontSize: 13 }}>
                  {playerMap.get(view.auction.currentResponderSeat ?? -1)?.displayName ?? ''} の入札を待っています…
                </div>
              )}
            </div>
          ) : view.phase === 'AUCTION_SEALED' && view.auction ? (
            <div className="surface" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 15 }}>秘密入札：{ARTISTS[view.auction.primaryCard.artistId].shortName}{view.auction.secondCard ? '×2' : ''}</div>
              {view.mySealedBid !== null ? (
                <div className="mono-badge" style={{ justifyContent: 'center', backgroundColor: 'var(--green)', color: 'var(--green-fg)' }}>
                  提出済み（{formatG(view.mySealedBid)}）— 全員の入力待ち
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button type="button" className="btn btn-neutral btn-sm" onClick={() => setBidDraft((b) => Math.max(0, b - 5))}>
                      -5G
                    </button>
                    <input
                      type="number"
                      className="text-input num"
                      style={{ textAlign: 'center' }}
                      value={bidDraft}
                      onChange={(e) => setBidDraft(Math.max(0, Math.min(view.myCash, Math.floor(Number(e.target.value) || 0))))}
                    />
                    <button type="button" className="btn btn-neutral btn-sm" onClick={() => setBidDraft((b) => Math.min(view.myCash, b + 5))}>
                      +5G
                    </button>
                  </div>
                  <button
                    type="button"
                    className="btn btn-green"
                    onClick={() => {
                      if (bidDraft > view.myCash) {
                        showToast(`あと${formatG(bidDraft - view.myCash)}不足しています`);
                        return;
                      }
                      sendAction({ type: 'SUBMIT_SEALED_BID', amount: bidDraft });
                    }}
                  >
                    {formatG(bidDraft)} を伏せて提出する
                  </button>
                </>
              )}
            </div>
          ) : view.phase === 'AUCTION_FIXED_SET' && view.auction ? (
            <div className="surface" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 15 }}>指値販売：{ARTISTS[view.auction.primaryCard.artistId].shortName}{view.auction.secondCard ? '×2' : ''}</div>
              {view.auction.auctioneerSeat === mySeat ? (
                <>
                  <div className="muted" style={{ fontSize: 12 }}>
                    誰も買わない場合、あなたが銀行へこの定価を支払って引き取ります。
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button type="button" className="btn btn-neutral btn-sm" onClick={() => setBidDraft((b) => Math.max(0, b - 5))}>-5G</button>
                    <input
                      type="number"
                      className="text-input num"
                      style={{ textAlign: 'center' }}
                      value={bidDraft}
                      onChange={(e) => setBidDraft(Math.max(0, Math.min(view.myCash, Math.floor(Number(e.target.value) || 0))))}
                    />
                    <button type="button" className="btn btn-neutral btn-sm" onClick={() => setBidDraft((b) => Math.min(view.myCash, b + 5))}>+5G</button>
                  </div>
                  {pendingFixedConfirm !== null ? (
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-green"
                        style={{ flex: 1 }}
                        onClick={() => sendAction({ type: 'SET_FIXED_PRICE', price: pendingFixedConfirm })}
                      >
                        定価 {formatG(pendingFixedConfirm)} で決定
                      </button>
                      <button type="button" className="btn btn-neutral" onClick={() => setPendingFixedConfirm(null)}>戻す</button>
                    </div>
                  ) : (
                    <button type="button" className="btn btn-blue" onClick={() => setPendingFixedConfirm(Math.min(view.myCash, bidDraft))}>
                      定価 {formatG(Math.min(view.myCash, bidDraft))} をプレビュー
                    </button>
                  )}
                </>
              ) : (
                <div className="muted" style={{ fontSize: 13 }}>主催者が定価を設定しています…</div>
              )}
            </div>
          ) : view.phase === 'AUCTION_FIXED_OFFER' && view.auction ? (
            <div className="surface" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 15 }}>
                指値販売：定価 <span className="num">{formatG(view.auction.fixedPrice ?? 0)}</span>
              </div>
              {view.auction.currentResponderSeat === mySeat ? (() => {
                const price = view.auction.fixedPrice ?? 0;
                const lack = price - view.myCash;
                return (
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-green"
                      style={{ flex: 1, opacity: lack > 0 ? 0.5 : 1 }}
                      onClick={() => {
                        if (lack > 0) {
                          showToast(`あと${formatG(lack)}不足しています`);
                          return;
                        }
                        sendAction({ type: 'RESPOND_FIXED_PRICE', accept: true });
                      }}
                    >
                      {formatG(price)} で買う
                    </button>
                    <button
                      type="button"
                      className="btn btn-neutral"
                      style={{ flex: 1 }}
                      onClick={() => sendAction({ type: 'RESPOND_FIXED_PRICE', accept: false })}
                    >
                      断る
                    </button>
                  </div>
                );
              })() : (
                <div className="muted" style={{ fontSize: 13 }}>
                  {playerMap.get(view.auction.currentResponderSeat ?? -1)?.displayName ?? ''} が購入するか判断しています…
                </div>
              )}
            </div>
          ) : null}

          {/* Secret Patron Policy & Season Purchases footer */}
          <div className="surface" style={{ padding: 10, fontSize: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
            {view.myPatron && (
              <div>
                <strong>秘密のパトロン方針：</strong>{PATRON_POLICIES[view.myPatron].name}（{PATRON_POLICIES[view.myPatron].shortDesc}）
              </div>
            )}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="muted">今季落札：</span>
              {view.mySeasonPurchases.length === 0 ? (
                <span className="muted">0枚（このままなら助成+8G）</span>
              ) : (
                ARTIST_ORDER.map((aid) => {
                  const c = view.mySeasonPurchases.filter((p) => p.artistId === aid).length;
                  if (c <= 0) return null;
                  return (
                    <span key={aid} className="mono-badge num" style={{ padding: '1px 6px', fontSize: 11 }}>
                      {ARTISTS[aid].shortName}×{c}
                    </span>
                  );
                })
              )}
            </div>
          </div>
        </main>
      )}

      {/* Fullscreen Mobile Board Modal */}
      {showFullscreenMap && view && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="ギャラリー全画面表示">
          <div className="modal-sheet-fullscreen">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 15 }}>ギャラリー全画面</span>
              <button type="button" className="btn btn-neutral btn-sm" onClick={() => setShowFullscreenMap(false)}>
                閉じる
              </button>
            </div>
            <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center' }}>
              <GalleryBoardSvg
                seasonIndex={view.seasonIndex}
                counts={view.seasonArtistCounts}
                artistSeasonValues={view.artistSeasonValues}
                highlightArtist={view.highlight.artistId}
                activeAuction={view.auction}
              />
            </div>
          </div>
        </div>
      )}

      {/* Confirm Return to Home */}
      {confirmHome && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="ホーム帰還の確認">
          <div className="modal-sheet" style={{ maxWidth: 380 }}>
            <h3 style={{ margin: 0, fontSize: 17 }}>試合を中断してホームへ戻りますか？</h3>
            <div className="muted" style={{ fontSize: 12 }}>テレビと全スマホがロビー画面に戻ります。</div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-neutral btn-sm" onClick={() => setConfirmHome(false)}>続ける</button>
              <button
                type="button"
                className="btn btn-coral btn-sm"
                onClick={() => {
                  setConfirmHome(false);
                  socketRef.current?.emit('game:returnHome', {});
                }}
              >
                ロビーへ戻る
              </button>
            </div>
          </div>
        </div>
      )}

      <QuickGuideModal open={showGuide} onClose={() => setShowGuide(false)} />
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
