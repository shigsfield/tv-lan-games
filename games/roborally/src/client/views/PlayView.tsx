import React, { useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  CARD_INFO,
  DIRECTIVE_DEFS,
  EMERGENCY_REPAIR_COST,
  REGISTER_COUNT,
  ROBOT_METAS,
  getCourse,
} from '../../shared/constants';
import {
  DIR_LABEL_JP,
  getNextFlagCoord,
  simulateGhostPath,
} from '../../engine/board';
import type { ClientGameView, DirectiveId, ProgramCard } from '../../shared/types';
import { audioManager } from '../audio/audioManager';
import { AppearanceModal } from '../components/AppearanceModal';
import {
  BOARD_PAD,
  CELL_SIZE,
  FactoryBoardSvg,
  fullBoardViewBox,
  type ViewBoxRect,
} from '../components/FactoryBoardSvg';
import { FinaleView } from '../components/FinaleView';
import { CardSymbol, RobotMotifIcon } from '../components/MotifIcons';
import { QuickGuideModal } from '../components/QuickGuideModal';
import type { ColorMode, ColorPackId } from '../styles/colorPacks';

const TOKEN_KEY = 'roborally.seatToken';
const NAME_KEY = 'roborally.displayName';

function makeActionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `act-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export const PlayView: React.FC<{
  packId: ColorPackId;
  colorMode: ColorMode;
  onChangePack: (id: ColorPackId) => void;
  onChangeColorMode: (mode: ColorMode) => void;
  onResetTheme: () => void;
}> = ({ packId, colorMode, onChangePack, onChangeColorMode, onResetTheme }) => {
  const socketRef = useRef<Socket | null>(null);
  const [view, setView] = useState<ClientGameView | null>(null);
  const [muted, setMuted] = useState(() => audioManager.isMuted());
  const [showAppearance, setShowAppearance] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [confirmHome, setConfirmHome] = useState(false);

  const [displayName, setDisplayName] = useState(
    () => localStorage.getItem(NAME_KEY) ?? ''
  );
  const [pinSeat, setPinSeat] = useState<number | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [reasonMsg, setReasonMsg] = useState<string | null>(null);
  const [cueMsg, setCueMsg] = useState<string | null>(null);
  const lastCueIdRef = useRef<string | null>(null);

  // Two-step confirmation states
  const [previewDirective, setPreviewDirective] = useState<DirectiveId | null>(null);
  const [slotIds, setSlotIds] = useState<string[]>([]);
  const [confirmProgramOpen, setConfirmProgramOpen] = useState(false);
  const [confirmRepairOpen, setConfirmRepairOpen] = useState(false);

  // Mobile map zoom & pan
  const [zoom, setZoom] = useState<1 | 1.6 | 2.2>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [fullMapOpen, setFullMapOpen] = useState(false);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const showReason = (msg: string) => {
    audioManager.playSfx('invalid');
    setReasonMsg(msg);
  };

  useEffect(() => {
    audioManager.setPhoneMode(true);
    // Dynamic auth callback always reads the latest rotated seatToken on reconnect
    const sock = io({
      auth: (cb) => {
        cb({
          role: 'play',
          seatToken: localStorage.getItem(TOKEN_KEY) ?? undefined,
        });
      },
    });
    socketRef.current = sock;

    sock.on('play:state', (next: ClientGameView) => {
      setView(next);
    });
    sock.on('seat:evicted', (payload: { reason?: string }) => {
      localStorage.removeItem(TOKEN_KEY);
      setReasonMsg(payload?.reason ?? '別の端末がこの席に再参加しました');
    });

    const onVis = () => {
      if (document.visibilityState === 'visible' && !sock.connected) {
        sock.connect();
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      document.removeEventListener('visibilitychange', onVis);
      sock.disconnect();
      socketRef.current = null;
    };
  }, []);

  // Personal cue SFX + vibration
  useEffect(() => {
    const cue = view?.personalCue;
    if (!cue || cue.id === lastCueIdRef.current) return;
    lastCueIdRef.current = cue.id;
    setCueMsg(cue.message);
    if (cue.kind === 'reward') {
      audioManager.playSfx('reward');
    } else if (cue.kind === 'actionRequired') {
      audioManager.playSfx('actionRequired');
    } else if (cue.kind === 'turnArrive') {
      audioManager.playSfx('turnArrive');
    } else {
      audioManager.playSfx('invalid');
    }
    try {
      navigator.vibrate?.(110);
    } catch {
      // Vibration unsupported
    }
  }, [view?.personalCue?.id]);

  // Prune invalid slotIds when a new hand arrives
  useEffect(() => {
    if (!view) return;
    if (view.phase !== 'PROGRAMMING' || view.mySubmittedProgram) {
      setSlotIds([]);
      setConfirmProgramOpen(false);
      setConfirmRepairOpen(false);
      return;
    }
    const valid = new Set(view.myHand.map((c) => c.id));
    setSlotIds((prev) => prev.filter((id) => valid.has(id)));
  }, [view?.phase, view?.round, view?.myHand.length, view?.mySubmittedProgram]);

  const unlockAudio = () => {
    audioManager.unlock();
  };

  const course = view ? getCourse(view.config.courseId) : getCourse('standard');
  const fullVb = useMemo(() => fullBoardViewBox(course), [course]);

  const me =
    view && view.seatIndex !== null
      ? view.players.find((p) => p.seatIndex === view.seatIndex) ?? null
      : null;

  const selectedCards: ProgramCard[] = useMemo(() => {
    if (!view) return [];
    const map = new Map(view.myHand.map((c) => [c.id, c]));
    return slotIds.map((id) => map.get(id)).filter((c): c is ProgramCard => Boolean(c));
  }, [view?.myHand, slotIds]);

  const ghostSteps = useMemo(() => {
    if (!me || view?.phase !== 'PROGRAMMING' || view.waitingForTv || selectedCards.length === 0) {
      return [];
    }
    return simulateGhostPath(course, me, selectedCards);
  }, [course, me, view?.phase, view?.waitingForTv, selectedCards]);

  const computedViewBox: ViewBoxRect = useMemo(() => {
    if (zoom === 1) return fullVb;
    const w = fullVb.w / zoom;
    const h = fullVb.h / zoom;
    const x = Math.max(0, Math.min(fullVb.w - w, (fullVb.w - w) / 2 + pan.x));
    const y = Math.max(0, Math.min(fullVb.h - h, (fullVb.h - h) / 2 + pan.y));
    return { x, y, w, h };
  }, [fullVb, zoom, pan]);

  const jumpToCell = (gx: number, gy: number) => {
    audioManager.playSfx('tap');
    const targetZoom: 1.6 | 2.2 = zoom === 2.2 ? 2.2 : 1.6;
    setZoom(targetZoom);
    const cx = BOARD_PAD + gx * CELL_SIZE + CELL_SIZE / 2;
    const cy = BOARD_PAD + gy * CELL_SIZE + CELL_SIZE / 2;
    setPan({
      x: cx - fullVb.w / 2,
      y: cy - fullVb.h / 2,
    });
  };

  const handleBoardPointerDown: React.PointerEventHandler<SVGSVGElement> = (e) => {
    if (zoom === 1) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  };

  const handleBoardPointerMove: React.PointerEventHandler<SVGSVGElement> = (e) => {
    if (!dragRef.current.active || zoom === 1) return;
    const scale = 2.0 / zoom;
    const dx = (e.clientX - dragRef.current.startX) * scale;
    const dy = (e.clientY - dragRef.current.startY) * scale;
    setPan({
      x: dragRef.current.origX - dx,
      y: dragRef.current.origY - dy,
    });
  };

  const handleBoardPointerUp: React.PointerEventHandler<SVGSVGElement> = () => {
    dragRef.current.active = false;
  };

  const emitClaimSeat = (seatIndex: number) => {
    unlockAudio();
    const name = displayName.trim();
    if (!name) {
      showReason('参加する名前（1〜12文字）を先に入力してください');
      return;
    }
    localStorage.setItem(NAME_KEY, name);
    socketRef.current?.emit(
      'seat:claim',
      { seatIndex, displayName: name },
      (res: { ok?: boolean; seatToken?: string; error?: string }) => {
        if (res.ok && res.seatToken) {
          localStorage.setItem(TOKEN_KEY, res.seatToken);
          audioManager.playSfx('confirm');
          setReasonMsg(null);
        } else {
          showReason(res.error ?? '席を取れませんでした');
        }
      }
    );
  };

  const emitReleaseSeat = () => {
    unlockAudio();
    socketRef.current?.emit('seat:release', {}, (res: { ok?: boolean; error?: string }) => {
      if (res.ok) {
        localStorage.removeItem(TOKEN_KEY);
        audioManager.playSfx('tap');
      } else {
        showReason(res.error ?? '離席できませんでした');
      }
    });
  };

  const emitReclaimPin = () => {
    unlockAudio();
    if (pinSeat === null) return;
    if (!/^\d{4}$/.test(pinInput)) {
      showReason('テレビ画面に表示されている4桁の数字を入力してください');
      return;
    }
    socketRef.current?.emit(
      'seat:reclaimPin',
      { seatIndex: pinSeat, pin: pinInput },
      (res: { ok?: boolean; seatToken?: string; error?: string }) => {
        if (res.ok && res.seatToken) {
          localStorage.setItem(TOKEN_KEY, res.seatToken);
          audioManager.playSfx('confirm');
          setPinSeat(null);
          setPinInput('');
          setReasonMsg(null);
        } else {
          showReason(res.error ?? 'PINが一致しませんでした');
        }
      }
    );
  };

  const sendGameAction = (action: unknown, onSuccess?: () => void) => {
    unlockAudio();
    socketRef.current?.emit(
      'game:action',
      { actionId: makeActionId(), action },
      (res: { ok?: boolean; error?: string }) => {
        if (res?.ok) {
          audioManager.playSfx('confirm');
          setReasonMsg(null);
          onSuccess?.();
        } else {
          showReason(res?.error ?? '操作を受け付けられませんでした');
        }
      }
    );
  };

  const toggleCardSlot = (cardId: string) => {
    unlockAudio();
    if (!view || view.waitingForTv) {
      showReason('テレビ画面の演出が終わるまでお待ちください');
      return;
    }
    if (view.mySubmittedProgram) {
      showReason('すでにプログラムを提出済みです');
      return;
    }
    setConfirmProgramOpen(false);
    setSlotIds((prev) => {
      const idx = prev.indexOf(cardId);
      if (idx !== -1) {
        audioManager.playSfx('tap');
        return prev.filter((id) => id !== cardId);
      }
      if (prev.length >= REGISTER_COUNT) {
        showReason('スロット5枚が埋まっています。上の枠をタップして外せます');
        return prev;
      }
      audioManager.playSfx('tap');
      return [...prev, cardId];
    });
  };

  const renderZoomChips = () => {
    const nextFlag = me ? getNextFlagCoord(course, me.checkpointIndex) : course.flags[0] ?? null;
    return (
      <div className="play-zoom-bar">
        {([1, 1.6, 2.2] as const).map((z) => (
          <button
            key={z}
            type="button"
            className={`btn btn-sm ${zoom === z ? 'btn-active' : ''}`}
            onClick={() => {
              setZoom(z);
              if (z === 1) setPan({ x: 0, y: 0 });
            }}
          >
            {z === 1 ? '全体' : `${z}×`}
          </button>
        ))}
        {me && (
          <button type="button" className="btn btn-sm" onClick={() => jumpToCell(me.x, me.y)}>
            自機
          </button>
        )}
        {nextFlag && (
          <button type="button" className="btn btn-sm" onClick={() => jumpToCell(nextFlag.x, nextFlag.y)}>
            次の旗
          </button>
        )}
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => jumpToCell(course.antenna.x, course.antenna.y)}
        >
          アンテナ
        </button>
        <button type="button" className="btn btn-sm" onClick={() => jumpToCell(5.5, 4.5)}>
          中央
        </button>
        <button type="button" className="btn btn-sm" onClick={() => setFullMapOpen(true)}>
          全画面
        </button>
      </div>
    );
  };

  if (!view) {
    return (
      <div className="play-shell" onPointerDown={unlockAudio}>
        <div className="surface" style={{ padding: 20, textAlign: 'center', marginTop: 40 }}>
          <h2>ロボラリー 接続中…</h2>
        </div>
      </div>
    );
  }

  return (
    <div className="play-shell" onPointerDown={unlockAudio}>
      {/* Compact mobile header */}
      <header className="surface play-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <RobotMotifIcon seatIndex={me ? me.seatIndex : 0} size={26} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {me ? me.displayName : 'ロボラリー'}
            </div>
            {me && view.phase !== 'LOBBY' && (
              <div className="num muted" style={{ fontSize: 11 }}>
                旗{me.checkpointIndex}/3 · 損{me.damage}/5 · E{me.energy}
              </div>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
          <button type="button" className="btn btn-sm" onClick={() => setShowGuide(true)}>
            早見
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setShowAppearance(true)}>
            外観
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setMuted(audioManager.toggleMute())}
          >
            {muted ? '消音' : '音'}
          </button>
          {view.phase !== 'LOBBY' && (
            <button type="button" className="btn btn-sm btn-coral" onClick={() => setConfirmHome(true)}>
              戻
            </button>
          )}
        </div>
      </header>

      {/* Personal cue notification */}
      {cueMsg && (
        <div className="cue-banner" role="status" onClick={() => setCueMsg(null)}>
          {cueMsg}
        </div>
      )}

      {/* Actionable disabled-reason toast */}
      {reasonMsg && (
        <div className="reason-toast" role="alert">
          <span>{reasonMsg}</span>
          <button type="button" className="btn btn-sm" onClick={() => setReasonMsg(null)}>
            OK
          </button>
        </div>
      )}

      {/* Waiting status bar */}
      <div className="surface" style={{ padding: '7px 10px', fontSize: 13 }}>
        {view.waitingLabel}
      </div>

      {/* Unseated: Lobby claim OR Mid-game 4-digit PIN reclaim */}
      {me === null && (
        <section className="surface" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {view.phase === 'LOBBY' ? (
            <>
              <h2>座席を選んで参加</h2>
              <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>
                <span>あなたの名前（1〜12文字）</span>
                <input
                  className="tv-input"
                  value={displayName}
                  maxLength={12}
                  placeholder="例: たろう"
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </label>
              <div className="seat-grid">
                {view.players.map((p) => {
                  const meta = ROBOT_METAS[p.seatIndex]!;
                  return (
                    <button
                      key={p.seatIndex}
                      type="button"
                      className="btn btn-rect"
                      style={{ justifyContent: 'flex-start', padding: '10px', whiteSpace: 'normal', textAlign: 'left' }}
                      aria-disabled={p.occupied}
                      onClick={() => {
                        if (p.occupied) {
                          showReason('その席はすでに別のプレイヤーかAIが使用中です');
                          return;
                        }
                        emitClaimSeat(p.seatIndex);
                      }}
                    >
                      <RobotMotifIcon seatIndex={p.seatIndex} size={28} />
                      <div>
                        <div style={{ fontSize: 14 }}>{meta.name}</div>
                        <div style={{ fontSize: 11, opacity: 0.78 }}>
                          {p.occupied ? `使用中: ${p.displayName}` : '空き（タップで参加）'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <>
              <h2>別スマホから途中再参加</h2>
              <p className="muted" style={{ fontSize: 13 }}>
                引き継ぐ席を選び、テレビ画面に表示されている4桁PINを入力してください。
              </p>
              <div className="seat-grid">
                {view.players.some((p) => p.occupied && !p.isBot) ? (
                  view.players
                    .filter((p) => p.occupied && !p.isBot)
                    .map((p) => (
                      <button
                        key={p.seatIndex}
                        type="button"
                        className={`btn btn-rect ${pinSeat === p.seatIndex ? 'btn-active' : ''}`}
                        onClick={() => {
                          setPinSeat(p.seatIndex);
                          setPinInput('');
                        }}
                      >
                        <RobotMotifIcon seatIndex={p.seatIndex} size={26} />
                        <span>{p.displayName}</span>
                      </button>
                    ))
                ) : (
                  <p className="muted" style={{ fontSize: 13, gridColumn: '1 / -1' }}>
                    現在はAIボットのみの試合のため、引き継げる人間の席がありません。
                  </p>
                )}
              </div>
              {pinSeat !== null && (
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input
                    className="tv-input num"
                    inputMode="numeric"
                    maxLength={4}
                    placeholder="4桁PIN"
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  />
                  <button type="button" className="btn btn-green" onClick={emitReclaimPin}>
                    引き継ぐ
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* Seated in LOBBY / BRIEFING */}
      {me !== null && (view.phase === 'LOBBY' || view.phase === 'BRIEFING') && (
        <section className="surface" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <RobotMotifIcon seatIndex={me.seatIndex} size={40} />
            <div>
              <h2>{me.displayName}（参加完了）</h2>
              <div className="muted" style={{ fontSize: 13 }}>
                {ROBOT_METAS[me.seatIndex]?.name} · {ROBOT_METAS[me.seatIndex]?.frameDesc}
              </div>
            </div>
          </div>
          <p className="muted" style={{ fontSize: 13 }}>
            テレビ画面で開始ボタンを押すとゲームが始まります。今のうちに「早見」からルールを確認できます。
          </p>
          {view.phase === 'LOBBY' && (
            <button type="button" className="btn btn-sm" onClick={emitReleaseSeat}>
              席を離れる
            </button>
          )}
        </section>
      )}

      {/* Seated: DIRECTIVE_SELECT (2-step preview -> confirm) */}
      {me !== null && view.phase === 'DIRECTIVE_SELECT' && (
        <section className="surface" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2>秘密指令を1つ選ぶ（+8点）</h2>
          {view.mySecretDirective ? (
            <div className="surface-inset" style={{ padding: 12 }}>
              <div className="pill pill-green" style={{ marginBottom: 6 }}>確定済み</div>
              <h3>{DIRECTIVE_DEFS[view.mySecretDirective].name}</h3>
              <p className="muted" style={{ fontSize: 13 }}>
                {DIRECTIVE_DEFS[view.mySecretDirective].conditionText}
              </p>
            </div>
          ) : view.waitingForTv ? (
            <p className="muted" style={{ fontSize: 13 }}>
              テレビ画面の抽選演出が終わるまでお待ちください…
            </p>
          ) : (
            <>
              <div style={{ display: 'grid', gap: 8 }}>
                {view.myDirectiveChoices.map((id) => {
                  const def = DIRECTIVE_DEFS[id];
                  const active = previewDirective === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`btn btn-rect ${active ? 'btn-active' : ''}`}
                      style={{ flexDirection: 'column', alignItems: 'flex-start', padding: '10px 12px', whiteSpace: 'normal', textAlign: 'left' }}
                      onClick={() => {
                        audioManager.playSfx('tap');
                        setPreviewDirective(id);
                      }}
                    >
                      <div style={{ fontSize: 15 }}>{def.name}（+{def.bonus}点）</div>
                      <div style={{ fontSize: 12, opacity: 0.85 }}>{def.conditionText}</div>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                className="btn btn-green"
                aria-disabled={!previewDirective}
                onClick={() => {
                  if (!previewDirective) {
                    showReason('先に上の3つから秘密指令を1つ選んでください');
                    return;
                  }
                  sendGameAction({ type: 'SELECT_DIRECTIVE', directiveId: previewDirective });
                }}
              >
                {previewDirective
                  ? `「${DIRECTIVE_DEFS[previewDirective].name}」で確定`
                  : '指令を選んで確定'}
              </button>
            </>
          )}
        </section>
      )}

      {/* Seated: PROGRAMMING */}
      {me !== null && view.phase === 'PROGRAMMING' && (
        <main style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* Mobile Factory Map with cropped viewBox, zoom, pan, jump chips & ghost path */}
          <div className="play-board-wrap">
            <FactoryBoardSvg
              course={course}
              robots={view.players}
              ghostSteps={ghostSteps}
              highlights={view.lastHighlights}
              selfSeatIndex={me.seatIndex}
              viewBox={computedViewBox}
              onPointerDown={handleBoardPointerDown}
              onPointerMove={handleBoardPointerMove}
              onPointerUp={handleBoardPointerUp}
            />
          </div>
          {renderZoomChips()}

          {/* Secret directive reminder pill */}
          {view.mySecretDirective && (
            <div className="surface" style={{ padding: '7px 10px', fontSize: 12, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <span>秘密指令: <strong>{DIRECTIVE_DEFS[view.mySecretDirective].name}</strong></span>
              <span className="muted">{DIRECTIVE_DEFS[view.mySecretDirective].conditionText}</span>
            </div>
          )}

          {view.waitingForTv ? (
            <div className="surface" style={{ padding: 14, textAlign: 'center' }}>
              テレビ画面でレジスターを実行中です…
            </div>
          ) : view.mySubmittedProgram ? (
            <div className="surface" style={{ padding: 14, display: 'grid', gap: 8 }}>
              <div className="pill pill-green" style={{ justifySelf: 'start' }}>プログラム提出済み</div>
              <div className="register-strip">
                {view.myProgram.map((c, idx) => (
                  <div key={c.id} className="surface-inset register-slot">
                    <span className="num muted">{idx + 1}</span>
                    <CardSymbol kind={c.kind} size={20} />
                    <span>{c.shortLabel}</span>
                  </div>
                ))}
              </div>
              <p className="muted" style={{ fontSize: 12 }}>他のプレイヤーの提出を待っています。</p>
            </div>
          ) : (
            <section className="surface" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {/* 5 Register Slots */}
              <div className="register-strip">
                {Array.from({ length: REGISTER_COUNT }, (_, idx) => {
                  const cid = slotIds[idx];
                  const card = cid ? view.myHand.find((c) => c.id === cid) : null;
                  return (
                    <button
                      key={idx}
                      type="button"
                      className={`btn btn-rect register-slot ${card ? 'btn-blue' : ''}`}
                      onClick={() => {
                        if (card) {
                          audioManager.playSfx('tap');
                          setConfirmProgramOpen(false);
                          setSlotIds((prev) => prev.filter((id) => id !== card.id));
                        } else {
                          showReason('下のカードをタップすると順番にセットされます');
                        }
                      }}
                    >
                      <span className="num" style={{ fontSize: 11, opacity: 0.8 }}>{idx + 1}</span>
                      {card ? (
                        <>
                          <CardSymbol kind={card.kind} size={18} />
                          <span style={{ fontSize: 11 }}>{card.shortLabel}</span>
                        </>
                      ) : (
                        <span style={{ fontSize: 11, opacity: 0.65 }}>空き</span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Hand cards */}
              <div className="hand-grid">
                {view.myHand.map((card) => {
                  const orderIdx = slotIds.indexOf(card.id);
                  const selected = orderIdx !== -1;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      className={`btn btn-rect program-card-btn ${selected ? 'selected' : ''}`}
                      title={CARD_INFO[card.kind].desc}
                      onClick={() => toggleCardSlot(card.id)}
                    >
                      <div className="num" style={{ fontSize: 11, opacity: 0.78 }}>
                        {selected ? `#${orderIdx + 1} · ` : ''}{card.priority}
                      </div>
                      <CardSymbol kind={card.kind} size={22} />
                      <div style={{ fontSize: 12 }}>{card.label}</div>
                    </button>
                  );
                })}
              </div>

              {/* Emergency Repair 2-step preview */}
              {confirmRepairOpen ? (
                <div className="surface-inset" style={{ padding: 10, display: 'grid', gap: 8 }}>
                  <div style={{ fontSize: 13 }}>
                    緊急修理プレビュー: エネルギー <span className="num">{me.energy} → {me.energy - EMERGENCY_REPAIR_COST}</span> ／ 損傷 <span className="num">{me.damage} → {Math.max(0, me.damage - 2)}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="btn btn-sm" onClick={() => setConfirmRepairOpen(false)}>
                      キャンセル
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-green"
                      onClick={() =>
                        sendGameAction({ type: 'USE_EMERGENCY_REPAIR' }, () => {
                          setConfirmRepairOpen(false);
                        })
                      }
                    >
                      修理を実行
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    aria-disabled={me.damage <= 0 || me.energy < EMERGENCY_REPAIR_COST}
                    onClick={() => {
                      if (me.damage <= 0) {
                        showReason('損傷が0のため緊急修理は不要です');
                        return;
                      }
                      if (me.energy < EMERGENCY_REPAIR_COST) {
                        showReason(`エネルギーがあと${EMERGENCY_REPAIR_COST - me.energy}不足しています（必要: 2E）`);
                        return;
                      }
                      audioManager.playSfx('tap');
                      setConfirmRepairOpen(true);
                    }}
                  >
                    緊急修理（2E → 損傷-2）
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      audioManager.playSfx('tap');
                      setSlotIds([]);
                      setConfirmProgramOpen(false);
                    }}
                  >
                    クリア
                  </button>
                </div>
              )}

              {/* Submit Program 2-step preview -> confirm */}
              {!confirmProgramOpen ? (
                <button
                  type="button"
                  className="btn btn-blue"
                  aria-disabled={slotIds.length !== REGISTER_COUNT}
                  onClick={() => {
                    if (slotIds.length !== REGISTER_COUNT) {
                      showReason(`あと${REGISTER_COUNT - slotIds.length}枚スロットにセットすると確認へ進めます`);
                      return;
                    }
                    audioManager.playSfx('tap');
                    setConfirmProgramOpen(true);
                  }}
                >
                  {slotIds.length === REGISTER_COUNT
                    ? 'プログラム確認へ進む'
                    : `あと${REGISTER_COUNT - slotIds.length}枚選んでください`}
                </button>
              ) : (
                <div className="surface-inset" style={{ padding: 10, display: 'grid', gap: 8 }}>
                  <div style={{ fontSize: 13 }}>
                    予測到達位置:{' '}
                    {ghostSteps.length > 0 ? (
                      <>
                        {ghostSteps[ghostSteps.length - 1]!.rebooted ? (
                          <strong style={{ color: 'var(--text-coral)' }}>途中で再起動（リブート）の可能性あり</strong>
                        ) : (
                          <>
                            (<span className="num">{ghostSteps[ghostSteps.length - 1]!.x + 1},{ghostSteps[ghostSteps.length - 1]!.y + 1}</span>){' '}
                            {DIR_LABEL_JP[ghostSteps[ghostSteps.length - 1]!.facing]}向き
                            {ghostSteps.some((g) => g.hitFlag !== null) && ' · 旗到達予定！'}
                          </>
                        )}
                      </>
                    ) : (
                      '計算中'
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="btn btn-sm" onClick={() => setConfirmProgramOpen(false)}>
                      修正する
                    </button>
                    <button
                      type="button"
                      className="btn btn-green"
                      style={{ flex: 1 }}
                      onClick={() =>
                        sendGameAction({
                          type: 'SUBMIT_PROGRAM',
                          cardIds: slotIds as [string, string, string, string, string],
                        })
                      }
                    >
                      5枚を確定提出
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}
        </main>
      )}

      {/* FINALE */}
      {view.phase === 'FINALE' && (
        <FinaleView
          rankings={view.rankings}
          winnerByFullClear={view.winnerByFullClear}
          onRematch={() => socketRef.current?.emit('game:rematch')}
          onReturnHome={() => socketRef.current?.emit('game:returnHome')}
          isPhone
        />
      )}

      {/* Fullscreen map modal (>= 85dvh with action footer) */}
      {fullMapOpen && (
        <div className="modal-backdrop" onClick={() => setFullMapOpen(false)}>
          <div className="surface modal-panel-fullmap" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="全画面マップ">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3>{course.name}（全画面）</h3>
              <button type="button" className="btn btn-sm" onClick={() => setFullMapOpen(false)}>
                閉じる
              </button>
            </div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', borderRadius: 12, touchAction: 'none' }}>
              <FactoryBoardSvg
                course={course}
                robots={view.players}
                ghostSteps={ghostSteps}
                highlights={view.lastHighlights}
                selfSeatIndex={me?.seatIndex ?? null}
                viewBox={computedViewBox}
                onPointerDown={handleBoardPointerDown}
                onPointerMove={handleBoardPointerMove}
                onPointerUp={handleBoardPointerUp}
              />
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}>
              {renderZoomChips()}
              <button type="button" className="btn btn-sm btn-green" onClick={() => setFullMapOpen(false)}>
                操作に戻る
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmHome && (
        <div className="modal-backdrop" onClick={() => setConfirmHome(false)}>
          <div className="surface modal-panel" style={{ maxWidth: 380 }} onClick={(e) => e.stopPropagation()} role="dialog">
            <h3>ホームに戻りますか？</h3>
            <p className="muted" style={{ fontSize: 13 }}>
              試合を中断し、テレビと全スマホをロビーへ戻します。
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-sm" onClick={() => setConfirmHome(false)}>
                キャンセル
              </button>
              <button
                type="button"
                className="btn btn-sm btn-coral"
                onClick={() => {
                  setConfirmHome(false);
                  socketRef.current?.emit('game:returnHome');
                }}
              >
                中断して戻る
              </button>
            </div>
          </div>
        </div>
      )}

      <AppearanceModal
        open={showAppearance}
        packId={packId}
        colorMode={colorMode}
        onChangePack={onChangePack}
        onChangeColorMode={onChangeColorMode}
        onReset={onResetTheme}
        onClose={() => setShowAppearance(false)}
      />
      <QuickGuideModal open={showGuide} onClose={() => setShowGuide(false)} />
    </div>
  );
};
