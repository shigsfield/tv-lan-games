import React, { useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  CHAIN_IDS,
  CHAINS,
  DISTRICTS,
  MAX_BUY_PER_TURN,
  SECRET_GOALS,
  SEAT_DEFS,
  formatMoney,
  formatTileLabel,
  getDistrictForTile,
  tileToCoords,
  type ChainId,
  type TileId,
} from '../../shared/constants';
import type { ClientGameView } from '../../shared/types';
import { audioManager } from '../audio/audioManager';
import { AppearanceModal } from '../components/AppearanceModal';
import { BoardSvg } from '../components/BoardSvg';
import { FinaleView } from '../components/FinaleView';
import { ChainIsoIcon, DistrictIcon, SeatEmblem } from '../components/MotifIcons';
import { QuickGuideModal } from '../components/QuickGuideModal';
import type { ColorMode, ColorPackId } from '../styles/colorPacks';

const TOKEN_STORAGE_KEY = 'acquire.play.seatToken';
const NAME_STORAGE_KEY = 'acquire.play.displayName';

const CELL_W = 64;
const CELL_H = 54;
const PAD_L = 28;
const PAD_T = 24;
const BOARD_W = PAD_L + 12 * CELL_W + 10;
const BOARD_H = PAD_T + 9 * CELL_H + 10;

function makeActionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `act-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

interface PlayViewProps {
  packId: ColorPackId;
  colorMode: ColorMode;
  onChangePack: (p: ColorPackId) => void;
  onChangeColorMode: (m: ColorMode) => void;
  onResetTheme: () => void;
}

export const PlayView: React.FC<PlayViewProps> = ({
  packId,
  colorMode,
  onChangePack,
  onChangeColorMode,
  onResetTheme,
}) => {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [view, setView] = useState<ClientGameView | null>(null);
  const [connected, setConnected] = useState(false);
  const [muted, setMuted] = useState(() => audioManager.isMuted());

  const [displayName, setDisplayName] = useState(() => localStorage.getItem(NAME_STORAGE_KEY) ?? '');
  const [pinSeat, setPinSeat] = useState<number | null>(null);
  const [pinInput, setPinInput] = useState('');

  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [fullMapOpen, setFullMapOpen] = useState(false);
  const [confirmHomeOpen, setConfirmHomeOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; kind: 'error' | 'info' } | null>(null);

  // Two-step preview/confirm states
  const [selectedGoal, setSelectedGoal] = useState<string | null>(null);
  const [previewTileId, setPreviewTileId] = useState<TileId | null>(null);
  const [previewFoundChain, setPreviewFoundChain] = useState<ChainId | null>(null);
  const [previewSurvivor, setPreviewSurvivor] = useState<ChainId | null>(null);
  const [tradePairs, setTradePairs] = useState(0);
  const [sellCount, setSellCount] = useState(0);
  const [cart, setCart] = useState<Partial<Record<ChainId, number>>>({});
  const [declareEnd, setDeclareEnd] = useState(false);

  // Mobile map zoom & drag pan
  const [zoom, setZoom] = useState<1 | 1.6 | 2.2>(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const lastCueIdRef = useRef<string | null>(null);

  const showNotice = (text: string, kind: 'error' | 'info' = 'error') => {
    setFeedback({ text, kind });
    setTimeout(() => setFeedback((cur) => (cur?.text === text ? null : cur)), 3400);
  };

  useEffect(() => {
    audioManager.setPhoneMode(true);
    const s = io({
      auth: (cb) => {
        cb({ role: 'play', seatToken: localStorage.getItem(TOKEN_STORAGE_KEY) ?? '' });
      },
      reconnection: true,
    });
    setSocket(s);

    s.on('connect', () => setConnected(true));
    s.on('disconnect', () => setConnected(false));
    s.on('seat:restored', (payload: { seatToken?: string }) => {
      if (payload?.seatToken) localStorage.setItem(TOKEN_STORAGE_KEY, payload.seatToken);
    });
    s.on('seat:evicted', (payload: { message?: string }) => {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      showNotice(payload?.message ?? '別の端末が引き継ぎました', 'error');
    });
    s.on('play:state', (next: ClientGameView) => {
      setView(next);
      // Personal phone cue SFX + subtle vibration (never looping BGM!)
      if (next.personalCue && next.personalCue.id !== lastCueIdRef.current) {
        lastCueIdRef.current = next.personalCue.id;
        if (next.personalCue.kind === 'TURN_ARRIVE') {
          audioManager.playSfx('turnArrive');
          navigator.vibrate?.(45);
        } else if (next.personalCue.kind === 'BONUS_RECEIVED' || next.personalCue.kind === 'SUBSIDY_RECEIVED') {
          audioManager.playSfx('bonusReceived');
          navigator.vibrate?.([30, 40, 30]);
        } else {
          audioManager.playSfx('actionRequired');
          navigator.vibrate?.(30);
        }
        showNotice(next.personalCue.message, 'info');
      }
    });

    const onVis = () => {
      if (document.visibilityState === 'visible' && !s.connected) {
        s.connect();
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      document.removeEventListener('visibilitychange', onVis);
      s.disconnect();
    };
  }, []);

  // Reset phase-specific previews when phase or turn changes
  useEffect(() => {
    setPreviewFoundChain(null);
    setPreviewSurvivor(null);
    setTradePairs(0);
    setSellCount(0);
    setCart({});
    setDeclareEnd(false);
    if (view?.phase !== 'PLACE_TILE') setPreviewTileId(null);
  }, [view?.phase, view?.pendingMerger?.currentAbsorbed, view?.pendingMerger?.currentDisposeSeat]);

  const sendAction = (action: Record<string, unknown>, onOk?: () => void) => {
    if (!socket) return;
    audioManager.unlock();
    socket.emit('game:action', { actionId: makeActionId(), action }, (res: { ok?: boolean; error?: string }) => {
      if (res?.ok) {
        audioManager.playSfx('tap');
        onOk?.();
      } else {
        audioManager.playSfx('invalid');
        showNotice(res?.error ?? '操作を実行できませんでした', 'error');
      }
    });
  };

  const me = useMemo(
    () => view?.players.find((p) => p.seatIndex === view.mySeatIndex) ?? null,
    [view]
  );

  const selectedTileCls = useMemo(() => {
    if (!view || previewTileId === null) return null;
    return view.myTileClassifications.find((c) => c.tileId === previewTileId) ?? null;
  }, [view, previewTileId]);

  const hasAnyPlayable = useMemo(
    () => view?.myTileClassifications.some((c) => c.playable) ?? false,
    [view]
  );

  const isMyDecision =
    view !== null &&
    view.mySeatIndex !== null &&
    !view.waitingForTvPresentation &&
    ((view.phase === 'GOAL_SELECT' && !me?.hasSelectedGoal) ||
      view.decisionSeatIndex === view.mySeatIndex);

  const jumpToCoord = (col: number, row: number, targetZoom: 1 | 1.6 | 2.2 = 1.6) => {
    const vbW = BOARD_W / targetZoom;
    const vbH = BOARD_H / targetZoom;
    const cx = PAD_L + (col + 0.5) * CELL_W;
    const cy = PAD_T + (row + 0.5) * CELL_H;
    setZoom(targetZoom);
    setPan({
      x: Math.max(0, Math.min(BOARD_W - vbW, cx - vbW / 2)),
      y: Math.max(0, Math.min(BOARD_H - vbH, cy - vbH / 2)),
    });
  };

  const onBoardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (zoom === 1) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  };

  const onBoardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || zoom === 1) return;
    const dx = (dragRef.current.startX - e.clientX) * (1.2 / zoom) * 1.6;
    const dy = (dragRef.current.startY - e.clientY) * (1.2 / zoom) * 1.6;
    const vbW = BOARD_W / zoom;
    const vbH = BOARD_H / zoom;
    setPan({
      x: Math.max(0, Math.min(BOARD_W - vbW, dragRef.current.origX + dx)),
      y: Math.max(0, Math.min(BOARD_H - vbH, dragRef.current.origY + dy)),
    });
  };

  const onBoardPointerUp = () => {
    dragRef.current.active = false;
  };

  // Cart totals for BUY_STOCKS
  const cartTotalCount = CHAIN_IDS.reduce((s, id) => s + (cart[id] ?? 0), 0);
  const cartTotalCost = CHAIN_IDS.reduce(
    (s, id) => s + (cart[id] ?? 0) * (view?.chains[id].price ?? 0),
    0
  );

  // Claim seat or PIN rejoin handler
  const handleClaim = (seatIndex: number) => {
    if (!socket) return;
    audioManager.unlock();
    const cleaned = displayName.trim() || `プレイヤー${seatIndex + 1}`;
    localStorage.setItem(NAME_STORAGE_KEY, cleaned);
    setDisplayName(cleaned);
    socket.emit('seat:claim', { seatIndex, displayName: cleaned }, (res: { ok?: boolean; error?: string; seatToken?: string }) => {
      if (res?.ok && res.seatToken) {
        localStorage.setItem(TOKEN_STORAGE_KEY, res.seatToken);
        audioManager.playSfx('tap');
      } else {
        audioManager.playSfx('invalid');
        showNotice(res?.error ?? '席を取れませんでした', 'error');
      }
    });
  };

  const handleReclaimPin = () => {
    if (!socket || pinSeat === null) return;
    audioManager.unlock();
    socket.emit('seat:reclaimPin', { seatIndex: pinSeat, pin: pinInput.trim() }, (res: { ok?: boolean; error?: string; seatToken?: string }) => {
      if (res?.ok && res.seatToken) {
        localStorage.setItem(TOKEN_STORAGE_KEY, res.seatToken);
        audioManager.playSfx('turnArrive');
        setPinSeat(null);
        setPinInput('');
        showNotice('この端末に引き継ぎました！', 'info');
      } else {
        audioManager.playSfx('invalid');
        showNotice(res?.error ?? 'PINが一致しません', 'error');
      }
    });
  };

  return (
    <div
      className="play-shell"
      onPointerDown={() => audioManager.unlock()}
    >
      {/* Top compact bar */}
      <header className="play-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          {me ? (
            <>
              <SeatEmblem seatIndex={me.seatIndex} size={18} />
              <strong style={{ fontSize: 15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 96 }}>
                {me.displayName}
              </strong>
              <span className="num mono-badge" style={{ padding: '2px 8px', fontSize: 12 }}>
                {formatMoney(me.cash)}
              </span>
            </>
          ) : (
            <strong style={{ fontSize: 16 }}>アクワイア</strong>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button
            type="button"
            className="btn btn-neutral btn-sm"
            style={{ padding: '4px 10px', fontSize: 12 }}
            onClick={() => setMuted(audioManager.toggleMute())}
          >
            {muted ? '消音' : '音ON'}
          </button>
          <button
            type="button"
            className="btn btn-neutral btn-sm"
            style={{ padding: '4px 10px', fontSize: 12 }}
            onClick={() => setGuideOpen(true)}
          >
            早見
          </button>
          <button
            type="button"
            className="btn btn-neutral btn-sm"
            style={{ padding: '4px 10px', fontSize: 12 }}
            onClick={() => setAppearanceOpen(true)}
          >
            外観
          </button>
          {view && view.phase !== 'LOBBY' && (
            <button
              type="button"
              className="btn btn-coral btn-sm"
              style={{ padding: '4px 10px', fontSize: 12 }}
              onClick={() => setConfirmHomeOpen(true)}
            >
              中断
            </button>
          )}
        </div>
      </header>

      {!connected && <div className="reason-toast">再接続中です…</div>}
      {feedback && (
        <div
          className="reason-toast"
          role="status"
          style={{ color: feedback.kind === 'info' ? 'var(--text-blue)' : 'var(--text-coral)' }}
        >
          {feedback.text}
        </div>
      )}

      {/* Waiting on TV-first presentation gate */}
      {view?.waitingForTvPresentation && (
        <div className="status-banner" role="status">
          <span className="pulse-dot" />
          <span>{view.activePresentationSummary ?? 'TV画面の演出を再生中です…'}</span>
        </div>
      )}

      {/* NOT SEATED: First-come seat claim OR mid-game cross-device 4-digit PIN reclaim */}
      {view && view.mySeatIndex === null && (
        <main style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <section className="surface" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 15 }}>
              {view.phase === 'LOBBY' ? '表示名と座席を選んで参加（早い者勝ち）' : '試合が進行中です — 4桁PINで引き継ぎ再参加'}
            </div>
            {view.phase === 'LOBBY' && (
              <input
                className="text-input"
                type="text"
                maxLength={12}
                placeholder="なまえ（例: たろう）"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                aria-label="表示名"
              />
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
              {view.seats.map((seat) => {
                const def = SEAT_DEFS[seat.seatIndex]!;
                if (view.phase === 'LOBBY' && !seat.occupied) {
                  return (
                    <button
                      key={seat.seatIndex}
                      type="button"
                      className="btn btn-blue btn-rect"
                      style={{ flexDirection: 'column', minHeight: 62, gap: 4, fontSize: 13 }}
                      onClick={() => handleClaim(seat.seatIndex)}
                    >
                      <SeatEmblem seatIndex={seat.seatIndex} size={18} />
                      <span>{def.name} に座る</span>
                    </button>
                  );
                }
                if (seat.occupied && !seat.isBot) {
                  return (
                    <button
                      key={seat.seatIndex}
                      type="button"
                      className="btn btn-yellow btn-rect"
                      style={{ flexDirection: 'column', minHeight: 62, gap: 3, fontSize: 12 }}
                      onClick={() => {
                        setPinSeat(seat.seatIndex);
                        setPinInput('');
                      }}
                    >
                      <SeatEmblem seatIndex={seat.seatIndex} size={16} />
                      <span>{seat.displayName}</span>
                      <span>PINで再参加</span>
                    </button>
                  );
                }
                return (
                  <button
                    key={seat.seatIndex}
                    type="button"
                    disabled
                    className="btn btn-neutral btn-rect"
                    style={{ flexDirection: 'column', minHeight: 62, gap: 3, fontSize: 12 }}
                  >
                    <SeatEmblem seatIndex={seat.seatIndex} size={16} />
                    <span>{seat.occupied ? seat.displayName : `${def.name}`}</span>
                    <span>{seat.isBot ? 'AI席' : '空席'}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {pinSeat !== null && (
            <section className="surface" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <SeatEmblem seatIndex={pinSeat} size={16} /> TV画面の「再参加PIN」に表示されている4桁を入力してください
              </div>
              <input
                className="text-input num"
                inputMode="numeric"
                maxLength={4}
                placeholder="1234"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                aria-label="4桁PIN"
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-neutral" style={{ flex: 1 }} onClick={() => setPinSeat(null)}>
                  キャンセル
                </button>
                <button
                  type="button"
                  className="btn btn-green"
                  style={{ flex: 1 }}
                  disabled={pinInput.length !== 4}
                  onClick={handleReclaimPin}
                >
                  引き継ぐ
                </button>
              </div>
            </section>
          )}
        </main>
      )}

      {/* SEATED IN LOBBY / BRIEFING */}
      {view && view.mySeatIndex !== null && (view.phase === 'LOBBY' || view.phase === 'BRIEFING') && (
        <main className="surface" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12, textAlign: 'center' }}>
          <div style={{ fontSize: 18 }}>
            <SeatEmblem seatIndex={view.mySeatIndex} size={22} /> 参加完了！
          </div>
          <div className="muted" style={{ fontSize: 13 }}>
            {view.waitingMessage}
          </div>
          <button
            type="button"
            className="btn btn-neutral"
            onClick={() =>
              socket?.emit('seat:release', {}, (res: { ok?: boolean }) => {
                if (res?.ok) localStorage.removeItem(TOKEN_STORAGE_KEY);
              })
            }
          >
            席を変更する
          </button>
        </main>
      )}

      {/* SEATED ACTIVE MATCH */}
      {view && view.mySeatIndex !== null && view.phase !== 'LOBBY' && view.phase !== 'BRIEFING' && view.phase !== 'FINALE' && (
        <main style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
          {/* Waiting-on indicator */}
          <div className="status-banner" style={{ fontSize: 13, padding: '6px 12px' }}>
            <span className="pulse-dot" style={{ backgroundColor: isMyDecision ? 'var(--green)' : 'var(--blue)' }} />
            <span style={{ flex: 1, minWidth: 0 }}>
              {isMyDecision ? 'あなたの操作を待っています' : view.waitingMessage}
            </span>
          </div>

          {/* Mobile cropped & zoomable board (~43dvh) */}
          <section style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div className="chip-row" aria-label="ズームとエリア移動">
              {([1, 1.6, 2.2] as const).map((z) => (
                <button
                  key={z}
                  type="button"
                  className={`btn btn-sm ${zoom === z ? 'btn-blue' : 'btn-neutral'}`}
                  onClick={() => {
                    setZoom(z);
                    if (z === 1) setPan({ x: 0, y: 0 });
                  }}
                >
                  {z === 1 ? '全体' : `${z}×`}
                </button>
              ))}
              {DISTRICTS.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className="btn btn-neutral btn-sm"
                  onClick={() => jumpToCoord(d.centerCol, d.centerRow, 1.6)}
                >
                  <DistrictIcon id={d.id} size={14} />
                  {d.shortName}
                </button>
              ))}
              <button
                type="button"
                className="btn btn-neutral btn-sm"
                onClick={() => setFullMapOpen(true)}
              >
                全画面
              </button>
            </div>

            <div
              className="board-viewport play-board-wrap"
              onPointerDown={onBoardPointerDown}
              onPointerMove={onBoardPointerMove}
              onPointerUp={onBoardPointerUp}
              onPointerCancel={onBoardPointerUp}
            >
              <BoardSvg
                board={view.board}
                chains={view.chains}
                handTiles={view.myHand}
                selectedTileId={previewTileId}
                lastMovedTileId={view.lastMovedTileId}
                zoom={zoom}
                panX={pan.x}
                panY={pan.y}
                compact
                onSelectTile={(tileId) => {
                  if (view.myHand.includes(tileId)) {
                    setPreviewTileId(tileId);
                    audioManager.playSfx('tap');
                  }
                }}
              />
            </div>
          </section>

          {/* GOAL SELECT (Simultaneous) */}
          {view.phase === 'GOAL_SELECT' && (
            <section className="surface" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 15 }}>秘密の投資方針を1つ選ぶ（達成ボーナス）</div>
              {me?.hasSelectedGoal ? (
                <div className="muted">選択済み！ほかの参加者を待っています…</div>
              ) : (
                <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {view.myGoalCandidates.map((gid) => {
                      const def = SECRET_GOALS[gid];
                      const active = selectedGoal === gid;
                      return (
                        <button
                          key={gid}
                          type="button"
                          className={`btn btn-rect ${active ? 'btn-blue' : 'btn-neutral'}`}
                          style={{ flexDirection: 'column', alignItems: 'flex-start', padding: '10px 12px', textAlign: 'left', whiteSpace: 'normal' }}
                          onClick={() => setSelectedGoal(gid)}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
                            <span>{def.name}</span>
                            <span className="num">+{formatMoney(def.bonus)}</span>
                          </div>
                          <span style={{ fontSize: 12, opacity: 0.85 }}>{def.detail}</span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    className="btn btn-green"
                    disabled={!selectedGoal || view.waitingForTvPresentation}
                    onClick={() => {
                      if (selectedGoal) sendAction({ type: 'SELECT_GOAL', goalId: selectedGoal });
                    }}
                  >
                    この投資方針に決定
                  </button>
                </>
              )}
            </section>
          )}

          {/* HAND / PLACE TILE (also allows off-turn preview!) */}
          {(view.phase === 'PLACE_TILE' || view.phase === 'BUY_STOCKS') && view.myHand.length > 0 && (
            <section className="surface" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                <span>手札（{view.phase === 'PLACE_TILE' && isMyDecision ? '1枚選んで確認' : '次手シミュレーション可'}）</span>
                {view.mySecretGoal && (
                  <span className="muted" style={{ fontSize: 11 }}>
                    方針: {SECRET_GOALS[view.mySecretGoal].name}
                  </span>
                )}
              </div>
              <div className="hand-grid">
                {view.myTileClassifications.map((cls) => {
                  const d = getDistrictForTile(cls.tileId);
                  const selected = previewTileId === cls.tileId;
                  const tag = !cls.playable
                    ? '配置不可'
                    : cls.effect === 'FOUND'
                      ? '設立'
                      : cls.effect === 'MERGE'
                        ? '合併'
                        : cls.effect === 'EXPAND'
                          ? '拡大'
                          : '単独';
                  return (
                    <button
                      key={cls.tileId}
                      type="button"
                      className={`btn hand-tile-btn ${selected ? 'btn-blue' : !cls.playable ? 'btn-neutral' : 'btn-neutral'}`}
                      style={{
                        opacity: cls.playable ? 1 : 0.62,
                        outline: selected ? '3px solid var(--blue)' : undefined,
                      }}
                      onClick={() => {
                        setPreviewTileId(cls.tileId);
                        const { col, row } = tileToCoords(cls.tileId);
                        if (zoom > 1) jumpToCoord(col, row, zoom);
                        if (!cls.playable && cls.reason) {
                          audioManager.playSfx('invalid');
                          showNotice(cls.reason, 'error');
                        } else {
                          audioManager.playSfx('tap');
                        }
                      }}
                    >
                      <span className="num" style={{ fontSize: 15 }}>{formatTileLabel(cls.tileId)}</span>
                      <span style={{ fontSize: 11, opacity: 0.8 }}>{d.shortName}・{tag}</span>
                    </button>
                  );
                })}
              </div>

              {/* 2-step preview & confirm panel */}
              {selectedTileCls && (
                <div style={{ padding: 10, borderRadius: 12, backgroundColor: 'var(--neutral-0)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontSize: 13 }}>
                    区画 <span className="num">{formatTileLabel(selectedTileCls.tileId)}</span>:{' '}
                    {selectedTileCls.playable ? (
                      selectedTileCls.effect === 'FOUND'
                        ? '新しいホテルを設立できます（創業株+1）'
                        : selectedTileCls.effect === 'EXPAND' && selectedTileCls.projectedChain
                          ? `${CHAINS[selectedTileCls.projectedChain].shortName}を${selectedTileCls.projectedSize}区画（株価${selectedTileCls.projectedPrice}G）に拡大`
                          : selectedTileCls.effect === 'MERGE'
                            ? `合併発生！予想ボーナス計 ${formatMoney((selectedTileCls.projectedMergerPreview ?? []).reduce((a, b) => a + b.estimatedBonusForPlayer, 0))}`
                            : '単独の建物として配置します'
                    ) : (
                      <span style={{ color: 'var(--text-coral)' }}>{selectedTileCls.reason}</span>
                    )}
                  </div>
                  {view.phase === 'PLACE_TILE' && isMyDecision && (
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="button" className="btn btn-neutral btn-sm" onClick={() => setPreviewTileId(null)}>
                        やめる
                      </button>
                      <button
                        type="button"
                        className="btn btn-green"
                        style={{ flex: 1 }}
                        disabled={!selectedTileCls.playable}
                        onClick={() =>
                          sendAction({ type: 'PLACE_TILE', tileId: selectedTileCls.tileId }, () =>
                            setPreviewTileId(null)
                          )
                        }
                      >
                        ここに配置する
                      </button>
                    </div>
                  )}
                </div>
              )}

              {view.phase === 'PLACE_TILE' && isMyDecision && !hasAnyPlayable && (
                <button
                  type="button"
                  className="btn btn-yellow"
                  onClick={() => sendAction({ type: 'PASS_NO_PLAYABLE_TILE' })}
                >
                  配置できるタイルがないため購入のみ進む
                </button>
              )}
            </section>
          )}

          {/* CHOOSE FOUND CHAIN */}
          {view.phase === 'CHOOSE_FOUND_CHAIN' && isMyDecision && view.pendingFound && (
            <section className="surface" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 15 }}>設立するホテルを選んでください（創業株 +1）</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                {view.pendingFound.availableChains.map((id) => {
                  const def = CHAINS[id];
                  const selected = previewFoundChain === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`btn btn-rect ${selected ? 'btn-blue' : 'btn-neutral'}`}
                      style={{ justifyContent: 'flex-start', padding: '8px 10px', fontSize: 13 }}
                      onClick={() => setPreviewFoundChain(id)}
                    >
                      <ChainIsoIcon chainId={id} size={26} />
                      <div style={{ textAlign: 'left' }}>
                        <div>{def.shortName}（{def.tierLabel}）</div>
                        <div className="num" style={{ fontSize: 11 }}>初値 {view.chains[id].foundingPrice}G</div>
                      </div>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                className="btn btn-green"
                disabled={!previewFoundChain}
                onClick={() => {
                  if (previewFoundChain) sendAction({ type: 'CHOOSE_FOUND_CHAIN', chainId: previewFoundChain });
                }}
              >
                {previewFoundChain ? `${CHAINS[previewFoundChain].shortName}の設立を確定` : 'ホテルを選択'}
              </button>
            </section>
          )}

          {/* MERGER CHOOSE SURVIVOR */}
          {view.phase === 'MERGER_CHOOSE_SURVIVOR' && isMyDecision && view.pendingMerger && (
            <section className="surface" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 15 }}>同規模のため、残す（存続させる）ホテルを選択</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                {view.pendingMerger.survivorCandidates.map((id) => (
                  <button
                    key={id}
                    type="button"
                    className={`btn btn-rect ${previewSurvivor === id ? 'btn-blue' : 'btn-neutral'}`}
                    onClick={() => setPreviewSurvivor(id)}
                  >
                    <ChainIsoIcon chainId={id} size={26} />
                    <span>{CHAINS[id].shortName}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn btn-green"
                disabled={!previewSurvivor}
                onClick={() => {
                  if (previewSurvivor) sendAction({ type: 'MERGER_CHOOSE_SURVIVOR', survivingChain: previewSurvivor });
                }}
              >
                存続ホテルを確定
              </button>
            </section>
          )}

          {/* MERGER DISPOSE SHARES */}
          {view.phase === 'MERGER_DISPOSE_SHARES' && isMyDecision && view.pendingMerger && view.pendingMerger.currentAbsorbed && view.pendingMerger.survivingChain && (() => {
            const absId = view.pendingMerger.currentAbsorbed;
            const survId = view.pendingMerger.survivingChain;
            const held = me?.shares[absId] ?? 0;
            const bankSurv = view.chains[survId].bankShares;
            const used = tradePairs * 2 + sellCount;
            const keepCount = Math.max(0, held - used);
            const canAddTrade = used + 2 <= held && tradePairs + 1 <= bankSurv;
            const canAddSell = used + 1 <= held;

            return (
              <section className="surface" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontSize: 15 }}>
                  {CHAINS[absId].shortName}株の整理（保有 <span className="num">{held}</span> 株・売却単価{' '}
                  <span className="num">{view.pendingMerger.currentAbsorbedPrice}G</span>）
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>2株→{CHAINS[survId].shortName}1株へ交換（銀行残{bankSurv}）</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button type="button" className="btn btn-neutral btn-sm" disabled={tradePairs <= 0} onClick={() => setTradePairs((v) => Math.max(0, v - 1))}>−</button>
                    <span className="num" style={{ minWidth: 20, textAlign: 'center' }}>{tradePairs}</span>
                    <button
                      type="button"
                      className="btn btn-blue btn-sm"
                      onClick={() => {
                        if (!canAddTrade) {
                          showNotice(tradePairs + 1 > bankSurv ? '存続ホテルの銀行在庫が不足しています' : '交換には2株必要です', 'error');
                          audioManager.playSfx('invalid');
                          return;
                        }
                        setTradePairs((v) => v + 1);
                      }}
                    >
                      ＋
                    </button>
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>現金売却（+{formatMoney(sellCount * view.pendingMerger.currentAbsorbedPrice)}）</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button type="button" className="btn btn-neutral btn-sm" disabled={sellCount <= 0} onClick={() => setSellCount((v) => Math.max(0, v - 1))}>−</button>
                    <span className="num" style={{ minWidth: 20, textAlign: 'center' }}>{sellCount}</span>
                    <button
                      type="button"
                      className="btn btn-yellow btn-sm"
                      onClick={() => {
                        if (!canAddSell) {
                          showNotice('残りの保有株がありません', 'error');
                          audioManager.playSfx('invalid');
                          return;
                        }
                        setSellCount((v) => v + 1);
                      }}
                    >
                      ＋
                    </button>
                  </div>
                </div>
                <div className="muted num" style={{ fontSize: 12 }}>
                  そのまま保持: {keepCount}株（将来の再設立に備えて残せます）
                </div>
                <button
                  type="button"
                  className="btn btn-green"
                  onClick={() => sendAction({ type: 'DISPOSE_MERGER_STOCK', tradePairs, sellCount })}
                >
                  株の整理を確定
                </button>
              </section>
            );
          })()}

          {/* BUY STOCKS */}
          {view.phase === 'BUY_STOCKS' && isMyDecision && (
            <section className="surface" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 15 }}>株式購入（あと <span className="num">{MAX_BUY_PER_TURN - cartTotalCount}</span> 株まで）</span>
                <span className="num" style={{ fontSize: 13 }}>計 {formatMoney(cartTotalCost)}</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {CHAIN_IDS.filter((id) => view.chains[id].active).map((id) => {
                  const ch = view.chains[id];
                  const count = cart[id] ?? 0;
                  const mine = me?.shares[id] ?? 0;
                  const canAfford = (me?.cash ?? 0) >= cartTotalCost + ch.price;
                  const canAdd = cartTotalCount < MAX_BUY_PER_TURN && count < ch.bankShares && canAfford;
                  const disableReason =
                    cartTotalCount >= MAX_BUY_PER_TURN
                      ? '1手番の上限3株です'
                      : count >= ch.bankShares
                        ? '銀行在庫がありません'
                        : !canAfford
                          ? `あと${formatMoney(cartTotalCost + ch.price - (me?.cash ?? 0))}不足`
                          : '';

                  return (
                    <div
                      key={id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '6px 8px',
                        borderRadius: 12,
                        backgroundColor: 'var(--neutral-0)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <ChainIsoIcon chainId={id} size={24} safe={ch.isSafe} />
                        <div>
                          <div style={{ fontSize: 13 }}>{CHAINS[id].shortName} <span className="num">{ch.price}G</span></div>
                          <div className="muted num" style={{ fontSize: 11 }}>残{ch.bankShares} / 保有{mine}</div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-neutral btn-sm"
                          style={{ minWidth: 36 }}
                          disabled={count <= 0}
                          onClick={() => setCart((c) => ({ ...c, [id]: Math.max(0, (c[id] ?? 0) - 1) }))}
                        >
                          −
                        </button>
                        <span className="num" style={{ minWidth: 16, textAlign: 'center' }}>{count}</span>
                        <button
                          type="button"
                          className="btn btn-blue btn-sm"
                          style={{ minWidth: 36, opacity: canAdd ? 1 : 0.45 }}
                          onClick={() => {
                            if (!canAdd) {
                              audioManager.playSfx('invalid');
                              showNotice(disableReason, 'error');
                              return;
                            }
                            setCart((c) => ({ ...c, [id]: (c[id] ?? 0) + 1 }));
                          }}
                        >
                          ＋
                        </button>
                      </div>
                    </div>
                  );
                })}
                {CHAIN_IDS.every((id) => !view.chains[id].active) && (
                  <div className="muted" style={{ fontSize: 13 }}>まだ設立中のホテルはありません。</div>
                )}
              </div>

              {view.canDeclareEndGame && (
                <button
                  type="button"
                  className={`btn btn-rect ${declareEnd ? 'btn-coral' : 'btn-yellow'}`}
                  onClick={() => setDeclareEnd((v) => !v)}
                >
                  {declareEnd ? '✓ この手番で決算終了を宣言する' : '終了条件到達！決算を宣言できます'}
                </button>
              )}

              <button
                type="button"
                className="btn btn-green"
                onClick={() =>
                  sendAction({ type: 'BUY_STOCKS', purchases: cart, declareEndGame: declareEnd })
                }
              >
                {declareEnd ? '購入して最終決算へ' : cartTotalCount > 0 ? '購入して手番終了' : '買わずに手番終了'}
              </button>
            </section>
          )}
        </main>
      )}

      {/* FINALE */}
      {view && view.phase === 'FINALE' && view.finale && (
        <FinaleView
          finale={view.finale}
          players={view.players}
          netWorthHistory={view.netWorthHistory}
          isController
          onRematch={() => socket?.emit('game:rematch', {})}
          onReturnHome={() => socket?.emit('game:returnHome', {})}
        />
      )}

      {/* Fullscreen Map Modal (88-90dvh) with sticky 2-step confirm footer */}
      {fullMapOpen && view && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="全画面マップ">
          <div className="modal-sheet-fullscreen">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 16 }}>全画面マップ</strong>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className={`btn btn-sm ${zoom === 1 ? 'btn-blue' : 'btn-neutral'}`} onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>全体</button>
                <button type="button" className={`btn btn-sm ${zoom === 1.6 ? 'btn-blue' : 'btn-neutral'}`} onClick={() => setZoom(1.6)}>1.6×</button>
                <button type="button" className="btn btn-neutral btn-sm" onClick={() => setFullMapOpen(false)}>閉じる</button>
              </div>
            </div>
            <div
              className="board-viewport"
              style={{ flex: 1 }}
              onPointerDown={onBoardPointerDown}
              onPointerMove={onBoardPointerMove}
              onPointerUp={onBoardPointerUp}
              onPointerCancel={onBoardPointerUp}
            >
              <BoardSvg
                board={view.board}
                chains={view.chains}
                handTiles={view.myHand}
                selectedTileId={previewTileId}
                lastMovedTileId={view.lastMovedTileId}
                zoom={zoom}
                panX={pan.x}
                panY={pan.y}
                onSelectTile={(tileId) => {
                  if (view.myHand.includes(tileId)) {
                    setPreviewTileId(tileId);
                  }
                }}
              />
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <div style={{ flex: 1, fontSize: 13 }}>
                {selectedTileCls ? (
                  <>
                    区画 <span className="num">{formatTileLabel(selectedTileCls.tileId)}</span>:{' '}
                    {selectedTileCls.playable ? '配置可能' : selectedTileCls.reason}
                  </>
                ) : (
                  <span className="muted">光っている自分の手札マスをタップ</span>
                )}
              </div>
              {view.phase === 'PLACE_TILE' && isMyDecision && selectedTileCls && (
                <button
                  type="button"
                  className="btn btn-green"
                  disabled={!selectedTileCls.playable}
                  onClick={() => {
                    sendAction({ type: 'PLACE_TILE', tileId: selectedTileCls.tileId }, () => {
                      setPreviewTileId(null);
                      setFullMapOpen(false);
                    });
                  }}
                >
                  配置確定
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <AppearanceModal
        open={appearanceOpen}
        packId={packId}
        mode={colorMode}
        onChangePack={onChangePack}
        onChangeMode={onChangeColorMode}
        onReset={onResetTheme}
        onClose={() => setAppearanceOpen(false)}
      />

      <QuickGuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        myGoalId={view?.mySecretGoal}
      />

      {confirmHomeOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="ホーム帰還の確認">
          <div className="modal-sheet" style={{ maxWidth: 360 }}>
            <h2 style={{ margin: 0, fontSize: 17 }}>試合を中断してホームへ戻りますか？</h2>
            <div className="muted" style={{ fontSize: 13 }}>全端末がロビーへ戻ります。</div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-neutral" onClick={() => setConfirmHomeOpen(false)}>続ける</button>
              <button
                type="button"
                className="btn btn-coral"
                onClick={() => {
                  setConfirmHomeOpen(false);
                  socket?.emit('game:returnHome', {});
                }}
              >
                戻す
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
